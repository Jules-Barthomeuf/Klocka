import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Plus, SquareTerminal, Undo2, X } from "lucide-react";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { comprendreExplication, codeCommande, prixTape, proposeesRestantes, toutesLesCommandes, trouverCommande, valeurCommande } from "@/lib/simulateur-commandes";
import { decimal, milliers } from "@/lib/chiffres";
import { CLES_SCENARIO, instantane, parametresAvec, questionDite, reglagesPourCible, resumeScenario } from "@/lib/simulateur-cible";
import { createPortal } from "react-dom";

// Les commandes personnalisées du simulateur (23 déc. 2026, Jules : « on écrit RDT1 et ça affiche le rendement en année 1
// à l'écran, souligné ou entouré ; on paramètre la commande à gauche et ce qu'elle fait à droite »). Pour l'équipe et les
// mandataires (SimulateurCadre). Sans IA : src/lib/simulateur-commandes.js lit l'explication.
// 26 déc. 2026, Jules : « ça doit être un onglet comme les autres ; quand on clique dessus, une pop-up avec notre design ;
// un champ où on peut écrire, on ne comprend pas » : une pastille « Commandes » parmi les vues ouvre la fenêtre (la
// commande à gauche, ce qu'elle signifie à droite, « Afficher ») ; la commande se tape au clavier, n'importe où sur le
// simulateur, et une petite bulle montre ce qu'on tape. « ça entoure une fois et ça disparaît au bout de 2 secondes » :
// le trait seul, le chiffre reste.
// Même jour, après la planche des trois fenêtres (« mets le B ») : un petit menu sous la pastille, sans voile, chaque ligne
// modifiable sur place.

// Le fond des cartes du simulateur (Champs principaux, Financement… : CARTE_SECTION de SimControlRail), posé sur le fond de
// la page, opaque, pour rester lisible au-dessus des blocs (26 déc. 2026, Jules : « le fond de notre centre de commande comme les
// panneaux Champs, Financement »). En clair, `.k-sim-carte` prend la surface pleine, comme ces cartes.
export const CARTE_COMMANDES = "k-sim-carte rounded-[18px] shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06),0_18px_40px_rgb(0_0_0/0.35)]";
// Le voile des panneaux de gauche, tel quel (26 déc. 2026, Jules : « avec un voile comme Champs principaux ; là c'est
// opaque ») : `encre` 5,5 % transparent, le fond de page et le halo passent au travers ; un flou fort derrière pour que
// le texte de dessous ne se lise pas.
export const FOND_COMMANDES = { background: "rgb(var(--k-encre-rgb) / 0.055)", backdropFilter: "blur(40px)", WebkitBackdropFilter: "blur(40px)" };

const UNITE = { "€": " €", "%": " %", ans: " ans" };
// Le signe moins se garde (milliers rend la valeur absolue) : « −838 € ».
const valeurLue = (v, unite) => (unite === "%" ? decimal(v, 2).replace("-", "−") : unite === "ans" ? String(v) : `${Number(v) < 0 ? "−" : ""}${milliers(v)}`) + (UNITE[unite] || "");

/** Ce que tape la personne, lu : une question (CF1T200), une commande, un prix, ou rien encore. */
function lecture(brut, commandes) {
  if (!brut) return null;
  const code = codeCommande(brut);
  const t = trouverCommande(brut, commandes); // le texte tapé, virgule comprise (R6,5)
  if (t) return { genre: "commande", t };
  const q = questionDite(brut, commandes);
  if (q) return { genre: "question", q };
  const prix = prixTape(code);
  if (prix) return { genre: "prix", prix };
  return { genre: "rien" };
}

/** La pastille « Commandes », son menu, la frappe au clavier (en bas au centre) et la réponse aux questions.
 *  `onLancer(trouvee)` : une commande comprise ; `onChange(cle, valeur)` : poser un réglage (prix, Appliquer). */
