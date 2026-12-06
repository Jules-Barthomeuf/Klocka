// Prospection Agent Immo et Mes agents (2 déc. 2026, Jules : « un truc Prospection Agent immo, c'est tous ceux qu'on
// appelle, et ceux qui nous envoient des fiches passent dans mes agents »). Les deux pages du CRM lisent le même
// tableau Twenty « Agent immobilier » : sans fiche reçue, l'agent est en Prospection ; dès sa première fiche, il est
// dans Mes agents (server/crm/ecran.js, SANS_FICHE et A_ENVOYE). Rien ne se déplace : le mode appel, les relances,
// la Mémoire et l'assistant écrivent toujours au même endroit, et le passage se fait de lui-même.
//
// Ce qui fait foi : la case « Fiches reçues » (fichesRecues). Ce module la tient à jour depuis tout ce qui dit qu'un
// agent a envoyé une fiche, et ne la baisse jamais :
//   - les Propriétés liées à l'agent (relation agent) ;
//   - les Propriétés Klocka (les Fiches) dont la case « Agent immobilier » porte son nom ;
//   - les fiches reçues par Klocka (server/deal/fiches-stats.js) à l'un de ses mails, ou à son nom quand la ligne n'a pas
//     ce mail (5 déc. 2026, Jules : « il faut que sourcing identifie l'agent ; souvent on transfère juste ») : l'agent
//     appelé sans mail connu passe dans Mes agents à la première fiche transférée, lue à son nom d'origine ;
//   - les anciens liens « Propriétés » de Monday (texte) : au moins une.

const AGENTS = 'agentImmobilierListe';
const PROPRIETES = 'proprietesListe';
const PROPRIETES_KLOCKA = 'proprietesKlockaListe';
const ANCIENS_LIENS = ['proprietes', 'linkToProprietes', 'linkToProprietes19', 'linkToProprietes20'];

const bas = (t) => String(t || '').trim().toLowerCase();
const norm = (t) => bas(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Un nom trop court ou trop vague (« Agence », « Accueil ») ne rattache rien.
const VAGUES = new Set(['agence', 'accueil', 'contact', 'agent', 'immobilier', 'agence immobiliere']);
const nomSur = (t) => { const n = norm(t); return n.length >= 5 && !VAGUES.has(n) ? n : null; };
const mailsDe = (a) => [a?.eMail?.primaryEmail, ...(a?.eMail?.additionalEmails || [])].map(bas).filter(Boolean);

/**
 * Pure : le nombre de fiches que chaque agent a au moins envoyées, par id Twenty.
 * `agents` : lignes d'Agent immobilier ; `proprietes` : { agentId } ; `proprietesKlocka` : { agentImmobilier } ;
 * `fiches` : fiches reçues par Klocka ({ agent_email }).
 */
export function fichesParAgent({ agents = [], proprietes = [], proprietesKlocka = [], fiches = [] } = {}) {
  const compter = (liste, cle) => { const m = new Map(); for (const x of liste) { const k = cle(x); if (k) m.set(k, (m.get(k) || 0) + 1); } return m; };
  const liees = compter(proprietes, (p) => p.agentId || null);
  const parNom = compter(proprietesKlocka, (p) => nomSur(p.agentImmobilier));
  const parMail = compter(fiches, (f) => bas(f.agent_email) || null);
  const parNomRecu = compter(fiches, (f) => nomSur(f.agent));
  const out = new Map();
  for (const a of agents) {
    const nom = nomSur(a.name);
    const n = Math.max(
      Number(a.fichesRecues) || 0,
      liees.get(a.id) || 0,
      nom ? parNom.get(nom) || 0 : 0,
      nom ? parNomRecu.get(nom) || 0 : 0,
      mailsDe(a).reduce((s, m) => s + (parMail.get(m) || 0), 0),
      ANCIENS_LIENS.some((k) => String(a[k] || '').trim()) ? 1 : 0,
    );
    out.set(a.id, n);
  }
  return out;
}

/** Pure : les cases à écrire (seulement quand le compte monte). */
export function aEcrire(agents, comptes) {
  return agents
    .map((a) => ({ id: a.id, nom: a.name || '(sans nom)', avant: Number(a.fichesRecues) || 0, apres: comptes.get(a.id) || 0 }))
    .filter((x) => x.apres > x.avant);
}

/**
 * Lit Twenty, compte, et écrit « Fiches reçues » où il monte. `ecrire: false` rend le plan sans rien toucher.
 * `fiches` : les fiches reçues par Klocka (server/prospection/index.js, fiches()), lues ici si absentes.
 */
export async function marquerAgents({ ecrire = true, fiches = null, T = null } = {}) {
  const tw = T || (await import('../twenty.js'));
  if (!tw.twentyConfigure()) return { ignore: true, raison: 'Twenty non configuré' };
  const [agents, proprietes, proprietesKlocka] = await Promise.all([
    tw.lister(AGENTS),
    tw.lister(PROPRIETES, { champs: 'id,agentId' }).catch(() => tw.lister(PROPRIETES)),
    tw.lister(PROPRIETES_KLOCKA, { champs: 'id,agentImmobilier' }),
  ]);
  let recues = fiches;
  if (!recues) { try { recues = await (await import('../prospection/index.js')).fiches(); } catch { recues = []; } }
  const comptes = fichesParAgent({ agents, proprietes, proprietesKlocka, fiches: recues });
  const plan = aEcrire(agents, comptes);
  let ecrites = 0;
  const erreurs = [];
  if (ecrire) {
    for (const x of plan) {
      try { await tw.modifier(AGENTS, x.id, { fichesRecues: x.apres }); ecrites += 1; } catch (e) { erreurs.push({ ...x, erreur: String(e?.message || e).slice(0, 200) }); }
    }
  }
  const avecFiche = [...comptes.values()].filter((n) => n > 0).length;
  return { agents: agents.length, mesAgents: avecFiche, prospection: agents.length - avecFiche, plan, ecrites, erreurs };
}

// Dans le tour de la Prospection (Render, toutes les 5 min) : une fois par demi-heure suffit.
let dernier = 0;
export async function marquerDeTempsEnTemps({ maintenant = Date.now(), fiches = null } = {}) {
  // Les tests n'écrivent jamais dans le vrai Twenty.
  if (process.env.NODE_TEST_CONTEXT || maintenant - dernier < 30 * 60_000) return null;
  dernier = maintenant;
  const r = await marquerAgents({ fiches });
  if (r?.ecrites) console.log(`[crm] fiches reçues : ${r.ecrites} agent(s) passent dans Mes agents`);
  return r;
}
