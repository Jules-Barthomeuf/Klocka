import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { CadreEpingle } from "@/components/dashboard/CadreEpingle";
import { base44 } from "@/api/base44Client";
import { dateJournal, ouvrirFiche } from "@/lib/fiche-dossier";

// « Fiches », en haut à gauche de l'accueil, à la place de l'Agenda (19 nov. 2026, Jules : « on range, on part, on
// revient dans la journée : il faut juste réouvrir facilement les fiches ; on passe la souris dessus, on a les fiches
// récentes, on clique et ça ouvre la fiche ») : les dix fiches qu'on a ouvertes le plus récemment, les siennes (la fiche
// est la même pour tous) ; un clic l'ouvre à droite. Depuis le 28 nov. 2026, un panneau épinglé à droite du chat.
//
// « Cartes groupées » (28 nov. 2026, Jules) : le grand titre « Fiches » et la croix ronde à sa droite (la recherche en
// pastille retirée le même jour), les filtres Tout / Clients / Agents / Agences (le filtre actif en blanc) ; les fiches rangées
// dans des blocs gris arrondis, « À relire · n » puis Aujourd'hui, Hier, Plus tôt. Chaque ligne : les initiales dans un
// rond teinté selon le type (sa tête quand on l'a), le nom en gras, le type dessous ; à droite le nombre de lignes en
// gros, ou l'heure, ou la date.

const GENRE = { client: "Client", agent: "Agent", agence: "Agence", bien: "Dossier" };
// Le rond teinté : l'accent du compte pour un client, le jaune pour un agent, le gris pour une agence ou un dossier.
const TEINTE = { client: "bg-menthe/15 text-menthe", agent: "bg-jaune/15 text-jaune", agence: "bg-ardoise/15 text-craie", bien: "bg-ardoise/15 text-craie" };
const FILTRES = [["tout", "Tout"], ["client", "Clients"], ["agent", "Agents"], ["agence", "Agences"]];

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
function Ligne({ f, droite = null }) {
  return (
    <li>
      <button type="button" onClick={() => ouvrirFiche(f.cle, { nom: f.nom })}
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
function Bloc({ titre, children }) {
  return (
    <section className="rounded-[16px] bg-surface-pleine px-1.5 pb-1.5 pt-3">
      <h3 className="m-0 px-3 pb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">{titre}</h3>
      <ul className="m-0 list-none p-0">{children}</ul>
    </section>
  );
}

const Chiffre = ({ n, mot }) => (
  <span className="flex flex-none flex-col items-end leading-none">
    <span className="text-[18px] tabular-nums text-encre">{n}</span>
    <span className="pt-1 text-[11.5px] text-brume">{mot}</span>
  </span>
);
const Date_ = ({ texte }) => <span className="flex-none text-[13px] tabular-nums text-ardoise">{texte}</span>;

export default function ListeFiches() {
  const { data, isLoading } = useQuery({ queryKey: ["fiche-dossier-recentes"], queryFn: () => base44.request("GET", "/api/fiche-dossier/recentes"), staleTime: 20_000, refetchOnMount: "always", retry: false });
  const fiches = data?.fiches || [];
  // Les fiches remplies par l'import qui attendent sa relecture (22 nov. 2026, Jules : « chaque analyste valide ses
  // dossiers ») : les siennes d'abord, en tête de la liste.
  const relire = useQuery({ queryKey: ["fiche-dossier-a-relire"], queryFn: () => base44.request("GET", "/api/fiche-dossier/a-relire"), staleTime: 60_000, retry: false });
  const aRelire = relire.data?.fiches || [];
  const [filtre, setFiltre] = useState("tout");
  const [toutRelire, setToutRelire] = useState(false);
  const garde = (f) => filtre === "tout" || f.genre === filtre;
  const relireVus = aRelire.filter(garde);
  const recentes = fiches.filter(garde);
  const periodes = ["Aujourd'hui", "Hier", "Plus tôt"].map((p) => [p, recentes.filter((f) => periodeDe(f.le) === p)]).filter(([, l]) => l.length);

  const entete = ({ fermer }) => (
    <div className="flex flex-col gap-4 px-5 pb-3 pt-2 max-md:pt-3">
      {/* La croix ronde à droite du titre (même jour, Jules : « enlève la barre de recherche, mets la croix à droite de Fiches »). */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 min-w-0 truncate text-[24px] font-normal leading-[1.15] tracking-[-0.02em] text-encre">Fiches</h2>
        <button type="button" onClick={fermer} aria-label="Fermer la colonne" title="Fermer"
          className="grid h-9 w-9 flex-none place-items-center rounded-full border border-bord-doux bg-surface-pleine text-ardoise transition-colors hover:border-bord-vif hover:text-encre">
          <X className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>
      <div role="tablist" aria-label="Filtrer les fiches" className="flex flex-wrap gap-1.5">
        {FILTRES.map(([k, mot]) => (
          <button key={k} type="button" role="tab" aria-selected={filtre === k} onClick={() => setFiltre(k)}
            className={`h-8 rounded-full px-3.5 text-[13.5px] transition-colors ${filtre === k ? "bg-encre text-fond" : "border border-bord-doux text-craie hover:text-encre"}`}
            style={filtre === k ? undefined : { background: "transparent" }}>{mot}</button>
        ))}
      </div>
    </div>
  );

  return (
    <CadreEpingle titre="Fiches" entete={entete}>
      <div className="flex flex-col gap-3 px-4 pb-4">
        <>
            {relireVus.length > 0 && (
              <Bloc titre={`À relire · ${relireVus.length}`}>
                {(toutRelire ? relireVus : relireVus.slice(0, 5)).map((f) => (
                  <Ligne key={f.cle} f={f} droite={<Chiffre n={f.lignes} mot={`ligne${f.lignes > 1 ? "s" : ""}${f.a_moi ? "" : " · équipe"}`} />} />
                ))}
                {relireVus.length > 5 && (
                  <li>
                    <button type="button" onClick={() => setToutRelire((v) => !v)} className="w-full rounded-[12px] px-3 py-2 text-left text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
                      {toutRelire ? "Réduire" : `Voir les ${relireVus.length}`}
                    </button>
                  </li>
                )}
              </Bloc>
            )}
            {isLoading ? <p className="m-0 px-2 py-2 text-[13px] text-brume">Chargement…</p>
              : !periodes.length ? <p className="m-0 px-2 py-2 text-[13px] leading-[1.5] text-ardoise">{fiches.length ? "Aucune fiche de ce type parmi les dernières ouvertes." : "Aucune fiche ouverte pour l'instant : elles viendront ici dès que tu en ouvres une."}</p>
                : periodes.map(([p, l]) => (
                  <Bloc key={p} titre={p}>
                    {l.map((f) => <Ligne key={f.cle} f={f} droite={<Date_ texte={p === "Aujourd'hui" ? heure(f.le) : dateJournal(f.le)} />} />)}
                  </Bloc>
                ))}
        </>
      </div>
    </CadreEpingle>
  );
}
