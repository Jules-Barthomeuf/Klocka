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
//   haiku(demande) → { actions, reste, hesite, rien } ou null : ce que Haiku comprend d'une phrase que le code n'explique
//     pas (le délai de 3 s est tenu par env : passé, il rend null) ; page(), dossier() : où l'on est, pour Haiku
//   attendrePage() : après une ouverture, la nouvelle page prête ; surligner(ids) : les champs entre lesquels Haiku hésite
//   effacer() : la carte retirée (une proposition que la phrase suivante n'accepte pas)
//   dossierOuvert() : l'id du dossier ou du projet ouvert à l'écran, ou null
//   montrer({ texte, choix, annulable, duree }) : la carte ; noter(fait, trace) : le journal ; entendu(seg) : la bulle
//   arreter(message) : couper le micro ; reveiller() : la coupure après trois minutes repart
// }
import { creerExecuteur, texteEcriture, valeurNumerique, valeurRefusee } from "./actions-vocales.js";
import { accordDit, aiguiller, choixDuChamp, demandeArret, dossierNomme, ecritureDirecte, finitParNombreEnLettres, nombreSeul, normaliser, ordreNie } from "./commande-vocale.js";

// La phrase est finie après ce silence : elle est aiguillée une fois, entière (16 déc. 2026, Jules : « il va dans un
// dossier au pif au milieu de la phrase »).
export const SILENCE_FIN_MS = 1200;
// Une phrase qui finit par un nombre en lettres (« douze mille… ») attend un peu plus : la suite du nombre vient peut-être.
export const SILENCE_NOMBRE_MS = 1600;
// Une écriture proposée (« Loyer : 12 000 € → 12 500 € ? ») attend « oui », « ok » ou un clic pendant 6 s.
export const PROPOSITION_MS = 6000;
// Haiku : au plus 4 tours pour une phrase (une ouverture, la page relue, la suite), puis on s'arrête.
export const TOURS_HAIKU = 4;
// Un bout de phrase ignoré se recolle au suivant s'il arrive dans ce délai (une hésitation coupe une phrase en deux).
export const RECOLLER_MS = 5000;
// Une phrase qui suit une action de moins de 10 s part à Haiku même sans verbe (« non, 14 000 »).
export const SUITE_MS = 10000;

