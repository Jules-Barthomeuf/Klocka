// Doublons du tableau Twenty « Agent immobilier » (10 déc. 2026, Jules : « un agent apparaît une seule fois » ;
// « nettoie un peu la base de données pour qu'il n'y ait plus de doublons »).
//
// Deux lignes sont la même personne quand elles partagent un mail, un téléphone ou le nom complet, ET que les noms
// concordent (ou que l'une n'est que la ligne de l'agence, sans prénom). Un même standard partagé par deux personnes
// différentes (ATC Immobilier : Ornella et Valérie) n'est pas un doublon. Les lignes « (test) » sont laissées.
//
// Fusion : on garde la ligne la plus ancienne (celle de Monday, le premier contact), on y complète les cases vides,
// on y réunit mails, téléphones, remarques et SPOC, on y rattache notes, tâches, fichiers, propriétés et membres SPOC ;
// les autres partent dans la corbeille de Twenty (restaurables), avec une note de fusion sur la ligne gardée.

const bas = (t) => String(t || '').trim().toLowerCase();
const norm = (t) => bas(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const vide = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);

export const mailsDe = (a) => [...new Set([a?.eMail?.primaryEmail, ...(a?.eMail?.additionalEmails || [])].map(bas).filter((m) => m.includes('@')))];
const chiffres = (t) => String(t || '').replace(/\D/g, '');
/** Les téléphones d'une ligne : { numero, pays, indicatif, cle (9 derniers chiffres) }. */
export function telsDe(a) {
  const t = a?.telephone || {};
  const liste = [
    { numero: t.primaryPhoneNumber, pays: t.primaryPhoneCountryCode, indicatif: t.primaryPhoneCallingCode },
    ...(t.additionalPhones || []).map((p) => ({ numero: p.number, pays: p.countryCode, indicatif: p.callingCode })),
  ];
  const vus = new Set();
  return liste.filter((p) => chiffres(p.numero).length >= 9).map((p) => ({ ...p, cle: chiffres(p.numero).slice(-9) })).filter((p) => !vus.has(p.cle) && vus.add(p.cle));
}

const CIVILITES = new Set(['m', 'mr', 'mme', 'mlle', 'monsieur', 'madame']);
const jetons = (a) => new Set(norm(`${a.prenom || ''} ${a.name || ''}`).split(' ').filter((t) => t.length >= 2 && !CIVILITES.has(t)));
/** La ligne n'est que celle de l'agence (pas de prénom, le nom est celui de l'entreprise). */
const ligneAgence = (a) => {
  if (a.prenom) return false;
  const n = norm(a.name);
  const e = norm(a.entreprise);
  return (!!e && (n === e || n.includes(e) || e.includes(n))) || /immobili|agence|cabinet/.test(n);
};
export function memePersonne(a, b) {
  if (ligneAgence(a) || ligneAgence(b)) return true;
  const x = jetons(a);
  const y = jetons(b);
  const communs = [...x].filter((t) => y.has(t));
  return communs.some((t) => t.length >= 3) && communs.length >= Math.min(2, x.size, y.size);
}
export const estEssai = (a) => /\(test\)|\(essai\)/i.test(`${a.name || ''} ${a.entreprise || ''}`) || bas(a?.eMail?.primaryEmail) === 'j@azur.fr';

/** Pure : les groupes de lignes qui sont la même personne (2 lignes ou plus), dans l'ordre d'ancienneté. */
export function groupesDoublons(agents) {
  const A = agents.filter((a) => a?.id && !a.deletedAt && !estEssai(a));
  const parent = new Map(A.map((a) => [a.id, a.id]));
  const racine = (x) => (parent.get(x) === x ? x : (parent.set(x, racine(parent.get(x))), parent.get(x)));
  const parId = new Map(A.map((a) => [a.id, a]));
  const vus = new Map();
  for (const a of A) {
    const cles = [...mailsDe(a).map((m) => `m:${m}`), ...telsDe(a).map((t) => `t:${t.cle}`)];
    const j = jetons(a);
    if (j.size >= 2) cles.push(`n:${[...j].sort().join(' ')}`);
    for (const k of cles) {
      for (const bId of vus.get(k) || []) if (memePersonne(a, parId.get(bId))) parent.set(racine(a.id), racine(bId));
      vus.set(k, [...(vus.get(k) || []), a.id]);
    }
  }
  const groupes = new Map();
  for (const a of A) { const r = racine(a.id); groupes.set(r, [...(groupes.get(r) || []), a]); }
  return [...groupes.values()].filter((g) => g.length > 1).map(trierParAnciennete);
}

