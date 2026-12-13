// Le questionnaire de l'appel de stratégie (12 déc. 2026, Jules : « ce qu'on enregistre et ce qui est intéressant, c'est
// une fois que le client est signé et qu'on définit sa stratégie ; là, on parle vraiment de ses doutes, de ses craintes,
// des projets qu'il veut, qu'il ne veut pas ; remplace le mode découverte »). Il remplace le questionnaire de découverte
// du 28 nov. (Paul et Jules), dont il garde les codes : les fiches déjà remplies se lisent toujours. Il sert deux fois :
// guide d'entretien pour Paul pendant la visio (le panneau de l'extension), puis grille de lecture pour l'IA qui suit la
// transcription. Nouveaux : les doutes et craintes (K), les projets voulus et refusés (J). Retirés : comment il a connu
// Klocka (P4), les autres intermédiaires (E5), le motif de refus (D4, devenu J2).
//
// - `titre` : le libellé court du panneau ; `question` : ce que Paul demande ; `relance` : pour creuser une réponse vague.
// - `indispensable` (★) : nécessaire au matching ; une ★ sans réponse à la fin part « à compléter », jamais devinée.
// - `apres` : le bloc « Ce que Paul a ressenti », dicté juste après le call, pas suivi pendant.

export const VERSION = 'strategie-2026-12-12';