export function creerEcoute(env) {
  // proposition : les écritures proposées qui attendent « oui » ; choix : les champs surlignés entre lesquels Haiku hésitait, et la valeur qui attend ;
  // vu : les mots déjà traités de la dictée en cours ; arme : le champ ouvert qui attend son nombre ; reste : le bout de
  // phrase ignoré juste avant ; silence : la minuterie ; dernier, motA : la phrase en cours et l'heure de son dernier mot.
  const e = { allume: false, arme: null, choix: null, proposition: null, vu: [], courant: [], silence: null, reste: null, dernier: "", motA: 0, actionA: null };
  const executeur = creerExecuteur(env);

  // La carte et le journal : texte montré ; fait (ce qui est noté, par défaut le texte) ; trace (famille, décideur…).
  const repondre = (texte, { fait = texte, trace = {}, annulable = false, choix = null, duree, proposition = false } = {}) => {
    if (fait) env.noter(fait, trace);
    if (texte) env.montrer({ texte, choix, duree: duree ?? (annulable ? 9000 : 6000), annulable, proposition });
  };
  // Une action du catalogue : faite par l'exécuteur, sa réponse montrée et notée.
  const faire = async (action, trace = {}) => {
    let r;
    try { r = await executeur.executer(action); } catch (err) { r = { ok: false, texte: err?.message || "Je n'ai pas pu le faire.", erreur: true }; }
    if (r.ok) e.actionA = env.maintenant();
    repondre(r.texte, { fait: r.fait ? `${r.texte} → ${r.fait}` : (r.erreur ? `Erreur : ${r.texte}` : r.texte), trace: { ...trace, ...(r.champ ? { champ: r.champ } : {}) }, annulable: !!r.annulable });
    return r;
  };

  // Ce que Haiku voit de l'écran : les champs (sans l'élément de la page), les dossiers, les dernières actions.
  const ecranPourHaiku = () => ({
    page: env.page?.() || "",
    dossier: env.dossier?.() || "",
    champs: env.champs().map((c) => ({ id: c.id, libelle: c.libelle, valeur: c.valeur ?? "", ...(c.verrouille ? { verrouille: true } : {}) })),
    cibles: env.cibles().map((c) => ({ genre: c.genre, id: c.id, titre: c.titre })),
    dernieres: executeur.dernieres(5),
  });

  // Ce que Haiku comprend d'une phrase que le code n'explique pas : des actions du catalogue, faites dans l'ordre. Après
  // une ouverture, la page est attendue, ses champs relus, et Haiku TOUJOURS rappelé avec la phrase entière et ce qui est
  // déjà fait (16 déc. 2026, Jules : n° 20, Haiku mettait l'écriture après l'ouverture sans rien dans « reste ») ; on
  // s'arrête quand il n'a plus rien à faire, ou après 4 tours.
  const ouvertIci = () => env.dossierOuvert?.() ?? null;
  const demanderHaiku = async (phrase, raison) => {
    const faites = []; // ce qui est fait pour cette phrase : { type, id, resume }
    // Négation (16 déc. 2026, Jules) : le verbe de l'ordre est nié, aucune action de Haiku ne passe.
    const nie = ordreNie(phrase);
    // Bon dossier (même jour) : la phrase nomme-t-elle un autre dossier que celui qui est ouvert ? Le dossier visé est
    // retenu ; juste avant chaque écriture, le dossier ouvert doit être celui-là.
    const nomme = dossierNomme(phrase, { cibles: env.cibles(), ouvert: ouvertIci(), champs: env.champs() });
    const vise = nomme?.autre ? nomme.autre.id : ouvertIci();
    const ecritureBloquee = () => !!(nomme?.inconnu || nomme?.ambigu) || ouvertIci() !== vise;
    for (let tour = 1; tour <= TOURS_HAIKU; tour += 1) {
      const trace = { famille: "haiku", decideur: "haiku", raison: tour > 1 ? `suite (tour ${tour})` : raison };
      let rep;
      try { rep = await env.haiku({ phrase, faites: faites.map(({ type, id, resume }) => ({ type, id, resume })), ...ecranPourHaiku() }); } catch { rep = null; }
      // Pas de réponse en 3 s, ou une réponse refusée par le serveur : rien n'est écrit.
      if (!rep || rep.invalide) { repondre("", { fait: rep ? `Haiku : refusé (${rep.invalide})` : "Haiku : pas de réponse", trace }); return; }
      if (nie) { repondre("", { fait: (rep.actions?.length || rep.hesite) ? "Haiku : ordre nié, rien fait" : "Haiku : rien", trace }); return; }
      // Ce qui est déjà fait n'est pas refait (une ouverture redemandée au tour suivant).
      const actions = (Array.isArray(rep.actions) ? rep.actions : []).filter((a) => !faites.some((f) => f.type === a.type && f.id === (a.id ?? a.page) && f.valeur === a.valeur));
      let ouvert = false;
      const proposees = [];
      for (let a of actions) {
        if (a.type === "modifier_champ" && ecritureBloquee()) {
          // Un autre dossier, connu, dans un ordre clair : il est ouvert d'abord, l'écriture se fera dedans au tour suivant.
          // Une remarque, un nom inconnu ou ambigu : rien n'est écrit ni proposé dans le dossier ouvert.
          if (!nomme?.autre || ouvertIci() === vise || !ecritureDirecte(phrase, env.champs()) || ouvert) continue;
          a = { type: nomme.autre.genre === "projet" ? "ouvrir_projet" : "ouvrir_dossier", id: nomme.autre.id };
          if (faites.some((f) => f.type === a.type && f.id === a.id)) continue;
        }
        // Double verrou (16 déc. 2026, Jules) : Haiku voit un ordre ET la phrase a la forme d'un ordre d'écriture
        // (« mets… », « le loyer est de 12 500 ») ; sinon l'écriture est proposée, pas faite.
        if (a.type === "modifier_champ" && !ecritureDirecte(phrase, env.champs())) {
          const c = env.champs().find((x) => x.id === a.id);
          if (c && !c.verrouille && !valeurRefusee(c, a.valeur, phrase) && valeurNumerique(c.valeur) !== a.valeur) proposees.push({ ...a, dit: phrase, texte: texteEcriture(c, a.valeur) });
          continue;
        }
        // Le nombre écrit doit être dans ce que la personne a dit (la phrase entière, pas la reformulation de Haiku).
        const r = await faire(a.type === "modifier_champ" ? { ...a, dit: phrase } : a, trace);
        if (!r.ok) return;
        faites.push({ type: a.type, id: a.id ?? a.page, valeur: a.valeur, resume: r.fait || r.texte });
        if (/^ouvrir_/.test(a.type)) { ouvert = true; break; }
      }
      if (rep.hesite?.ids?.length >= 2 && !ecritureBloquee()) {
        // Deux champs possibles : rien n'est écrit ; ils sont surlignés et la phrase suivante dit lequel.
        const champs = rep.hesite.ids.map((id) => env.champs().find((c) => c.id === id)).filter(Boolean);
        if (champs.length < 2) return;
        e.choix = { champs, valeur: rep.hesite.valeur, dit: phrase, vise, jusque: env.maintenant() + 30000 };
        env.surligner?.(champs.map((c) => c.id));
        repondre(`${champs.map((c) => c.libelle).join(" ou ")} ? Dites lequel.`, { fait: "Haiku hésite", trace: { ...trace, cibles: champs.map((c) => ({ titre: c.libelle })) }, choix: champs.map((c) => ({ titre: c.libelle })) });
        return;
      }
      if (proposees.length) {
        e.proposition = { actions: proposees, vise, jusque: env.maintenant() + PROPOSITION_MS };
        const texte = `${proposees.map((p) => p.texte).join(" ; ")} ?`;
        repondre(texte, { fait: `proposé : ${texte}`, trace, duree: PROPOSITION_MS, proposition: true });
        return;
      }
      if (!ouvert) { if (!faites.length) repondre("", { fait: "Haiku : rien", trace }); return; }
      // Une page s'est ouverte : la nouvelle page, ses champs, puis Haiku pour ce qui resterait de la phrase.
      await env.attendrePage?.();
    }
  };

  // « Oui », « ok » ou le clic : les écritures proposées sont faites (le double verrou est levé par la personne).
  const accepter = async () => {
    const p = e.proposition;
    e.proposition = null;
    if (!p || env.maintenant() > p.jusque) return false;
    // Le dossier a changé depuis la proposition : rien n'est écrit.
    if (ouvertIci() !== p.vise) { repondre("Le dossier a changé : je n'écris rien.", { trace: { famille: "champ", decideur: "code" } }); return true; }
    for (const a of p.actions) {
      const r = await faire({ type: "modifier_champ", id: a.id, valeur: a.valeur, dit: a.dit }, { famille: "champ", decideur: "haiku", raison: "proposition acceptée" });
      if (!r.ok) break;
    }
    return true;
  };

  // La réponse à « Loyer ou Indexation ? » : le champ choisi reçoit la valeur qui attendait.
  const repondreAuChoix = async (seg) => {
    const ch = e.choix;
    e.choix = null;
    env.surligner?.([]);
    const c = choixDuChamp(seg, ch.champs);
    if (!c) return false;
    if (c.annule) { repondre("D'accord, je n'écris rien.", { fait: "choix annulé", trace: { famille: "champ", decideur: "code" } }); return true; }
    if (ouvertIci() !== ch.vise) { repondre("Le dossier a changé : je n'écris rien.", { trace: { famille: "champ", decideur: "code" } }); return true; }
    await faire({ type: "modifier_champ", id: c.id, valeur: ch.valeur, dit: ch.dit }, { famille: "champ", decideur: "code" });
    return true;
  };

  // La phrase finie : le code, Haiku, ou rien.
  const finir = async (seg) => {
    if (!e.allume) return;
    e.vu = e.courant;
    env.entendu("");
    const maintenant = env.maintenant();
    const phrase = e.reste && maintenant - e.reste.a < RECOLLER_MS + SILENCE_FIN_MS ? `${e.reste.texte} ${seg}` : seg;
    e.reste = null;
    // Une proposition affichée : « oui » l'applique ; toute autre phrase l'efface, puis est traitée comme une autre.
    if (e.proposition) {
      if (maintenant <= e.proposition.jusque && accordDit(seg)) { await accepter(); return; }
      e.proposition = null;
      env.effacer?.();
    }
    // La réponse à une hésitation de Haiku (« le loyer », « le deuxième ») ; sinon la phrase est traitée comme une autre.
    if (e.choix && maintenant <= e.choix.jusque && await repondreAuChoix(seg)) return;
    if (e.choix) { e.choix = null; env.surligner?.([]); }
    // Un nombre dit seul juste après « modifie le loyer » : il va dans le champ ouvert.
    const a = e.arme;
    if (a && maintenant <= a.jusque && env.champVivant(a.cible) && nombreSeul(seg) !== null) {
      e.arme = null;
      await faire({ type: "modifier_champ", id: a.cible.id, valeur: nombreSeul(seg), dit: seg }, { famille: "champ", decideur: "code" });
      return;
    }
    const r = aiguiller(phrase, { cibles: env.cibles(), champs: env.champs(), compte: env.compte(), depuisAction: e.actionA === null ? null : maintenant - e.actionA });
    if (r.code) {
      e.arme = null;
      for (const action of r.code) {
        const fait = await faire(action.type === "modifier_champ" ? { ...action, dit: phrase } : action, { famille: r.famille, decideur: "code", cibles: r.candidats || [] });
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
    e.silence = env.poser(() => { finir(seg); }, finitParNombreEnLettres(seg) ? SILENCE_NOMBRE_MS : SILENCE_FIN_MS);
  };

  return {
    entendre,
    /**
     * Une phrase entière, déjà finie, comme si elle venait d'être dite (18 déc. 2026, Jules : les phrases toutes
     * faites lues sur les lèvres, src/components/pilote/LecteurLevres.jsx). Micro allumé ou non.
     */
    async phrase(texte) {
      const seg = String(texte || "").trim();
      if (!seg) return;
      const avant = e.allume;
      e.allume = true;
      e.dernier = seg;
      e.motA = env.maintenant();
      env.oter(e.silence);
      try { await finir(seg); } finally { e.allume = avant; }
    },
    /** Le clic sur une proposition (« Loyer : 12 000 € → 12 500 € ? »). */
    accepter,
    /** Le bouton « Annuler » de la carte. */
    annuler: () => faire({ type: "annuler" }, { famille: "annuler", decideur: "code" }),
    /** Les dernières actions faites. */
    dernieres: (n) => executeur.dernieres(n),
    /** Le micro s'allume : une dictée neuve. */
    allumer() { e.allume = true; e.vu = []; e.courant = []; e.reste = null; e.choix = null; e.proposition = null; },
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
