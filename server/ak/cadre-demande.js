// Les réglages d'une demande faite depuis l'Accueil (17 oct. 2026, Jules) :
// les sources (« Auto » ou celles cochées) et la réponse attendue (« Répondre »
// dans la conversation, ou « Produire » un livrable qui finit dans À valider).
// Pure : rend le texte ajouté au cadre de la page, vide quand rien n'est réglé.

const GESTES = {
  'geste:creer-projet': { nom: 'Créer un projet', consigne: "Crée le projet de la plateforme depuis le dossier dont elle parle (trouver_bien, puis creer_projet_depuis_dossier) et donne son lien. Sans dossier pour ce bien, dis-le et demande la fiche." },
  'geste:mail': { nom: 'Drafter un email', consigne: "Rédige le mail qu'elle demande : à un agent pour un dossier (mail_agent), sinon un mail libre (mail_libre). C'est un brouillon à relire : rien ne part sans son accord." },
  // La passation avant une absence (27 nov. 2026, Jules, sur le brief de Nora à Maxime : « ajoute un mode dans le chat »).
  'geste:passation': { nom: 'Préparer ma passation', consigne: "Elle part, ou elle rentre. Si elle part : appelle preparer_passation (dans suivi : action passation), puis rends ses fiches une par une en deux lignes (où on en est ; ses actions, numérotées), sans recopier les résumés. Demande ensuite, en une seule question : à qui passer, ses dates, et ce qui n'est écrit nulle part (ce qu'un agent a dit, une consigne, un fichier à reprendre). Ce qu'elle répond se range : un fait sur une fiche va dans ajouts (dans ses mots, jamais résumé), une chose à faire qui n'existe pas dans nouvelles. Rien ne passe avant son « ok » : alors passer_a (suivi : action passer_a). Si elle rentre (« je suis rentrée », « qu'est-ce qui a bougé ») : retour_passation (suivi : action retour_passation)." },
  'geste:drive': { nom: 'Créer un dossier Drive', consigne: "Crée le dossier Drive du bien dont elle parle (creer_drive_dossier, après trouver_bien) ; s'il existe déjà, l'outil n'en crée pas un second et y dépose les pièces de la Data Room qui manquent : dis combien sont parties et combien y étaient déjà." },
};

const propre = (x) => String(x || '').replace(/[\n\r]+/g, ' ').trim().slice(0, 60);

/**
 * @param {object} contexte  `sources`, `sortie`, `sources_eteintes`
 * @param {{competence?: {nom: string, texte: string}|null}} options  la compétence choisie (sa version publiée, rendue)
 */