const remplies = (a) => Object.values(a).filter((v) => !vide(v)).length;
const debut = (a) => String(a.mondayCreeLe || a.createdAt || '');
// La ligne d'une personne passe avant celle de l'agence, puis la plus ancienne, puis la plus remplie.
const trierParAnciennete = (g) => [...g].sort((a, b) => Number(ligneAgence(a)) - Number(ligneAgence(b)) || debut(a).localeCompare(debut(b)) || remplies(b) - remplies(a));

// Le SPOC posé à toute l'équipe d'un coup (la Mémoire : « JulesB, Nora…, Coralie…, Maxime… ») ne dit pas qui suit l'agent.
const A_TOUS = 4;
const noms = (t) => String(t || '').split(',').map((x) => x.trim()).filter(Boolean);
export function spocReuni(lignes) {
  const listes = lignes.map((a) => noms(a.spoc)).filter((l) => l.length);
  const vraies = listes.filter((l) => l.length < A_TOUS);
  return [...new Set((vraies.length ? vraies : listes).flat())].join(', ');
}

const SIMPLES = ['prenom', 'ville', 'entreprise', 'dernierContact', 'listeDeDiffusion', 'proprietes', 'linkToRepertoire', 'linkToProprietes', 'linkToEntreprise',
  'linkToProprietes19', 'linkToProprietes20', 'date', 'prochaineRelance', 'groupe', 'villesFiches', 'loyersFiches', 'prixFiches', 'tauxRetenu', 'linkToEntrepriseFicheId', 'mondayId', 'mondayGroupe', 'mondayCreeLe'];

/** Pure : la ligne gardée, les lignes retirées et ce qu'il faut écrire sur la gardée. */
export function planFusion(groupe) {
  const [garde, ...autres] = trierParAnciennete(groupe);
  const tous = [garde, ...autres];
  const valeurs = {};
  for (const k of SIMPLES) if (vide(garde[k])) { const v = autres.map((a) => a[k]).find((x) => !vide(x)); if (!vide(v)) valeurs[k] = v; }
  // Le statut : « Ne plus appeler » l'emporte toujours ; sinon celui de la gardée, sinon le plus récent.
  const recents = [...tous].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const statut = tous.some((a) => a.statut === 'NE_PLUS_APPELER') ? 'NE_PLUS_APPELER' : garde.statut || recents.map((a) => a.statut).find(Boolean) || null;
  if (statut && statut !== garde.statut) valeurs.statut = statut;
  const priorite = garde.priorite || recents.map((a) => a.priorite).find(Boolean);
  if (priorite && priorite !== garde.priorite) valeurs.priorite = priorite;
  const mails = [...new Set(tous.flatMap(mailsDe))];
  if (mails.length > mailsDe(garde).length) {
    const premier = bas(garde.eMail?.primaryEmail) || mails[0];
    valeurs.eMail = { primaryEmail: premier, additionalEmails: mails.filter((m) => m !== premier) };
  }
  const tels = [];
  for (const t of tous.flatMap(telsDe)) if (!tels.some((x) => x.cle === t.cle)) tels.push(t);
  if (tels.length > telsDe(garde).length) {
    const [p, ...reste] = tels;
    valeurs.telephone = {
      primaryPhoneNumber: p.numero, primaryPhoneCountryCode: p.pays || 'FR', primaryPhoneCallingCode: p.indicatif || '+33',
      additionalPhones: reste.map((t) => ({ number: t.numero, countryCode: t.pays || 'FR', callingCode: t.indicatif || '+33' })),
    };
  }
  const remarques = [...new Set(tous.map((a) => String(a.remarques || '').trim()).filter(Boolean))];
  if (remarques.length > 1 || (remarques.length && !String(garde.remarques || '').trim())) valeurs.remarques = remarques.join('\n\n');
  const spoc = spocReuni(tous);
  if (spoc !== String(garde.spoc || '')) valeurs.spoc = spoc;
  const fiches = Math.max(...tous.map((a) => Number(a.fichesRecues) || 0));
  if (fiches > (Number(garde.fichesRecues) || 0)) valeurs.fichesRecues = fiches;
  const envoi = tous.map((a) => a.dernierEnvoi).filter(Boolean).sort().pop();
  if (envoi && envoi !== garde.dernierEnvoi) valeurs.dernierEnvoi = envoi;
  const entre = tous.map((a) => a.entreLe).filter(Boolean).sort()[0];
  if (entre && entre !== garde.entreLe) valeurs.entreLe = entre;
  if (!garde.dansMesAgents && autres.some((a) => a.dansMesAgents)) valeurs.dansMesAgents = true;
  return { garde, autres, valeurs };
}

