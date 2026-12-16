// L'écoute de la commande à la voix (16 déc. 2026, Jules : « une seule logique ; le test ne doit plus la recopier ») :
// le texte de la dictée arrive au fil des mots, l'écoute en retire ce qui est déjà traité, attend les silences, comprend
// (src/lib/commande-vocale.js) et agit. Sans React ni DOM : tout ce qui touche l'écran, les minuteries, le serveur passe
// par `env`. Utilisée par src/components/pilote/CommandeVocale.jsx (le vrai écran) et scripts/scenarios-voix.mjs (un
// écran fictif sur une horloge simulée).
//
// env : {
//   poser(fn, ms) → id, oter(id), maintenant() : les minuteries et l'heure
//   cibles() : les dossiers et projets ; compte() : { email } pour Gmail
//   champs() : les champs visibles (objets du pilote : id, libelle, valeur, unite, verrouille…)
//   ecrire(champ, valeur), ouvrirChamp(champ) → champ ouvert ou null, champVivant(champ) : le pilote
//   ouvrir(aller) : une page, un dossier, un projet, un site ; confier(texte) → { ok, texte, fait } : l'assistant
//   haikuChamp({ phrase, champs }) → { id, valeur, dire } : le champ choisi par Haiku
//   montrer({ texte, choix, annulable, duree }) : la carte ; noter(fait, trace) : le journal ; entendu(seg) : la bulle
//   arreter(message) : couper le micro ; reveiller() : la coupure après trois minutes repart
// }
// Toute action passe par l'exécuteur (src/lib/actions-vocales.js) : il vérifie, fait, garde l'ancienne valeur.
import { creerExecuteur } from "./actions-vocales.js";
import { candidatsChamp, comprendreCommande, demandeAnnulation, demandeArret, familleDe, meilleurChamp, nombreSeul, normaliser, resoudreChoix } from "./commande-vocale.js";

export const SILENCE_PAGE_MS = 450; // une page s'ouvre si la phrase n'a pas bougé pendant ce temps
// Puis la phrase est finie : elle reçoit sa réponse. Assez long pour une hésitation au milieu de la phrase (16 déc. 2026,
// Jules : « peu importe ce que je dis, je n'ai pas compris » : à 1,4 s, « ouvre le dossier… de Quimper » se coupait en deux).
export const SILENCE_PHRASE_MS = 2300;
export const SILENCE_CHAMP_MS = 900; // un nombre dit peut encore grandir (« 30 » puis « 30 000 »)
export const SILENCE_FIN_MS = 1200; // un dossier, un projet : la phrase finie (« le dossier de… » ne s'ouvre pas au milieu)

