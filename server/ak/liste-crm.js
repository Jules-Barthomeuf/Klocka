// La liste des fiches d'un tableau de Twenty CRM, pour l'assistant (29 nov. 2026, Jules : « Qui est en prospect
// actuellement ? », « je veux dire en client » ; l'assistant ne savait lire qu'une fiche à la fois). Monday est arrêté
// depuis le 6 nov. 2026 : Twenty est le seul CRM. La lecture passe par l'écran CRM de Klocka (server/crm/ecran.js) :
// les droits de la personne dans Twenty (tableaux fermés, champs cachés), le filtre et la pagination de Twenty, le total.
//
// Les fonctions pures d'abord (le tableau nommé, le statut, la ville, la mise en forme), testées sans réseau ; puis
// listerFichesCrm, qui les enchaîne sur l'écran CRM (injectable pour les tests).

import { filtreTwenty, nomDe, texteCase } from '../crm/ecran.js';

const norme = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Les noms de tableaux que l'assistant emploie, vers l'objet de Twenty (son nom au singulier). */
export const TABLEAUX_CRM = {
  clients: 'clients', client: 'clients', investisseurs: 'clients',
  prospects: 'prospects', prospect: 'prospects',
  agents: 'agentImmobilier', agent: 'agentImmobilier', agent_immobilier: 'agentImmobilier', agents_immobiliers: 'agentImmobilier',
  proprietes: 'proprietes', propriete: 'proprietes', biens: 'proprietes',
  fiches: 'proprietesKlocka', proprietes_klocka: 'proprietesKlocka',
  partenaires: 'partenaires', agences: 'agence', agence: 'agence',
  kp_clients: 'kpClients', kp_prospects: 'kpProspects', kp_partenaires: 'kpPartenaires', kp_proprietes: 'kpProprietesKpartners',
};
export const TABLEAU_PAR_DEFAUT = 'clients';

/** Pure : l'objet Twenty d'un nom de tableau (« Clients », « agents immobiliers », « kp prospects »), ou le nom tel quel
 * s'il ressemble à un nom d'objet de Twenty (« transactions2026 ») ; clients sans nom. */
export function singulierDe(tableau) {
  const brut = String(tableau ?? '').trim();
  if (!brut) return TABLEAU_PAR_DEFAUT;
  const cle = norme(brut).replace(/ /g, '_');
  if (TABLEAUX_CRM[cle]) return TABLEAUX_CRM[cle];
  return /^[a-zA-Z][a-zA-Z0-9]*$/.test(brut) ? brut : null;
}

// Les choix qui disent où en est une fiche, dans cet ordre : son statut, son groupe, son mandat, sa priorité.
const STATUTS = [/statut|status|stage|etape/i, /^groupe$/i, /mandat/i, /priorite/i];
const rangStatut = (c) => (['SELECT', 'MULTI_SELECT'].includes(c?.type) ? STATUTS.findIndex((r) => r.test(c.nom || '')) : -1);

/** Pure : les champs de statut d'un tableau (des choix), le statut d'abord. */
export const champsStatut = (champs = []) => champs.filter((c) => rangStatut(c) >= 0).sort((a, b) => rangStatut(a) - rangStatut(b));

/**
 * Pure : le filtre Twenty d'un statut dit en clair (« prospect », « mandat signé », « a rappeler »), comparé sans accents
 * ni majuscules à chaque choix des champs de statut. Les choix égaux d'abord ; sinon ceux qui contiennent le mot (ou qu'il
 * contient). Rend { filtre, retenus: [{ champ, valeurs }] }, ou { erreur, statuts } avec les choix du tableau.
 */
export function resoudreStatut(champs = [], texte = '') {
  const n = norme(texte);
  const candidats = champsStatut(champs);
  if (!n) return { filtre: null, retenus: [] };
  const trouver = (egal) => candidats.map((c) => ({
    c,
    options: (c.options || []).filter((o) => {
      const l = norme(o.libelle);
      const v = norme(o.valeur);
      if (egal) return l === n || v === n;
      return (l && (l.includes(n) || (l.length >= 3 && n.includes(l)))) || (v && v.includes(n));
    }),
  })).filter((x) => x.options.length);
  const exacts = trouver(true);
  const retenus = exacts.length ? exacts : trouver(false);
  if (!retenus.length) {
    return {
      erreur: `Aucun statut « ${String(texte).trim()} » dans ce tableau.`,
      statuts: candidats.map((c) => ({ champ: c.libelle, choix: (c.options || []).map((o) => o.libelle) })).filter((x) => x.choix.length),
    };
  }
  const morceaux = retenus.map(({ c, options }) => filtreTwenty(c, { op: 'parmi', valeur: options.map((o) => o.valeur) })).filter(Boolean);
  return {
    filtre: morceaux.length > 1 ? `or(${morceaux.join(',')})` : morceaux[0] || null,
    retenus: retenus.map(({ c, options }) => ({ champ: c.libelle, valeurs: options.map((o) => o.libelle) })),
  };
}

