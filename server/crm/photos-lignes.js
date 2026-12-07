// Les têtes des agents et des clients dans les tableaux du CRM (7 déc. 2026, Jules : « se servir des images des agents et
// des clients qu'on a déjà en base ; je ne veux pas que ça aille rechercher tout seul »). Tout se lit dans la base de
// Klocka : la photo posée sur la fiche, celle de l'agent du carnet, celle de la page équipe de son agence déjà gardée par la
// Prospection, celle du compte. Aucun appel dehors, aucune recherche, aucune écriture. Dans le doute, pas de photo.

import { Records } from '../db.js';
import { agentPour, contactsTwenty, nomTwenty } from './klocka.js';
import { cleNom } from '../prospection/photos-equipe.js';
import { toutesLesPhotos } from '../photos-fiches.js';

const bas = (t) => String(t || '').trim().toLowerCase();
const chiffres = (t) => String(t || '').replace(/\D/g, '').slice(-9);
// Une image du serveur, ou d'un site en https (une adresse en http serait bloquée par le navigateur).
const lisible = (u) => (/^(\/(?!\/)|https:\/\/)/.test(String(u || '')) ? u : null);

/**
 * Pure : la tête gardée pour ce nom. À une seule agence, la sienne ; à plusieurs (des homonymes, ou la même personne dans
 * deux agences), celle dont le nom répond à l'agence de la ligne, sinon rien, sauf si c'est partout la même image.
 * `tetes` : Map du nom (cleNom) vers [{ url, agence }].
 */
export function teteParNom(tetes, nom, agence = '') {
  const n = cleNom(nom);
  if (n.split(' ').length < 2) return null;
  const trouvees = tetes.get(n) || [];
  if (new Set(trouvees.map((t) => t.url)).size <= 1) return trouvees[0]?.url || null;
  const ag = cleNom(agence);
  if (ag.length < 3) return null;
  const siennes = new Set(trouvees.filter((t) => t.agence.length >= 3 && (t.agence.includes(ag) || ag.includes(t.agence))).map((t) => t.url));
  return siennes.size === 1 ? [...siennes][0] : null;
}

// Les 6 900 agences sont lourdes à relire : leurs têtes restent dix minutes en mémoire, les agents une minute.
const garde = new Map();
function garder(cle, ms, faire) {
  const g = garde.get(cle);
  if (g && Date.now() - g.le < ms) return g.v;
  const v = faire();
  garde.set(cle, { le: Date.now(), v });
  return v;
}

const tetesDesAgences = () => garder('tetes', 10 * 60_000, () => {
  const m = new Map();
  for (const a of Records.list('AgenceProspect')) {
    for (const [n, u] of Object.entries(a.photos_equipe?.par_nom || {})) {
      const url = lisible(u);
      if (url) m.set(n, [...(m.get(n) || []), { url, agence: cleNom(a.nom) }]);
    }
  }
  return m;
});

/** Les agents du carnet rangés par id Monday, mail, téléphone et nom : on ne compare une ligne qu'à ceux qui lui répondent. */
const agentsRanges = () => garder('agents', 60_000, () => {
  const m = new Map();
  const ranger = (cle, a) => { if (cle) m.set(cle, [...(m.get(cle) || []), a]); };
  for (const a of Records.list('AgentImmo')) {
    if (a.essai) continue;
    if (a.twenty_id) ranger(`t:${a.twenty_id}`, a);
    if (a.monday_ligne_id) ranger(`l:${a.monday_ligne_id}`, a);
    for (const x of a.emails || []) ranger(`m:${bas(x)}`, a);
    for (const x of a.telephones || []) if (chiffres(x).length === 9) ranger(`p:${chiffres(x)}`, a);
    ranger(`n:${cleNom([a.prenom, a.nom_famille].filter(Boolean).join(' ') || a.nom)}`, a);
  }
  return m;
});

function agentDe(f, nom) {
  const r = agentsRanges();
  const direct = r.get(`t:${f.id}`)?.[0];
  if (direct) return direct;
  const { mails, tels } = contactsTwenty(f);
  const cles = [f.mondayId && `l:${f.mondayId}`, ...mails.map((x) => `m:${x}`), ...tels.map((x) => `p:${x}`), `n:${cleNom(nom)}`, `n:${cleNom([f.prenom, nom].filter(Boolean).join(' '))}`].filter(Boolean);
  const candidats = [...new Set(cles.flatMap((c) => r.get(c) || []))];
  return candidats.length ? agentPour(f, candidats) : null;
}

const COMPTES = new Set(['prospects', 'clients', 'utilisateurs', 'mandataires']);

/** Les lignes d'une page, chacune avec `photo_klocka` quand on a déjà sa photo. `singulier` : le vrai nom du tableau. */
export function avecPhotos(singulier, fiches = []) {
  if (!COMPTES.has(singulier) && !['agentImmobilier', 'agence'].includes(singulier)) return fiches;
  const posees = toutesLesPhotos();
  const comptes = COMPTES.has(singulier) ? new Map(Records.list('User').filter((u) => u.picture).map((u) => [bas(u.email), u.picture])) : null;
  const demandes = singulier === 'clients' ? new Map(Records.list('DemandeClient').filter((d) => d.twenty_id).map((d) => [d.twenty_id, d.id])) : null;
  return fiches.map((f) => {
    const nom = nomTwenty(f) || '';
    let url = null;
    if (singulier === 'agentImmobilier') {
      const a = agentDe(f, nom);
      url = (a && (posees[`agent:${a.id}`] || a.photo)) || posees[`twenty:agentImmobilier:${f.id}`]
        || teteParNom(tetesDesAgences(), nom, f.entreprise || a?.agence)
        || (f.prenom ? teteParNom(tetesDesAgences(), `${f.prenom} ${nom}`, f.entreprise || a?.agence) : null);
    } else if (singulier === 'agence') {
      // Une agence n'a pas de tête ; un mandataire, si.
      if (f.genre !== 'MANDATAIRE') return f;
      const a = f.klockaId ? Records.get('AgenceProspect', f.klockaId) : null;
      url = (a?.carnet_id && (posees[`agent:${a.carnet_id}`] || Records.get('AgentImmo', a.carnet_id)?.photo)) || posees[`twenty:agence:${f.id}`]
        || a?.photos_equipe?.par_nom?.[cleNom(nom)] || teteParNom(tetesDesAgences(), nom, f.reseau);
    } else {
      const mail = bas(typeof f.email === 'string' ? f.email : f.eMail?.primaryEmail || f.email?.primaryEmail);
      url = posees[`twenty:${singulier}:${f.id}`] || (demandes?.get(f.id) && posees[`client:${demandes.get(f.id)}`]) || comptes.get(mail);
    }
    url = lisible(url);
    return url ? { ...f, photo_klocka: url } : f;
  });
}
