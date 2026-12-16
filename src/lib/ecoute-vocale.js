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
//   ouvrir(aller) : une page, un dossier, un projet, un site
//   haikuChamp({ phrase, champs }) → { id, valeur, dire } : le champ choisi par Haiku
//   repondre(texte, choix, duree, fait, plus) : la carte et le journal ; entendu(seg) : la bulle
//   arreter(message) : couper le micro ; reveiller() : la coupure après trois minutes repart
// }
import { candidatsChamp, comprendreCommande, demandeArret, familleDe, meilleurChamp, nombreSeul, normaliser, resoudreChoix } from "./commande-vocale.js";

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

  const ouvrirCible = (c) => env.ouvrir(c.genre === "dossier"
    ? { genre: "dossier", page: "Analyse", params: { deal_id: c.id } }
    : { genre: "projet", page: "AdminProjets", params: { id: c.id } });
  const repondre = (...a) => env.repondre(...a);

  // Ce que la phrase demande : ouvrir, ou modifier un champ affiché. Le champ, Haiku le choisit parmi ceux de l'écran
  // (16 déc. 2026, Jules : « modifie le loyer à 50 000 € » avait modifié l'indexation) ; le code vérifie, le pilote écrit.
  const agir = async (r, phrase) => {
    const trace = { famille: familleDe(r), decideur: "code", cibles: r.candidats || [] };
    if (r.aller) {
      const ou = r.aller.url || `${r.aller.page}${r.aller.params && Object.keys(r.aller.params).length ? `?${new URLSearchParams(r.aller.params)}` : ""}`;
      repondre(r.dire, null, 6000, `${r.dire} → ${ou}`, trace);
      env.ouvrir(r.aller);
      return;
    }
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
      if (tous?.verrouille) { const t = `« ${tous.libelle} » est verrouillé ici : il vient du projet, modifiez-le dans le projet.`; repondre(t, null, 6000, t, trace); return; }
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
    try {
      if (valeur === null) {
        // Le chiffre cliqué devient un champ texte : c'est lui qui attend le nombre.
        const ouvert = await env.ouvrirChamp(cible);
        e.arme = { cible: ouvert || cible, jusque: env.maintenant() + 30000 };
        const t = `${cible.libelle} : dites la valeur.`;
        repondre(t, null, 6000, t, { ...trace, champ: { libelle: cible.libelle, avant: cible.valeur ?? null, apres: null } });
      } else {
        await env.ecrire(cible, valeur);
        e.arme = null;
        const t = `${cible.libelle} : ${typeof valeur === "number" ? valeur.toLocaleString("fr-FR") : valeur}.`;
        repondre(t, null, 6000, t, { ...trace, champ: { libelle: cible.libelle, avant: cible.valeur ?? null, apres: valeur } });
      }
    } catch (err) { const t = err?.message || "Je n'ai pas pu écrire."; repondre(t, null, 6000, `Erreur : ${t}`, { ...trace, champ: { libelle: cible.libelle, avant: cible.valeur ?? null, apres: null } }); }
  };

  // Un nombre dit seul juste après « modifie le loyer » : il va dans le champ ouvert.
  const remplirArme = (seg) => {
    const a = e.arme;
    if (!a || env.maintenant() > a.jusque || !env.champVivant(a.cible)) return false;
    const n = nombreSeul(seg);
    if (n === null) return false;
    e.arme = null;
    const trace = { famille: "champ", decideur: "code", champ: { libelle: a.cible.libelle, avant: a.cible.valeur ?? null, apres: n } };
    Promise.resolve(env.ecrire(a.cible, n))
      .then(() => { const t = `${a.cible.libelle} : ${n.toLocaleString("fr-FR")}.`; repondre(t, null, 6000, t, trace); })
      .catch((err) => { const t = err?.message || "Je n'ai pas pu écrire."; repondre(t, null, 6000, `Erreur : ${t}`, { ...trace, champ: { ...trace.champ, apres: null } }); });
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
      if (c) { e.attente = null; ouvrirCible(c); const t = `J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`; repondre(t, null, 6000, t, { famille: "choix", decideur: "code" }); consommer(); return; }
    }
    const r = comprendreCommande(seg, { cibles: env.cibles(), final: true, compte: env.compte() });
    const trace = { famille: familleDe(r), decideur: "code", cibles: r.candidats || [] };
    if (r.aller || r.modifier) { e.attente = null; agir(r, seg); }
    // « Mets les documents dans le Drive » : c'est l'extension qui lit le mail ouvert.
    else if (r.mission) repondre("Cela se fait depuis le mail : dites-le dans Gmail, l'extension Klocka s'en occupe.", null, 6000, undefined, trace);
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
      if (c && !c.annule) e.silence = env.poser(() => { e.attente = null; ouvrirCible(c); const tx = `J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`; repondre(tx, null, 6000, tx, { famille: "choix", decideur: "code" }); consommer(); }, SILENCE_FIN_MS);
    } else {
      const r = comprendreCommande(seg, { cibles: env.cibles(), compte: env.compte() });
      if (r.aller && r.sur) { agir(r, seg); consommer(); return; }
      if (r.aller || r.modifier) e.silence = env.poser(() => { agir(r, seg); consommer(); }, r.fin ? SILENCE_FIN_MS : r.modifier || r.long ? SILENCE_CHAMP_MS : SILENCE_PAGE_MS);
    }
    e.phrase = env.poser(() => finirPhrase(seg), SILENCE_PHRASE_MS);
  };

  return {
    entendre,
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
