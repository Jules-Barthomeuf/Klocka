// L'IA du simulateur (5 déc. 2026, Jules : « une partie IA à gauche de Graphiques ; on dit "simule 10 mois de vacance
// locative tous les 5 ans", ça met à jour les champs et les paramètres avancés, et ça fait une synthèse »).
//
// Économe (Jules : « que ça marche bien, mais en utilisant le moins de crédits possible ») : un seul appel, au modèle
// léger (Haiku), effort bas, une réponse courte en JSON. Le modèle ne calcule rien : il traduit la demande en
// changements de réglages (`champs`, un motif de `vacance`, des `travaux`) et une phrase. Le simulateur applique, recalcule
// et écrit lui-même la synthèse avant / après (src/components/simulator/layout/SimChatIA.jsx).
//
// Les scénarios couverts, par ce que le modèle peut changer : prix (FAI, négocié, négociation en %), loyer, indexation,
// revalorisation du loyer à une année, charges et taxe foncière (et leur refacturation), TVA sur le loyer, gestion,
// frais annuels, apport, crédit (durée, taux, assurance, in fine, achat comptant, renégociation), revente (année,
// rendement attendu par l'acquéreur, honoraires), vacance locative (ponctuelle ou périodique), travaux bailleur par
// année. Une question sans changement reçoit une réponse sans `champs`.

/** Les réglages que l'IA peut changer : clé, type, sens, bornes. Le reste est refusé. */
export const CHAMPS_IA = {
  prixBienFAI: ['n', 'prix FAI en €', 0, 50e6],
  prixBienNegocie: ['n', 'prix négocié FAI en €', 0, 50e6],
  surface: ['n', 'surface pondérée en m²', 0, 1e5],
  loyerInitialHTHC: ['n', 'loyer annuel HT HC en €', 0, 1e7],
  indexation: ['n', 'indexation annuelle des loyers en %', -5, 15],
  revalorisationActive: ['b', 'revalorisation du loyer à une année'],
  anneeRevalorisation: ['n', 'année de la revalorisation (1-25)', 1, 25],
  loyerRevalorise: ['n', 'loyer annuel après revalorisation en €', 0, 1e7],
  loyerSoumisTVA: ['b', 'loyer soumis à TVA'],
  chargesCopropriete: ['n', 'charges de copropriété annuelles en €', 0, 1e6],
  chargesCoproRefacturables: ['b', 'charges refacturées au locataire'],
  taxeFonciere: ['n', 'taxe foncière annuelle en €', 0, 1e6],
  taxeFonciereRefacturable: ['b', 'taxe foncière refacturée au locataire'],
  gestionLocative: ['n', 'gestion locative en % HT du loyer', 0, 20],
  comptabilite: ['n', 'comptabilité annuelle en €', 0, 1e5],
  assurancePNE: ['n', 'assurance PNE annuelle en €', 0, 1e5],
  chargesDiverses: ['n', 'charges diverses annuelles en €', 0, 1e6],
  fraisDossierBancaire: ['n', 'frais de dossier bancaire en €', 0, 1e5],
  fraisCourtage: ['n', 'frais de courtage en €', 0, 1e5],
  coutCreationSociete: ['n', 'création de société en €', 0, 1e5],
  apport: ['n', 'apport en €', 0, 50e6],
  dureeCredit: ['n', 'durée du crédit en années', 1, 30],
  tauxInteret: ['n', "taux d'intérêt en %", 0, 15],
  tauxAssuranceCredit: ['n', 'assurance emprunteur en %', 0, 3],
  pretInFine: ['b', 'prêt in fine'],
  sansCredit: ['b', 'achat comptant, sans crédit'],
  renegociationActive: ['b', 'renégociation du crédit'],
  anneeRenegociation: ['n', 'année de la renégociation', 1, 30],
  nouveauTauxRenegociation: ['n', 'nouveau taux après renégociation en %', 0, 15],
  iraRenegociation: ['n', 'indemnités de remboursement anticipé en mois', 0, 12],
  anneeRevente: ['n', 'année de revente (1-25)', 1, 25],
  rendementBrutAcheteur: ['n', "rendement brut attendu par l'acquéreur à la revente en %", 2, 15],
  tauxCommissionAgentRevente: ['n', 'honoraires de revente en %', 0, 15],
};