export const SECTIONS = [
  {
    cle: 'investisseur', titre: 'Où il en est',
    questions: [
      { code: 'P1', titre: 'Activité et situation', question: 'Votre situation a-t-elle changé depuis notre premier échange : activité, famille, revenus ?' },
      { code: 'P2', titre: "Structure d'achat", question: 'Vous achetez en nom propre, via une SCI, une holding ? Est-ce décidé ?', relance: 'IS ou IR ? Structure déjà créée ? Votre comptable est-il d\'accord ?', indispensable: true },
      { code: 'P3', titre: 'Patrimoine immobilier', question: 'Que détenez-vous déjà en immobilier : résidentiel, commercial, SCPI ?' },
      { code: 'P5', titre: 'Lieu de vie', question: 'Est-ce important pour vous que le bien soit proche de chez vous ?' },
    ],
  },
  {
    cle: 'craintes', titre: 'Ses doutes et ses craintes',
    questions: [
      { code: 'K1', titre: "Ce qui l'inquiète", question: "Qu'est-ce qui vous inquiète le plus dans ce projet ?", relance: 'Le locataire qui part, la vacance, payer trop cher, le crédit, les travaux, la revente ?', indispensable: true },
      { code: 'K2', titre: 'Mauvaise expérience', question: "Avez-vous déjà eu une mauvaise expérience en immobilier, ou entendu une histoire qui vous a refroidi ?" },
      { code: 'K3', titre: 'Ce qui le rassurerait', question: "Qu'est-ce qui vous rassurerait avant de faire une offre ?", relance: 'Visiter, voir les comptes du locataire, un avis de votre banque, de votre comptable ?', indispensable: true },
      { code: 'K4', titre: 'Doutes sur la méthode', question: 'Avez-vous des doutes sur notre façon de travailler, le calendrier ou les honoraires ?' },
    ],
  },
  {
    cle: 'projet', titre: "L'objectif",
    questions: [
      { code: 'O1', titre: 'Déclencheur', question: 'Pourquoi les murs de commerce, et pourquoi maintenant ?', relance: 'Un déclencheur : vente, héritage, départ à la retraite, déception sur un autre placement ?' },
      { code: 'O2', titre: 'Priorités', question: 'Si vous deviez classer : revenu immédiat, sécurité du locataire, plus-value, transmission, fiscalité ?', indispensable: true },
      { code: 'O3', titre: 'Durée de détention', question: 'Combien de temps comptez-vous garder le bien ?' },
      { code: 'O4', titre: 'Un bien ou plusieurs', question: 'Un seul bien, ou plusieurs sur les trois prochaines années ?' },
      { code: 'O5', titre: 'Réussite à cinq ans', question: "Dans cinq ans, qu'est-ce qui vous ferait dire que c'était un bon investissement ?" },
    ],
  },
  {
    cle: 'projets', titre: "Les projets qu'il veut, et ceux qu'il ne veut pas",
    questions: [
      { code: 'J1', titre: 'Le projet idéal', question: 'Décrivez-moi le bien que vous seriez content d\'acheter demain.', relance: 'La ville, la rue, le commerce, le locataire, le prix, le rendement', indispensable: true },
      { code: 'J2', titre: "Ce qu'il refuse", question: 'Quel projet refuseriez-vous, même à un bon prix ?', relance: 'Une activité, une ville, un état du local, un type de bail ?', indispensable: true },
      { code: 'J3', titre: 'Projets déjà vus', question: "Parmi les biens que vous avez vus (chez nous ou ailleurs), qu'est-ce qui vous a plu ou déplu ?" },
      { code: 'J4', titre: 'Compromis acceptables', question: 'Sur quoi seriez-vous prêt à faire un compromis : la ville, le rendement, le locataire, des travaux ?' },
    ],
  },
  {
    cle: 'financement', titre: 'Financement',
    questions: [
      { code: 'F1', titre: 'Budget frais compris', question: 'Quel budget global, frais compris ?', relance: 'Fourchette basse et haute', indispensable: true },
      { code: 'F2', titre: 'Apport', question: 'Quel apport, et en combien de temps pouvez-vous le mobiliser ?', indispensable: true },
      { code: 'F3', titre: 'Mode de financement', question: 'Où en est le financement : comptant, crédit accordé, banque ou courtier consulté ?', relance: 'Un accord de principe ? Un justificatif à nous envoyer ?', indispensable: true },
      { code: 'F4', titre: 'Loyer et mensualité', question: "Faut-il que le loyer couvre la mensualité, ou acceptez-vous un effort d'épargne ?" },
      { code: 'F5', titre: 'Condition préalable', question: "L'achat dépend-il d'un événement : vente d'un bien, déblocage de fonds ?" },
    ],
  },
  {
    cle: 'bien', titre: 'Les critères arrêtés',
    questions: [
      { code: 'C1', titre: 'Zones', question: 'Quelles zones : villes, régions, et celles que vous excluez ?', indispensable: true },
      { code: 'C2', titre: 'Rendement minimum', question: 'En dessous de quel rendement brut vous ne regardez pas ?', indispensable: true },
      { code: 'C3', titre: 'Activités', question: 'Quelles activités vous intéressent, lesquelles vous refusez ?', relance: 'Alimentaire, santé, restauration, services…', indispensable: true },
      { code: 'C4', titre: 'Type de locataire', question: 'Quel locataire préférez-vous : enseigne nationale, franchisé, indépendant ?' },
      { code: 'C5', titre: 'Emplacement', question: 'Quel emplacement : centre-ville n°1, quartier, zone commerciale ? Une taille de ville minimum ?' },
      { code: 'C6', titre: 'Bail restant', question: 'Durée de bail restante minimum ? Bail ferme exigé ?' },
      { code: 'C7', titre: 'Travaux ou local vacant', question: 'Ouvert à des travaux, ou à un local vacant avec promesse de locataire ?' },
      { code: 'C8', titre: 'Critère éliminatoire', question: 'Un critère qui élimine tout de suite pour vous ?', relance: 'Copropriété, petite ville, activité…' },
    ],
  },
  {
    cle: 'risque', titre: 'Rapport au risque',
    questions: [
      { code: 'E1', titre: 'Expérience des murs', question: "Avez-vous déjà acheté des murs commerciaux ? Qu'est-ce qui s'est bien ou mal passé ?" },
      { code: 'E2', titre: 'Départ du locataire', question: 'Si le locataire partait dans deux ans, comment le vivriez-vous ?' },
      { code: 'E3', titre: 'Rendement ou emplacement', question: "Entre 8 % dans une petite ville et 5,5 % en plein centre d'une grande ville, vous prenez lequel ?", relance: 'Pourquoi ?', indispensable: true },
      { code: 'E4', titre: 'Peu ou beaucoup de biens', question: 'Vous préférez recevoir peu de biens très triés, ou en voir beaucoup ?' },
    ],
  },
  {
    cle: 'decision', titre: 'Décision',
    questions: [
      { code: 'D1', titre: 'Qui décide avec lui', question: 'Qui décide avec vous ?', relance: 'Associé, conjoint, comptable, banquier', indispensable: true },
      { code: 'D2', titre: 'Délai pour se positionner', question: 'Quand on vous présente un bien, en combien de temps pouvez-vous vous positionner ?' },
      { code: 'D3', titre: "Date d'achat visée", question: 'À quelle date aimeriez-vous avoir acheté ?', indispensable: true },
      { code: 'D5', titre: 'Canal et fréquence', question: "Comment préférez-vous qu'on échange : WhatsApp, mail, appel ? À quelle fréquence ?" },
    ],
  },
  {
    cle: 'ressenti', titre: 'Ce que Paul a ressenti', apres: true,
    questions: [
      { code: 'R1', titre: 'Où il en est', question: 'Le client est-il encore hésitant, en confiance, ou prêt à faire une offre ?' },
      { code: 'R2', titre: 'Financement ressenti', question: 'Le financement te paraît confirmé, probable ou flou ?' },
      { code: 'R3', titre: 'Animé ou hésitant', question: "Sur quoi le client s'est-il animé ? Sur quoi a-t-il hésité ou changé d'avis ?" },
      { code: 'R4', titre: 'Crainte non dite', question: "Une crainte ou une objection qu'il n'a pas dite ?" },
      { code: 'R5', titre: 'Confiance sur 5', question: "Ta confiance, sur 5, qu'il fasse une offre dans les trois mois ?" },
    ],
  },
  {
    cle: 'cloture', titre: 'Clôture',
    questions: [
      { code: 'N1', titre: 'Reformulation', question: '« Si je résume votre stratégie… » : Paul reformule et le client corrige.' },
      { code: 'N2', titre: 'Prochaine étape datée', question: 'Prochaine étape convenue, avec une date.', indispensable: true },
      { code: 'N3', titre: 'Documents', question: 'Documents à recevoir ou à envoyer : justificatif de financement, statuts de la SCI, avis du comptable.' },
      { code: 'N4', titre: 'Groupe WhatsApp', question: 'Groupe WhatsApp du client à créer ?' },
    ],
  },
];