export function cadreDemande(contexte, { competence = null } = {}) {
  const sources = (Array.isArray(contexte?.sources) ? contexte.sources : []).map((s) => propre(typeof s === 'string' ? s : s?.nom)).filter(Boolean).slice(0, 20);
  const sortie = contexte?.sortie === 'produire' || contexte?.sortie === 'repondre' ? contexte.sortie : null;
  let t = '';
  if (competence?.texte) {
    const eteintes = (Array.isArray(contexte?.sources_eteintes) ? contexte.sources_eteintes : []).map((s) => propre(typeof s === 'string' ? s : s?.nom)).filter(Boolean).slice(0, 20);
    t += `\n\nLA PERSONNE A CHOISI LA COMPÉTENCE « ${propre(competence.nom)} ». Suis sa méthode à la lettre ; elle est publiée, elle fait foi :\n${String(competence.texte).slice(0, 12000)}`;
    // La pré-analyse se fait par la plateforme, pas à la main dans la réponse (11 déc. 2026, Jules : « ça aurait dû
    // préanalyser la fiche directement ») : la méthode ci-dessus est celle que le dossier applique de lui-même.
    if (String(contexte?.competence || '') === 'pre-analyse-fiche') t += "\n\nCETTE MÉTHODE, LA PRÉ-ANALYSE DU DOSSIER L'APPLIQUE D'ELLE-MÊME : la fiche donnée (jointe, collée dans le message ou en image) part TOUT DE SUITE dans analyser_fiche (texte_du_message quand elle est collée), sans rien demander avant et sans la résumer d'abord. Puis tu dis en une ligne ce qui en sort, avec le lien du dossier. Plusieurs fiches : une analyser_fiche par fiche.";
    if (eteintes.length) t += `\n\nSOURCES ÉTEINTES POUR CE LANCEMENT : ${eteintes.join(', ')}. N'appelle pas ces sources, et DIS-LE dans le livrable (par exemple « analyse faite sans ${eteintes[0]} »).`;
  }
  // Les trois gestes fixes des raccourcis (19 oct. 2026, Jules) : pas des compétences publiées, une consigne chacun.
  const geste = GESTES[String(contexte?.competence || '')];
  if (geste) t += `\n\nLA PERSONNE A CHOISI LE RACCOURCI « ${geste.nom} ». ${geste.consigne}`;
  if (sources.length) {
    t += `\n\nSOURCES CHOISIES PAR LA PERSONNE : ${sources.join(', ')}. Appuie-toi sur elles seules ; n'appelle aucun autre outil de données. Si elles ne suffisent pas, dis-le et dis ce qui manque, au lieu de chercher ailleurs. Cite la source de chaque chiffre.`;
  }
  if (sortie === 'produire') {
    t += '\n\nLA PERSONNE VEUT UN LIVRABLE : produis-le avec l\'outil qui le crée (dossier analysé, LOI, page plateforme, présentation, mail préparé…), pas seulement une réponse. Dis en une phrase ce que tu as produit et où il se trouve ; rien ne part vers l\'extérieur sans sa validation.';
  } else if (sortie === 'repondre') {
    t += '\n\nLA PERSONNE VEUT UNE RÉPONSE DANS LA CONVERSATION, avec ses sources. Ne crée ni ne modifie de document, sauf si elle le demande expressément.';
    // Un programme dit à Haka (19 oct. 2026, Jules : « aujourd'hui je dois analyser et créer le projet de Lorient
    // MACSF puis décider à qui le proposer ») : une réponse dans le chat, pas un travail lancé.
    t += '\n\nSI LA PERSONNE DIT CE QU\'ELLE A À FAIRE (« aujourd\'hui je dois… », « il faut que je… ») : ne lance rien. Reprends ses étapes en une courte liste, avec ce que tu sais déjà de chacune (le dossier existe-t-il, où il en est), puis demande ce qu\'elle veut faire maintenant : commencer par l\'une des étapes avec toi, ou poser un rappel (elle écrit « rappelle-moi … » en disant quand, et le rappel se pose).';
  }
  // Haka à la façon de la personne (Paramètres > Haka, 18 oct. 2026).
  const longueur = contexte?.haka?.longueur;
  // « Une ou deux lignes » (19 oct. 2026, Jules) : le mode le plus court, la réponse seule.
  if (longueur === 'deux_lignes') t += '\n\nCETTE PERSONNE VEUT DES RÉPONSES D\'UNE OU DEUX LIGNES AU PLUS : la réponse elle-même (le chiffre, la décision, ce qui est fait), sans liste, sans tableau, sans explication ni question de relance. Si elle veut le détail, elle le demandera.';
  else if (longueur === 'tres_courte') t += '\n\nCETTE PERSONNE VEUT DES RÉPONSES TRÈS COURTES : deux ou trois phrases, le chiffre ou la décision d\'abord.';
  else if (longueur === 'detaillee') t += '\n\nCETTE PERSONNE ACCEPTE DES RÉPONSES PLUS DÉTAILLÉES : trois ou quatre paragraphes au plus quand le sujet le demande.';
  if (contexte?.haka?.tableaux === 'jamais') t += '\n\nCETTE PERSONNE NE VEUT PAS DE TABLEAU : des phrases seulement.';
  return t;
}
