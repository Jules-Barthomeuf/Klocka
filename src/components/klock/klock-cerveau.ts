import { useCallback, useEffect, useRef, useState } from 'react';
import type { KlockAction, KlockHumeur } from './Klock';

/* Le comportement de Klock : ses répliques, ses humeurs et ce qu'il fait à chaque moment du parcours.
   La page lui signale ce qui se passe (on écrit, on envoie, le serveur a répondu…), il choisit l'animation et la phrase. */

// Répliques. Une liste = une phrase tirée au hasard, jamais deux fois la même de suite.
const DIT: Record<string, string[]> = {
  // À l'arrivée sur la page (18 déc. 2026, Jules) : c'est lui qui fait le travail, pas la personne.
  arrivee: ["Envoie-moi un feedback, je m'en charge.", "Dis-moi ce qui cloche, je m'occupe de tout.", "Un souci ? Écris-le, je le règle moi-même.", "Tout est automatique : écris, je fais le reste."],
  attenteServeur: ["Alors, je lis…", "Voyons voir ça…", "Hmm, laisse-moi lire."],
  suivante: ["Ok, je note."],
  reprise: ["Bon, où j'en étais…"],
  traine: ["C'est plus long que prévu…", "J'y suis encore, t'inquiète.", "Celui-là, il me résiste."],
  erreur: ["Oups, ça n'est pas parti. On réessaie ?", "Aïe, j'ai perdu le fil. Tu me le renvoies ?"],
  ecoute: ["Je suis tout ouïe.", "Hm hm…", "Continue, continue…", "Je t'écoute."],
  vide: ["Écris-moi au moins un mot.", "Euh… c'est vide, là.", "Le feedback invisible, j'ai pas encore ça."],
  chatouille: ["Hihi, arrête !", "Ça chatouille !", "Hé, pas l'aiguille !"],
  long: ["Ah ouais, c'est un roman.", "Ça fait long, là…", "Respire, je note tout."],
  suite: ["Autre chose ?", "C'est tout ?", "Je suis toujours là."],
  clair: ["C'est très clair, j'y vais.", "Reçu, pas besoin de plus.", "Nickel, j'ai tout compris."],
  merci: ["Ah, ok. Là, je vois.", "Parfait, j'ai ce qu'il me faut.", "Voilà, c'est plus clair."],
  ordi: ["Je m'y mets…", "Trois lignes et c'est bon…", "Je tape, je tape…", "Qui a codé ça ? Ah, pardon."],
  bricole: ["Un petit coup de marteau…", "Ça résiste, j'insiste.", "Ça va rentrer, ça va rentrer…"],
  loupe: ["Je cherche d'où ça vient…", "Hmm, c'est louche, ça.", "Je mène l'enquête…"],
  court: ["Je fonce !", "Deux secondes, j'y suis !", "Pousse-toi, j'arrive !"],
  peinture: ["Les murs, c'est mon rayon.", "Une petite couche, et c'est neuf.", "Attention, peinture fraîche."],
  telephone: ["Allô ? Oui, c'est encore moi.", "J'appelle un collègue, bouge pas.", "Non, pas demain. Maintenant."],
  cafe: ["Petit café, et je reprends.", "Pause. Je réfléchis mieux comme ça."],
  etire: ["Aïe, mon dos…", "Je m'étire deux secondes."],
  dodo: ["Zzz…"]
};
// Ce qu'il fait quand personne ne lui parle. « surpris » : ce qu'il peut dire si on le dérange à ce moment-là.
type Scene = [KlockAction, string];
const SEUL: Record<string, { poids: number; mots: (string | null)[]; surpris: Scene[] }> = {
  ennui: { poids: 34, mots: ["Pff… personne ne me parle.", "Je compte les secondes. Littéralement.", "Tic, tac… tic, tac…"], surpris: [['surpris', "Oh ! Quelqu'un !"]] },
  dodo: { poids: 30, mots: [null], surpris: [['sursaut', "Hein ? Quoi ? Je dormais pas !"], ['sursaut', "Réveillé ! Je suis réveillé !"], ['etire', "Cinq minutes encore… Bon, d'accord."]] },
  cafe: { poids: 13, mots: ["Un petit café, tranquille…", null], surpris: [['surpris', "Oh, pardon, j'étais en pause."], ['grogne', "Et mon café, il refroidit ?"]] },
  jongle: { poids: 13, mots: ["Faut bien s'occuper…", "Regarde, sans les mains. Enfin presque."], surpris: [['sursaut', "Ah ! Tu m'as fait rater !"]] },
  court: { poids: 10, mots: ["Je garde la forme…", "Plus que 400 tours de cadran."], surpris: [['reveil', "Ouf, une excuse pour m'arrêter !"]] }
};
// deux / pause : chances d'avoir une 2e animation de travail, ou une pause au milieu.
// duree : rythme de l'animation en millisecondes. Ce n'est PAS la durée du vrai travail, qui vient du serveur.
type Reglage = { poids: number; accueil: Scene[]; attente: string[]; compris: Scene[]; encore: string[]; duree: [number, number]; deux: number; pause: number; vite?: boolean; fin: KlockAction[]; bravo: string[] };
const HUMEURS: Record<KlockHumeur, Reglage> = {
  bonne: { poids: 34, accueil: [['reveil', "Oh, trop bien ! Un feedback !"], ['reveil', "Ah, te voilà !"], ['reveil', "Chouette, de la visite !"], ['surpris', "Un feedback ? Pour moi ?"]], attente: ["Vas-y, raconte-moi tout.", "Alors, qu'est-ce qu'on améliore ?"],
    compris: [['comprend', "Ah oui, je comprends."], ['note', "Attends, je note."], ['surpris', "Oh, vraiment ?"], ['note', "Bien vu, ça."]], encore: ["Un autre ? Je prends !", "Encore ? Trop bien."],
    duree: [3600, 8000], deux: 0.25, pause: 0.12, fin: ['fini', 'fini', 'fier'], bravo: ["Feedback pris en compte !", "Et hop, pris en compte !"] },
  flemme: { poids: 19, accueil: [['supplie', "Oh non… pas un feedback trop long, cette fois."], ['supplie', "Pitié, dis-moi que c'est court."], ['etire', "Un feedback ? Maintenant ? Bon…"], ['grogne', "J'allais justement partir."]], attente: ["Bon, vas-y. Mais court.", "Je t'écoute. Une phrase, ça suffit."],
    compris: [['comprend', "Ah, ça va, c'est faisable."], ['note', "Ok, ok, je note…"], ['supplie', "C'est fini ? Dis-moi que c'est fini."]], encore: ["Encore ?! Bon… un petit, alors."],
    duree: [5000, 10000], deux: 0.1, pause: 0.45, fin: ['fier', 'fini'], bravo: ["Pris en compte. C'était pas si long.", "Pris en compte. Bon, sieste."] },
  chafouin: { poids: 13, accueil: [['grogne', "Mouais. C'est pour quoi ?"], ['grogne', "J'étais bien, moi, là."], ['grogne', "Quoi encore ?"]], attente: ["Bon, vas-y, je t'écoute.", "Allez, dis toujours."],
    compris: [['comprend', "Bon… t'as pas tort."], ['surpris', "Ah ouais, quand même."], ['note', "Ok, ok, je note."]], encore: ["Encore ? Bon, ça va, j'aime bien."],
    duree: [4000, 8000], deux: 0.25, pause: 0.12, fin: ['fier'], bravo: ["Pris en compte. T'avais raison.", "Pris en compte. Bonne idée, en fait."] },
  presse: { poids: 17, accueil: [['reveil', "Vite, dis-moi !"], ['reveil', "Allez, je suis chaud !"], ['court', "Parle, je t'écoute en courant !"]], attente: ["Envoie, je m'en occupe.", "Je suis prêt, balance !"],
    compris: [['comprend', "Vu ! Ensuite ?"], ['note', "Noté, noté !"]], encore: ["Encore un ? Allez !"],
    duree: [1900, 3200], deux: 0, pause: 0, vite: true, fin: ['fini', 'fier'], bravo: ["Pris en compte ! T'as vu la vitesse ?", "Déjà pris en compte !"] },
  reveur: { poids: 17, accueil: [['etire', "Hein ? Ah, salut toi."], ['etire', "Deux secondes, j'émerge…"], ['surpris', "Oh, j'étais ailleurs."]], attente: ["Prends ton temps, j'en ai plein.", "Je t'écoute… tranquille."],
    compris: [['comprend', "Aaah, d'accord."], ['surpris', "Oh. J'avais jamais remarqué."], ['note', "Je note, sinon j'oublie."]], encore: ["Un autre ? Avec plaisir…"],
    duree: [7000, 12000], deux: 0.3, pause: 0.35, fin: ['fier', 'fini'], bravo: ["Voilà, pris en compte. Ça valait l'attente.", "Pris en compte… j'ai soigné."] }
};
const GESTES: KlockAction[] = ['ordi', 'bricole', 'loupe', 'peinture', 'telephone', 'court'];

