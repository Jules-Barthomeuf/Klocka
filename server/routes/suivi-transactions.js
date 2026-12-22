// Le Suivi des transactions (9 déc. 2026) : le kanban des Transactions 2026 et 2027 de Twenty, réservé à l'équipe.
// Voir server/suivi-transactions.js.

import { currentUser, ok, wrap } from '../contexte.js';

const S = () => import('../suivi-transactions.js');

export function monterSuiviTransactions(app) {
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  app.get('/api/suivi-transactions', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, await (await S()).suiviTransactions({ annee: req.query.annee || null, email: user.email }));
  }));
  // Les honoraires saisis à la main d'une personne : { nom, detail } (« 150 + 500 » ; vide : retour au calcul).
  app.patch('/api/suivi-transactions/honoraires', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, (await S()).saisirHonoraires({ nom: req.body?.nom, detail: req.body?.detail, par: user.email }));
  }));
  // Ce que Klocka retient d'un deal (server/suivi-deals.js), pas écrit dans Twenty : { valeurs: { raison_arret,
  // raison_note, financement, pieces_copro, echeances, replace, pret, apport, banque, personne } }.
  app.patch('/api/suivi-transactions/deal/:objet/:id', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    const { modifierSuiviDeal } = await import('../suivi-deals.js');
    ok(res, modifierSuiviDeal({ objet: req.params.objet, id: req.params.id, valeurs: req.body?.valeurs, par: user.email }));
  }));
  // Les promesses et les échanges d'un deal (20 déc. 2026, server/promesses-deals.js), pas écrits dans Twenty. Montées
  // avant les routes « /:objet/:id », qui prendraient sinon « promesses/:pid » pour une transaction.
  const P = () => import('../promesses-deals.js');
  app.get('/api/suivi-transactions/deal/:objet/:id/suite', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, (await P()).suiteDuDeal({ objet: req.params.objet, id: req.params.id, client: typeof req.query.client === 'string' ? req.query.client : null, agent: typeof req.query.agent === 'string' ? req.query.agent : null }));
  }));
  // Les mails du deal (22 déc. 2026, server/mails-du-deal.js) : `adresses` (séparées par des virgules) que la fiche connaît.
  app.get('/api/suivi-transactions/deal/:objet/:id/mails', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const txt = (v) => (typeof v === 'string' ? v : null);
    const { mailsDuDeal } = await import('../mails-du-deal.js');
    ok(res, await mailsDuDeal({ donnees: String(txt(req.query.adresses) || '').split(','), client: txt(req.query.client), agent: txt(req.query.agent) }));
  }));
  // Une promesse : { valeurs: { cote: 'nous' | 'eux', texte, qui, echeance } }.
  app.post('/api/suivi-transactions/deal/:objet/:id/promesses', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, (await P()).creerPromesse({ objet: req.params.objet, id: req.params.id, valeurs: req.body?.valeurs, par: user.email }));
  }));
  // Tenue, redatée, réécrite : { valeurs: { faite, texte, qui, echeance } }.
  app.patch('/api/suivi-transactions/promesses/:pid', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, (await P()).modifierPromesse({ pid: req.params.pid, valeurs: req.body?.valeurs, par: user.email }));
  }));
  // Posée par erreur : marquée annulée, rien n'est effacé.
  app.delete('/api/suivi-transactions/promesses/:pid', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, (await P()).retirerPromesse({ pid: req.params.pid, par: user.email }));
  }));
  // Un échange raconté en une phrase : { texte }.
  app.post('/api/suivi-transactions/deal/:objet/:id/echanges', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, (await P()).ajouterEchange({ objet: req.params.objet, id: req.params.id, texte: req.body?.texte, par: user.email }));
  }));
  // La fiche entière d'une transaction : elle, ses fiches liées et son dossier. `?lecture=1` (la fiche du deal, qui montre
  // seulement les coordonnées) : rien n'est écrit dans Twenty.
  app.get('/api/suivi-transactions/:objet/:id', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, await (await S()).ficheTransaction({ objet: req.params.objet, id: req.params.id, synchro: req.query.lecture !== '1' }));
  }));
  // Un champ d'une fiche liée (client, bien, agent) : { valeur }.
  app.patch('/api/suivi-transactions/liee/:fiche/:id/:cle', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, await (await S()).modifierLiee({ fiche: req.params.fiche, id: req.params.id, cle: req.params.cle, valeur: req.body?.valeur }));
  }));
  // Créer une transaction (« + » sous une colonne) : { annee, valeurs }.
  app.post('/api/suivi-transactions', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, await (await S()).creerTransaction({ annee: req.body?.annee, valeurs: req.body?.valeurs }));
  }));
  // Supprimer une transaction (18 déc. 2026, Jules) : corbeille de Twenty.
  app.delete('/api/suivi-transactions/:objet/:id', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, await (await S()).supprimerTransaction({ objet: req.params.objet, id: req.params.id }));
  }));
  // Changer d'étape ({ statut }, une carte glissée) ou modifier des champs ({ valeurs }, la fiche de la carte).
  app.patch('/api/suivi-transactions/:objet/:id', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const s = await S();
    const { objet, id } = req.params;
    ok(res, req.body?.valeurs ? await s.modifierTransaction({ objet, id, valeurs: req.body.valeurs }) : await s.changerEtape({ objet, id, statut: req.body?.statut }));
  }));
}