export function creerEcoute(env) {
  // vu : les mots déjà traités de la dictée en cours ; attente : les cibles de la question posée ; arme : le champ ouvert
  // qui attend son nombre ; silence, phrase : les minuteries ; dernier, motA : la phrase en cours et l'heure de son dernier mot.
  const e = { allume: false, arme: null, vu: [], courant: [], attente: null, silence: null, phrase: null, dernier: "", motA: 0 };

  const executeur = creerExecuteur(env);
  // La carte et le journal : texte montré ; fait (ce qui est noté, par défaut le texte) ; trace (famille, décideur…).
  const repondre = (texte, choix = null, duree = 6000, fait = texte, trace = {}, annulable = false) => {
    if (fait) env.noter(choix ? `${fait} [${choix.map((c) => c.titre).join(" | ")}]` : fait, trace);
    env.montrer({ texte, choix, duree, annulable });
  };
  // Une action du catalogue : faite par l'exécuteur, sa réponse montrée et notée.
  const faire = async (action, trace = {}) => {
    let r;
    try { r = await executeur.executer(action); } catch (err) { r = { ok: false, texte: err?.message || "Je n'ai pas pu le faire.", erreur: true }; }
    repondre(r.texte, null, r.annulable ? 9000 : 6000, r.fait ? `${r.texte} → ${r.fait}` : (r.erreur ? `Erreur : ${r.texte}` : r.texte), { ...trace, ...(r.champ ? { champ: r.champ } : {}) }, !!r.annulable);
    return r;
  };
  const ouvrirCible = (c, trace = {}) => faire({ type: c.genre === "dossier" ? "ouvrir_dossier" : "ouvrir_projet", id: c.id }, trace);
  /** Ce que comprendreCommande a compris, en action du catalogue (sauf le champ, choisi ensuite). */
  const actionDe = (aller) => {
    if (aller.genre === "dossier") return { type: "ouvrir_dossier", id: aller.params.deal_id };
    if (aller.genre === "projet") return { type: "ouvrir_projet", id: aller.params.id };
    if (aller.genre === "site") return { type: "rechercher", site: aller.cle, requete: aller.requete || "" };
    return { type: "ouvrir_page", page: aller.page, params: aller.params || {} };
  };

  // Ce que la phrase demande : ouvrir, ou modifier un champ affiché. Le champ, Haiku le choisit parmi ceux de l'écran
  // (16 déc. 2026, Jules : « modifie le loyer à 50 000 € » avait modifié l'indexation) ; le code vérifie, le pilote écrit.
  const agir = async (r, phrase) => {
    const trace = { famille: familleDe(r), decideur: "code", cibles: r.candidats || [] };
    if (r.aller) { await faire(actionDe(r.aller), trace); return; }
    if (!r.modifier) return;
    const champs = env.champs();
    const libres = champs.filter((c) => !c.verrouille);
    if (!libres.length) { repondre(champs.length ? "Les champs de cet écran sont verrouillés." : "Je ne vois aucun champ à modifier sur cet écran.", null, 6000, undefined, trace); return; }
    if (r.modifier.champ) trace.cibles = candidatsChamp(r.modifier.champ, r.modifier.brut, libres).slice(0, 6).map((n) => ({ libelle: n.c.libelle, score: Math.round(n.note * 100) / 100 }));
    // D'abord sans IA, tout de suite ; Haiku seulement si aucun libellé ne ressemble, et il choisit toujours.
    let cible = r.modifier.champ ? meilleurChamp(r.modifier.champ, r.modifier.brut, libres) : null;
    let valeur = r.modifier.valeur ?? null;
    // Le seul champ qui ressemble est verrouillé (le loyer qui vient du projet) : on le dit, plutôt que d'en écrire un autre.
    if (!cible && r.modifier.champ) {
      const proche = meilleurChamp(r.modifier.champ, r.modifier.brut, champs.map((c) => ({ ...c, verrouille: false })));
      const tous = proche && champs.find((c) => c.id === proche.id);
      if (tous?.verrouille) { await faire({ type: "modifier_champ", id: tous.id, valeur: r.modifier.valeur ?? 0 }, trace); return; }
    }
    if (!cible) {
      trace.decideur = "haiku";
      try {
        const res = await env.haikuChamp({ phrase, champs: libres.map(({ id, libelle, valeur: v, unite }) => ({ id, libelle, valeur: v, unite })) });
        cible = res?.id && libres.find((c) => c.id === res.id);
        if (res?.valeur !== undefined && res?.valeur !== null && valeur === null) valeur = res.valeur;
        if (!cible) { const t = res?.dire || "Je n'ai pas trouvé le champ."; repondre(t, null, 6000, t, trace); return; }
      } catch (err) { const t = err?.message || "Le serveur n'a pas répondu."; repondre(t, null, 6000, `Erreur : ${t}`, trace); return; }
    }
    if (valeur === null) {
      // Le chiffre cliqué devient un champ texte : c'est lui qui attend le nombre (ce n'est pas encore une écriture).
      try {
        const ouvert = await env.ouvrirChamp(cible);
        e.arme = { cible: ouvert || cible, jusque: env.maintenant() + 30000 };
        const t = `${cible.libelle} : dites la valeur.`;
        repondre(t, null, 6000, t, { ...trace, champ: { libelle: cible.libelle, avant: cible.valeur ?? null, apres: null } });
      } catch (err) { const t = err?.message || "Je n'ai pas pu ouvrir le champ."; repondre(t, null, 6000, `Erreur : ${t}`, trace); }
      return;
    }
    e.arme = null;
    await faire({ type: "modifier_champ", id: cible.id, valeur }, trace);
  };

  // Un nombre dit seul juste après « modifie le loyer » : il va dans le champ ouvert.
  const remplirArme = (seg) => {
    const a = e.arme;
    if (!a || env.maintenant() > a.jusque || !env.champVivant(a.cible)) return false;
    const n = nombreSeul(seg);
    if (n === null) return false;
    e.arme = null;
    faire({ type: "modifier_champ", id: a.cible.id, valeur: n }, { famille: "champ", decideur: "code" });
    return true;
  };

  // La phrase est traitée : les mots suivants commencent la prochaine.
  const consommer = () => {
    e.vu = e.courant;
    env.oter(e.silence); env.oter(e.phrase);
    env.entendu("");
  };

  // La phrase finie (silence) : la réponse, ou la question.
  const finirPhrase = (seg) => {
    if (!e.allume) return;
    if (e.attente) {
      const c = resoudreChoix(seg, e.attente);
      if (c?.annule) { e.attente = null; repondre("D'accord, je laisse.", null, 6000, undefined, { famille: "choix", decideur: "code" }); consommer(); return; }
      if (c) { e.attente = null; ouvrirCible(c, { famille: "choix", decideur: "code" }); consommer(); return; }
    }
    // « Annule », « remets comme avant » : la dernière écriture défaite, par le code.
    if (demandeAnnulation(seg)) { faire({ type: "annuler" }, { famille: "annuler", decideur: "code" }); consommer(); return; }
    const r = comprendreCommande(seg, { cibles: env.cibles(), final: true, compte: env.compte() });
    const trace = { famille: familleDe(r), decideur: "code", cibles: r.candidats || [] };
    if (r.aller || r.modifier) { e.attente = null; agir(r, seg); }
    // « Mets les documents dans le Drive » : c'est l'extension qui lit le mail ouvert.
    else if (r.mission) faire({ type: "confier_a_l_assistant", texte: seg }, trace);
    else if (r.choix) { e.attente = r.choix; repondre(r.dire, r.choix, 6000, r.dire, trace); }
    else if (!e.attente) repondre(r.dire, null, 6000, r.dire, trace);
    else repondre("Je n'ai pas compris lequel. Dites le numéro ou un mot de plus.", e.attente, 6000, undefined, { famille: "choix", decideur: "code" });
    consommer();
  };

  /** Le texte de la dictée depuis qu'elle écoute (il grandit d'un mot à la fois). */
  const entendre = (t) => {
    if (!e.allume) return;
    // La dictée rend tout ce qui a été dit depuis qu'elle écoute : on retire le début déjà traité. Si elle a repris de
    // zéro (connexion relancée) ou réécrit le début, ce n'est plus le même début : tout le texte est nouveau.
    const mots = String(t || "").trim().split(/\s+/).filter(Boolean);
    e.courant = mots;
    const memes = e.vu.length && mots.length > e.vu.length
      && e.vu.filter((m, i) => normaliser(m) === normaliser(mots[i] || "")).length >= Math.ceil(e.vu.length * 0.8);
    const seg = (memes ? mots.slice(e.vu.length) : mots === e.vu ? [] : (mots.length <= e.vu.length && mots.every((m, i) => normaliser(m) === normaliser(e.vu[i] || ""))) ? [] : mots).join(" ");
    if (!seg) return;
    env.reveiller();
    env.entendu(seg);
    env.oter(e.silence); env.oter(e.phrase);
    e.dernier = seg;
    e.motA = env.maintenant(); // le dernier mot reçu : le journal mesure le délai jusqu'à l'action
    if (demandeArret(seg)) { env.arreter("Micro coupé."); return; }
    if (e.arme && nombreSeul(seg) !== null) {
      e.silence = env.poser(() => { if (remplirArme(seg)) consommer(); }, SILENCE_CHAMP_MS);
      e.phrase = env.poser(() => finirPhrase(seg), SILENCE_PHRASE_MS);
      return;
    }
    if (e.attente) {
      const c = resoudreChoix(seg, e.attente);
      if (c && !c.annule) e.silence = env.poser(() => { e.attente = null; ouvrirCible(c, { famille: "choix", decideur: "code" }); consommer(); }, SILENCE_FIN_MS);
    } else if (demandeAnnulation(seg)) {
      e.silence = env.poser(() => { faire({ type: "annuler" }, { famille: "annuler", decideur: "code" }); consommer(); }, SILENCE_PAGE_MS);
    } else {
      const r = comprendreCommande(seg, { cibles: env.cibles(), compte: env.compte() });
      if (r.aller && r.sur) { agir(r, seg); consommer(); return; }
      if (r.aller || r.modifier) e.silence = env.poser(() => { agir(r, seg); consommer(); }, r.fin ? SILENCE_FIN_MS : r.modifier || r.long ? SILENCE_CHAMP_MS : SILENCE_PAGE_MS);
    }
    e.phrase = env.poser(() => finirPhrase(seg), SILENCE_PHRASE_MS);
  };

  return {
    entendre,
    /** Le bouton « Annuler » de la carte. */
    annuler: () => faire({ type: "annuler" }, { famille: "annuler", decideur: "code" }),
    /** Les dernières actions faites. */
    dernieres: (n) => executeur.dernieres(n),
    /** Le micro s'allume : une dictée neuve. */
    allumer() { e.allume = true; e.vu = []; e.courant = []; e.attente = null; },
    /** Le micro se coupe : plus de minuterie ni de question en cours. */
    eteindre() { e.allume = false; e.attente = null; env.oter(e.silence); env.oter(e.phrase); },
    /** La dictée repart de zéro (connexion relancée). */
    repartir() { e.vu = []; e.courant = []; },
    get allume() { return e.allume; },
    /** La phrase en cours et l'heure de son dernier mot, pour le journal. */
    get dernier() { return e.dernier; },
    get motA() { return e.motA; },
  };
}
