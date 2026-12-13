// Les canevas de mail des relances, propres à chacun (13 déc. 2026, Jules : « customiser mes relances : on a les canevas
// de mail existants, qu'on peut modifier et enregistrer ; on peut en créer d'autres ; on peut renommer tous les canevas »).
//
// Au départ, les quatre modèles proposés de modele-relance.js (ceux de Garder le contact). Un canevas proposé qu'on
// modifie est enregistré à son nom (`cle` : celle du modèle d'origine) et prend sa place dans la liste ; un canevas créé
// s'ajoute à la fin. Supprimer un canevas modifié rend le modèle d'origine. Sans IA ; rien ne part d'ici : la page
// Relances (mode Mails) les propose au-dessus de chaque mail.

import { Records } from '../db.js';
import { MODELES_PROPOSES } from './modele-relance.js';

const ENTITE = 'CanevasRelance';
const bas = (e) => String(e || '').trim().toLowerCase();
const erreur = (message, status = 400) => Object.assign(new Error(message), { status });

/** Pure : la liste vue par une personne, les proposés d'abord (remplacés par sa version s'il y en a une), puis les siens. */
export function listeDesCanevas(siens = []) {
  const parCle = new Map(siens.filter((x) => x.cle).map((x) => [x.cle, x]));
  const forme = (x, propose = false) => ({ id: x.id || null, cle: x.cle || null, nom: x.nom, objet: x.objet, texte: x.texte, propose, modifie: !propose && !!x.cle });
  return [
    ...MODELES_PROPOSES.map((m) => (parCle.has(m.cle) ? forme(parCle.get(m.cle)) : forme({ cle: m.cle, nom: m.nom, objet: m.objet, texte: m.texte }, true))),
    ...siens.filter((x) => !x.cle || !MODELES_PROPOSES.some((m) => m.cle === x.cle))
      .sort((a, b) => String(a.cree_le || '').localeCompare(String(b.cree_le || '')))
      .map((x) => forme(x)),
  ];
}

const siensDe = (email) => Records.list(ENTITE).filter((x) => x.email === bas(email));

/** Les canevas d'une personne. */
export function canevasDe(email) {
  return listeDesCanevas(siensDe(email));
}

/** Enregistrer : un canevas à soi (`id`), un proposé modifié (`cle`), ou un nouveau. Rend la liste. */
export function enregistrerCanevas(user, { id = null, cle = null, nom, objet, texte } = {}) {
  const email = bas(user?.email);
  if (!email) throw erreur('Connexion requise.', 401);
  const champs = { nom: String(nom || '').trim().slice(0, 60), objet: String(objet || '').trim().slice(0, 200), texte: String(texte || '').trim().slice(0, 8000) };
  if (!champs.nom) throw erreur('Donnez un nom au canevas.');
  if (!champs.objet || !champs.texte) throw erreur("Il manque l'objet ou le texte.");
  const maintenant = new Date().toISOString();
  const siens = siensDe(email);
  const vu = id ? siens.find((x) => x.id === id) : cle ? siens.find((x) => x.cle === cle) : null;
  if (id && !vu) throw erreur('Canevas introuvable.', 404);
  if (vu) Records.update(ENTITE, vu.id, { ...champs, maj_le: maintenant });
  else {
    const origine = cle && MODELES_PROPOSES.some((m) => m.cle === cle) ? cle : null;
    Records.create(ENTITE, { email, cle: origine, ...champs, cree_le: maintenant, maj_le: maintenant });
  }
  return { ok: true, canevas: canevasDe(email) };
}

/** Supprimer un canevas à soi ; un proposé modifié redevient l'original. */
export function supprimerCanevas(user, id) {
  const email = bas(user?.email);
  const vu = siensDe(email).find((x) => x.id === id);
  if (!vu) throw erreur('Canevas introuvable.', 404);
  Records.delete(ENTITE, vu.id);
  return { ok: true, canevas: canevasDe(email) };
}
