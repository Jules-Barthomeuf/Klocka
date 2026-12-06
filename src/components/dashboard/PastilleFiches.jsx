import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { CadreEpingle } from "@/components/dashboard/CadreEpingle";
import { base44 } from "@/api/base44Client";
import { dateJournal, ouvrirFiche } from "@/lib/fiche-dossier";

// « Fiches », en haut à gauche de l'accueil, à la place de l'Agenda (19 nov. 2026, Jules : « on range, on part, on
// revient dans la journée : il faut juste réouvrir facilement les fiches ; on passe la souris dessus, on a les fiches
// récentes, on clique et ça ouvre la fiche ») : les dix fiches qu'on a ouvertes le plus récemment, les siennes (la fiche
// est la même pour tous) ; un clic l'ouvre à droite. Depuis le 28 nov. 2026, un panneau épinglé à droite du chat.
//
// « Cartes groupées » (28 nov. 2026, Jules) : le titre et la croix des autres panneaux (même jour : « la police de la
// partie Fiches comme les deux autres » ; la recherche en pastille et les filtres retirés) ; les fiches rangées
// dans des blocs gris arrondis. Chaque ligne : les initiales dans un rond teinté selon le type (sa tête quand on l'a), le
// nom en gras, le type dessous ; à droite l'heure, « Hier » ou la date.
//
// Simplifié le 1er déc. 2026 (Jules : « pas les trucs à relire, simplifier ; les 10 fiches qu'on a consultées le plus
// récemment ») : plus de bloc « À relire » ni de nombre de lignes, plus de parties par jour ; un seul bloc,
// « Consultées récemment », les dix dernières ouvertes.

const GENRE = { client: "Client", agent: "Agent", agence: "Agence", bien: "Dossier" };
// Le rond teinté : l'accent du compte pour un client, le turquoise pour un agent (le jaune, olive sur fond sombre, retiré
// le même jour : « j'aime pas la couleur de l'icône des agents »), le gris pour une agence ou un dossier.
const TEINTE = { client: "bg-menthe/15 text-menthe", agent: "bg-statut-turquoise-fond text-statut-turquoise", agence: "bg-ardoise/15 text-craie", bien: "bg-ardoise/15 text-craie" };