const AGENTS = 'agentImmobilierListe';
const JONCTION = 'agentImmobilierSpocMembreListe';
const CIBLE = 'targetAgentImmobilierId';
const libelle = (a) => [a.prenom && !String(a.name || '').includes(a.prenom) ? a.prenom : '', a.name].filter(Boolean).join(' ') || '(sans nom)';

/** Les membres SPOC à garder sur la ligne gardée (ids de membres), même règle que le texte. */
export function membresReunis(parLigne) {
  const listes = parLigne.filter((l) => l.length);
  const vraies = listes.filter((l) => l.length < A_TOUS);
  return [...new Set((vraies.length ? vraies : listes).flat())];
}

/** Lit Twenty et fusionne. `ecrire: false` rend le plan sans rien toucher. */
export async function fusionnerDoublons({ ecrire = false, T = null } = {}) {
  const tw = T || (await import('../twenty.js'));
  if (!tw.twentyConfigure()) return { ignore: true, raison: 'Twenty non configuré' };
  const agents = await tw.lister(AGENTS);
  const groupes = groupesDoublons(agents);
  const jour = new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
  const rapport = [];
  for (const g of groupes) {
    const { garde, autres, valeurs } = planFusion(g);
    const ligne = { garde: { id: garde.id, nom: libelle(garde), entreprise: garde.entreprise || '' }, retirees: autres.map((a) => ({ id: a.id, nom: libelle(a), mondayId: a.mondayId || null, avant: a })), valeurs, avant: garde, deplaces: 0 };
    rapport.push(ligne);
    if (!ecrire) continue;
    try {
      // Membres SPOC : la jonction suit la même règle que le texte.
      const jonctions = [];
      for (const a of g) jonctions.push(...(await tw.lister(JONCTION, { filtre: tw.filtre({ ficheId: a.id }) })));
      const parLigne = g.map((a) => jonctions.filter((j) => j.ficheId === a.id && j.membreId).map((j) => j.membreId));
      const garder = new Set(membresReunis(parLigne));
      const surGarde = new Set();
      for (const j of jonctions.filter((x) => x.ficheId === garde.id)) {
        if (garder.has(j.membreId) && !surGarde.has(j.membreId)) surGarde.add(j.membreId);
        else { await tw.supprimer(JONCTION, j.id); ligne.deplaces += 1; }
      }
      for (const j of jonctions.filter((x) => x.ficheId !== garde.id)) {
        if (garder.has(j.membreId) && !surGarde.has(j.membreId)) { await tw.modifier(JONCTION, j.id, { ficheId: garde.id }); surGarde.add(j.membreId); ligne.deplaces += 1; }
      }
      // Notes, tâches, fichiers et propriétés suivent.
      for (const a of autres) {
        for (const lien of ['noteTargets', 'taskTargets', 'attachments']) {
          for (const l of await tw.lister(lien, { filtre: tw.filtre({ [CIBLE]: a.id }), champs: 'id' })) { await tw.modifier(lien, l.id, { [CIBLE]: garde.id }); ligne.deplaces += 1; }
        }
        for (const p of await tw.lister('proprietesListe', { filtre: tw.filtre({ agentId: a.id }), champs: 'id' })) { await tw.modifier('proprietesListe', p.id, { agentId: garde.id }); ligne.deplaces += 1; }
      }
      if (Object.keys(valeurs).length) await tw.modifier(AGENTS, garde.id, valeurs);
      for (const a of autres) await tw.supprimer(AGENTS, a.id);
      const texte = [`Fusion des doublons le ${jour} : ${autres.length} ligne(s) réunie(s) ici, puis mise(s) à la corbeille (restaurables).`, '',
        ...autres.map((a) => `- ${libelle(a)}${a.entreprise ? ` (${a.entreprise})` : ''} · ${[...mailsDe(a), ...telsDe(a).map((t) => t.numero)].join(', ') || 'sans coordonnées'}${a.mondayId ? ` · ancien Monday ${a.mondayId}` : ''}`)].join('\n');
      await tw.noter(CIBLE, garde.id, 'Doublons réunis', texte);
      ligne.fait = true;
    } catch (e) {
      ligne.erreur = String(e?.message || e).slice(0, 300);
    }
  }
  return { agents: agents.length, groupes: groupes.length, retirees: groupes.reduce((s, g) => s + g.length - 1, 0), rapport };
}