export function SimCommandesOnglet({ onLancer, onChange, parametres, accueil = false }) {
  const { prefs, changer } = usePersonnalisation();
  const commandes = prefs.sim_commandes || [];
  const [ouvert, setOuvert] = useState(false);
  const pastille = useRef(null);
  const [frappe, setFrappe] = useState("");
  const [note, setNote] = useState(null);
  const [question, setQuestion] = useState(null); // { q, id }
  // Les siennes d'abord, puis les proposées d'office (26 déc. 2026).
  const courantes = useRef(commandes);
  courantes.current = toutesLesCommandes(commandes);
  const rappels = useRef({});
  rappels.current = { onLancer, onChange };
  const params = useRef(parametres);
  params.current = parametres;

  // Les scénarios testés et le retour en arrière (26 déc. 2026, Jules : « un bouton revenir en arrière ; voir les
  // scénarios testés, les trucs déjà faits ») : chaque réglage posé par une commande (Appliquer, prix tapé) garde l'état
  // d'avant et d'après ; le premier ajoute « Au départ ». Pour la visite seulement, rien d'enregistré.
  const [scenarios, setScenarios] = useState([]);
  const [pile, setPile] = useState([]); // les états d'avant, pour revenir en arrière
  const poserEtat = (etat) => {
    const actuel = instantane(params.current);
    for (const k of CLES_SCENARIO) if (etat[k] !== actuel[k]) rappels.current.onChange?.(k, etat[k]);
  };
  const appliquer = (cle, valeur, libelle) => {
    const p = params.current;
    const avant = instantane(p);
    const apres = instantane(parametresAvec(p, cle, valeur));
    setPile((l) => [...l, avant].slice(-50));
    setScenarios((l) => {
      const depart = l.length ? [] : [{ id: "depart", libelle: "Au départ", etat: avant, resume: resumeScenario(p) }];
      return [...depart, ...l, { id: `${cle}-${Date.now()}`, libelle, etat: apres, resume: resumeScenario({ ...p, ...apres }) }].slice(-30);
    });
    poserEtat(apres);
  };
  const revenirEnArriere = () => {
    if (!pile.length) return;
    poserEtat(pile[pile.length - 1]);
    setPile((l) => l.slice(0, -1));
    setNote("Retour en arrière");
  };
  const revenirA = (sc) => { setPile((l) => [...l, instantane(params.current)].slice(-50)); poserEtat(sc.etat); setNote(`Scénario repris : ${sc.libelle}`); };
  const historique = { scenarios, peutRevenir: pile.length > 0, revenirEnArriere, revenirA, actuel: instantane(parametres || {}) };

  const lancer = (brut) => {
    const l = lecture(brut, courantes.current);
    if (l?.genre === "commande") {
      if (!l.t.comprise.ok) { setNote(`${l.t.code} : ${l.t.comprise.raison}`); return false; }
      // Une commande de recherche (R7, « les réglages pour un rendement de 7 % ») ouvre la même réponse que CF1T200.
      if (l.t.comprise.recherche) {
        if (l.t.comprise.cible == null) { setNote(`${l.t.code} : ajoutez la valeur au bout, par exemple ${l.t.code}7`); return false; }
        setQuestion({ q: { base: l.t, cible: l.t.comprise.cible, libelleCible: l.t.comprise.libelleCible, code: l.t.code }, id: Date.now() }); setNote(null); return true;
      }
      rappels.current.onLancer?.(l.t); setNote(null); return true;
    }
    // « CF1T200 » : les réglages qui y mènent (26 déc. 2026, Jules).
    if (l?.genre === "question") { setQuestion({ q: l.q, id: Date.now() }); setNote(null); return true; }
    // Un prix tapé (450000, 450K, 2M) pose le prix négocié FAI.
    if (l?.genre === "prix" && rappels.current.onChange) { appliquerRef.current("prixBienNegocie", l.prix, `Prix négocié FAI à ${milliers(l.prix)} €`); setNote(`Prix négocié FAI : ${milliers(l.prix)} €`); return true; }
    setNote(`${codeCommande(brut)} : commande inconnue`);
    return false;
  };
  const lancerRefFn = useRef(lancer);
  lancerRefFn.current = lancer;
  const appliquerRef = useRef(appliquer);
  appliquerRef.current = appliquer;

  // La frappe au clavier, hors d'un champ et menu fermé : lettres, chiffres, virgule et point s'ajoutent ; Entrée lance ;
  // Échap ou Retour arrière effacent.
  const tampon = useRef("");
  const minuterie = useRef(null);
  useEffect(() => {
    if (ouvert) return undefined;
    const poser = (v) => { tampon.current = v; setFrappe(v); };
    const finir = () => { clearTimeout(minuterie.current); poser(""); };
    const touche = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const cible = e.target;
      if (cible?.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      const k = e.key;
      if (k === "Enter" && tampon.current) { e.preventDefault(); const v = tampon.current; finir(); lancerRefFn.current(v); return; }
      if ((k === "Escape" || k === "Backspace") && tampon.current) { e.preventDefault(); if (k === "Escape") finir(); else poser(tampon.current.slice(0, -1)); setNote(null); return; }
      const signe = /^[.,]$/.test(k) && /\d$/.test(tampon.current);
      if ((!/^[a-zA-Z0-9]$/.test(k) && !signe) || tampon.current.length >= 20) return;
      e.preventDefault();
      const v = (tampon.current + k).toUpperCase();
      poser(v);
      setNote(null);
      // Rien ne part seul (26 déc. 2026, Jules : « il faut qu'on appuie sur Entrée ») : la frappe attend Entrée, et
      // s'efface après 20 s sans touche.
      clearTimeout(minuterie.current);
      minuterie.current = setTimeout(finir, 20000);
    };
    window.addEventListener("keydown", touche);
    return () => { window.removeEventListener("keydown", touche); clearTimeout(minuterie.current); };
  }, [ouvert]);

  // Une note s'efface seule.
  useEffect(() => {
    if (!note) return undefined;
    const m = setTimeout(() => setNote(null), 3500);
    return () => clearTimeout(m);
  }, [note]);

  const lu = lecture(frappe, courantes.current);
  const bas = typeof document !== "undefined" && createPortal(
    <div className="pointer-events-none fixed z-[60] flex -translate-x-1/2 flex-col items-center gap-3"
      style={{ left: "calc(50% + var(--k-barre-largeur, 0px) / 2)", bottom: "calc(1.75rem + var(--k-sim-vues-bas, 0px))" }}>
      {question && <ReponseQuestion key={question.id} q={question.q} parametres={parametres} historique={historique}
        onAppliquer={(l) => appliquer(l.cle, l.valeur, `${l.libelle} à ${valeurLue(l.valeur, l.unite)} (${question.q.code})`)} onFermer={() => setQuestion(null)} />}
      {(frappe || note) && !ouvert && (
        <div role="status" aria-live="polite" className={`${CARTE_COMMANDES} pointer-events-auto flex h-12 max-w-[min(560px,calc(100vw-32px))] items-center gap-3 whitespace-nowrap rounded-full px-5 duration-150 animate-in fade-in-0 slide-in-from-bottom-2`} style={FOND_COMMANDES}>
          <SquareTerminal className="h-4 w-4 flex-none text-ardoise" strokeWidth={2.2} aria-hidden="true" />
          {frappe ? (
            <>
              <span className="font-titre text-[18px] tracking-[0.02em] text-encre">{frappe}</span>
              <span className="truncate text-[13.5px] text-ardoise">
                {lu?.genre === "question" ? `${lu.q.base.comprise.lecture.split(" · ")[0]} à ${valeurLue(lu.q.cible, lu.q.base.comprise.indicateur.unite)} : les réglages`
                  : lu?.genre === "prix" ? `Prix négocié FAI à ${milliers(lu.prix)} €`
                  : lu?.genre === "commande" ? (!lu.t.comprise.ok ? lu.t.comprise.raison
                    : lu.t.comprise.recherche ? (lu.t.comprise.libelleCible ? `${lu.t.comprise.lecture.split(" · ")[0]} ${lu.t.comprise.libelleCible} : les réglages`
                      : lu.t.comprise.lecture.replace(" · réglages pour ", " à ").replace(" · ", " : ") + (lu.t.comprise.cible != null ? " : les réglages" : ""))
                    : lu.t.comprise.lecture.split(" · ")[0])
                  : "…"}
              </span>
              <kbd className="ml-1 rounded-[6px] bg-relief px-1.5 py-0.5 font-sans text-[11.5px] text-ardoise">Entrée</kbd>
            </>
          ) : <span className="truncate text-[13.5px] text-craie">{note}</span>}
        </div>
      )}
    </div>,
    document.body,
  );

  return (
    <div className="relative flex-none">
      <button ref={pastille} type="button" data-pastille-commandes onClick={() => setOuvert((o) => !o)} aria-haspopup="dialog" aria-expanded={ouvert} aria-pressed={ouvert} className="k-pastille-ronde"
        title="Vos commandes : tapez-les au clavier sur le simulateur (RDT1, CF1T200), ou ouvrez la liste.">
        <SquareTerminal strokeWidth={2.4} />Commandes
      </button>
      {bas}
      {ouvert && <MenuCommandes ancre={pastille} onFermer={() => setOuvert(false)} historique={historique} />}
      {accueil && !prefs.sim_commandes_vu && !ouvert && (
        <AccueilCommandes ancre={pastille} onFermer={(voir) => { changer({ sim_commandes_vu: true }); if (voir) setOuvert(true); }} />
      )}
    </div>
  );
}