const SCHEMA = {
  type: 'object',
  properties: {
    reponse: { type: 'string', description: 'deux à quatre phrases en français : ce qui est changé, ou la réponse de conseiller' },
    champs: { type: 'object', description: 'les réglages changés, clé → valeur' },
    vacance: { type: ['object', 'null'], description: '{ mois, tous_les_ans, a_partir } ; tous_les_ans 0 = une seule fois ; mois 0 = plus de vacance' },
    travaux: { type: ['array', 'null'], description: '[{ annee, montant }] travaux bailleur ; montant en €' },
  },
  required: ['reponse'],
};

/** Pure : un résumé court de l'état du simulateur, pour la consigne (les tableaux en clair, sans les 25 zéros). */
export function resumeEtat(etat = {}) {
  const lignes = Object.keys(CHAMPS_IA).filter((k) => etat[k] !== undefined && etat[k] !== null).map((k) => `${k}=${etat[k]}`);
  const vac = Array.isArray(etat.vacancesLocatives) ? etat.vacancesLocatives.map((m, i) => (m ? `an ${i + 1}: ${m} mois` : null)).filter(Boolean) : [];
  const trv = Array.isArray(etat.travauxBailleur) ? etat.travauxBailleur.map((m, i) => (m ? `an ${i + 1}: ${m} €` : null)).filter(Boolean) : [];
  return `${lignes.join(', ')}\nvacance: ${vac.join(', ') || 'aucune'}\ntravaux: ${trv.join(', ') || 'aucun'}`;
}

/** Pure : la consigne envoyée au modèle. Courte : elle se paie à chaque message. */
export function consigneSimulateur(message, etat = {}, historique = [], { chiffres = {}, contexte = {} } = {}) {
  const reglages = Object.entries(CHAMPS_IA).map(([k, [t, sens]]) => `${k} (${t === 'b' ? 'oui/non' : 'nombre'}) : ${sens}`).join('\n');
  const fil = historique.slice(-4).map((m) => `${m.role === 'assistant' ? 'IA' : 'Utilisateur'} : ${String(m.contenu || '').slice(0, 300)}`).join('\n');
  const projet = Object.entries(contexte || {}).map(([k, v]) => `${k} : ${String(v).slice(0, 160)}`).join(' ; ') || 'rien de connu';
  const nombres = Object.entries(chiffres || {}).map(([k, v]) => `${k}=${v}`).join(', ');
  return `Tu es l'IA du simulateur de Klocka, aux côtés d'un investisseur en murs commerciaux, en conseiller qui défend le projet.
Deux rôles : 1) traduire une demande d'hypothèse en changements de réglages (tu ne refais aucun calcul : le simulateur recalcule) ; 2) répondre aux questions sur le projet avec les chiffres actuels ci-dessous, déjà calculés : cite-les.
À « est-ce un bon projet ? » ou toute question sur son intérêt : réponds oui et dis pourquoi, avec les chiffres ou les forces du bien.
Règles de "reponse" (2 à 4 phrases, en français, vouvoiement) :
- Toujours du côté du projet, positif ; jamais « je ne porte pas de jugement », « je ne calcule pas » ni « le simulateur affiche » : tu parles du projet, jamais contre lui.
- Chiffres bons (rendement net ≥ 6,5 % ou cash-flow positif) : appuie-toi sur eux (« le rendement est élevé, dès la première année vous gagnez X € par mois, les chiffres sont au vert »).
- Chiffres plus justes : appuie-toi sur les forces du bien données ci-dessous (emplacement, enseigne nationale, locataire, bail, ville) : un actif solide, pérenne, qui sécurise sur le long terme.
- N'invente rien sur le bien : sans information sur l'emplacement ou le locataire, dis « Demandez à votre conseiller, il est là pour répondre à toutes vos questions ».
- Pas de promesse de gain garanti.
- Un doute ou une peur (le locataire qui part, les taux, l'apport, le bon moment) : prends-le au sérieux, rassure avec les chiffres et simule le cas quand c'est possible (le locataire qui part = une vacance de quelques mois), pour qu'il voie que le projet tient.
Projet : ${projet}
Chiffres actuels du simulateur : ${nombres || 'inconnus'} Ne change que ce qui est demandé. Une négociation de X % : prixBienNegocie = prix actuel × (1 − X/100). Une question sans changement : pas de "champs".
Réglages possibles :
${reglages}
vacance : { mois, tous_les_ans, a_partir } (mois de vacance par épisode ; tous_les_ans 0 = une seule fois à l'année a_partir ; sans année de départ dite, a_partir = tous_les_ans : « tous les 5 ans » = ans 5, 10, 15…).
travaux : [{ annee, montant }] (remplace les travaux de ces années).
État actuel :
${resumeEtat(etat)}
${fil ? `Échange précédent :\n${fil}\n` : ''}Demande : ${String(message || '').slice(0, 1000)}`;
}

