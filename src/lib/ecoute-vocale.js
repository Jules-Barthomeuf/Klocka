// L'écoute de la commande à la voix (16 déc. 2026, Jules : « une seule logique ; le test ne doit plus la recopier ») :
// le texte de la dictée arrive au fil des mots, l'écoute en retire ce qui est déjà traité, attend la fin de la phrase,
// l'aiguille (src/lib/commande-vocale.js, aiguiller) et fait faire les actions par l'exécuteur (src/lib/actions-vocales.js).
// Sans React ni DOM : l'écran, les minuteries et le serveur passent par `env`. Utilisée par
// src/components/pilote/CommandeVocale.jsx (le vrai écran) et scripts/scenarios-voix.mjs (un écran fictif, horloge simulée).
//
// env : {
//   poser(fn, ms) → id, oter(id), maintenant() : les minuteries et l'heure
//   cibles() : les dossiers et projets ; compte() : { email } pour Gmail
//   champs() : les champs visibles (objets du pilote : id, libelle, valeur, unite, verrouille…)
//   ecrire(champ, valeur), ouvrirChamp(champ) → champ ouvert ou null, champVivant(champ) : le pilote
//   ouvrir(aller) : une page, un dossier, un projet, un site ; confier(texte) → { ok, texte, fait } : l'assistant
//   haiku(demande) → { actions, reste, hesite, rien } : ce que Haiku comprend d'une phrase que le code n'explique pas
//   montrer({ texte, choix, annulable, duree }) : la carte ; noter(fait, trace) : le journal ; entendu(seg) : la bulle
//   arreter(message) : couper le micro ; reveiller() : la coupure après trois minutes repart
// }
import { creerExecuteur } from "./actions-vocales.js";
import { aiguiller, demandeArret, nombreSeul, normaliser } from "./commande-vocale.js";

// La phrase est finie après ce silence : elle est aiguillée une fois, entière (16 déc. 2026, Jules : « il va dans un
// dossier au pif au milieu de la phrase »).
export const SILENCE_FIN_MS = 1200;
// Un bout de phrase ignoré se recolle au suivant s'il arrive dans ce délai (une hésitation coupe une phrase en deux).
export const RECOLLER_MS = 5000;
// Une phrase qui suit une action de moins de 10 s part à Haiku même sans verbe (« non, 14 000 »).
export const SUITE_MS = 10000;