export type KlockPhase = 'saisie' | 'lecture' | 'question' | 'travail' | 'fini' | 'erreur';
export type KlockQuestion = { texte: string; choix: string[] };

type Etat = { phase: KlockPhase; action: KlockAction; mot: string | null; humeur: KlockHumeur; pause: boolean; question: KlockQuestion | null };

const entre = (a: number, b: number) => a + Math.random() * (b - a);
const chance = (p: number) => Math.random() < p;
function pese<T extends string>(table: Record<T, { poids: number }>, sauf?: T | null): T {
  const cles = (Object.keys(table) as T[]).filter((k) => k !== sauf);
  let n = Math.random() * cles.reduce((s, k) => s + table[k].poids, 0);
  return cles.find((k) => (n -= table[k].poids) < 0) ?? cles[0];
}

export function useKlock() {
  const [etat, setEtat] = useState<Etat>({ phase: 'saisie', action: 'pret', mot: null, humeur: 'bonne', pause: false, question: null });
  // Mémoire de travail : rien ici ne doit provoquer un rendu.
  const m = useRef({
    phase: 'saisie' as KlockPhase, humeur: 'bonne' as KlockHumeur, occupation: 'ennui', seul: true,
    vus: {} as Record<string, string>, recents: [] as KlockAction[], finAccueil: 0, roman: false, debutTravail: 0, departPrevu: false, finDemandee: false,
    scene: 0, veille: 0, frappe: 0,
  }).current;

  const tire = useCallback(<T,>(liste: T[], cle: string): T => {
    const reste = liste.length > 1 ? liste.filter((x) => String(x) !== m.vus[cle]) : liste;
    const x = reste[Math.floor(Math.random() * reste.length)];
    m.vus[cle] = String(x);
    return x;
  }, [m]);

  const joue = useCallback((action: KlockAction, mot: string | null, plus: Partial<Etat> = {}) => {
    if (plus.phase) m.phase = plus.phase;
    if (plus.humeur) m.humeur = plus.humeur;
    setEtat((e) => ({ ...e, pause: false, ...plus, action, mot }));
  }, [m]);

  const apres = useCallback((ms: number, f: () => void) => { clearTimeout(m.scene); m.scene = window.setTimeout(f, ms); }, [m]);
  const arrete = useCallback(() => { m.departPrevu = false; m.finDemandee = false; clearTimeout(m.scene); clearTimeout(m.veille); clearTimeout(m.frappe); }, [m]);

  /* Personne ne lui parle : il est blasé, il dort, il boit un café… et il change tout seul. */
  const occupe = useCallback((debut = false) => {
    const o = pese(SEUL, debut ? null : m.occupation);
    m.occupation = o; m.seul = true;
    joue(o as KlockAction, tire(SEUL[o].mots, 'seul-' + o));
    clearTimeout(m.veille);
    m.veille = window.setTimeout(() => occupe(), entre(14000, 26000));
  }, [joue, m, tire]);

  const veille = useCallback(() => {
    clearTimeout(m.veille);
    m.veille = window.setTimeout(() => { if (m.phase === 'saisie') occupe(); }, entre(28000, 45000));
  }, [m, occupe]);

  const attend = useCallback((mot?: string | null) => {
    joue('pret', mot ?? tire(HUMEURS[m.humeur].attente, 'attente'));
    veille();
  }, [joue, m, tire, veille]);

  useEffect(() => {
    const humeur = pese(HUMEURS);
    m.humeur = humeur; setEtat((e) => ({ ...e, humeur }));
    // Il accueille en disant qu'il s'occupe de tout, puis retourne à ses occupations s'il ne se passe rien.
    m.seul = false;
    joue('pret', tire(DIT.arrivee, 'arrivee'));
    veille();
    return arrete;
  }, [arrete, joue, m, tire, veille]);

  /* On clique sur lui ou dans le champ. */
  const reveille = useCallback(() => {
    if (!m.seul || m.phase !== 'saisie') return;
    const [action, mot] = chance(0.4) ? tire(SEUL[m.occupation].surpris, 'derange') : tire(HUMEURS[m.humeur].accueil, 'accueil');
    clearTimeout(m.veille);
    m.seul = false; m.roman = false; m.finAccueil = Date.now() + 1500;
    joue(action, mot);
    apres(entre(2300, 3100), () => attend());
  }, [apres, attend, joue, m, tire]);

  /* À chaque frappe dans le champ. */
  const ecrit = useCallback((texte: string) => {
    if (m.phase !== 'saisie') return;
    if (m.seul) reveille();
    clearTimeout(m.frappe);
    // On lui laisse finir sa réaction d'accueil avant de passer en écoute.
    if (Date.now() > m.finAccueil) {
      clearTimeout(m.scene); veille();
      setEtat((e) => (e.action === 'ecoute' ? e : { ...e, action: 'ecoute', mot: tire(DIT.ecoute, 'ecoute') }));
    }
    if (texte.trim().length <= 11) return;
    // Petite pause dans la frappe : il réagit souvent, pas toujours, et jamais pareil.
    m.frappe = window.setTimeout(() => {
      if (m.phase !== 'saisie') return;
      const roman = texte.length > 180 && !m.roman;
      if (!roman && chance(0.25)) { apres(2500, () => attend()); return; }
      if (roman) { m.roman = true; joue(tire<KlockAction>(['supplie', 'surpris'], 'roman'), tire(DIT.long, 'long')); }
      else { const [action, mot] = tire(HUMEURS[m.humeur].compris, 'compris'); joue(action, mot); }
      apres(entre(2200, 3400), () => attend(chance(0.6) ? tire(DIT.suite, 'suite') : null));
    }, entre(900, 1700));
  }, [apres, attend, joue, m, reveille, tire, veille]);

  /* Envoi avec un champ vide. */
  const champVide = useCallback(() => {
    clearTimeout(m.frappe); m.seul = false;
    joue('non', tire(DIT.vide, 'vide'));
    apres(1800, () => attend());
  }, [apres, attend, joue, m, tire]);

  /* Le feedback (ou une réponse) est parti : on attend de savoir si c'est assez clair. */
  const lit = useCallback(() => {
    arrete(); m.seul = false;
    joue('note', tire(DIT.attenteServeur, 'lecture'), { phase: 'lecture', question: null });
  }, [arrete, joue, m, tire]);

  /* Le serveur demande une précision. */
  const demande = useCallback((question: KlockQuestion) => {
    arrete();
    joue('question', question.texte, { phase: 'question', question });
  }, [arrete, joue]);

  const choisitGeste = useCallback((): KlockAction => {
    const vite = HUMEURS[m.humeur].vite;
    const libres = GESTES.filter((g) => !m.recents.includes(g) && (g !== 'court' || vite));
    const g = vite && chance(0.55) && m.recents[0] !== 'court' ? 'court' : libres[Math.floor(Math.random() * libres.length)];
    m.recents = [g, ...m.recents].slice(0, 2);
    return g;
  }, [m]);

  const conclut = useCallback(() => {
    arrete();
    const h = HUMEURS[m.humeur];
    joue(tire(h.fin, 'fin'), tire(h.bravo, 'bravo'), { phase: 'fini', question: null });
  }, [arrete, joue, m, tire]);

  /* Le serveur travaille. Une seule animation en général, parfois deux, parfois une pause au milieu.
     Elle tourne aussi longtemps que nécessaire : c'est termine() ou echoue() qui l'arrête. */
  const travaille = useCallback((precise = false) => {
    arrete(); m.seul = false;
    const h = HUMEURS[m.humeur], geste = choisitGeste(), de = Math.random();
    const depart = () => {
      m.debutTravail = Date.now(); m.departPrevu = false;
      joue(geste, tire(DIT[geste], geste), { phase: 'travail', question: null });
      if (m.finDemandee) { apres(1900, conclut); return; }
      const milieu = entre(h.duree[0], h.duree[1]) * entre(0.35, 0.65);
      const bavarde = (g: KlockAction) => apres(entre(7000, 11000), () => { joue(g, tire(chance(0.5) ? DIT.traine : DIT[g], 'bavarde')); bavarde(g); });
      apres(milieu, () => {
        if (de < h.pause) {
          const p = tire<KlockAction>(['cafe', 'cafe', 'etire', 'dodo'], 'pause');
          joue(p, tire(DIT[p], p), { pause: true });
          apres(entre(2200, 3400), () => { joue(geste, tire(DIT.reprise, 'reprise')); bavarde(geste); });
        } else if (de < h.pause + h.deux) {
          const g2 = choisitGeste(); joue(g2, tire(DIT[g2], g2)); bavarde(g2);
        } else bavarde(geste);
      });
    };
    // Une courte réaction avant de s'y mettre : toujours après une précision, sinon une fois sur deux.
    if (precise || chance(0.55)) {
      joue('comprend', precise ? tire(DIT.merci, 'merci') : tire(DIT.clair, 'clair'), { phase: 'lecture', question: null });
      m.departPrevu = true;
      apres(entre(900, 1700), depart);
    } else depart();
  }, [apres, arrete, choisitGeste, conclut, joue, m, tire]);

  /* Le serveur a fini. On laisse au moins 1,9 s de travail à l'écran, sinon l'animation clignote. */
  const termine = useCallback(() => {
    if (m.phase === 'travail') { apres(Math.max(0, 1900 - (Date.now() - m.debutTravail)), conclut); return; }
    if (!m.departPrevu) { conclut(); return; }
    m.finDemandee = true; // il réagissait encore : on le laisse commencer, puis conclure
  }, [apres, conclut, m]);

  /* Réseau coupé, serveur en erreur : le texte reste dans le champ. */
  const echoue = useCallback(() => {
    arrete();
    joue('supplie', tire(DIT.erreur, 'erreur'), { phase: 'erreur', question: null });
  }, [arrete, joue, tire]);

  /* Retour au champ : nouveau feedback (humeur retirée au sort) ou nouvel essai après une erreur. */
  const recommence = useCallback((nouveau = true) => {
    arrete(); m.seul = false; m.roman = false; m.phase = 'saisie';
    const humeur = nouveau ? pese(HUMEURS, m.humeur) : m.humeur;
    m.humeur = humeur;
    setEtat((e) => ({ ...e, phase: 'saisie', humeur, question: null, pause: false }));
    attend(nouveau ? tire(HUMEURS[humeur].encore, 'encore') : null);
  }, [arrete, attend, m, tire]);

  /* Clic sur Klock. */
  const touche = useCallback(() => {
    if (m.phase === 'travail' || m.phase === 'lecture') return;
    if (m.seul) { reveille(); return; }
    clearTimeout(m.frappe);
    const phase = m.phase;
    let avant: Etat | null = null;
    setEtat((e) => { if (e.action === 'rire') return e; avant = e; return { ...e, action: 'rire', mot: tire(DIT.chatouille, 'chatouille') }; });
    apres(1300, () => { if (phase === 'saisie' || !avant) attend(); else { const a = avant; setEtat((e) => ({ ...e, action: a.action, mot: a.mot })); } });
  }, [apres, attend, m, reveille, tire]);

  return { ...etat, reveille, ecrit, champVide, lit, demande, travaille, termine, echoue, recommence, touche };
}