const initiales = (nom) => String(nom || "").split(/[\s-]+/).filter((m) => /\p{L}/u.test(m)).slice(0, 2).map((m) => m[0].toUpperCase()).join("") || "?";
// Le genre sous le nom, puis ce que la liste en dit (« Lorient », « Analyse »), sans répéter le genre.
const sousDe = (f) => [GENRE[f.genre] || null, ...String(f.sous || f.detail || "").split(" · ").filter((x) => x && x !== GENRE[f.genre] && x !== "Twenty CRM")].filter(Boolean).join(" · ");
const isoJour = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Aujourd'hui, Hier ou Plus tôt, d'après le jour où la fiche a été ouverte. */
function periodeDe(le) {
  if (!le) return "Plus tôt";
  const j = isoJour(new Date(le));
  if (j === isoJour(new Date())) return "Aujourd'hui";
  if (j === isoJour(new Date(Date.now() - 864e5))) return "Hier";
  return "Plus tôt";
}
const heure = (le) => new Date(le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

function Rond({ f }) {
  if (f.photo && f.genre !== "bien") return <img src={f.photo} alt="" loading="lazy" className="h-10 w-10 flex-none rounded-full bg-relief object-cover object-[50%_25%]" />;
  return <span aria-hidden className={`grid h-10 w-10 flex-none place-items-center rounded-full text-[13.5px] font-medium ${TEINTE[f.genre] || TEINTE.agence}`}>{initiales(f.nom)}</span>;
}

/** Une ligne : le rond, le nom en gras et le type dessous ; à droite, le gros chiffre ou la date. */
function Ligne({ f, droite = null, avant = null }) {
  return (
    <li>
      <button type="button" onClick={() => { avant?.(); ouvrirFiche(f.cle, { nom: f.nom }); }}
        className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors hover:bg-relief" style={{ background: "transparent" }}>
        <Rond f={f} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium leading-[1.3] text-encre">{f.nom}</span>
          <span className="block truncate text-[13px] text-ardoise">{sousDe(f)}</span>
        </span>
        {droite}
      </button>
    </li>
  );
}

/** Un bloc gris arrondi : son titre, puis ses lignes. */
function Bloc({ titre, children, pied = null }) {
  return (
    <section className="k-voile-carte rounded-[16px] px-1.5 pb-1.5 pt-3">
      <h3 className="m-0 px-3 pb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">{titre}</h3>
      <ul className="m-0 list-none p-0">{children}</ul>
      {pied}
    </section>
  );
}

const sansAccents = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const FILTRES = [["tout", "Toutes"], ["client", "Clients"], ["agent", "Agents"], ["agence", "Agences"], ["bien", "Dossiers"]];

/**
 * Toutes les fiches, en grand (1er déc. 2026, Jules : « Tout voir, on clique, on voit toutes les fiches en grand sur le
 * fond, noir ou blanc selon le mode, dans une liste ; on peut chercher ») : la page entière au fond de la page, la
 * recherche (nom, type, étape), les types en pilules, une ligne par fiche comme dans le panneau. Un clic ferme la vue et
 * ouvre la fiche ; Échap ou la croix ferme.
 */
function ToutesLesFiches({ onFermer }) {
  const { data, isLoading } = useQuery({ queryKey: ["fiche-dossier-toutes"], queryFn: () => base44.request("GET", "/api/fiche-dossier/toutes"), staleTime: 30_000, retry: false });
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("tout");
  const champ = useRef(null);
  const fermer = useRef(onFermer);
  fermer.current = onFermer;
  useEffect(() => { champ.current?.focus(); const echap = (e) => { if (e.key === "Escape") fermer.current(); }; window.addEventListener("keydown", echap); return () => window.removeEventListener("keydown", echap); }, []);
  const toutes = data?.fiches || [];
  const vues = useMemo(() => {
    const mots = sansAccents(q).split(/\s+/).filter(Boolean);
    return toutes.filter((f) => (genre === "tout" || f.genre === genre) && mots.every((m) => sansAccents(`${f.nom} ${f.sous}`).includes(m)));
  }, [toutes, q, genre]);
  const quand = (f) => (f.vue_le ? (periodeDe(f.vue_le) === "Aujourd'hui" ? heure(f.vue_le) : periodeDe(f.vue_le) === "Hier" ? "Hier" : dateJournal(f.vue_le)) : "");
  return createPortal(
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-fond duration-200 animate-in fade-in-0" role="dialog" aria-modal="true" aria-label="Toutes les fiches">
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5 px-6 pb-16 pt-10 max-md:px-4 max-md:pt-[calc(24px+env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <h2 className="m-0 flex-1 text-[26px] font-normal text-encre">Toutes les fiches{toutes.length ? <span className="ml-2.5 text-[15px] tabular-nums text-ardoise">{toutes.length}</span> : null}</h2>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 place-items-center rounded-full text-craie transition-colors hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>
            <X className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </div>
        <label className="flex h-11 items-center gap-2.5 rounded-[14px] bg-barre px-4">
          <Search className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.8} />
          <input ref={champ} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher une fiche : un nom, une ville, une étape" aria-label="Chercher une fiche"
            className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" style={{ background: "transparent" }} />
        </label>
        <div className="flex h-9 items-center gap-0.5 self-start rounded-[12px] bg-barre p-[3px]" role="group" aria-label="Type de fiche">
          {FILTRES.map(([v, mot]) => (
            <button key={v} type="button" onClick={() => setGenre(v)} aria-pressed={genre === v}
              className={`inline-flex h-[30px] items-center rounded-[9px] px-3 text-[13.5px] transition-colors duration-200 ${genre === v ? "bg-pervenche/30 text-encre" : "text-craie hover:text-encre"}`} style={genre === v ? undefined : { background: "transparent" }}>
              {mot}
            </button>
          ))}
        </div>
        {isLoading ? <p className="m-0 py-6 text-[14px] text-brume">Chargement…</p>
          : !vues.length ? <p className="m-0 py-6 text-[14px] text-ardoise">{toutes.length ? "Aucune fiche ne correspond." : "Aucune fiche pour l'instant."}</p>
            : (
              <section className="k-voile-carte rounded-[16px] p-1.5">
                <ul className="m-0 list-none p-0">
                  {vues.map((f) => <Ligne key={f.cle} f={f} avant={onFermer} droite={<Date_ texte={quand(f)} />} />)}
                </ul>
              </section>
            )}
      </div>
    </div>,
    document.body,
  );
}

const Date_ = ({ texte }) => <span className="flex-none text-[13px] tabular-nums text-ardoise">{texte}</span>;

export default function ListeFiches() {
  const { data, isLoading } = useQuery({ queryKey: ["fiche-dossier-recentes"], queryFn: () => base44.request("GET", "/api/fiche-dossier/recentes"), staleTime: 20_000, refetchOnMount: "always", retry: false });
  const fiches = (data?.fiches || []).slice(0, 10);
  const [tout, setTout] = useState(false);
  // À droite, l'heure pour aujourd'hui, « Hier », sinon la date.
  const quand = (le) => { if (!le) return ""; const p = periodeDe(le); return p === "Aujourd'hui" ? heure(le) : p === "Hier" ? "Hier" : dateJournal(le); };

  return (
    <CadreEpingle titre="Fiches">
      <div className="flex flex-col gap-3 px-4 pb-4">
        {isLoading ? <p className="m-0 px-2 py-2 text-[13px] text-brume">Chargement…</p>
          : !fiches.length ? (
            <div className="flex flex-col items-start gap-2 px-2 py-2">
              <p className="m-0 text-[13px] leading-[1.5] text-ardoise">Aucune fiche ouverte pour l'instant : elles viendront ici dès que tu en ouvres une.</p>
              <button type="button" onClick={() => setTout(true)} className="p-0 text-[13.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>Tout voir</button>
            </div>
          )
            : (
              <Bloc titre="Consultées récemment" pied={(
                // « Tout voir », au milieu en bas du bloc (1er déc. 2026, Jules).
                <button type="button" onClick={() => setTout(true)} className="mt-1 w-full rounded-[12px] px-3 py-2.5 text-center text-[13.5px] text-craie transition-colors hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>
                  Tout voir
                </button>
              )}>
                {fiches.map((f) => <Ligne key={f.cle} f={f} droite={<Date_ texte={quand(f.le)} />} />)}
              </Bloc>
            )}
      </div>
      {tout && <ToutesLesFiches onFermer={() => setTout(false)} />}
    </CadreEpingle>
  );
}
