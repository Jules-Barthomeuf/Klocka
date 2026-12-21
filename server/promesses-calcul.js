// Le calcul des promesses d'un deal, sans base ni IA (20 déc. 2026) : partagé par le serveur (server/promesses-deals.js)
// et l'écran (le panneau d'un deal, la vue Priorités du Dashboard). Voir server/promesses-deals.js pour le pourquoi.

export const COTES = ['nous', 'eux'];
export const GROUPES = [
  ['a_sauver', 'À sauver'],
  ['on_attend', 'On attend'],
  ['dans_les_temps', 'Dans les temps'],
  ['rien_de_prevu', 'Rien de prévu'],
];

export const jourIso = (t) => {
  const s = String(t || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};
const ecart = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
const dateCourte = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

export const ouverte = (p) => !p.faite_le && !p.annulee;

// Le jour où une promesse demande quelque chose : sa date, sinon le jour où la relancer (21 déc. 2026, la fiche du deal).
export const quandDe = (p) => p.echeance || p.relance_le || null;

/**
 * Pure : les promesses ouvertes dans l'ordre où elles pressent : les datées d'abord, la plus ancienne date en tête ;
 * celles qui attendent qu'une autre soit tenue (`apres_id`, encore ouverte) en dernier.
 */
export function ordonner(promesses) {
  const l = promesses.filter(ouverte);
  const ids = new Set(l.map((p) => p.id));
  const bloquee = (p) => !!p.apres_id && ids.has(p.apres_id);
  return l.slice().sort((a, b) => {
    const [qa, qb] = [quandDe(a), quandDe(b)];
    if (qa && qb) return qa.localeCompare(qb);
    if (qa) return -1;
    if (qb) return 1;
    if (bloquee(a) !== bloquee(b)) return bloquee(a) ? 1 : -1;
    return String(a.created_date || '').localeCompare(String(b.created_date || ''));
  });
}

const qui = (p) => (p.qui ? ` (${p.qui})` : '');
const COTE_MOT = { nous: 'Nous', eux: 'Eux' };

/**
 * Pure : la priorité d'un deal en cours à partir de ses promesses. Rend { groupe, balle ('nous' | 'eux' | null),
 * prochaine ({ id, cote, texte, qui, echeance, retard } | null), raison, ouvertes }.
 */
export function prioriteDe(promesses, aujourdhui) {
  const l = ordonner(promesses || []);
  if (!l.length) return { groupe: 'rien_de_prevu', balle: null, prochaine: null, raison: 'Rien de prévu : poser la prochaine promesse', ouvertes: 0 };
  const p = l[0];
  const date = quandDe(p);
  const relance = !p.echeance && !!date;
  const retard = date ? Math.max(0, ecart(date, aujourdhui)) : 0;
  const prochaine = { id: p.id, cote: p.cote, texte: p.texte, qui: p.qui || null, echeance: date, retard, ...(relance ? { relance: true } : {}) };
  if (retard > 0) {
    const jours = retard === 1 ? '1 jour' : `${retard} jours`;
    return { groupe: 'a_sauver', balle: p.cote, prochaine, ouvertes: l.length, raison: `${COTE_MOT[p.cote]}${qui(p)} : ${p.texte}, ${relance ? 'à relancer depuis le' : 'promis le'} ${dateCourte(date)}${relance ? '' : `, ${jours} de retard`}` };
  }
  const quand = date ? `${relance ? 'à relancer ' : ''}${ecart(aujourdhui, date) === 0 ? "aujourd'hui" : `le ${dateCourte(date)}`}` : 'sans date';
  return p.cote === 'eux'
    ? { groupe: 'on_attend', balle: 'eux', prochaine, ouvertes: l.length, raison: `Eux${qui(p)} : ${p.texte}, ${quand}` }
    : { groupe: 'dans_les_temps', balle: 'nous', prochaine, ouvertes: l.length, raison: `Nous${qui(p)} : ${p.texte}, ${quand}` };
}

/** Pure : le message prêt à envoyer, sans IA. Pour la promesse qui presse ; sans promesse, un point d'étape. */
export function messagePret({ carte, priorite, signature = '' }) {
  const p = priorite?.prochaine;
  // « Bruno THIRIET » → « Bruno Thiriet » : Twenty garde souvent le nom en capitales.
  const propre = (t) => String(t || '').split(/(\s+|-)/).map((m) => (m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Ý]/.test(m) ? m[0] + m.slice(1).toLowerCase() : m)).join('');
  const client = propre(String(carte?.clients || '').split(/[,;/&]| et /)[0].trim());
  const bien = carte?.dossier || carte?.bien || '';
  const surLeBien = bien ? ` pour ${bien}` : '';
  const fin = signature ? `\n\nBien à vous,\n${signature}` : '\n\nBien à vous,';
  if (!p) return `Bonjour${client ? ` ${client}` : ''},\n\nJe fais le point${surLeBien}. Où en êtes-vous de votre côté ? Je vous propose qu'on cale ensemble la prochaine étape cette semaine.${fin}`;
  const quand = p.echeance ? ` pour le ${dateCourte(p.echeance)}` : '';
  if (p.cote === 'eux') {
    // « l'agent », « le vendeur » : un rôle, pas un nom ; on ne l'écrit pas après « Bonjour ».
    const a = p.qui && !/^(l'|l’|le |la |les |un |une )/i.test(p.qui) ? propre(p.qui) : p.qui ? '' : client;
    return p.retard > 0
      ? `Bonjour${a ? ` ${a}` : ''},\n\nJe reviens vers vous${surLeBien} : ${p.texte} était prévu${quand}. Pouvez-vous me dire où vous en êtes, et quand nous pouvons l'attendre ?${fin}`
      : `Bonjour${a ? ` ${a}` : ''},\n\nPetit rappel${surLeBien} : ${p.texte}, prévu${quand}. Tout est bon de votre côté ?${fin}`;
  }
  return `Bonjour${client ? ` ${client}` : ''},\n\nComme convenu${surLeBien}, je reviens vers vous : ${p.texte}.${fin}`;
}