/** Toutes les questions, à plat, avec leur partie. */
export const QUESTIONS = SECTIONS.flatMap((s) => s.questions.map((q) => ({ ...q, section: s.cle, indispensable: !!q.indispensable, apres: !!s.apres })));
export const PAR_CODE = Object.fromEntries(QUESTIONS.map((q) => [q.code, q]));
/** Ce qui se suit pendant l'appel (le ressenti se dicte après). */
export const SUIVIES = QUESTIONS.filter((q) => !q.apres);
export const INDISPENSABLES = QUESTIONS.filter((q) => q.indispensable).map((q) => q.code);

// La fiche de sortie, vers la fiche client et Twenty. Les noms de champs restent à caler sur ceux de Twenty : en
// attendant, elle part en note sur la ligne du client, et ce que la fiche client connaît déjà (budget, apport, zones,
// rendement, activités, objectif, prochaine étape) se range à sa place.
export const FICHE_SORTIE = [
  { cle: 'structure', libelle: "Structure d'achat", type: 'liste', options: ['nom propre', 'SCI IR', 'SCI IS', 'holding'], source: 'P2' },
  { cle: 'budget_max', libelle: 'Budget max frais compris (€)', type: 'nombre', source: 'F1' },
  { cle: 'apport', libelle: 'Apport (€)', type: 'nombre', source: 'F2' },
  { cle: 'financement', libelle: 'Financement', type: 'liste', options: ['comptant', 'crédit accordé', 'crédit à obtenir'], source: 'F3' },
  { cle: 'zones', libelle: 'Zones ciblées', type: 'multi', source: 'C1' },
  { cle: 'zones_exclues', libelle: 'Zones exclues', type: 'multi', source: 'C1' },
  { cle: 'rendement_min', libelle: 'Rendement brut min (%)', type: 'nombre', source: 'C2' },
  { cle: 'activites', libelle: 'Activités souhaitées', type: 'multi', source: 'C3' },
  { cle: 'activites_exclues', libelle: 'Activités exclues', type: 'multi', source: 'C3' },
  { cle: 'locataire', libelle: 'Locataire préféré', type: 'liste', options: ['enseigne', 'franchisé', 'indépendant', 'indifférent'], source: 'C4' },
  { cle: 'bail_min', libelle: 'Bail restant min (années)', type: 'nombre', source: 'C6' },
  { cle: 'objectif', libelle: 'Objectif principal', type: 'liste', options: ['revenu', 'sécurité', 'plus-value', 'transmission', 'fiscalité'], source: 'O2' },
  { cle: 'arbitrage', libelle: 'Arbitrage rendement / emplacement', type: 'liste', options: ['rendement', 'emplacement'], source: 'E3' },
  { cle: 'decideurs', libelle: 'Décideurs', type: 'texte', source: 'D1' },
  { cle: 'achat_avant', libelle: 'Achat souhaité avant', type: 'texte', source: 'D3' },
  { cle: 'craintes', libelle: 'Ses craintes', type: 'texte', source: 'K1' },
  { cle: 'rassure', libelle: 'Ce qui le rassurerait', type: 'texte', source: 'K3' },
  { cle: 'projets_voulus', libelle: 'Le projet qu\'il veut', type: 'texte', source: 'J1' },
  { cle: 'projets_refuses', libelle: 'Ce qu\'il refuse', type: 'texte', source: 'J2' },
  { cle: 'compromis', libelle: 'Compromis acceptables', type: 'texte', source: 'J4' },
  { cle: 'maturite', libelle: 'Où il en est', type: 'liste', options: ['hésitant', 'en confiance', 'prêt à faire une offre'], source: 'R1' },
  { cle: 'confiance', libelle: 'Confiance de Paul (sur 5)', type: 'nombre', source: 'R5' },
  { cle: 'prochaine_action', libelle: 'Prochaine action', type: 'texte', source: 'N2' },
  { cle: 'date_prochaine_action', libelle: 'Date de la prochaine action', type: 'texte', source: 'N2' },
];

/** Ce que le panneau reçoit : les parties et leurs questions, la fiche de sortie. */
export function questionnairePublic() {
  return {
    version: VERSION,
    sections: SECTIONS.map((s) => ({ cle: s.cle, titre: s.titre, apres: !!s.apres, questions: s.questions.map((q) => ({ code: q.code, titre: q.titre, question: q.question, relance: q.relance || null, indispensable: !!q.indispensable })) })),
    indispensables: INDISPENSABLES,
    fiche: FICHE_SORTIE,
  };
}

/** Pure : le questionnaire en texte, pour le modèle (codes, questions, relances, ★). */
export function enTexte(questions = SUIVIES) {
  return questions.map((q) => `${q.code}${q.indispensable ? ' ★' : ''} : ${q.question}${q.relance ? ` (${q.relance})` : ''}`).join('\n');
}