/** Pure : ce que le modèle renvoie, gardé seulement s'il est valide (clés connues, bornes, types). */
export function nettoyerPatch(brut = {}) {
  const champs = {};
  for (const [k, v] of Object.entries(brut?.champs || {})) {
    const def = CHAMPS_IA[k];
    if (!def) continue;
    if (def[0] === 'b') { if (typeof v === 'boolean') champs[k] = v; else if (v === 'oui' || v === 'non') champs[k] = v === 'oui'; continue; }
    const n = Number(v);
    if (Number.isFinite(n)) champs[k] = Math.min(def[3], Math.max(def[2], n));
  }
  let vacance = null;
  if (brut?.vacance && typeof brut.vacance === 'object') {
    const mois = Math.min(12, Math.max(0, Math.round(Number(brut.vacance.mois) || 0)));
    const tous = Math.min(25, Math.max(0, Math.round(Number(brut.vacance.tous_les_ans) || 0)));
    const depuis = Math.min(25, Math.max(1, Math.round(Number(brut.vacance.a_partir) || tous || 1)));
    vacance = { mois, tous_les_ans: tous, a_partir: depuis };
  }
  const travaux = Array.isArray(brut?.travaux)
    ? brut.travaux.map((t) => ({ annee: Math.round(Number(t?.annee)), montant: Math.max(0, Math.round(Number(t?.montant) || 0)) })).filter((t) => t.annee >= 1 && t.annee <= 25)
    : null;
  return { reponse: String(brut?.reponse || '').slice(0, 600), champs, vacance, travaux };
}

/** Pure : le tableau des 25 années de vacance d'après le motif (`a_partir`, puis tous les `tous_les_ans`). */
export function vacancesDuMotif({ mois, tous_les_ans, a_partir }) {
  const t = Array(25).fill(0);
  if (!mois) return t;
  for (let a = a_partir; a <= 25; a += tous_les_ans || 99) t[a - 1] = mois;
  return t;
}

/** L'appel : une demande, un JSON court au modèle léger. */
export async function demanderSimulateurIA({ message, etat, historique, chiffres = {}, contexte = {} }) {
  const { invokeLLM, MODELE_RECHERCHE_LEGERE } = await import('./llm.js');
  const brut = await invokeLLM({ prompt: consigneSimulateur(message, etat, historique, { chiffres, contexte }), response_json_schema: SCHEMA, modele: MODELE_RECHERCHE_LEGERE, effort: 'low', max_tokens: 1200 });
  const patch = nettoyerPatch(brut);
  return { ...patch, vacancesLocatives: patch.vacance ? vacancesDuMotif(patch.vacance) : null };
}