/** Sous la pastille, sans jamais sortir de l'écran (28 déc. 2026, Jules : « problème de layout », la carte coupée à droite
 *  quand la pastille est à droite de la page) : posé dans le body, en `fixed`, recalé sur la fenêtre. */
function useSousLaPastille(ancre, largeur) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const poser = () => {
      const r = ancre.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(largeur, window.innerWidth - 32);
      setPos({ top: r.bottom + 8, left: Math.max(16, Math.min(r.left, window.innerWidth - w - 16)), width: w });
    };
    poser();
    window.addEventListener("resize", poser);
    window.addEventListener("scroll", poser, true);
    return () => { window.removeEventListener("resize", poser); window.removeEventListener("scroll", poser, true); };
  }, [ancre, largeur]);
  return pos;
}

// La première visite d'un admin (28 déc. 2026, Jules : « l'explication des commandes et pourquoi c'est mieux, uniquement
// pour les admins ») : une carte sous la pastille, au voile des commandes, une seule fois (préférence `sim_commandes_vu`).
const EXEMPLES_ACCUEIL = [
  ["RDT1", "Le rendement de l'année 1, entouré à l'écran"],
  ["R7", "Les réglages pour 7 % de rendement : quel prix, quel loyer, quel apport"],
  ["CF1T200", "Ce qu'il faut pour 200 € de cash-flow par mois en année\u00a01"],
  ["450K", "Le prix négocié posé à 450 000 €"],
];
const POURQUOI_ACCUEIL = [
  "Plus vite que les curseurs : la réponse en quelques touches, devant le client, sans chercher dans les blocs.",
  "Le calcul à l'envers : tu donnes l'objectif, le simulateur trouve le prix, le loyer ou l'apport qui y mène.",
  "Chaque essai est gardé dans Scénarios, et on revient en arrière d'un\u00a0clic.",
  "Tes propres codes, écrits en français, avec «\u00a0Nouvelle commande\u00a0».",
];

