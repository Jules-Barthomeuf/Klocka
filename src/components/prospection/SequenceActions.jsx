import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "@/components/ui/avis";
import { createPortal } from "react-dom";
import { Check, Eye, Info, Loader2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import Calendrier from "@/components/ui/calendrier";
import QuiADecroche from "@/components/prospection/QuiADecroche";
import { champsDecroche, quiADecroche } from "@/lib/interlocuteurs";

// Les actions proposées après un appel abouti, en séquence (maquette de
// Jules, 7 oct. 2026) : ce qui part maintenant (Monday, le mail du modèle, la
// liste de diffusion), puis le rappel à la date dite, modifiable. Chaque étape
// a son œil (le détail : ce qui change dans Monday, le mail à relire, la date)
// et son interrupteur ; Monday ne se décoche pas pour un appel abouti. Le
// tracé se dessine une fois à l'ouverture.

const MAILS = { "presentation-cahier": "Suite à notre échange · murs commerciaux occupés", presentation: "Présentation seule", "demande-fiche": "Suite à notre échange · dossier", "demande-documents": "Murs commerciaux · documents du dossier" };
// Les cases ne servent plus qu'à régler les actions (12 oct. 2026) : on lit d'abord la phrase libre d'AK, « Ce qui s'est passé ».
const ISSUES = { pas_de_reponse: "Pas de réponse", repondeur: "Répondeur, message laissé", a_rappeler: "À rappeler", interesse: "Intéressé", veut_mail: "Veut d'abord un mail", pas_de_murs: "Pas de bien pour l'instant", a_des_murs: "A un bien intéressant", pas_interesse: "Pas intéressé", autre: "Autre", residentiel: "Que du résidentiel", rappelle_bientot: "Il rappelle tout de suite" };
const jourLong = (j) => (j ? new Date(`${String(j).slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "");
const lenteur = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Un trait vertical entre deux étapes, qui se dessine de haut en bas selon p.
 * À gauche, comme le fil d'une séquence d'Emailing (9 oct. 2026) ; à sa
 * droite, le moment de la carte qui suit (« Maintenant », « Vendredi
 * 30 octobre »), dans la police des délais de l'Emailing, hors de la carte.
 */
const Trait = ({ p, h = 40, moment = null }) => (
  <div className="flex items-center">
    <div className="relative ml-[22px] w-px flex-none overflow-hidden bg-bord-doux" style={{ height: h }}>
      <div className="absolute left-0 top-0 w-full bg-menthe/50" style={{ height: `${p * 100}%` }} />
    </div>
    {moment && <span className={`ml-3 text-[12.5px] transition-opacity duration-300 ${p > 0.3 ? "text-craie opacity-100" : "opacity-0"}`}>{moment}</span>}
  </div>
);

/** L'interrupteur d'une étape. */
function Interrupteur({ on, onChange, petit = false, label }) {
  const l = petit ? "w-8 h-[18px]" : "w-[38px] h-[22px]";
  const k = petit ? "h-[14px] w-[14px] top-[2px]" : "h-4 w-4 top-[3px]";
  const x = on ? (petit ? "left-[16px]" : "left-[19px]") : (petit ? "left-[2px]" : "left-[3px]");
  return (
    <button type="button" onClick={onChange} aria-pressed={on} aria-label={label} className="flex flex-none py-2 pl-1" style={{ background: "transparent" }}>
      <span className={`relative rounded-full transition-colors ${l} ${on ? "bg-menthe" : "bg-bord-vif"}`}>
        <span className={`absolute rounded-full transition-[left] ${k} ${x} ${on ? "bg-sur-menthe" : "bg-ardoise"}`} />
      </span>
    </button>
  );
}

const BoutonOeil = ({ onClick }) => (
  <button type="button" onClick={onClick} aria-label="Voir le détail" className="grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>
    <Eye className="h-[18px] w-[18px]" strokeWidth={1.6} />
  </button>
);

/**
 * Une étape d'une carte : le libellé seul (9 oct. 2026 : le détail est dans
 * l'œil), sauf ce qui demande un regard (adresse manquante, contact à
 * choisir), dit en ambre dessous ; puis l'œil et l'interrupteur.
 */
// Les raisons qu'on donne d'un clic quand on change ce que Haka proposait (APPELS_V2, 19 oct. 2026, Jules).
const RAISONS = [["trop_tot", "Trop tôt"], ["trop_tard", "Trop tard"], ["mauvais_ton", "Mauvais ton"], ["deja_fait", "Déjà fait"], ["a_dit_autre_chose", "Il a dit autre chose"], ["autre", "Autre"]];

function Etape({ e, sobre = false }) {
  return (
    <div className="py-0.5">
    <div className="flex min-h-[40px] items-center gap-1.5">
      <span className={`flex min-w-0 flex-1 flex-col gap-0.5 transition-opacity ${e.on ? "" : "opacity-40"}`}>
        <span className={`text-[15.5px] text-encre ${e.on ? "" : "line-through"}`}>{e.label}</span>
        {/* Un mail décoché faute d'adresse dit pourquoi (21 oct. 2026) : on saisit l'adresse dans l'étape, puis on coche. */}
        {/* Plus d'ambre sous les étapes dans le chat d'après l'appel (15 nov. 2026, Jules) : le détail reste dans l'œil. */}
        {!sobre && e.warn && e.detail && (e.on || e.q?.type === "mail") && <span className="text-[12.5px] text-ambre">{e.detail}</span>}
        {e.parce && <span className="text-[12.5px] leading-[1.4] text-ardoise">Parce que : {e.parce}</span>}
      </span>
      <BoutonOeil onClick={e.voir} />
      {/* Sans interrupteur, une place vide de sa largeur : l'œil reste aligné sur les autres (15 nov. 2026). */}
      {e.basculer ? <Interrupteur on={e.on} onChange={e.basculer} label={`${e.on ? "Retirer" : "Remettre"} : ${e.label}`} /> : <span aria-hidden className="w-[42px] flex-none" />}
      {/* La petite croix « Ne plus proposer » à droite de l'interrupteur, retirée (21 oct. 2026, Jules) : l'interrupteur suffit. */}
    </div>
    {e.demandeRaison && (
      <div className="flex flex-wrap items-center gap-1.5 pb-2 pl-0.5">
        <span className="text-[12px] text-brume">Pourquoi ?</span>
        {RAISONS.map(([k, mot]) => (
          <button key={k} type="button" onClick={() => e.choisirRaison(k)} aria-pressed={e.raison === k}
            className={`h-7 rounded-full border px-2.5 text-[12px] transition-colors ${e.raison === k ? "border-menthe text-menthe" : "border-trait text-ardoise hover:border-bord-vif hover:text-encre"}`} style={{ background: "transparent" }}>{mot}</button>
        ))}
      </div>
    )}
    </div>
  );
}

// Les étapes qu'on peut ne plus se faire proposer (les mêmes que server/prospection/preferences-appel.js).
const RETIRABLES = ["mail", "sms", "diffusion", "signaler_bien", "nouveau_contact", "relance", "relance_suivante", "prevenir"];
const NOMS_RETIRABLES = { mail: "Email", sms: "SMS", diffusion: "Liste de diffusion", signaler_bien: "Noter le bien évoqué", nouveau_contact: "Appeler le contact donné", relance: "Relance", relance_suivante: "Seconde relance", prevenir: "Prévenir un collègue" };

/** Une carte d'étapes : elle apparaît tout de suite, déjà bordée ; son moment est écrit au-dessus, hors d'elle. */
function Carte({ etapes, sobre = false }) {
  const actif = etapes.some((e) => e.on);
  return (
    <div className={`relative rounded-[18px] border border-bord-doux bg-transparent px-[18px] py-1.5 duration-300 animate-in fade-in-0 transition-opacity ${actif ? "" : "opacity-45"}`}>
      {etapes.map((e) => <Etape key={e.k} e={e} sobre={sobre} />)}
    </div>
  );
}

const enJour = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? jourLong(v).replace(/^./, (c) => c.toUpperCase()) : v);

/** Une zone de texte aussi haute que son texte (8 oct. 2026) : le mail se lit jusqu'en bas en faisant défiler la fenêtre, sans barre à lui. */
function ZoneQuiGrandit({ valeur, onChange, lignes, label, className }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [valeur]);
  return <textarea ref={ref} value={valeur} onChange={(x) => onChange(x.target.value)} rows={lignes} aria-label={label} className={className} />;
}

/** Une date qui se lit comme une valeur (« Lundi 27 octobre ») ; un clic ouvre le calendrier dans un petit menu. */
function ChampDate({ valeur, onChoisir, label }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOuvert((x) => !x)} aria-expanded={ouvert} title="Changer la date"
        className="-mx-2 rounded-champ border border-transparent px-2 py-0.5 text-left text-[14.5px] leading-[1.45] text-encre hover:border-bord-doux" style={{ background: "transparent" }}>
        {valeur ? enJour(valeur) : "Choisissez un jour"}
      </button>
      {ouvert && (
        <>
          <div className="fixed inset-0 z-[85]" onClick={() => setOuvert(false)} />
          <div className="absolute left-0 top-full z-[90] mt-2 rounded-[14px] border border-bord-vif bg-surface-pleine p-3 shadow-[0_18px_40px_rgb(0_0_0/0.18)]">
            <Calendrier valeur={valeur || ""} onChoisir={(d) => { onChoisir(d); setOuvert(false); }} label={label} />
          </div>
        </>
      )}
    </div>
  );
}

// --- La ligne Twenty : les colonnes dans l'ordre du tableau Agents immobiliers ---------
const ORDRE_MONDAY = ["Contact", "SPOC", "Prénom", "Date", "E-mail", "Téléphone", "Statut", "Dernier contact", "Liste de diffusion", "Ville", "Entreprise", "Remarques", "Prochaine relance"];

// La valeur d'un champ, comme dans une fiche Twenty (9 nov. 2026, Jules : « le design exact de Twenty ») : centrée, tout se corrige d'un clic, vide : « À compléter ».
const jourTwenty = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? new Date(`${String(v).slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : v || "");
const SAISIE_TWENTY = "block w-full min-w-0 bg-transparent px-4 py-3 text-center text-[14px] text-encre outline-none placeholder:text-brume focus:bg-relief/50";

function DateTwenty({ col }) {
  const [place, setPlace] = useState(null);
  const ouvrir = (e) => { const r = e.currentTarget.getBoundingClientRect(); setPlace({ left: Math.min(r.left, window.innerWidth - 320), top: r.bottom + 340 > window.innerHeight ? Math.max(8, r.top - 340) : r.bottom + 6 }); };
  return (
    <>
      <button type="button" onClick={ouvrir} title="Changer la date" className="flex min-h-full w-full flex-1 items-center justify-center px-4 py-3 text-[14px] text-encre hover:bg-relief/50" style={{ background: "transparent" }}>
        {jourTwenty(col.edit.valeur) || <span className="text-brume">À compléter</span>}
      </button>
      {place && createPortal(
        <>
          <div className="fixed inset-0 z-[85]" onClick={() => setPlace(null)} />
          <div className="fixed z-[90] rounded-[14px] border border-bord-vif bg-surface-pleine p-3 shadow-[0_18px_40px_rgb(0_0_0/0.18)]" style={place}>
            <Calendrier valeur={col.edit.valeur || ""} onChoisir={(d) => { col.edit.changer(d); setPlace(null); }} label={col.titre} />
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

function ValeurTwenty({ col }) {
  if (col.desactivee) return <span className="flex flex-1 items-center justify-center px-4 py-3 text-[13px] text-brume">{col.desactivee}</span>;
  if (col.edit?.type === "date") return <DateTwenty col={col} />;
  // Un choix fermé (15 nov. 2026, Jules : « chaque champ se modifie ») : le SPOC parmi l'équipe, la liste de diffusion Oui / Non.
  if (col.edit?.type === "choix") {
    const valeur = String(col.edit.valeur ?? "");
    const options = col.edit.options.some(([v]) => v === valeur) || !valeur ? col.edit.options : [[valeur, col.edit.libelle || valeur], ...col.edit.options];
    return (
      <select value={valeur} onChange={(e) => col.edit.changer(e.target.value)} aria-label={col.titre}
        className={`${SAISIE_TWENTY} cursor-pointer appearance-none hover:bg-relief/50 [text-align-last:center]`}>
        {!valeur && <option value="">À compléter</option>}
        {options.map(([v, mot]) => <option key={v} value={v}>{mot}</option>)}
      </select>
    );
  }
  if (col.edit?.type === "texte") {
    const valeur = String(col.edit.valeur ?? "");
    if (col.titre === "Remarques") return <ZoneQuiGrandit valeur={valeur} onChange={col.edit.changer} lignes={2} label={col.titre} className={`${SAISIE_TWENTY} resize-none overflow-hidden leading-[1.45] hover:bg-relief/50`} />;
    return <input value={valeur} onChange={(e) => col.edit.changer(e.target.value)} placeholder="À compléter" aria-label={col.titre} title={valeur || col.titre} className={`${SAISIE_TWENTY} hover:bg-relief/50`} />;
  }
  const v = col.valeur === "v" ? "Oui" : ["Date", "Prochaine relance"].includes(col.titre) ? jourTwenty(col.valeur) : col.valeur;
  return <span className="flex min-w-0 flex-1 items-center justify-center px-4 py-3"><span className="line-clamp-4 min-w-0 whitespace-pre-line break-words">{v || <span className="text-brume">Vide</span>}</span></span>;
}

// Les champs comme dans une fiche du CRM (`Fiche` de CrmTwenty.jsx) : une seule colonne, le libellé à gauche, la valeur à droite, tout centré.
function TableauMonday({ colonnes }) {
  const cols = [...colonnes].sort((a, b) => ORDRE_MONDAY.indexOf(a.titre) - ORDRE_MONDAY.indexOf(b.titre));
  return (
    <dl className="m-0 overflow-hidden k-verre">
      {cols.map((c) => (
        <div key={c.titre} className="grid grid-cols-2 items-stretch border-t border-trait text-center first:border-t-0">
          <dt className="flex items-center justify-center px-4 py-3 text-[13px] text-ardoise">{c.titre}</dt>
          <dd className="m-0 flex min-w-0 border-l border-bord-doux text-[14px] text-encre"><ValeurTwenty col={c} /></dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Une ligne du détail (maquette de Jules, 8 oct. 2026) : le libellé à gauche,
 * la valeur à droite, un trait dessous. Un point bleu devant le libellé : ce
 * qu'AK écrit. Une ligne qui a `edit` se change d'un clic ; les autres se lisent.
 */
function Case({ c }) {
  const bleu = !!c.statut;
  const saisie = "w-full min-w-0 -mx-2 rounded-champ border border-transparent bg-transparent px-2 py-0.5 text-[14.5px] leading-[1.45] text-encre outline-none hover:border-bord-doux focus:border-bleu max-md:text-[16px]";
  const e = c.edit;
  return (
    <div className={`grid min-w-0 grid-cols-[minmax(0,120px)_minmax(0,1fr)] items-start gap-x-5 gap-y-1 border-b border-trait py-3.5 max-md:grid-cols-1 max-md:py-3 ${c.large ? "md:col-span-2" : ""}`}>
      <span className={`flex items-start gap-2 pt-[3px] text-[13px] leading-[1.35] ${bleu ? "text-bleu" : "text-ardoise"}`}>
        {bleu && <span className="mt-[5px] h-1.5 w-1.5 flex-none rounded-full bg-bleu" aria-hidden />}
        <span>{c.label}</span>
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        {e?.type === "date" && <ChampDate valeur={e.valeur} onChoisir={e.changer} label={c.label} />}
        {e?.type === "texte" && <input value={e.valeur ?? ""} onChange={(x) => e.changer(x.target.value)} placeholder={e.placeholder || "—"} aria-label={c.label} className={`${saisie} ${c.warn ? "text-ambre" : ""}`} />}
        {e?.type === "zone" && <ZoneQuiGrandit valeur={e.valeur ?? ""} onChange={e.changer} lignes={e.lignes || 3} label={c.label} className={`${saisie} resize-none overflow-hidden text-[14px] leading-[1.6]`} />}
        {!e && <span className={`whitespace-pre-line text-[14.5px] leading-[1.5] [text-wrap:pretty] ${c.warn ? "text-ambre" : c.valeur ? "text-encre" : "text-brume"}`}>{c.valeur || "—"}</span>}
        {c.source && <span className="text-[12px] text-menthe">{c.source}</span>}
      </div>
    </div>
  );
}

/**
 * Le détail des étapes, en fenêtre (maquette de Jules, 8 oct. 2026) : en
 * haut, sur fond sombre, le nom de l'étape au centre, « 1 / 8 » et la croix ;
 * dessous la frise des étapes (une barre chacune, la courante en blanc,
 * « Maintenant » puis chaque date de relance au-dessus de la première de son
 * groupe, les étapes retirées en gris). Le corps, plus clair, en lignes
 * libellé / valeur sur deux colonnes. En pied : Précédente, Rétablir, Suivante.
 */
/** Une ligne de l'envoi : en cours (roue), fait et relu (coche), à faire (orange), raté (croix). */
function LigneEnvoi({ l, nom, children = null }) {
  if (!l) return null;
  const orange = ["brouillon", "doute"].includes(l.etat);
  const icone = l.etat === "ok" ? <Check className="h-4 w-4 text-menthe" strokeWidth={2.4} /> : l.etat === "attente" ? <Loader2 className="h-4 w-4 animate-spin text-ardoise" /> : l.etat === "echec" ? <X className="h-4 w-4 text-alerte" /> : orange ? <span className="text-[15px] text-ambre">!</span> : <span className="text-brume">·</span>;
  return (
    <div className="flex flex-col gap-2 border-b border-trait py-3 duration-300 animate-in fade-in-0">
      <div className="grid grid-cols-[24px_minmax(0,170px)_minmax(0,1fr)] items-center gap-3 max-md:grid-cols-[24px_minmax(0,1fr)]">
        <span className="grid h-5 w-5 place-items-center">{icone}</span>
        <span className={`text-[14px] transition-colors ${l.etat === "ok" ? "text-encre" : "text-craie"}`}>{nom}</span>
        <span className={`min-w-0 break-words text-[13px] max-md:col-start-2 ${orange ? "text-ambre" : l.etat === "echec" ? "text-alerte" : "text-ardoise"}`}>{l.texte}</span>
      </div>
      {children}
    </div>
  );
}

function Panneau({ pas, ouverte, setOuverte, contenuDe, onFermer, onValider = null, validable = true, envoi = false, envoiFenetre = null, onQuitterEnvoi = null, onVoir = null }) {
  // L'envoi suivi dans la fenêtre (8 oct. 2026) : validé d'ici, on y voit chaque ligne passer de « en cours » à « fait ».
  const enEnvoi = !!envoiFenetre;
  const re = envoiFenetre?.recu || null;
  const fermer = () => { if (enEnvoi) onQuitterEnvoi?.(); onFermer(); };
  // L'écran de fin (8 oct. 2026) : après la dernière étape, « Terminer » dit que tout est vu, avant de valider.
  const [fini, setFini] = useState(false);
  const ouvrir = (k) => { setFini(false); setOuverte(k); };
  useEffect(() => {
    const f = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onFermer]);
  const i = Math.max(0, pas.findIndex((x) => x.k === ouverte));
  const courant = pas[i];
  // Le suivi de l'usage (9 oct. 2026) : les étapes réellement ouvertes avant de valider.
  useEffect(() => { onVoir?.(courant.k); }, [courant.k]);
  const c = contenuDe(courant.q);
  // Le sens du glissement (8 oct. 2026) : l'étape suivante arrive de la droite, la précédente de la gauche.
  const avant = useRef(i);
  const sens = i >= avant.current ? "slide-in-from-right-6" : "slide-in-from-left-6";
  useEffect(() => { avant.current = i; }, [i]);
  const gardees = pas.filter((x) => x.on);
  const retirees = pas.filter((x) => !x.on);
  const cases = c.cases || [];
  // Une ligne seule en fin de grille prend toute la largeur : pas de trou.
  const simples = cases.filter((x) => !x.large).length;
  const bleues = cases.some((x) => x.statut);
  // Rendue dans le body : sous un parent qui crée son propre empilement, la barre du téléphone passait devant.
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-fond/80 p-6 backdrop-blur-xl md:left-[var(--k-barre-largeur)] max-md:p-0" onMouseDown={(e) => { if (e.target === e.currentTarget && !enEnvoi) fermer(); }}>
      {/* Redessinée sur les autres pages (9 nov. 2026, Jules) : le fond de la page, sans bande noire ni points, les intercalaires des listes, des commandes de 36 px. */}
      <div role="dialog" aria-modal="true" aria-label={fini ? "Étapes vérifiées" : courant.court}
        className="flex h-[min(640px,100%)] w-full max-w-[820px] flex-col overflow-hidden rounded-[18px] border border-bord-vif bg-fond shadow-[0_18px_40px_rgb(0_0_0/0.18)] max-md:h-full max-md:max-h-none max-md:max-w-none max-md:rounded-none">
        <div className="relative flex h-14 flex-none items-center justify-center border-b border-trait px-14 max-md:h-[calc(56px+env(safe-area-inset-top))] max-md:px-12 max-md:pt-[env(safe-area-inset-top)]">
          {enEnvoi ? <h2 className="m-0 text-[15px] font-normal text-encre">Envoi en cours</h2> : (
            <nav aria-label="Les étapes" className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {pas.map((x) => {
                const actif = !fini && x.k === courant.k;
                return (
                  <button key={x.k} type="button" onClick={() => ouvrir(x.k)} aria-current={actif ? "step" : undefined}
                    className={`flex h-7 flex-none items-center rounded-[8px] px-3 text-[13px] transition-colors max-md:h-10 ${actif ? "bg-rail-actif text-encre" : x.on ? "text-craie hover:bg-relief hover:text-encre" : "text-brume line-through hover:bg-relief"}`} style={actif ? undefined : { background: "transparent" }}>{x.court}</button>
                );
              })}
            </nav>
          )}
          <button type="button" onClick={fermer} aria-label="Fermer" className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-ardoise hover:bg-relief hover:text-encre max-md:mt-[calc(env(safe-area-inset-top)/2)] max-md:h-10 max-md:w-10" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
        </div>
        {enEnvoi ? (
          <div key="envoi" className="min-h-0 flex-1 overflow-y-auto px-6 py-6 duration-300 animate-in fade-in-0 max-md:px-4">
            <p className="m-0 text-[13.5px] text-ardoise">Validé. Chaque ligne se coche une fois relue.</p>
            <div className="mt-5 border-t border-trait">
              {!re && <div className="flex items-center gap-3 py-3 text-[13.5px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Validation en cours</div>}
              {re && (
                <>
                  <LigneEnvoi l={re.monday} nom="Contact Twenty CRM">
                    {re.monday?.etat === "doute" && (
                      <div className="ml-9 flex flex-col gap-1.5">
                        {(re.monday.candidates || []).map((c) => <button key={c.id} type="button" onClick={() => envoiFenetre.onChoisirLigne(c.id)} className="rounded-champ border border-trait px-3 py-2 text-left text-[14px] text-encre hover:border-bord-doux" style={{ background: "transparent" }}>{c.nom} <span className="text-ardoise">· {[c.entreprise, c.ville, c.telephone].filter(Boolean).join(" · ")}</span></button>)}
                        <button type="button" onClick={() => envoiFenetre.onChoisirLigne("nouvelle")} className="rounded-champ border border-trait px-3 py-2 text-left text-[14px] text-craie hover:border-bord-doux" style={{ background: "transparent" }}>Aucun : nouveau contact</button>
                      </div>
                    )}
                  </LigneEnvoi>
                  <LigneEnvoi l={re.mail} nom="Email">
                    {re.mail?.etat === "brouillon" && <button type="button" onClick={envoiFenetre.onBrouillon} className="ml-9 self-start rounded-full border border-ambre/40 px-3.5 py-1.5 text-[13px] text-ambre" style={{ background: "transparent" }}>Ouvrir le brouillon</button>}
                  </LigneEnvoi>
                  <LigneEnvoi l={re.diffusion} nom="Liste de diffusion" />
                  <LigneEnvoi l={re.relance} nom="Relance" />
                  {(re.extras || []).map((x, k) => <LigneEnvoi key={k} l={x} nom="Aussi" />)}
                </>
              )}
            </div>
          </div>
        ) : fini ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-8 max-md:px-4">
            <div className="mx-auto flex max-w-[560px] flex-col items-center gap-4 text-center duration-500 animate-in fade-in-0 zoom-in-95">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-menthe text-sur-menthe"><Check className="h-6 w-6" strokeWidth={2.2} /></span>
              <p className="m-0 text-[20px] text-encre">Toutes les étapes sont vérifiées</p>
              <p className="m-0 text-[13.5px] leading-[1.55] text-ardoise">
                {gardees.length} à valider{retirees.length ? ` · ${retirees.length} retirée${retirees.length > 1 ? "s" : ""}` : ""}
              </p>
            </div>
            <div className="mx-auto mt-8 grid max-w-[640px] border-t border-trait">
              {pas.map((x) => (
                <button key={x.k} type="button" onClick={() => ouvrir(x.k)} className="flex items-center gap-3 border-b border-trait py-2.5 text-left" style={{ background: "transparent" }}>
                  {x.on ? <Check className="h-4 w-4 flex-none text-menthe" strokeWidth={2.2} /> : <X className="h-4 w-4 flex-none text-brume" />}
                  <span className={`min-w-0 flex-1 truncate text-[14px] ${x.on ? "text-encre" : "text-brume line-through"}`}>{x.court}</span>
                  <span className="flex-none text-[12px] text-ardoise">{x.groupe === "Maintenant" ? "à la validation" : x.groupe}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
        <div key={courant.k} className={`min-h-0 flex-1 overflow-y-auto px-6 pt-4 duration-300 ease-out animate-in fade-in-0 max-md:px-4 ${sens}`}>
          {!courant.on && <p className="m-0 mb-3 text-[13px] text-ambre">Étape retirée : elle ne partira pas.</p>}
          <div className="flex flex-col gap-2.5 text-[13.5px] text-ardoise">{c.haut || (c.titre && c.titre !== courant.court && <p className="m-0">{c.titre}</p>)}</div>
          {c.tableau && <div className="mt-4">{c.tableau}</div>}
          {cases.length > 0 && (
            <div className="mt-2 grid md:grid-cols-2 md:gap-x-8">
              {cases.map((x, n) => <Case key={`${x.label}-${n}`} c={!x.large && simples % 2 === 1 && cases.slice(n + 1).every((y) => y.large) ? { ...x, large: true } : x} />)}
            </div>
          )}
          {c.aide && (
            <p className="m-0 mt-4 flex items-center gap-2.5 text-[12.5px] leading-[1.5] text-ardoise">
              {bleues && <span className="h-2 w-2 flex-none rounded-full bg-bleu" aria-hidden />}{c.aide}
            </p>
          )}
          <div className="h-6" />
        </div>
        )}
        <div className="flex flex-none items-center gap-4 border-t border-trait px-6 py-3 max-md:px-4 max-md:pb-[calc(12px+env(safe-area-inset-bottom))]">
          {enEnvoi ? (
            <>
              {envoiFenetre.annulerDans > 0
                ? <button type="button" onClick={envoiFenetre.onAnnuler} disabled={envoiFenetre.annulation} className="h-9 rounded-full border border-trait px-5 text-[14px] text-encre hover:bg-relief disabled:opacity-50" style={{ background: "transparent" }}>{envoiFenetre.annulation ? "Annulation…" : `Annuler · ${envoiFenetre.annulerDans} s`}</button>
                : <span className="text-[13.5px] text-ardoise">Trop tard pour annuler : tout part.</span>}
              <span className="ml-auto flex items-center gap-2 text-[13.5px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Envoi en cours</span>
            </>
          ) : fini ? (
            <>
              <button type="button" onClick={() => ouvrir(pas[pas.length - 1].k)} className="p-0 text-[13.5px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>← Revoir</button>
              <button type="button" onClick={onFermer} className="p-0 text-[13.5px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>Fermer</button>
              {onValider && (
                <button type="button" onClick={() => onValider({ depuisFenetre: true })} disabled={!validable || envoi}
                  className="ml-auto h-9 rounded-full bg-menthe px-5 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-40 max-md:h-10">
                  {envoi ? "Validation…" : `Valider · ${gardees.length} étape${gardees.length > 1 ? "s" : ""}`}
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" disabled={i === 0} onClick={() => setOuverte(pas[i - 1].k)} className="p-0 text-[13.5px] text-ardoise transition-colors hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>← Précédente</button>
              <button type="button" disabled={!c.retablir} onClick={() => c.retablir?.()} className="p-0 text-[13.5px] text-ardoise transition-colors hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>Rétablir</button>
              {/* Valider d'ici, à n'importe quelle étape (8 oct. 2026) : la fenêtre reste ouverte et suit l'envoi. */}
              {onValider && (
                <button type="button" onClick={() => onValider({ depuisFenetre: true })} disabled={!validable || envoi}
                  className="ml-auto h-9 rounded-full border border-menthe/60 px-7 text-[13.5px] text-menthe hover:bg-menthe/10 disabled:opacity-40 max-md:h-10 max-md:px-5 max-md:text-[13.5px]" style={{ background: "transparent" }}>
                  {envoi ? "Validation…" : `Valider · ${gardees.length}`}
                </button>
              )}
              <button type="button" onClick={() => (i < pas.length - 1 ? setOuverte(pas[i + 1].k) : setFini(true))}
                className={`${onValider ? "" : "ml-auto "}h-9 rounded-full bg-encre px-5 text-[13.5px] text-fond hover:opacity-90 max-md:h-10`}>{i < pas.length - 1 ? "Suivante →" : "Terminer"}</button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * @param {{appel, agence, issue, coches: Set, setCoches, mail, setMail, relanceLe, setRelanceLe, ligneMonday, setLigneMonday, onLancer, envoi}} props
 */
export default function SequenceActions({ appel, agence, issue, coches, setCoches, mail, setMail, relanceLe, setRelanceLe, relance2Le, setRelance2Le, ligneMonday, setLigneMonday, edits = null, setEdits = null, onChangerIssue = null, changementEnCours = false, issuesEnPlus = null, onLancer, envoi = false, envoiFenetre = null, onQuitterEnvoi = null, lancement = 0, onLancementRefuse = null, sobre = false, onResume = null, personnes = null, choisiAvant = null, entendu = null, fiches = null }) {
  // L'équipe, pour choisir le SPOC de la ligne Twenty CRM (15 nov. 2026).
  const equipe = useQuery({ queryKey: ["agent-ia-equipe"], queryFn: () => base44.request("GET", "/api/prospection/agent-ia/equipe"), staleTime: 5 * 60_000 }).data?.equipe || null;
  // Relances (8 oct. 2026) : « Agent prévenu » s'ajoute aux issues pour un bien retenu ou refusé.
  const ISS = issuesEnPlus ? { ...ISSUES, ...issuesEnPlus } : ISSUES;
  // Une étape retirée (19 oct. 2026, Jules) : elle part de cet appel, et le serveur ne la propose plus à cette
  // personne, dans aucune ville ; « Rétablir » la fait revenir.
  const [retirees, setRetirees] = useState(() => new Set());
  const props = (appel.propositions || []).filter((x) => !retirees.has(x.type));
  const retirer = (q) => () => {
    setRetirees((st) => new Set([...st, q.type]));
    setCoches((st) => { const n = new Set(st); n.delete(q.id); return n; });
    base44.request("POST", "/api/prospection/mode-appel/preferences/retirer", { body: { type: q.type } }).catch(() => toast.error("Pas enregistré : l'étape reviendra au prochain appel"));
  };
  const retablir = (type) => {
    setRetirees((st) => { const n = new Set(st); n.delete(type); return n; });
    const q = (appel.propositions || []).find((x) => x.type === type);
    if (q?.coche) setCoches((st) => new Set([...st, q.id]));
    base44.request("POST", "/api/prospection/mode-appel/preferences/retablir", { body: { type } }).catch(() => {});
  };
  const par = (t) => props.find((p) => p.type === t);
  const pm = par("mail");
  const pr = par("relance");
  const pr2 = par("relance_suivante");
  const pmo = par("monday");
  // Le SMS qu'il a demandé (16 oct. 2026) : il part du téléphone de l'analyste, la plateforme le note.
  const psms = par("sms");
  const [sms, setSms] = useState(() => psms?.texte || "");
  const compris = appel.compris?.champs || {};
  // Le nom seul (8 oct. 2026) : ni « président de SAS », ni numéro, ni civilité.
  const nomSeul = (t) => String(t || "").split(/[,·(]/)[0].replace(/^(madame|monsieur)\s+/i, "").trim() || null;
  const interlocuteur = nomSeul(edits?.interlocuteur) || nomSeul(compris.interlocuteur?.valeur) || (agence?.contacts || []).find((x) => !x.standard)?.nom || nomSeul(agence?.interlocuteurs?.[0]) || nomSeul(appel.avant?.interlocuteur);
  // « Qui a décroché ? » (24 nov. 2026, Jules) : les personnes d'avant l'appel ; un clic remplit le contact Twenty CRM,
  // l'adresse du mail et la relance. Cochée d'office : le nom entendu, sinon la personne choisie avant l'appel.
  const gens = useMemo(() => (personnes || []).filter((x) => !x.standard && x.nom), [personnes]);
  const standardNum = (personnes || []).find((x) => x.standard)?.telephone || agence?.telephone || null;
  const avecDecroche = !!personnes && !!setEdits;
  const auDepart = useMemo(() => quiADecroche({ contacts: gens, entendu: entendu || nomSeul(compris.interlocuteur?.valeur), avant: choisiAvant }), [appel.id, gens.length]);
  const choisirDecroche = (id) => {
    if (id === "autre") { setEdits((e) => { const n = { ...e, decroche: "autre", interlocuteur: "" }; delete n.telephone; delete n.email; return n; }); return; }
    const ch = champsDecroche(id === "standard" ? { standard: true } : gens.find((x) => x.id === id));
    setEdits((e) => { const n = { ...e, decroche: id, ...ch }; if (!ch.telephone) delete n.telephone; if (!ch.email) delete n.email; return n; });
    // L'adresse du mail suit la personne, sauf une adresse entendue pendant l'appel.
    if (pm) setMail((mm) => {
      const base = mm || { a: pm.a || "", objet: pm.objet, corps: pm.corps, modele: pm.modele };
      const dUneFiche = gens.some((x) => x.email && x.email === base.a);
      if (String(base.a || "").trim() && !dUneFiche) return base;
      return { ...base, a: ch.email || (dUneFiche ? pm.a || "" : base.a || "") };
    });
  };
  useEffect(() => {
    if (!avecDecroche || edits?.decroche !== undefined || !auDepart.id) return;
    if (auDepart.id === "autre") setEdits((e) => ({ ...e, decroche: "autre" }));
    else choisirDecroche(auDepart.id);
  }, [appel.id, auDepart.id, edits?.decroche === undefined]);
  // Ce qui est coché suit aussi le chat (« c'était Thomas » écrit le nom) : la personne dont c'est le nom, sinon « autre ».
  const choixDecroche = (() => {
    const nomEd = edits?.interlocuteur;
    if (nomEd == null) return edits?.decroche ?? null;
    if (String(nomEd).trim()) return quiADecroche({ contacts: gens, entendu: nomEd }).id;
    return ["standard", "autre"].includes(edits?.decroche) ? edits.decroche : null;
  })();
  const blocDecroche = (compact) => avecDecroche && (
    <QuiADecroche gens={gens} standard={standardNum} choix={choixDecroche} compact={compact}
      entenduId={auDepart.par === "entendu" ? auDepart.id : null} avantId={gens.some((x) => x.id === choisiAvant) ? choisiAvant : null}
      onChoisir={choisirDecroche} autre={{ nom: edits?.interlocuteur || "", telephone: edits?.telephone || "" }}
      onAutre={(k, v) => setEdits((e) => ({ ...e, decroche: "autre", [k]: v }))} />
  );
  const [ouverte, setOuverte] = useState(null);
  const vues = useRef(new Set());
  const [choixIssue, setChoixIssue] = useState(false);
  const passe = edits?.passe ?? appel.passe ?? "";
  const [debut] = useState(() => performance.now());
  const [t, setT] = useState(() => (lenteur() ? 99 : 0));
  const ligne = pmo?.ligne || null;
  const doute = ligne?.etat === "doute" && !ligneMonday && !edits?.sans_twenty;
  // La personne choisie n'est pas le contact de la ligne trouvée (par le standard) : elle aura sa ligne à elle à la
  // validation (la sienne si Twenty l'a, sinon une nouvelle), le serveur ne réécrit pas celle d'un collègue.
  const nomLigne = String(ligne?.ligne?.nom || "").replace(/\u200b/g, "").trim();
  const nomChoisi = String(edits?.interlocuteur || "").trim();
  const autrePersonne = avecDecroche && !!edits?.decroche && ligne?.etat === "trouvee" && !!nomChoisi && !!nomLigne
    && !/^(accueil|à préciser)/i.test(nomLigne) && quiADecroche({ contacts: [{ id: "l", nom: nomLigne }], entendu: nomChoisi }).id !== "l";

  const segments = useMemo(() => {
    // Les cartes sont là d'emblée ; seuls les traits se dessinent, l'un après l'autre.
    const l = [["v0", 0.45, 0.15], ["v1", 0.45, 0.1], ["v2", 0.4, 0.1]];
    let x = 0;
    const out = {};
    for (const [k, d, avant0 = 0] of l) { x += avant0; out[k] = [x, d]; x += d; }
    return { out, fin: x };
  }, []);
  useEffect(() => {
    if (lenteur()) return undefined;
    let ra;
    const f = (now) => { const e = (now - debut) / 1000; setT(e); if (e < segments.fin) ra = requestAnimationFrame(f); };
    ra = requestAnimationFrame(f);
    return () => cancelAnimationFrame(ra);
  }, [debut, segments.fin]);
  const p = (k) => { const sg = segments.out[k]; return sg ? Math.max(0, Math.min(1, (t - sg[0]) / sg[1])) : 0; };

  const basculer = (id) => () => setCoches((st) => { const n = new Set(st); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Un mail prévu par l'appel mais décoché faute d'adresse (21 oct. 2026) : il se coche dès qu'une adresse est saisie, une fois.
  const mailCoche = useRef(false);
  useEffect(() => {
    if (!pm?.prevu || pm.coche !== false || mailCoche.current) return;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(mail?.a || "").trim())) { mailCoche.current = true; setCoches((st) => new Set([...st, pm.id])); }
  }, [mail?.a, pm?.prevu, pm?.coche, pm?.id, setCoches]);
  const modifie = pm && mail && (mail.objet !== pm.objet || mail.corps !== pm.corps || (mail.a || "") !== (pm.a || ""));
  const dateRelance = relanceLe || pr?.prochaine?.le;
  const choisie = ligneMonday ? (ligneMonday === "nouvelle" ? { nom: "Nouveau contact" } : (ligne?.candidates || []).find((c) => c.id === ligneMonday)) : null;

  // Le mail tel qu'il partira : celui retouché, sinon celui du modèle.
  const m = pm ? (mail || { a: pm.a || "", objet: pm.objet, corps: pm.corps, modele: pm.modele }) : null;
  const pastille = (on) => `h-9 rounded-full border px-3.5 text-[13.5px] ${on ? "border-menthe/50 bg-menthe/10 text-encre" : "border-trait text-craie hover:text-encre"}`;
  const prenomDe = (e) => { const x = e.split("@")[0].split(".")[0]; return x.charAt(0).toUpperCase() + x.slice(1); };
  // « Pourquoi cette date » (8 oct. 2026) : la phrase exacte d'abord, puis le contexte de l'appel.
  const pourquoi = (q, aLaMain, defaut) => {
    if (aLaMain) return { label: "Pourquoi cette date", valeur: "Choisie à la main", large: true };
    const phrase = q.phrase || q.source || null;
    const lignes = [phrase ? `« ${phrase} »` : null, q.pourquoi || null, !phrase && q.incertain ? defaut : null].filter(Boolean);
    return { label: "Pourquoi cette date", valeur: lignes.join("\n\n") || "Selon l'issue", warn: !phrase && !q.pourquoi && !!q.incertain, large: true };
  };

  // Les cases Monday qu'on corrige ici sont celles que la validation sait reporter :
  // le contact, le téléphone, l'email (corrections) et la date de relance.
  const CLE_MONDAY = { Contact: "interlocuteur", "Téléphone": "telephone", "E-mail": "email" };
  // Ce qu'on met dans chaque case (8 oct. 2026) : vide, la case ne dit pas quoi y écrire.
  const PLACEHOLDERS_MONDAY = { interlocuteur: "Nom de la personne au bout du fil (vide si vous ne l'avez pas)", telephone: "Son numéro direct, sinon celui appelé", email: "Son adresse mail" };
  const casesMonday = () => {
    if (!ligne) return [];
    if (["indisponible", "info"].includes(ligne.etat) && !ligne.apercu?.length) return [{ label: "Twenty CRM", valeur: ligne.texte, warn: ligne.etat === "indisponible", large: true }];
    // L'ordre de la maquette de Jules (8 oct. 2026), deux par ligne, les Remarques en dernier sur toute la largeur.
    const ORDRE = ["Contact", "Téléphone", "E-mail", "Ville", "Entreprise", "Prochaine relance", "Dernier contact", "Statut", "SPOC", "Liste de diffusion", "Date", "Prénom", "Remarques"];
    const rang = (t) => { const k = ORDRE.indexOf(t); return k < 0 ? ORDRE.length - 1.5 : k; };
    // Prénom et « par qui » s'écrivent aussi, mais la maquette ne les montre pas : le Contact et le SPOC les disent déjà.
    const CACHES = ["Prénom", "Dernier contact, par qui"];
    return [...(ligne.apercu || [])].filter((x) => !CACHES.includes(x.titre)).sort((x, y) => rang(x.titre) - rang(y.titre)).map((x) => {
      const statut = String(x.avant || "").replace(/\u200b/g, "").trim() ? "modifié" : "nouveau";
      const apres = String(x.apres ?? "").replace(/\u200b/g, "").trim();
      const cle = CLE_MONDAY[x.titre];
      if (x.titre === "Prochaine relance" && pr) return { label: x.titre, statut, edit: { type: "date", valeur: relanceLe || apres, changer: setRelanceLe } };
      if (cle && setEdits) return { label: x.titre, statut, edit: { type: "texte", valeur: edits?.[cle] ?? (cle === "interlocuteur" && /^À préciser/.test(apres) ? "" : apres), changer: (v) => setEdits((e) => ({ ...e, [cle]: v })), placeholder: PLACEHOLDERS_MONDAY[cle] } };
      if (x.titre === "Remarques") return { label: x.titre, statut: String(x.avant || "").trim() ? "ajout" : "nouveau", valeur: apres.replace(/^\+\s*/, ""), large: true };
      // « 8 octobre 2026 », comme sur la maquette.
      if (x.titre === "Dernier contact" && /^\d{4}-\d{2}-\d{2}$/.test(apres)) return { label: x.titre, statut, valeur: new Date(`${apres}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) };
      return { label: x.titre, statut, valeur: apres ? enJour(apres) : "(vidée)" };
    });
  };
  // Les colonnes du tableau Monday, sous leur titre dans Monday : « Date » est le jour du contact, « Dernier contact » le texte « jour · qui ».
  // Chaque case de la ligne se corrige (16 oct. 2026, Jules) ; ce qu'on tape part tel quel dans Monday
  // (`monday_cases`, sous le titre de l'aperçu). La relance décochée : pas de relance dans Monday non plus.
  const relanceCochee = !pr || coches.has(pr.id) || !!pr.toujours;
  const caseMonday = (titre, apres) => edits?.monday?.[titre] ?? apres;
  const changerCase = (titre) => (v) => setEdits?.((e) => ({ ...e, monday: { ...(e?.monday || {}), [titre]: v } }));
  const colonnesMonday = () => {
    const ap = ligne?.apercu || [];
    const avecParQui = ap.some((x) => x.titre === "Dernier contact, par qui");
    const vues = ap.map((x) => {
      const titre = x.titre === "Dernier contact, par qui" ? "Dernier contact" : x.titre === "Dernier contact" && avecParQui ? "Date" : x.titre;
      const apres = String(x.apres ?? "").replace(/\u200b/g, "").trim();
      const cle = CLE_MONDAY[x.titre];
      if (x.titre === "Prochaine relance") {
        if (!relanceCochee) return { titre, desactivee: "Relance décochée : rien dans Twenty CRM" };
        if (pr) return { titre, edit: { type: "date", valeur: relanceLe || apres, changer: setRelanceLe } };
        return setEdits ? { titre, edit: { type: "date", valeur: caseMonday(x.titre, apres), changer: changerCase(x.titre) } } : { titre, valeur: apres };
      }
      // Une case que l'appel ne change pas (ligne existante) : corrigée, elle part telle quelle sur la ligne (15 nov. 2026).
      // Une autre personne que celle de la ligne : ses cases à elle, pas celles du collègue.
      if (cle && setEdits && x.inchange && autrePersonne) return { titre, edit: { type: "texte", valeur: edits?.[cle] ?? (cle === "telephone" ? appel.numero || standardNum || "" : ""), changer: (v) => setEdits((e) => ({ ...e, [cle]: v })), placeholder: PLACEHOLDERS_MONDAY[cle] } };
      if (cle && setEdits && x.inchange) return { titre, edit: { type: "texte", valeur: caseMonday(x.titre, apres), changer: changerCase(x.titre), placeholder: PLACEHOLDERS_MONDAY[cle] } };
      if (cle && setEdits) return { titre, edit: { type: "texte", valeur: edits?.[cle] ?? (cle === "interlocuteur" && /^À préciser/.test(apres) ? "" : apres), changer: (v) => setEdits((e) => ({ ...e, [cle]: v })), placeholder: PLACEHOLDERS_MONDAY[cle] } };
      if (!setEdits) return { titre, valeur: x.titre === "Remarques" ? apres.replace(/^\+\s*/, "") : apres };
      // Le SPOC se choisit dans l'équipe (15 nov. 2026) : l'adresse part dans les corrections, le serveur retrouve la personne.
      if (x.titre === "SPOC") {
        // Le nom de Twenty (« JulesB », « Maxime P. ») retrouve la personne de l'équipe par son prénom.
        const sansAccent = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const moi = apres ? (equipe || []).filter((m) => !m.ancien).find((m) => sansAccent(apres).startsWith(sansAccent((m.nom || m.email).split(/[ @.]/)[0]))) : null;
        return { titre, edit: { type: "choix", valeur: caseMonday(x.titre, moi?.email || apres), libelle: apres, options: (equipe || []).filter((m) => !m.ancien).map((m) => [m.email, (m.nom || m.email.split("@")[0]).split(" ")[0]]), changer: changerCase(x.titre) } };
      }
      if (x.titre === "Liste de diffusion") return { titre, edit: { type: "choix", valeur: /^oui$/i.test(caseMonday(x.titre, apres)) ? "Oui" : caseMonday(x.titre, apres) ? "Non" : "", options: [["Oui", "Oui"], ["Non", "Non"]], changer: changerCase(x.titre) } };
      // Le prénom suit le contact choisi (« Qui a décroché ? ») : le serveur le tire du nom, l'aperçu aussi.
      const prenomChoisi = x.titre === "Prénom" && String(edits?.interlocuteur || "").trim() ? String(edits.interlocuteur).trim().replace(/^(madame|monsieur)\s+/i, "").split(/\s+/)[0] : null;
      const base = x.titre === "Remarques" ? apres.replace(/^\+\s*/, "") : prenomChoisi || apres;
      if (x.titre === "Dernier contact" && /^\d{4}-\d{2}-\d{2}$/.test(apres)) return { titre, edit: { type: "date", valeur: caseMonday(x.titre, apres), changer: changerCase(x.titre) } };
      return { titre, edit: { type: "texte", valeur: caseMonday(x.titre, base), changer: changerCase(x.titre), placeholder: x.titre === "Liste de diffusion" ? "Oui ou Non" : "—" } };
    });
    // Sans relance proposée ni dans l'aperçu, la case reste visible quand la relance est décochée.
    return vues;
  };
  const mondayRetouche = !!relanceLe || ["interlocuteur", "telephone", "email"].some((k) => edits?.[k] != null) || Object.keys(edits?.monday || {}).length > 0;

  /** Ce que la fenêtre montre pour une étape : son titre, ses cases, et ce que « Rétablir » remet. */
  const contenuDe = (q) => {
    if (q.type === "monday") {
      const cases = casesMonday();
      return {
        kicker: "MONDAY · AGENTS IMMOBILIERS",
        titre: autrePersonne ? `${nomChoisi} · ${agence?.nom || ""}`.replace(/ · $/, "") : ligne?.etat === "trouvee" ? `${String(ligne.ligne.nom || "").replace(/\u200b/g, "").trim() || "Contact sans nom"} · ${agence?.nom || ""}`.replace(/ · $/, "") : ligne?.etat === "doute" ? (choisie ? choisie.nom : "Quel contact ?") : agence?.nom || appel.agent,
        haut: (
          <>
            {blocDecroche(true)}
            {ligne?.etat === "trouvee" && !autrePersonne && <p className="m-0 text-[13.5px] text-ardoise">Retrouvé par {ligne.par}</p>}
            {autrePersonne && <p className="m-0 text-[13.5px] text-ardoise">La ligne trouvée est celle de {nomLigne} : {nomChoisi} aura la sienne dans Twenty CRM.</p>}
            {ligne?.contact_modifie && <p className="m-0 text-[13.5px] text-ambre">Contact modifié : celui qui a rappelé remplace l'ancien contact sur la ligne (nom, numéro, email).</p>}
            {["info", "indisponible"].includes(ligne?.etat) && ligne.apercu?.length > 0 && <p className={`m-0 text-[13.5px] ${ligne.etat === "indisponible" ? "text-ambre" : "text-ardoise"}`}>{ligne.texte}</p>}
            {ligne?.etat === "nouvelle" && <p className="m-0 text-[13.5px] text-ardoise">Nouvelle ligne</p>}
            {ligne?.etat === "doute" && (
              <div className="flex flex-col gap-2">
                <p className="m-0 text-[13.5px] text-ambre">Plusieurs contacts possibles : lequel ?</p>
                {(ligne.candidates || []).map((c) => (
                  <button key={c.id} type="button" onClick={() => setLigneMonday(c.id)}
                    className={`flex flex-col items-start gap-0.5 rounded-champ border px-3.5 py-2.5 text-left ${ligneMonday === c.id ? "border-menthe bg-menthe/10" : "border-trait hover:border-bord-doux"}`} style={ligneMonday === c.id ? undefined : { background: "transparent" }}>
                    <span className="text-[14px] text-encre">{c.nom}</span>
                    <span className="text-[12.5px] text-ardoise">{[c.entreprise, c.ville, c.telephone, c.email].filter(Boolean).join(" · ")}</span>
                  </button>
                ))}
                <button type="button" onClick={() => setLigneMonday("nouvelle")}
                  className={`rounded-champ border px-3.5 py-2.5 text-left text-[14px] ${ligneMonday === "nouvelle" ? "border-menthe bg-menthe/10 text-encre" : "border-trait text-craie hover:border-bord-doux"}`} style={ligneMonday === "nouvelle" ? undefined : { background: "transparent" }}>
                  Aucun : nouveau contact
                </button>
              </div>
            )}
          </>
        ),
        // La ligne au dessin de Monday ; sans aperçu (Monday muet), les cases d'avant.
        ...(ligne?.apercu?.length ? { tableau: <TableauMonday colonnes={colonnesMonday()} />, cases: [], aide: "Ce que l'assistant écrit sur la ligne Twenty CRM. Chaque case se corrige : ce que vous tapez part tel quel." } : { cases, aide: null }),
        retablir: mondayRetouche ? () => { setRelanceLe(null); setEdits?.((e) => { const n0 = { ...e }; delete n0.interlocuteur; delete n0.telephone; delete n0.email; delete n0.monday; return n0; }); } : null,
      };
    }
    if (q.type === "mail") {
      const change = (k) => (v) => setMail({ ...m, [k]: v });
      return {
        kicker: "MAIL",
        titre: MAILS[m.modele || pm.modele] || pm.titre,
        haut: (
          <>
            {/* La boîte d'où il part (8 oct. 2026), et à sa droite les versions du mail en bascule (9 oct. 2026). */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={`m-0 text-[13px] ${pm.depuis ? "text-ardoise" : "text-ambre"}`}>{pm.depuis ? <>Depuis <span className="text-encre">{pm.depuis}</span></> : "Aucune boîte connectée : il deviendra un brouillon"}</p>
              {pm.variantes?.length > 1 && (
                <div role="group" aria-label="Version du mail" className="flex flex-none gap-1 rounded-full bg-rail-actif p-1">
                  {pm.variantes.map((v) => {
                    const on = m.modele === v.slug;
                    return <button key={v.slug} type="button" aria-pressed={on} onClick={() => setMail({ ...m, objet: v.objet, corps: v.corps, modele: v.slug })} className={`h-7 rounded-full px-3 text-[12.5px] transition-colors ${on ? "bg-surface-pleine text-encre" : "text-ardoise hover:text-encre"}`} style={on ? undefined : { background: "transparent" }}>{MAILS[v.slug] || v.titre}</button>;
                  })}
                </div>
              )}
            </div>
          </>
        ),
        cases: [
          { label: "À", large: true, statut: (m.a || "") !== (pm.a || "") ? "modifié" : null, warn: !m.a || (pm.a_incertain && m.a === pm.a), source: pm.a_incertain && m.a === pm.a ? pm.a_incertain : null, edit: { type: "texte", valeur: m.a, changer: change("a"), placeholder: "adresse@agence.fr" } },
          { label: "Objet", large: true, statut: m.objet !== pm.objet ? "modifié" : null, edit: { type: "texte", valeur: m.objet, changer: change("objet") } },
          { label: "Message", statut: m.corps !== pm.corps ? "modifié" : null, large: true, edit: { type: "zone", valeur: m.corps, changer: change("corps"), lignes: 12 } },
        ],
        aide: m.a ? "+ votre signature, chargée dans votre compte." : "Sans adresse, il ne part pas.",
        retablir: modifie || m.modele !== pm.modele ? () => setMail({ a: pm.a || "", objet: pm.objet, corps: pm.corps, modele: pm.modele }) : null,
      };
    }
    if (q.type === "sms") {
      const lien = `sms:${String(edits?.sms_a ?? q.a ?? "").replace(/\s+/g, "")}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(sms)}`;
      return {
        kicker: "SMS · SUR VOTRE PORTABLE", titre: `SMS à ${interlocuteur || agence?.nom || "l'agent"}`,
        haut: (
          <div className="flex flex-wrap items-center gap-2.5">
            <a href={lien} className="inline-flex h-9 items-center rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe hover:bg-menthe-survol">Ouvrir dans Messages</a>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(sms).then(() => toast("SMS copié")).catch(() => {}); }} className="h-9 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>Copier le texte</button>
          </div>
        ),
        cases: [
          { label: "À", large: true, statut: (edits?.sms_a ?? q.a ?? "") !== (q.a || "") ? "modifié" : null, warn: !String(edits?.sms_a ?? q.a ?? "").trim(), edit: setEdits ? { type: "texte", valeur: edits?.sms_a ?? q.a ?? "", changer: (v) => setEdits((e) => ({ ...e, sms_a: v })), placeholder: "06 12 34 56 78" } : null, valeur: setEdits ? undefined : q.a || "Numéro inconnu" },
          { label: "Message", large: true, statut: sms !== q.texte ? "modifié" : null, edit: { type: "zone", valeur: sms, changer: (v) => { setSms(v); setEdits?.((e) => ({ ...e, sms: v })); }, lignes: 14 } },
        ],
        aide: "À la validation, une notification arrive sur votre portable : un tap ouvre Messages, le numéro et le texte déjà remplis.",
        retablir: sms !== q.texte ? () => { setSms(q.texte); setEdits?.((e) => ({ ...e, sms: q.texte })); } : null,
      };
    }
    if (q.type === "relance") return {
      kicker: "", titre: `Rappeler ${interlocuteur || agence?.nom || ""}`.trim(),
      cases: [
        { label: "Date", statut: relanceLe ? "modifié" : null, large: true, edit: { type: "date", valeur: dateRelance, changer: setRelanceLe } },
        pourquoi(pr, !!relanceLe, "Date par défaut : rien n'a été dit"),
        { label: "Quoi", valeur: pr.prochaine?.quoi, large: true },
        pr.prochaine?.si_fiche && { label: "Annulée", valeur: "Si la fiche arrive", large: true },
      ].filter(Boolean),
      retablir: relanceLe ? () => setRelanceLe(null) : null,
    };
    if (q.type === "relance_suivante") return {
      kicker: "SECONDE RELANCE", titre: "Faire le point",
      cases: [
        { label: "Date", statut: relance2Le ? "modifié" : null, large: true, edit: { type: "date", valeur: relance2Le || pr2.prochaine?.le, changer: setRelance2Le } },
        pourquoi(pr2, !!relance2Le, "Date par défaut : trois semaines"),
        { label: "Quoi", valeur: pr2.prochaine?.quoi, large: true },
      ],
      retablir: relance2Le ? () => setRelance2Le(null) : null,
    };
    if (q.type === "diffusion") return {
      kicker: "EMAILING · LISTE DE DIFFUSION", titre: q.liste,
      cases: [
        { label: "Adresse", statut: "nouveau", valeur: m?.a || q.a || "Il manque l'adresse", warn: !(m?.a || q.a) },
      ],
    };
    if (q.type === "fiche") return {
      kicker: "FICHE · CE QUI S'AJOUTE", titre: agence?.nom || appel.agent,
      cases: [
        (q.infos?.secteurs || []).length && { label: "Secteurs", statut: "nouveau", valeur: q.infos.secteurs.join(", ") },
        q.infos?.email && { label: "Email", statut: "nouveau", valeur: q.infos.email },
        (q.infos?.notes || []).length && { label: "Notes", statut: "nouveau", valeur: q.infos.notes.join("\n"), large: true },
      ].filter(Boolean),
    };
    if (q.type === "nouveau_contact") return {
      kicker: "CONTACT DONNÉ PENDANT L'APPEL", titre: q.contact.nom || "Nouveau contact",
      cases: [
        q.contact.telephone && { label: "Téléphone", statut: "nouveau", valeur: q.contact.telephone, warn: !!q.incertain, source: q.incertain || null },
        q.contact.email && { label: "Email", statut: "nouveau", valeur: q.contact.email },
        { label: "D'où ça vient", valeur: `« ${q.source} »`, large: true },
        { label: "Suite", valeur: "En tête de file aujourd'hui", large: true },
      ].filter(Boolean),
    };
    if (q.type === "ne_plus_appeler") return {
      kicker: "MONDAY", titre: "Ne plus appeler",
      cases: [
        { label: "Twenty CRM", statut: "modifié", valeur: "« Ne plus appeler », relance vidée" },
        { label: "File", valeur: "Ne revient plus" },
      ],
    };
    if (q.type === "signaler_bien") return {
      kicker: "BIEN ÉVOQUÉ", titre: q.biens[0],
      cases: [
        { label: "Biens", statut: "nouveau", valeur: q.biens.join("\n"), source: q.source ? `Dit : « ${q.source} »` : null, large: true },
        { label: "Suite", valeur: "Dossier créé à l'arrivée de la fiche", large: true },
      ],
    };
    if (q.type === "prevenir") return {
      kicker: "MESSAGE · NOTIFICATION", titre: "Prévenir un collègue",
      cases: [
        { label: "À", valeur: q.pour.map(prenomDe).join(", ") },
        { label: "Quand", valeur: "À la validation" },
        { label: "Message", valeur: `Vous avez appelé ${agence?.nom || appel.agent} : ${ISS[issue] || ""}${appel.resume ? `. ${appel.resume}` : ""}`, large: true },
      ],
    };
    return { kicker: "ÉTAPE", titre: q.titre, cases: [{ label: "Détail", valeur: q.texte || q.titre, large: true }] };
  };

  // La raison d'un changement, d'un clic : décocher une étape, changer la date de relance, retoucher le mail.
  const [raisons, setRaisons] = useState({});
  const v2 = !!appel.lecture_v2;
  const choisirRaison = (cle) => (k) => {
    setRaisons((x) => ({ ...x, [cle]: k }));
    base44.request("POST", `/api/prospection/mode-appel/appels/${appel.id}/raison`, { body: { cle, raison: k } }).catch(() => {});
  };
  const etape = (q, champs) => ({ parce: v2 ? q.parce_que || null : null, raison: raisons[q.type] || null, choisirRaison: choisirRaison(q.type), demandeRaison: v2 && !!appel.id && ((!(q.toujours || coches.has(q.id)) && q.coche !== false) || (q.type === "relance" && !!relanceLe && relanceLe !== q.prochaine?.le) || (q.type === "mail" && !!modifie)), k: q.id, q, on: q.toujours || coches.has(q.id), basculer: q.toujours ? null : basculer(q.id), voir: () => setOuverte(q.id), retirer: !q.toujours && RETIRABLES.includes(q.type) ? retirer(q) : null, ...champs });
  const maintenant = [];
  if (pmo) {
    const detail = ligne?.etat === "trouvee" ? `${ligne.ligne.nom?.replace(/\u200b/g, "").trim() || "Contact sans nom"}, retrouvé par ${ligne.par}` : ligne?.etat === "nouvelle" ? "Nouveau contact" : ligne?.etat === "doute" ? (choisie ? `Contact choisi : ${choisie.nom}` : "C'est bien ce contact ? Choisissez") : ligne?.texte || "";
    // Un rappel d'un autre interlocuteur (13 oct. 2026) : « Contact modifié », ses cases remplacent celles de la ligne.
    maintenant.push(etape(pmo, { label: ligne?.contact_modifie ? "Contact modifié" : "Contact Twenty CRM", detail, warn: doute || ligne?.etat === "indisponible", // Un interrupteur aussi pour Twenty (15 nov. 2026, Jules) : éteint, le contact ne part pas dans Twenty CRM (`sans_twenty`).
    ...(edits?.sans_twenty ? { on: false, warn: false, basculer: () => setEdits((e) => ({ ...e, sans_twenty: false })) } : setEdits ? { basculer: () => setEdits((e) => ({ ...e, sans_twenty: true })) } : {}) }));
  }
  if (par("ne_plus_appeler")) maintenant.push(etape(par("ne_plus_appeler"), { label: "Ne plus appeler", detail: "Ni relance ni mail" }));
  if (pm) maintenant.push(etape(pm, { label: "Email", detail: `${MAILS[mail?.modele || pm.modele] || pm.titre} · ${mail?.a ? `à ${mail.a}` : "adresse manquante : il ne part pas"}${pm.a_incertain && mail?.a === pm.a ? " · adresse à vérifier" : ""}${modifie ? " · modifié" : ""}`, warn: !mail?.a || (pm.a_incertain && mail?.a === pm.a) }));
  // Plus de « Ajouter à la liste de diffusion agents » ni de « Noter le bien évoqué » (16 nov. 2026, Jules), même sur un
  // appel préparé avant : le bien part dans la remarque du contact Twenty CRM.
  for (const q of props.filter((x) => ["fiche", "nouveau_contact"].includes(x.type) && !x.cache)) {
    const lib = { fiche: "Compléter sa fiche", nouveau_contact: "Appeler le contact donné" }[q.type];
    maintenant.push(etape(q, { label: lib, detail: String(q.titre).replace(/^Ajouter à sa fiche : /, ""), warn: !!q.incertain }));
  }
  // Le SMS à la validation, en dernier de « Maintenant » (11 déc. 2026, Jules : « il doit se faire immédiatement ») :
  // coché, il arrive prêt sur le portable ; le numéro se change (en essai, on y met le sien pour recevoir la notification).
  const aSms = String(edits?.sms_a ?? psms?.a ?? "").trim();
  if (psms) maintenant.push(etape(psms, { label: "SMS", detail: aSms ? `au ${aSms}, prêt sur votre portable à la validation` : "numéro manquant", warn: !aSms }));
  const ensuite = [];
  if (pr) ensuite.push(etape(pr, { label: "Planifier la relance", detail: `${pr.prochaine?.quoi}${relanceLe ? " · date changée" : ""}`, warn: !relanceLe && !!pr.incertain }));
  if (pr2) ensuite.push(etape(pr2, { label: "Seconde relance", detail: `${jourLong(relance2Le || pr2.prochaine?.le)} · ${pr2.prochaine?.quoi}`, warn: !relance2Le && !!pr2.incertain }));
  const pv = par("prevenir");
  if (pv) ensuite.push(etape(pv, { label: "Prévenir un collègue", detail: pv.pour.map((e) => e.split("@")[0].split(".")[0]).map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(", ") }));
  const n = [...maintenant, ...ensuite].filter((e) => e.on).length;
  // Le compte et les noms des étapes pour le Valider épinglé au-dessus de la saisie (15 nov. 2026).
  const nomsResume = [...maintenant, ...ensuite].filter((e) => e.on).map((e) => e.label).join("|");
  useEffect(() => { onResume?.({ n, doute: !!doute, envoi: !!envoi, noms: nomsResume ? nomsResume.split("|") : [] }); }, [n, doute, envoi, nomsResume]);
  // Les étapes de la fenêtre, rangées par moment : maintenant, puis chaque date de relance dans l'ordre.
  const COURT = { monday: ligne?.contact_modifie ? "Contact modifié" : "Contact Twenty CRM", ne_plus_appeler: "Ne plus appeler", mail: "Email", sms: "SMS", diffusion: "Liste de diffusion", fiche: "Compléter sa fiche", signaler_bien: "Bien évoqué", nouveau_contact: "Contact donné", relance: "Relance", relance_suivante: "Seconde relance", prevenir: "Prévenir un collègue" };
  const dateDe = (e) => (e.q.type === "relance" ? dateRelance : e.q.type === "relance_suivante" ? relance2Le || pr2?.prochaine?.le : null);
  const datees = ensuite.filter((e) => dateDe(e)).sort((x, y) => String(dateDe(x)).localeCompare(String(dateDe(y))));
  const pas = [
    ...[...maintenant, ...ensuite.filter((e) => !dateDe(e))].map((e) => ({ ...e, groupe: "Maintenant" })),
    ...datees.map((e) => ({ ...e, groupe: jourLong(dateDe(e)) })),
  ].map((e) => ({ ...e, court: COURT[e.q.type] || e.label }));

  // « Valide », dit à l'assistant (9 nov. 2026) : le même chemin que le bouton, après que ses changements sont à l'écran.
  const lancementVu = useRef(lancement);
  useEffect(() => {
    if (lancement === lancementVu.current) return;
    lancementVu.current = lancement;
    if (envoi) return;
    if (doute) { onLancementRefuse?.("Twenty CRM a plusieurs contacts possibles : ouvrez « Contact Twenty CRM » et choisissez le bon, puis redites-moi."); return; }
    if (!n) { onLancementRefuse?.("Aucune étape n'est active : dites-moi quoi faire."); return; }
    onLancer({ vues: [...vues.current] });
  }, [lancement]);
  useEffect(() => { if (edits?.sms != null) setSms(edits.sms); }, [edits?.sms]);
  return (
    <div className="flex flex-col">
      {/* `sobre` (15 nov. 2026, Jules : les actions dans le chat de l'assistant) : ni la phrase du dessus ni son « changer »
          (l'assistant change l'issue si on le lui dit), plus d'ambre, et Valider petit, à la couleur de l'accent. */}
      {!sobre && <div className="mb-1 flex items-center justify-center px-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`truncate text-[13px] ${issue === "pas_interesse" ? "text-ardoise" : "text-menthe"}`} title={passe || ISS[issue] || ""}>{passe || ISS[issue] || ""}</span>
          {/* AK a mal lu : on réécrit la phrase, et on peut réorienter les actions sur la même transcription. */}
          {(onChangerIssue || setEdits) && <button type="button" onClick={() => setChoixIssue((x) => !x)} disabled={changementEnCours} className="shrink-0 p-0 text-[13px] text-ardoise underline hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>changer</button>}
        </span>
      </div>}
      {v2 && appel.parce_que?.issue && <p className="m-0 mb-2 px-1 text-[12.5px] leading-[1.4] text-ardoise">Parce que : {appel.parce_que.issue}</p>}
      {choixIssue && (
        <div className="mb-3 flex flex-col gap-2 px-1">
          {setEdits && (
            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-ardoise">Ce qui s'est passé (part dans Twenty CRM)</span>
              <textarea rows={2} value={passe} onChange={(e) => setEdits((x) => ({ ...x, passe: e.target.value }))} placeholder="Le secrétariat transmet à la direction, rappeler jeudi"
                className="w-full resize-none rounded-xl border border-trait bg-transparent px-3 py-2 text-[13.5px] text-encre outline-none focus:border-menthe" />
            </label>
          )}
          {onChangerIssue && (
            <div className="flex flex-col gap-1">
              <span className="text-[12px] text-ardoise">Refaire les actions pour</span>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(ISS).filter(([k]) => k !== issue).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => { setChoixIssue(false); onChangerIssue(k); }} className="h-8 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}>{l}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {blocDecroche(false)}
      {maintenant.length > 0 && (
        <>
          <Trait p={p("v0")} moment="Maintenant" />
          <Carte etapes={maintenant} sobre={sobre} />
        </>
      )}

      {ensuite.length > 0 && (
        <>
          <Trait p={p(maintenant.length ? "v1" : "v0")} moment={pr && dateRelance ? enJour(String(dateRelance).slice(0, 10)) : "Ensuite"} />
          <Carte etapes={ensuite} sobre={sobre} />
        </>
      )}

      {retirees.size > 0 && (
        <p className="m-0 mt-4 px-1 text-[13px] text-ardoise">
          Ne sera plus proposé : {[...retirees].map((t, i) => (
            <React.Fragment key={t}>{i > 0 && ", "}{NOMS_RETIRABLES[t] || t} <button type="button" onClick={() => retablir(t)} className="p-0 text-[13px] text-menthe underline-offset-4 hover:underline" style={{ background: "transparent" }}>Rétablir</button></React.Fragment>
          ))}
        </p>
      )}
      {doute && <p className="m-0 mt-4 px-1 text-[14px] text-ambre">Twenty CRM a plusieurs contacts possibles : ouvrez « Contact Twenty CRM » et choisissez le bon.</p>}
      {/* Les fiches sous les actions (25 nov. 2026, Jules : « on a actions et fiches, normal ») : celle de la personne. */}
      {sobre && fiches}
      {sobre ? (
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={() => onLancer({ vues: [...vues.current] })} disabled={envoi || !n || doute}
            className="inline-flex h-9 items-center rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe transition-colors hover:bg-menthe-survol disabled:opacity-50">
            {envoi ? "Validation…" : `Valider · ${n} étape${n > 1 ? "s" : ""}`}
          </button>
        </div>
      ) : (
        <>
          <Trait p={p("v2")} />
          <button type="button" onClick={() => onLancer({ vues: [...vues.current] })} disabled={envoi || !n || doute}
            className="w-full rounded-full bg-encre py-[18px] text-[17px] text-fond hover:opacity-90 disabled:opacity-50">
            {envoi ? "Validation…" : `Valider · ${n} étape${n > 1 ? "s" : ""}`}
          </button>
        </>
      )}

      {/* L'aperçu (l'œil) ne parcourt que les étapes activées (21 oct. 2026, Jules : « le mail désactivé, on ne doit plus le
          voir dans l'aperçu ») ; une étape désactivée ne s'y montre que si l'on ouvre son propre œil. */}
      {ouverte && pas.some((x) => x.k === ouverte) && <Panneau pas={pas.filter((x) => x.on || x.k === ouverte)} ouverte={ouverte} setOuverte={setOuverte} contenuDe={contenuDe} onFermer={() => setOuverte(null)} onValider={(o) => onLancer({ ...(o || {}), vues: [...vues.current] })} validable={!!n && !doute} envoi={envoi} envoiFenetre={envoiFenetre} onQuitterEnvoi={onQuitterEnvoi} onVoir={(k) => vues.current.add(k)} />}
    </div>
  );
}