export function creerEcoute(env) {
  // vu : les mots déjà traités de la dictée en cours ; arme : le champ ouvert qui attend son nombre ; reste : le bout de
  // phrase ignoré juste avant ; silence : la minuterie ; dernier, motA : la phrase en cours et l'heure de son dernier mot.
  const e = { allume: false, arme: null, vu: [], courant: [], silence: null, reste: null, dernier: "", motA: 0, actionA: null };
  const executeur = creerExecuteur(env);

  // La carte et le journal : texte montré ; fait (ce qui est noté, par défaut le texte) ; trace (famille, décideur…).
  const repondre = (texte, { fait = texte, trace = {}, annulable = false, choix = null, duree } = {}) => {
    if (fait) env.noter(fait, trace);
    if (texte) env.montrer({ texte, choix, duree: duree ?? (annulable ? 9000 : 6000), annulable });
  };
  // Une action du catalogue : faite par l'exécuteur, sa réponse montrée et notée.
  const faire = async (action, trace = {}) => {
    let r;
    try { r = await executeur.executer(action); } catch (err) { r = { ok: false, texte: err?.message || "Je n'ai pas pu le faire.", erreur: true }; }
    if (r.ok) e.actionA = env.maintenant();
    repondre(r.texte, { fait: r.fait ? `${r.texte} → ${r.fait}` : (r.erreur ? `Erreur : ${r.texte}` : r.texte), trace: { ...trace, ...(r.champ ? { champ: r.champ } : {}) }, annulable: !!r.annulable });
    return r;
  };

  // Ce que Haiku comprend d'une phrase que le code n'explique pas : des actions du catalogue, faites dans l'ordre.
  const demanderHaiku = async (phrase, raison) => {
    const trace = { famille: "haiku", decideur: "haiku", raison };
    let rep;
    try { rep = await env.haiku({ phrase, champs: env.champs(), cibles: env.cibles(), dernieres: executeur.dernieres(5) }); } catch { rep = null; }
    const actions = Array.isArray(rep?.actions) ? rep.actions : [];
    if (!actions.length) { repondre("", { fait: rep ? "Haiku : rien" : "Haiku : pas de réponse", trace }); return; }
    for (const a of actions) {
      const r = await faire(a, trace);
      if (!r.ok) break;
    }
  };

  // La phrase finie : le code, Haiku, ou rien.
  const finir = async (seg) => {
    if (!e.allume) return;
    e.vu = e.courant;
    env.entendu("");
    const maintenant = env.maintenant();
    const phrase = e.reste && maintenant - e.reste.a < RECOLLER_MS + SILENCE_FIN_MS ? `${e.reste.texte} ${seg}` : seg;
    e.reste = null;
    // Un nombre dit seul juste après « modifie le loyer » : il va dans le champ ouvert.
    const a = e.arme;
    if (a && maintenant <= a.jusque && env.champVivant(a.cible) && nombreSeul(seg) !== null) {
      e.arme = null;
      await faire({ type: "modifier_champ", id: a.cible.id, valeur: nombreSeul(seg) }, { famille: "champ", decideur: "code" });
      return;
    }
    const r = aiguiller(phrase, { cibles: env.cibles(), champs: env.champs(), compte: env.compte(), depuisAction: e.actionA === null ? null : maintenant - e.actionA });
    if (r.code) {
      e.arme = null;
      for (const action of r.code) {
        const fait = await faire(action, { famille: r.famille, decideur: "code", cibles: r.candidats || [] });
        if (!fait.ok) break;
      }
      return;
    }
    if (r.ouvrirChamp) {
      // Le chiffre cliqué devient un champ texte : c'est lui qui attend le nombre (ce n'est pas encore une écriture).
      const c = r.ouvrirChamp;
      try {
        const ouvert = await env.ouvrirChamp(c);
        e.arme = { cible: ouvert || c, jusque: env.maintenant() + 30000 };
        repondre(`${c.libelle} : dites la valeur.`, { trace: { famille: "champ", decideur: "code", champ: { libelle: c.libelle, avant: c.valeur ?? null, apres: null } } });
      } catch (err) { repondre(err?.message || "Je n'ai pas pu ouvrir le champ.", { trace: { famille: "champ", decideur: "code" } }); }
      return;
    }
    if (r.haiku) { await demanderHaiku(phrase, r.haiku); return; }
    // Rien d'une commande : ni carte ni réponse ; le bout est gardé quelques secondes, au cas où la phrase continue.
    e.reste = { texte: phrase, a: maintenant };
    repondre("", { fait: "ignorée", trace: { famille: "ignoree", decideur: "code" } });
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
    env.oter(e.silence);
    e.dernier = seg;
    e.motA = env.maintenant(); // le dernier mot reçu : le journal mesure le délai jusqu'à l'action
    // « Stop » : le micro se coupe tout de suite, par le code.
    if (demandeArret(seg)) { e.vu = e.courant; env.arreter("Micro coupé."); return; }
    e.silence = env.poser(() => { finir(seg); }, SILENCE_FIN_MS);
  };

  return {
    entendre,
    /** Le bouton « Annuler » de la carte. */
    annuler: () => faire({ type: "annuler" }, { famille: "annuler", decideur: "code" }),
    /** Les dernières actions faites. */
    dernieres: (n) => executeur.dernieres(n),
    /** Le micro s'allume : une dictée neuve. */
    allumer() { e.allume = true; e.vu = []; e.courant = []; e.reste = null; },
    /** Le micro se coupe : plus de minuterie en cours. */
    eteindre() { e.allume = false; env.oter(e.silence); },
    /** La dictée repart de zéro (connexion relancée). */
    repartir() { e.vu = []; e.courant = []; },
    get allume() { return e.allume; },
    /** La phrase en cours et l'heure de son dernier mot, pour le journal. */
    get dernier() { return e.dernier; },
    get motA() { return e.motA; },
  };
}