function AccueilCommandes({ ancre, onFermer }) {
  const pos = useSousLaPastille(ancre, 440);
  // Un temps avant d'apparaître : les préférences du compte arrivent, la page se pose.
  const [pret, setPret] = useState(false);
  useEffect(() => { const m = setTimeout(() => setPret(true), 900); return () => clearTimeout(m); }, []);
  useEffect(() => {
    if (!pret) return undefined;
    const echap = (e) => { if (e.key === "Escape") onFermer(false); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [pret, onFermer]);
  if (!pret || !pos) return null;
  return createPortal(
    <section role="dialog" aria-label="Les commandes du simulateur"
      className={`${CARTE_COMMANDES} fixed z-[65] max-h-[calc(100vh-24px)] overflow-y-auto p-2 duration-300 animate-in fade-in-0 slide-in-from-top-1`} style={{ ...FOND_COMMANDES, ...pos }}>
      <div className="px-3 pb-1 pt-2">
        <p className="m-0 font-titre text-[19px] leading-[26px] text-encre">Les commandes du simulateur</p>
        <p className="m-0 mt-1 text-[13.5px] leading-5 text-ardoise">Tape un code au clavier, n'importe où sur la page, puis Entrée.</p>
      </div>
      <div className="mt-1">
        {EXEMPLES_ACCUEIL.map(([code, sens]) => (
          <div key={code} className="grid grid-cols-[76px_minmax(0,1fr)] items-baseline gap-3 px-3 py-1.5">
            <span className="text-[14px] font-medium text-encre">{code}</span>
            <span className="text-[13.5px] leading-5 text-craie">{sens}</span>
          </div>
        ))}
      </div>
      <p className="m-0 px-3 pb-1 pt-3 text-[11px] uppercase tracking-[.14em] text-brume">Pourquoi c'est mieux</p>
      <ul className="m-0 list-none p-0">
        {POURQUOI_ACCUEIL.map((t) => (
          <li key={t} className="flex gap-2.5 px-3 py-1 text-[13.5px] leading-5 text-craie">
            <span aria-hidden="true" className="mt-[8px] h-1 w-1 flex-none rounded-full bg-ardoise" />{t}
          </li>
        ))}
      </ul>
      <div className="mx-1 mt-2 flex items-center justify-end gap-1.5 border-t border-trait px-2 pt-2">
        <button type="button" onClick={() => onFermer(true)} className="h-8 rounded-full px-3 text-[13px] text-craie hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>Voir les commandes</button>
        <button type="button" onClick={() => onFermer(false)} className="k-btn k-btn--principal !h-8 !px-4 !text-[13px] font-medium">Compris</button>
      </div>
    </section>,
    document.body,
  );
}

/** La réponse à une question (CF1T200) : pour chaque réglage pris seul, la valeur qui donne la cible, et « Appliquer ».
 *  Recalculée quand le simulateur change (un réglage appliqué, un curseur bougé). */
function ReponseQuestion({ q, parametres, historique, onAppliquer, onFermer }) {
  const [r, setR] = useState(null);
  const [voirScenarios, setVoirScenarios] = useState(false);
  useEffect(() => {
    const m = setTimeout(() => setR(reglagesPourCible(q.base.comprise, parametres, q.cible)), 120);
    return () => clearTimeout(m);
  }, [q, parametres]);
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape" && !e.target?.closest?.("input, textarea")) onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  const unite = q.base.comprise.indicateur.unite;
  const nom = q.base.comprise.lecture.split(" · ")[0];
  const viser = q.libelleCible || `à ${valeurLue(q.cible, unite)}`;
  return (
    <section aria-label={`Pour ${nom} ${viser}`} className={`${CARTE_COMMANDES} pointer-events-auto w-[min(540px,calc(100vw-32px))] p-2 duration-200 animate-in fade-in-0 slide-in-from-bottom-2`} style={FOND_COMMANDES}>
      <div className="flex items-start gap-3 px-3 pb-2 pt-2">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[15px] leading-[21px] text-encre">{nom} {viser}</p>
          <p className="m-0 mt-0.5 text-[12.5px] text-ardoise">{r?.actuel != null && !r.erreur ? `Aujourd'hui : ${valeurLue(Math.round(r.actuel * 100) / 100, unite)} · un réglage à la fois` : "Je cherche…"}</p>
        </div>
        <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:bg-relief hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
      </div>
      {r?.erreur && <p className="m-0 px-3 pb-3 text-[13.5px] text-alerte">{r.erreur}</p>}
      {r?.leviers?.map((l) => (
        <div key={l.cle} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-[12px] px-3 py-2 hover:bg-encre/[0.04]">
          <div className="min-w-0">
            <div className="truncate text-[14px] text-encre">{l.libelle}</div>
            <div className="truncate text-[12.5px] text-ardoise">aujourd'hui {valeurLue(l.actuel, l.unite)}</div>
          </div>
          {l.atteint ? (
            <>
              <div className="text-right">
                <div className="font-titre text-[18px] leading-[22px] text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>{valeurLue(l.valeur, l.unite)}</div>
                <div className="text-[12px] text-ardoise">donne {valeurLue(Math.round(l.obtenu * 100) / 100, unite)}</div>
              </div>
              {l.deja
                ? <span className="w-[86px] text-center text-[12.5px] text-ardoise">déjà là</span>
                : <button type="button" onClick={() => onAppliquer(l)} className="k-btn k-btn--secondaire !h-8 w-[86px] !px-3 !text-[13px]">Appliquer</button>}
            </>
          ) : (
            <span className="col-span-2 text-right text-[12.5px] text-brume">hors d'atteinte</span>
          )}
        </div>
      ))}
      {voirScenarios && <ListeScenarios historique={historique} />}
      <PiedHistorique historique={historique} voir={voirScenarios} onVoir={() => setVoirScenarios((v) => !v)} />
    </section>
  );
}

/** Le pied : « Revenir en arrière » et « Scénarios testés · N ». */
function PiedHistorique({ historique, voir, onVoir }) {
  const n = historique.scenarios.length;
  return (
    <div className="mx-1 mt-1 flex items-center justify-between gap-2 border-t border-trait px-2 pt-2">
      <button type="button" onClick={historique.revenirEnArriere} disabled={!historique.peutRevenir}
        className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] text-craie hover:bg-relief hover:text-encre disabled:pointer-events-none disabled:opacity-40" style={{ background: "transparent" }}>
        <Undo2 className="h-3.5 w-3.5" strokeWidth={2.2} />Revenir en arrière
      </button>
      {n > 0 && (
        <button type="button" onClick={onVoir} aria-expanded={voir}
          className="inline-flex h-8 items-center rounded-full px-2.5 text-[13px] text-craie hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>
          {voir ? "Masquer les scénarios" : `Scénarios testés · ${n}`}
        </button>
      )}
    </div>
  );
}

/** Les scénarios testés : ce qui a été posé, ce que ça donne ; un clic y revient. Celui affiché est marqué. */
function ListeScenarios({ historique }) {
  const egal = (a, b) => CLES_SCENARIO.every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 0.5);
  return (
    <div className="mt-1">
      {historique.scenarios.map((sc) => {
        const ici = egal(sc.etat, historique.actuel);
        return (
          <button key={sc.id} type="button" onClick={() => !ici && historique.revenirA(sc)} aria-current={ici ? "true" : undefined}
            className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[12px] px-3 py-2 text-left transition-colors ${ici ? "bg-relief" : "hover:bg-encre/[0.04]"}`} style={ici ? undefined : { background: "transparent" }}>
            <span className="min-w-0">
              <span className="block truncate text-[13.5px] text-encre">{sc.libelle}</span>
              <span className="block truncate text-[12px] text-ardoise">
                cash-flow {valeurLue(sc.resume.cashFlowMois, "€")}/mois · rendement {valeurLue(sc.resume.rendement, "%")} · TRI {valeurLue(sc.resume.tri, "%")}
              </span>
            </span>
            <span className="text-[12px] text-ardoise">{ici ? "affiché" : "revenir"}</span>
          </button>
        );
      })}
    </div>
  );
}

const CHAMP = "h-9 w-full rounded-[12px] border-0 bg-relief px-2.5 text-encre outline-none placeholder:text-brume focus:bg-encre/[0.16] max-md:text-[16px]";

/** Une commande ouverte sur place : son code, ce qu'elle affiche, ce que le simulateur en comprend ; Supprimer et OK. */
function LigneEnModif({ c, nouveau = false, propose = false, autres, onOk, onSupprimer, onAnnuler }) {
  const [t, setT] = useState(c);
  const code = codeCommande(t.commande);
  const comprise = comprendreExplication(t.explication);
  const doublon = !!code && autres.some((x) => codeCommande(x.commande) === code);
  const pret = !!code && comprise.ok && !doublon;
  const touche = (e) => {
    if (e.key === "Enter" && pret) { e.preventDefault(); onOk(t); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onAnnuler(); }
  };
  return (
    <div className="rounded-[12px] bg-encre/[0.05] px-3 pb-3 pt-2.5">
      <div className="grid grid-cols-[70px_minmax(0,1fr)] gap-2">
        <input autoFocus={nouveau} value={t.commande} onChange={(e) => setT({ ...t, commande: e.target.value.slice(0, 16) })} onKeyDown={touche}
          aria-label="Commande" placeholder="RDT1" spellCheck={false} autoComplete="off" className={`${CHAMP} text-[14px] font-medium uppercase placeholder:normal-case placeholder:font-normal`} />
        <input autoFocus={!nouveau} value={t.explication} onChange={(e) => setT({ ...t, explication: e.target.value.slice(0, 200) })} onKeyDown={touche}
          aria-label="Ce qu'elle affiche" placeholder="Le rendement en année 1" className={`${CHAMP} text-[13.5px]`} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className={`min-w-0 truncate text-[12.5px] ${doublon || (t.explication.trim() && !comprise.ok) ? "text-alerte" : "text-ardoise"}`}
          title={doublon ? undefined : comprise.ok ? comprise.lecture : comprise.raison}>
          {doublon ? `${code} existe déjà` : comprise.ok ? comprise.lecture : t.explication.trim() ? comprise.raison : "Dis ce qu'elle affiche"}
        </span>
        <span className="flex flex-none items-center gap-1.5">
          <button type="button" onClick={nouveau || propose ? onAnnuler : onSupprimer} className="h-[30px] rounded-full px-3 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
            {nouveau || propose ? "Annuler" : "Supprimer"}
          </button>
          <button type="button" onClick={() => onOk(t)} disabled={!pret} className="k-btn k-btn--principal !h-[30px] !px-3.5 !text-[13px] font-medium">OK</button>
        </span>
      </div>
    </div>
  );
}

/** Le petit menu sous la pastille (version B de la planche, 26 déc. 2026, Jules : « mets le B ») : une ligne par commande,
 *  le code puis ce qu'elle affiche ; un clic l'ouvre sur place ; « Nouvelle commande » au pied. */
function MenuCommandes({ ancre, onFermer, historique }) {
  const pos = useSousLaPastille(ancre, 420);
  const { prefs, changer } = usePersonnalisation();
  const commandes = (prefs.sim_commandes || []).filter((c) => codeCommande(c.commande));
  const proposees = proposeesRestantes(commandes);
  // « t:<index> » une des siennes ouverte, « p:<code> » une proposée ouverte (OK la fait sienne), ou « nouveau ».
  const [modif, setModif] = useState(null);
  // Deux onglets en tête (26 déc. 2026, Jules : « deux menus en haut, Scénarios et Commandes ; on arrive sur Commandes »).
  const [onglet, setOnglet] = useState("commandes");
  const nbScenarios = historique?.scenarios.length || 0;
  const panneau = useRef(null);
  useEffect(() => {
    const clic = (e) => { if (panneau.current && !panneau.current.contains(e.target) && !e.target.closest?.("[data-pastille-commandes]")) onFermer(); };
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("mousedown", clic);
    window.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", clic); window.removeEventListener("keydown", echap); };
  }, [onFermer]);
  const poser = (liste) => changer({ sim_commandes: liste });
  const propre = (t) => ({ commande: codeCommande(t.commande), explication: t.explication.trim() });
  const ligne = (c, cle) => (
    <button key={cle} type="button" onClick={() => setModif(cle)} title="Modifier"
      className="grid w-full grid-cols-[70px_minmax(0,1fr)] items-baseline gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors hover:bg-relief" style={{ background: "transparent" }}>
      <span className="truncate text-[14px] font-medium text-encre">{codeCommande(c.commande)}</span>
      <span className={`truncate text-[13.5px] ${comprendreExplication(c.explication).ok ? "text-ardoise" : "text-alerte"}`}>{c.explication || "Rien d'écrit"}</span>
    </button>
  );
  const titre = (mot) => <p className="m-0 px-3 pb-1 pt-2.5 text-[11px] uppercase tracking-[.14em] text-brume">{mot}</p>;
  if (!pos) return null;
  return createPortal(
    <div ref={panneau} role="dialog" aria-label="Mes commandes"
      className={`${CARTE_COMMANDES} fixed z-[65] flex max-h-[min(560px,calc(100vh-180px))] flex-col p-2 duration-150 animate-in fade-in-0 slide-in-from-top-1`} style={{ ...FOND_COMMANDES, ...pos }}>
      <div role="tablist" aria-label="Commandes ou scénarios" className="k-seg k-seg--fin mb-1 flex-none self-start">
        {[["commandes", "Commandes"], ["scenarios", "Scénarios"]].map(([id, mot]) => (
          <button key={id} type="button" role="tab" aria-selected={onglet === id} aria-pressed={onglet === id} onClick={() => { setOnglet(id); setModif(null); }}>
            {mot}{id === "scenarios" && nbScenarios > 0 && <span className="k-seg-compte">{nbScenarios}</span>}
          </button>
        ))}
      </div>
      {onglet === "scenarios" ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
          {nbScenarios > 0 ? (
            <>
              <ListeScenarios historique={historique} />
              <div className="mx-2 my-1.5 h-px bg-trait" />
              <button type="button" onClick={historique.revenirEnArriere} disabled={!historique.peutRevenir}
                className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2.5 text-left text-[14px] text-craie transition-colors hover:bg-relief hover:text-encre disabled:pointer-events-none disabled:opacity-40" style={{ background: "transparent" }}>
                <Undo2 className="h-[15px] w-[15px]" strokeWidth={2.2} />Revenir en arrière
              </button>
            </>
          ) : (
            <p className="m-0 px-3 py-3 text-[13.5px] leading-5 text-ardoise">Aucun scénario testé. Un réglage posé par une commande (Appliquer sur CF1T200, un prix tapé) s'ajoute ici, et on y revient d'un clic.</p>
          )}
        </div>
      ) : (<>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        {(commandes.length > 0 || modif === "nouveau") && titre("Les tiennes")}
        {commandes.map((c, i) => (modif === `t:${i}` ? (
          <LigneEnModif key={`m-${i}`} c={c} autres={commandes.filter((_, j) => j !== i)}
            onOk={(t) => { poser(commandes.map((x, j) => (j === i ? propre(t) : x))); setModif(null); }}
            onSupprimer={() => { poser(commandes.filter((_, j) => j !== i)); setModif(null); }}
            onAnnuler={() => setModif(null)} />
        ) : ligne(c, `t:${i}`)))}
        {modif === "nouveau" && (
          <LigneEnModif nouveau c={{ commande: "", explication: "" }} autres={commandes}
            onOk={(t) => { poser([...commandes, propre(t)]); setModif(null); }}
            onAnnuler={() => setModif(null)} />
        )}
        {proposees.length > 0 && titre("Proposées")}
        {proposees.map((c) => (modif === `p:${c.commande}` ? (
          <LigneEnModif key={`mp-${c.commande}`} propose c={{ ...c }} autres={commandes}
            onOk={(t) => { poser([...commandes, propre(t)]); setModif(null); }}
            onAnnuler={() => setModif(null)} />
        ) : ligne(c, `p:${c.commande}`)))}
      </div>
      <div className="mx-2 my-1.5 h-px flex-none bg-trait" />
      {modif !== "nouveau" && (
        <button type="button" onClick={() => setModif("nouveau")}
          className="flex w-full flex-none items-center gap-2 rounded-[12px] px-3 py-2.5 text-left text-[14px] text-craie transition-colors hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>
          <Plus className="h-[15px] w-[15px]" strokeWidth={2.4} />Nouvelle commande
        </button>
      )}
      <p className="m-0 mx-3 mb-1.5 mt-1 flex-none text-[12.5px] leading-[18px] text-brume">Tape la commande au clavier sur le simulateur, puis Entrée.</p>
      </>)}
    </div>,
    document.body,
  );
}

/** Les chiffres demandés, au-dessus des blocs : chacun entouré (un trait qui se dessine une fois, effacé après 2 s) ou
 *  souligné ; le chiffre reste. */
export function SimProjecteurs({ liste, calculs, anneeRevente, onRetirer, onVider }) {
  useEffect(() => {
    if (!liste.length) return undefined;
    const touche = (e) => { if (e.key === "Escape" && !e.target?.closest?.("input, textarea, [role='dialog']")) onVider(); };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [liste.length, onVider]);
  if (!liste.length) return null;
  return (
    <section aria-label="Commandes affichées" className="flex flex-wrap items-center gap-x-6 gap-y-3 px-1 py-1">
      {liste.map((p) => {
        const v = valeurCommande(p.comprise, calculs, { anneeRevente });
        return (
          <div key={p.id} className="group/proj relative flex items-center gap-3 duration-300 animate-in fade-in-0 zoom-in-95">
            <div className="min-w-0">
              <div className="text-[12.5px] leading-[18px] text-ardoise">{p.code} · {v.libelle || "Commande"}</div>
              {v.erreur ? (
                <div className="text-[13.5px] text-alerte">{v.erreur}</div>
              ) : (
                <Entoure forme={p.comprise.forme} efface={!!p.sansTrait}>
                  <span className="whitespace-nowrap font-titre text-[30px] leading-[38px] tracking-[-0.02em]" style={{ fontVariantNumeric: "tabular-nums", color: v.negatif ? "var(--k-neg)" : undefined }}>
                    {v.nombre}<span className="text-[15px] text-ardoise">{v.unite}</span>
                  </span>
                </Entoure>
              )}
            </div>
            <button type="button" onClick={() => onRetirer(p.id)} aria-label={`Enlever ${p.code}`}
              className="grid h-6 w-6 place-items-center rounded-full text-ardoise opacity-0 transition-opacity hover:bg-ctl hover:text-encre focus-visible:opacity-100 group-hover/proj:opacity-100 max-md:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </section>
  );
}

/** Un trait à main levée autour du chiffre (ou dessous), dans la couleur d'accent, qui se dessine en 0,7 s. */
function Entoure({ forme, efface = false, children }) {
  return (
    <span className="relative inline-block px-3 py-1 text-encre">
      {children}
      <svg aria-hidden="true" className={`k-trait-commande pointer-events-none absolute inset-0 h-full w-full overflow-visible text-menthe transition-opacity duration-500 ${efface ? "opacity-0" : "opacity-100"}`} viewBox="0 0 100 40" preserveAspectRatio="none">
        {forme === "souligne"
          ? <path d="M3 37 C 30 34, 70 39, 97 35" pathLength="1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          : <path d="M52 2 C 84 1, 99 9, 98 21 C 97 33, 78 39, 49 38 C 20 37, 2 31, 2 19 C 2 8, 22 2, 58 4" pathLength="1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
      </svg>
    </span>
  );
}

/** L'état des chiffres affichés, pour SimulateurCadre : la commande lancée remplace la même, au plus six à l'écran.
 *  Le trait s'efface seul, le chiffre reste (26 déc. 2026, Jules : « que le truc d'entourage disparaisse, pas ce qui est
 *  montré ») ; la croix ou Échap enlève le chiffre. */
export const DUREE_TRAIT = 2000;

export function useProjecteurs() {
  const [liste, setListe] = useState([]);
  const minuteries = useRef(new Set());
  useEffect(() => () => { for (const m of minuteries.current) clearTimeout(m); }, []);
  const plusTard = (fn, ms) => { const m = setTimeout(() => { minuteries.current.delete(m); fn(); }, ms); minuteries.current.add(m); };
  const retirer = (id) => setListe((l) => l.filter((p) => p.id !== id));
  const lancer = (t) => {
    const id = `${t.code}-${Date.now()}`;
    setListe((l) => [...l.filter((p) => p.code !== t.code), { id, code: t.code, comprise: t.comprise }].slice(-6));
    plusTard(() => setListe((l) => l.map((p) => (p.id === id ? { ...p, sansTrait: true } : p))), DUREE_TRAIT);
  };
  const vider = useRef(() => setListe([])).current;
  return { liste, lancer, retirer, vider };
}

export default SimCommandesOnglet;