// Les champs texte qui portent un lieu : la ville d'un agent, le lieu de recherche d'un client.
const LIEU = /ville|lieu|localisation|secteur|zone|commune|adresse/i;

/**
 * Pure : le filtre Twenty d'une ville ou d'une zone, sur toutes les colonnes de lieu du tableau (« ou ») : la ville et la
 * rue d'une adresse (une adresse importée de Monday garde souvent tout dans la rue), un texte de lieu. Un code postal ou
 * un département (« 06 », « 06400 ») se cherche au début du code postal des adresses. Null : pas de colonne de lieu.
 */
export function filtreVille(champs = [], ville = '') {
  const v = String(ville ?? '').trim();
  if (!v) return null;
  const code = /^\d{2,5}$/.test(v) ? v : null;
  const parts = [];
  for (const c of champs) {
    if (c.type === 'ADDRESS') {
      if (code) parts.push(`${c.nom}.addressPostcode[ilike]:${JSON.stringify(`${code}%`)}`);
      parts.push(filtreTwenty(c, { op: 'contient', valeur: v }), filtreTwenty({ nom: `${c.nom}.addressStreet1`, type: 'TEXT' }, { op: 'contient', valeur: v }));
    } else if (c.type === 'TEXT' && LIEU.test(c.nom)) {
      parts.push(filtreTwenty(c, { op: 'contient', valeur: v }));
    }
  }
  const ok = parts.filter(Boolean);
  return ok.length > 1 ? `or(${ok.join(',')})` : ok[0] || null;
}

// Les colonnes utiles d'une ligne, dans cet ordre : où en est la fiche, l'argent, le lieu, comment la joindre, qui la suit.
const UTILES = [
  (c) => rangStatut(c) >= 0,
  (c) => /budget|fonds?propre|apport|revenu/i.test(c.nom) || (/^(prix|loyer)/i.test(c.nom) && ['NUMBER', 'CURRENCY'].includes(c.type)),
  (c) => c.type === 'ADDRESS' || (c.type === 'TEXT' && LIEU.test(c.nom)),
  (c) => c.type === 'PHONES' || /^(telephone|numero|phone)/i.test(c.nom),
  (c) => c.type === 'EMAILS' || /^e?_?mail$/i.test(c.nom),
  (c) => /entreprise|agence/i.test(c.nom) && c.type !== 'RELATION',
  (c) => /prochaine_?relance|prochaineEtape/i.test(c.nom),
  (c) => /^(spoc|personnes)$/i.test(c.nom),
];
const MAX_COLONNES = 10;

/** Pure : les colonnes qu'une liste montre pour un tableau, dans l'ordre des UTILES ; le nom et les dates à part. */
export function colonnesUtiles(champs = []) {
  const out = [];
  for (const test of UTILES) {
    for (const c of champs) {
      if (out.length >= MAX_COLONNES) return out;
      if (!['name', 'title', 'createdAt', 'updatedAt'].includes(c.nom) && !out.includes(c) && test(c)) out.push(c);
    }
  }
  return out;
}

/** Pure : une fiche de la liste : son nom, son statut (le premier champ de statut rempli), ses colonnes utiles remplies. */
export function ligneCrm(fiche, colonnes = [], { liens = {}, singulier = null } = {}) {
  const valeurs = {};
  let statut = null;
  for (const c of colonnes) {
    const t = String(texteCase(c, fiche?.[c.nom], liens) ?? '').trim();
    if (!t) continue;
    if (statut == null && rangStatut(c) >= 0) { statut = t; continue; }
    valeurs[c.libelle] = t.length > 160 ? `${t.slice(0, 159)}…` : t;
  }
  return {
    id: fiche?.id || null,
    nom: nomDe(fiche) || '(sans nom)',
    statut,
    colonnes: valeurs,
    ...(singulier && fiche?.id ? { lien: `/CRM?${new URLSearchParams({ t: singulier, f: fiche.id })}` } : {}),
  };
}

/** Pure : ce que l'outil rend, depuis une page de l'écran CRM. */
export function miseEnFormeListe({ objet, page, colonnes = colonnesUtiles(objet?.champs), filtres = {} }) {
  const fiches = (page?.fiches || []).map((f) => ligneCrm(f, colonnes, { liens: page?.liens || {}, singulier: objet?.singulier }));
  const total = page?.total ?? null;
  const suite = page?.suite || null;
  const note = !fiches.length
    ? `Aucune fiche dans ${objet?.nom || 'ce tableau'} avec ces filtres.`
    : suite
      ? `${fiches.length} fiches montrées${total != null ? ` sur ${total}` : ''}. Il y en a d'autres : rappelle l'outil avec les mêmes filtres et suite pour les suivantes.`
      : `${fiches.length} fiche${fiches.length > 1 ? 's' : ''}, toutes montrées.`;
  return { ok: true, tableau: objet?.nom || null, total, montrees: fiches.length, filtres, fiches, suite, note };
}

const LIMITE = 20;
const LIMITE_MAX = 50;

/** Qui lit : ses droits dans Twenty, comme sur l'écran CRM (server/routes/monday.js, quiDe). */
export const quiLit = (user) => ({ email: user?.email || null, admin: user?.role === 'admin', mandataire: user?.role === 'mandataire' });

/**
 * Les fiches d'un tableau de Twenty CRM, filtrées. `input` : { tableau, statut, ville, texte, limite, suite }.
 * `ecran` : le module de l'écran CRM (tableauVu, page), injectable pour les tests.
 */
export async function listerFichesCrm(input = {}, user = null, { ecran = null } = {}) {
  const E = ecran || (await import('../crm/ecran.js'));
  const singulier = singulierDe(input.tableau);
  const noms = 'clients, prospects, agents, proprietes, fiches, partenaires, agences, kp_clients, kp_prospects, kp_partenaires, kp_proprietes';
  if (!singulier) return { ok: false, error: `Tableau « ${input.tableau} » inconnu. Tableaux : ${noms}.` };
  const qui = quiLit(user);
  let objet;
  try {
    objet = await E.tableauVu(qui, singulier);
  } catch (e) {
    if (e?.status === 404) return { ok: false, error: `Le tableau « ${input.tableau || singulier} » n'existe pas dans Twenty CRM ou ne t'est pas ouvert. Tableaux : ${noms}.` };
    return { ok: false, error: e?.message || String(e) };
  }
  const morceaux = [];
  const filtres = {};
  if (String(input.statut || '').trim()) {
    const r = resoudreStatut(objet.champs, input.statut);
    if (r.erreur) {
      const autre = singulierDe(input.statut);
      const indice = autre && TABLEAUX_CRM[norme(input.statut).replace(/ /g, '_')] && autre !== singulier ? ` « ${String(input.statut).trim()} » est aussi un tableau : rappelle avec tableau ${norme(input.statut).replace(/ /g, '_')}, sans statut.` : '';
      return { ok: false, error: `${r.erreur}${indice}`, tableau: objet.nom, statuts: r.statuts };
    }
    morceaux.push(r.filtre);
    filtres.statut = r.retenus;
  }
  if (String(input.ville || '').trim()) {
    const f = filtreVille(objet.champs, input.ville);
    if (!f) return { ok: false, error: `Le tableau ${objet.nom} n'a pas de colonne de ville ou de lieu.` };
    morceaux.push(f);
    filtres.ville = String(input.ville).trim();
  }
  if (String(input.texte || '').trim()) filtres.texte = String(input.texte).trim();
  const ok = morceaux.filter(Boolean);
  const brut = ok.length > 1 ? `and(${ok.join(',')})` : ok[0] || null;
  const limite = Math.max(1, Math.min(LIMITE_MAX, Math.round(Number(input.limite) || LIMITE)));
  const page = await E.page(qui, singulier, { q: String(input.texte || ''), brut, apres: input.suite || null, limite, favoris: false });
  return miseEnFormeListe({ objet, page, filtres });
}
