import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Loader2, Mail, MoreHorizontal, Pencil, Phone, Search, Send } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { toast } from "@/components/ui/avis";
import NouveauxAgents from "@/components/prospection/NouveauxAgents";
import { FicheDossierHote } from "@/components/fiche-dossier/FicheDossier";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import ModeAppel, { EnteteAgence, MenuPlus, PASTILLE_AGENCE } from "@/components/prospection/ModeAppel";
import ActionRonde from "@/components/prospection/ActionRonde";
import { ModeAppelUnique, lacher, prendre } from "@/components/prospection/FileRelances";
import { BlocsResume, FriseHistorique, TeteResumeHisto, ligneColonne } from "@/components/prospection/JourneeAppel";
import { accoladesRestantes, remplirModele, variablesRelance } from "../../server/prospection/modele-relance.js";
import AccoladesAFinir from "@/components/prospection/AccoladesAFinir";
import SesDerniersMails from "@/components/prospection/SesDerniersMails";
import { useAuth } from "@/lib/AuthContext";
import BoutonPersonnaliserRelances, { useCanevas } from "@/components/prospection/PersonnaliserRelances";
import { EQUIPE, prenomDe } from "../../server/prospection/equipe.js";
import OngletsRelation, { LIGNE_RELATION } from "@/components/prospection/NavRelances";
import BoutonPasser from "@/components/prospection/PasserRelance";
import AppelsTranscrits from "@/components/prospection/AppelsTranscrits";
import { filtrerLaFile } from "../../server/prospection/file-relances-regles.js";

// L'onglet Relances (10 déc. 2026, refait le 11 déc., Jules ; Aujourd'hui en boîte de réception le 13 déc., voir plus bas) :
//   - Vue d'ensemble : le mois en calendrier (version A de la planche), chaque jour avec ses relances par couleur et les
//     décalées faute de place ; un clic montre le jour à droite. On voit un mois à l'avance.
//   - Aujourd'hui : les cartes des agents du jour à gauche ; à droite l'appel (s'il y en a un) puis le mail préparé,
//     modifiable, qui ne part qu'au clic. Les agents A sans analyste viennent en tête chez tout le monde.
//   - Agents retiré le 11 déc. 2026 (Jules : « pas nécessaire, on a déjà le reste »).
// Le niveau et les dates se calculent côté serveur (server/prospection/niveaux.js).

const TRANSPARENT = { background: "transparent" };
const jourCourt = (j) => (j ? new Date(`${String(j).slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }) : "Jamais");
const libelleAgent = (x) => [x.nom, x.agence && x.agence !== x.nom ? x.agence : null].filter(Boolean).join(" · ") || "Agent";

function Niveau({ n }) {
  if (!n) return <span className="inline-block w-[26px]" aria-hidden />;
  // A en avant (l'accent), B et C en gris ; N (jamais appelé) en simple contour : il relève de la Prospection.
  const cls = n === "A" ? "bg-menthe text-sur-menthe" : n === "B" ? "bg-relief text-encre" : n === "C" ? "bg-ctl text-ardoise" : "border border-trait text-ardoise";
  return <span className={`inline-grid h-[22px] w-[26px] flex-none place-items-center rounded-full text-[12.5px] font-medium tabular-nums ${cls}`} title={n === "N" ? "Nouveau : jamais appelé" : `Agent ${n}`}>{n}</span>;
}

// La couleur d'un groupe de relances (11 déc. 2026) : sous 24 h, client de la zone, convenues ou en retard, rythme A et B.
// Les cases du calendrier sans code couleur (11 déc. 2026, Jules : « on ne comprend pas le vert, les deux chiffres, les
// 13 décalées ») : en toutes lettres « 8 relances » ou « 5 appels », les premiers noms, « +5 autres » ; seules les
// urgentes (une fiche ou une réponse à traiter sous 24 h) en rouge ; « Plein » quand le jour a ses relances au plafond.
const nomCourt = (x) => { const m = String(x.nom || x.agence || "Agent").trim().split(/\s+/); return m.length > 1 ? `${m[0]} ${m[m.length - 1].charAt(0)}.` : m[0]; };
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
// Du lundi au vendredi seulement (11 déc. 2026, Jules : « samedi et dimanche, ça sert à rien, il n'y a rien ; cache-le »).
const jourLong = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(/^./, (x) => x.toUpperCase());

const heure = (iso) => (iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }) : "");

/**
 * Un nom qu'on clique pour ouvrir la fiche de l'agent, la seule fiche de la plateforme (11 déc. 2026, Jules : « une fiche,
 * c'est toujours le même modèle, pour un agent, un bien ou un client ») : celle du CRM et de l'assistant, au centre.
 */
const voirFiche = (x) => (x.agent_id ? ouvrirFiche(`agent:${x.agent_id}`, { nom: x.nom || null }) : null);
function NomCliquable({ x, barre = false }) {
  const cls = `truncate text-left text-[14.5px] ${barre ? "text-ardoise line-through" : "text-encre"}`;
  if (!x.agent_id) return <span className={cls}>{libelleAgent(x)}</span>;
  return <button type="button" onClick={() => voirFiche(x)} className={`${cls} p-0 underline-offset-2 hover:underline`} style={TRANSPARENT} title="Ouvrir sa fiche">{libelleAgent(x)}</button>;
}

// Le Tableau de bord (11 déc. 2026, Jules : « dans le calendrier, aller avant et voir les appels qu'on a faits, ainsi que
// ceux des autres ; cliquer sur chaque personne et voir son statut, sa fiche, quand on l'a appelé, quand la relance est
// prévue ») : le mois en calendrier, d'un an en arrière au mois prochain. Un jour passé montre les appels faits (les miens
// ou toute l'équipe), un jour à venir les relances prévues ; chaque nom ouvre la fiche de l'agent, à droite.
// Plus monté depuis le 17 déc. 2026 (Jules : « le calendrier, on s'en sert pas trop ») : Nouveaux a pris sa place ; gardé.
function VueEnsemble({ ouvrirAujourdhui }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Décaler une relance en glissant son nom sur un autre jour (11 déc. 2026, Jules : « on a pris un jour de congé ; on
  // clique longtemps sur un nom et on le glisse dans le jour qu'on veut »). Les miennes seulement, vers aujourd'hui ou plus
  // tard, jamais le week-end ; « Annuler » la remet.
  const [glisse, setGlisse] = useState(null);
  const [survol, setSurvol] = useState(null);
  const rafraichirTout = () => { for (const k of [["relances-calendrier"], ["relances-aujourdhui"], ["mes-relances"]]) queryClient.invalidateQueries({ queryKey: k }); };
  const decaler = useMutation({
    mutationFn: ({ x, jour }) => base44.request("POST", "/api/prospection/relances/decaler", { body: { cle: x.cle, agent_id: x.agent_id || null, jour } }).then((r) => ({ r, x, jour })),
    onSuccess: ({ r, x, jour }) => {
      rafraichirTout();
      setChoisi(jour);
      toast.success(`${x.nom || "La relance"} : ${jourLong(jour).toLowerCase()}`, { action: { mot: "Annuler", faire: () => base44.request("POST", "/api/prospection/relances/decaler/annuler", { body: { id: r.id } }).then(rafraichirTout).catch(() => toast.error("Le report n'a pas été annulé.")) } });
    },
    onError: (e) => toast.error(e?.message || "La relance n'a pas été décalée."),
  });
  const [decalage, setDecalage] = useState(0);
  const [choisi, setChoisi] = useState(null);
  // « Les miens » d'abord en arrivant (11 déc. 2026, Jules) ; « Toute l'équipe » d'un clic.
  const [qui, setQui] = useState("moi");
  const auj = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const [a0, m0] = auj.split("-").map(Number);
  const premier = new Date(Date.UTC(a0, m0 - 1 + decalage, 1));
  const mois = premier.toISOString().slice(0, 7);
  const { data, isLoading, error } = useQuery({
    queryKey: ["relances-calendrier", decalage < 0 ? mois : null],
    queryFn: () => base44.request("GET", `/api/prospection/relances/calendrier${decalage < 0 ? `?mois=${mois}` : ""}`),
    staleTime: 60_000, placeholderData: (avant) => avant,
  });
  if (isLoading && !data) return <p className="py-10 text-center text-[14px] text-ardoise">Chargement du calendrier…</p>;
  if (error || !data?.ok) return <p className="py-10 text-center text-[14px] text-ardoise">Le calendrier ne se charge pas. Réessayez dans un instant.</p>;
  const parJour = new Map(data.jours.map((j) => [j.jour, j]));
  const moisLabel = premier.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).replace(/^./, (x) => x.toUpperCase());
  const debut = new Date(premier); debut.setUTCDate(1 - ((premier.getUTCDay() + 6) % 7));
  const cases = Array.from({ length: 42 }, (_, i) => { const d = new Date(debut); d.setUTCDate(debut.getUTCDate() + i); return d; });
  const semaines = (cases.slice(35).some((d) => d.getUTCMonth() === premier.getUTCMonth()) ? cases : cases.slice(0, 35)).filter((d) => ![0, 6].includes(d.getUTCDay()));
  const appelsDe = (x) => (x?.appels || []).filter((y) => qui === "tous" || y.moi);
  const relancesDe = (x) => (x?.items || []).filter((y) => qui === "tous" || y.moi !== false);
  const selJour = choisi || data.jour;
  const sel = parJour.get(selJour) || null;
  const appelsSel = appelsDe(sel);
  const relancesSel = relancesDe(sel);
  const urgentesSel = relancesSel.filter((y) => y.groupe === "urgent").length;
  const ouvrir = (cle) => navigate(`${createPageUrl("Prospection")}?relances=1&cle=${encodeURIComponent(cle)}`);
  const fleche = "grid h-9 w-9 place-items-center rounded-full border border-trait text-craie disabled:opacity-40";
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => { setDecalage((x) => Math.max(-12, x - 1)); setChoisi(null); }} disabled={decalage <= -12} aria-label="Mois précédent" className={fleche} style={TRANSPARENT}><ChevronLeft className="h-4 w-4" /></button>
        <span className="min-w-[150px] text-center text-[16px] text-encre">{moisLabel}</span>
        <button type="button" onClick={() => { setDecalage((x) => Math.min(1, x + 1)); setChoisi(null); }} disabled={decalage >= 1} aria-label="Mois suivant" className={fleche} style={TRANSPARENT}><ChevronRight className="h-4 w-4" /></button>
        {decalage !== 0 && <button type="button" onClick={() => { setDecalage(0); setChoisi(null); }} className="h-9 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:text-encre" style={TRANSPARENT}>Aujourd'hui</button>}
        <span className="inline-flex rounded-full border border-trait p-0.5" role="group" aria-label="Les appels et les relances de qui">
          {[["tous", "Toute l'équipe"], ["moi", "Les miens"]].map(([k, mot]) => (
            <button key={k} type="button" onClick={() => setQui(k)} aria-pressed={qui === k}
              className={`h-8 rounded-full px-3.5 text-[13px] transition-colors ${qui === k ? "bg-relief text-encre" : "text-ardoise hover:text-encre"}`} style={qui === k ? undefined : TRANSPARENT}>{mot}</button>
          ))}
        </span>
        {/* Le mois en une ligne : ce qui a été fait, ce qui vient. */}
        <span className="ml-auto text-[13.5px] text-ardoise">
          {(() => {
            const duMois = data.jours.filter((y) => y.jour.slice(0, 7) === mois);
            const faits = duMois.reduce((t, y) => t + appelsDe(y).length, 0);
            const aVenir = duMois.filter((y) => y.jour >= data.jour).reduce((t, y) => t + relancesDe(y).filter((z) => !z.fait).length, 0);
            return <><span className="text-encre">{pluriel(faits, "appel fait", "appels faits")}</span>{` · ${pluriel(aVenir, "relance à venir", "relances à venir")} en ${moisLabel.split(" ")[0].toLowerCase()}`}</>;
          })()}
        </span>
      </div>
      <div className="flex flex-col gap-5 lg:flex-row">
        <div className="min-w-0 flex-1">
          {/* Le jour au-dessus de sa carte, en « MAR 3 », et dans la carte ce qui est fait et ce qui reste (11 déc. 2026,
              Jules, essai 4 de la planche : « le jour en dehors avec le chiffre du jour en dehors, c'est une constante »). */}
          <div className="grid grid-cols-5 gap-x-1.5 gap-y-3">
            {semaines.map((d) => {
              const j = d.toISOString().slice(0, 10);
              const x = parJour.get(j);
              const dans = d.getUTCMonth() === premier.getUTCMonth();
              const nAppels = appelsDe(x).length;
              const off = !dans || !x;
              const estAuj = j === data.jour;
              const rel = relancesDe(x);
              const faites = rel.filter((y) => y.fait).length;
              const n = x?.passe ? nAppels : rel.length;
              // Avant : les appels faits ; aujourd'hui et après : les relances qui restent.
              const noms = x?.passe ? appelsDe(x) : rel.filter((y) => !y.fait);
              const urgentes = x?.passe ? 0 : rel.filter((y) => y.groupe === "urgent" && !y.fait).length;
              const ligne = x?.passe ? (nAppels ? pluriel(nAppels, "appel", "appels") : "")
                : estAuj ? (rel.length ? `${faites} sur ${rel.length} faite${faites > 1 ? "s" : ""}` : nAppels ? pluriel(nAppels, "appel fait", "appels faits") : "")
                : rel.length ? pluriel(rel.length, "relance", "relances") : "";
              // La barre : aujourd'hui la part faite (vert) et ce qui reste (clair) ; plus tard, dans « Les miens », la charge sur le plafond du jour.
              const barre = off || x?.passe ? null : estAuj ? (rel.length ? [faites / rel.length, (rel.length - faites) / rel.length] : null) : qui === "moi" ? [0, rel.length / (data.par_jour || 15)] : null;
              const cible = glisse && j >= data.jour;
              return (
                <div key={j} className={`flex flex-col gap-1.5 ${off && !cible ? "opacity-30" : ""}`}>
                  <span className={`self-start px-1 text-[12px] uppercase tabular-nums tracking-[0.12em] ${estAuj ? "rounded-full bg-menthe px-2 text-sur-menthe" : x?.passe ? "text-brume" : "text-craie"}`}>
                    {d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", timeZone: "UTC" }).replace(".", "")}
                  </span>
                  <button type="button" disabled={off && !cible} onClick={() => setChoisi(j)} aria-label={`${jourLong(j)} : ${n} ${x?.passe ? "appels" : "relances"}`}
                    onDragOver={cible ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (survol !== j) setSurvol(j); } : undefined}
                    onDragLeave={glisse ? () => setSurvol((v) => (v === j ? null : v)) : undefined}
                    onDrop={cible ? (e) => { e.preventDefault(); const g = glisse; setGlisse(null); setSurvol(null); if (g && g.depuis !== j) decaler.mutate({ x: g.x, jour: j }); } : undefined}
                    className={`flex min-h-[120px] flex-1 flex-col gap-1 rounded-[18px] border p-3 text-left transition-colors ${survol === j ? "border-menthe bg-relief" : selJour === j ? "border-bord-vif bg-relief" : "border-bord-doux bg-surface hover:border-bord-vif"}`}>
                    {!off && ligne && <span className={`text-[13px] ${x?.passe ? "text-craie" : "text-encre"}`}>{ligne}</span>}
                    {!off && urgentes > 0 && <span className="text-[12px] text-alerte">{pluriel(urgentes, "urgente", "urgentes")}</span>}
                    {!off && noms.length > 0 && (
                      <span className="flex min-w-0 flex-col gap-0.5">
                        {noms.slice(0, 2).map((y) => (
                          <span key={y.cle || y.id} className={`truncate text-[12.5px] ${y.groupe === "urgent" && !x?.passe ? "text-alerte" : "text-ardoise"}`}>{nomCourt(y)}</span>
                        ))}
                        {noms.length > 2 && <span className="text-[12px] text-brume">+{noms.length - 2} autre{noms.length - 2 > 1 ? "s" : ""}</span>}
                      </span>
                    )}
                    {barre && (
                      <span className="mt-auto flex h-1.5 overflow-hidden rounded-full bg-relief" aria-hidden>
                        <span className="h-full bg-menthe" style={{ width: `${Math.min(100, barre[0] * 100)}%` }} />
                        <span className="h-full bg-craie" style={{ width: `${Math.min(100, barre[1] * 100)}%` }} />
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        <aside className="flex w-full flex-none flex-col gap-3 rounded-[28px] border border-bord-doux bg-surface p-5 lg:w-[380px]">
          <span className="font-titre text-[20px] text-encre">{jourLong(selJour)}</span>
          {!sel?.passe && (
            <>
              <span className="text-[13.5px] text-ardoise">{!relancesSel.length ? "Pas de relance prévue ce jour-là." : `${relancesSel.length} relance${relancesSel.length > 1 ? "s" : ""} prévue${relancesSel.length > 1 ? "s" : ""}${urgentesSel ? ` · ${urgentesSel} sous 24 h` : ""}`}</span>
              {selJour >= data.jour && relancesSel.some((y) => y.moi !== false && !y.fait) && <span className="text-[12.5px] text-brume">Glissez un nom sur un autre jour pour décaler la relance.</span>}
              {sel?.decalees > 0 && <span className="rounded-[12px] bg-relief px-3 py-2 text-[13px] text-craie">{sel.decalees > 1 ? `${sel.decalees} de ces relances étaient prévues avant` : "Une de ces relances était prévue avant"} : les jours d'avant avaient déjà leurs {data.par_jour} relances, le plus qu'on prévoit par jour.</span>}
              <ul className="m-0 flex max-h-[360px] list-none flex-col overflow-auto p-0">
                {relancesSel.map((x) => {
                  const mobile = x.moi !== false && !x.fait && selJour >= data.jour;
                  return (
                  <li key={x.cle} draggable={mobile} title={mobile ? "Glissez sur un autre jour pour la décaler" : undefined}
                    onDragStart={mobile ? (e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", x.nom || x.cle); setGlisse({ x, depuis: selJour }); } : undefined}
                    onDragEnd={mobile ? () => { setGlisse(null); setSurvol(null); } : undefined}
                    className={`flex items-start gap-2.5 border-t border-trait py-2.5 ${mobile ? "cursor-grab active:cursor-grabbing" : ""} ${glisse?.x?.cle === x.cle ? "opacity-50" : ""}`}>
                    <Niveau n={x.niveau} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <NomCliquable x={x} barre={x.fait} />
                      <span className="truncate text-[12.5px] text-ardoise">{x.groupe === "urgent" && <span className="text-alerte">Urgente · </span>}{[x.decale_au ? "Décalée ici" : null, x.motif?.libelle, x.ville, x.moi === false ? x.par : null, x.raison].filter(Boolean).join(" · ")}</span>
                    </span>
                  </li>
                  );
                })}
              </ul>
            </>
          )}
          {(sel?.passe || appelsSel.length > 0) && (
            <>
              <span className={`text-[13.5px] text-ardoise ${sel?.passe ? "" : "mt-2"}`}>{appelsSel.length ? `${appelsSel.length} appel${appelsSel.length > 1 ? "s" : ""} fait${appelsSel.length > 1 ? "s" : ""}${qui === "moi" ? " par moi" : ""}` : qui === "moi" ? "Aucun appel de ma part ce jour-là." : "Aucun appel ce jour-là."}</span>
              <ul className="m-0 flex max-h-[480px] list-none flex-col overflow-auto p-0">
                {appelsSel.map((x) => (
                  <li key={x.id} className="flex items-start gap-2.5 border-t border-trait py-2.5">
                    <Niveau n={x.niveau} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <NomCliquable x={x} />
                      <span className="truncate text-[12.5px] text-ardoise">{[x.issue, x.ville, `${x.moi ? "moi" : x.par || "?"} à ${heure(x.le)}`].filter(Boolean).join(" · ")}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {selJour === data.jour && sel?.items?.some((y) => y.moi !== false) && (
            <button type="button" onClick={ouvrirAujourdhui} className="mt-auto inline-flex h-10 items-center justify-center rounded-full bg-menthe px-5 text-[14px] text-sur-menthe hover:bg-menthe-survol">Faire les relances du jour</button>
          )}
          {selJour > data.jour && sel?.items?.some((y) => y.moi !== false) && (
            <button type="button" onClick={() => ouvrir(sel.items.find((y) => y.moi !== false).cle)} className="mt-auto inline-flex h-10 items-center justify-center rounded-full border border-trait px-5 text-[14px] text-craie hover:border-menthe hover:text-encre" style={TRANSPARENT}>Appeler en avance</button>
          )}
        </aside>
      </div>
    </section>
  );
}

// Aujourd'hui (11 déc. 2026, Jules : « enlève les cartes à gauche, mets les relances restantes à la place, avec les mails
// à valider ; à droite, la carte du titre, puis le résumé IA et l'historique sur la même ligne ; la même structure pour un
// mail, et le mail à envoyer dessous ») : à gauche « Relances restantes », appels et mails ; à droite, pour un appel, le
// mode appel intégré (carte du titre, résumé IA et historique côte à côte, collaborateurs) ; pour un mail, la même carte,
// le résumé et le fil des échanges côte à côte ; dessous, le mail préparé, modifiable, qui ne part qu'au clic.
const lacherRelance = (cle) => base44.request("POST", "/api/prospection/relances/lacher", { body: { cle } }).catch(() => {});
const initiales = (x) => String(x.nom || x.agence || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const QUAND = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : "");

function Visage({ x, taille = 48 }) {
  const [rate, setRate] = useState(false);
  const style = { width: taille, height: taille };
  if (x.photo && !rate) return <img src={x.photo} alt="" onError={() => setRate(true)} className="flex-none rounded-full object-cover" style={style} />;
  return <span className="grid flex-none place-items-center rounded-full bg-relief font-titre text-[15px] text-craie" style={style} aria-hidden>{initiales(x)}</span>;
}

/** Le « ⋯ » d'une ligne : l'ouvrir, ou la retirer de ses relances. */
// Retirer une ligne : une relance d'appel sort de mes relances ; une relance par mail, c'est son mail préparé qu'on écarte.
const retirerCarte = (x) => (x.mail && String(x.cle || "").startsWith("mail:")
  ? base44.request("POST", `/api/prospection/relances/mails/${x.mail.id}/ignorer`)
  : base44.request("POST", "/api/prospection/mes-relances/supprimer", { body: { cle: x.cle } }));

function MenuLigne({ x, onOuvrir, onRetiree, onFiche = null }) {
  const [ouvert, setOuvert] = useState(false);
  const zone = React.useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (!zone.current?.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    return () => document.removeEventListener("mousedown", dehors);
  }, [ouvert]);
  const action = "flex w-full items-center gap-2 px-3.5 py-2 text-left text-[13.5px] transition-colors";
  const retirer = async () => {
    setOuvert(false);
    try { await retirerCarte(x); toast.success("Relance retirée"); onRetiree?.(); }
    catch (e) { toast.error(e?.message || "La relance n'a pas été retirée."); }
  };
  return (
    <span ref={zone} className="relative flex-none">
      <button type="button" onClick={(e) => { e.stopPropagation(); setOuvert((o) => !o); }} aria-label="Actions" title="Actions"
        className="grid h-7 w-7 place-items-center rounded-full text-ardoise transition-colors hover:bg-relief hover:text-encre" style={TRANSPARENT}>
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {ouvert && (
        <span className="absolute right-0 top-8 z-20 block min-w-[200px] rounded-[14px] border border-trait bg-surface-pleine py-1.5 shadow-[0_18px_40px_rgb(0_0_0/0.14)]">
          <button type="button" onClick={() => { setOuvert(false); onOuvrir(); }} className={`${action} text-encre hover:bg-encre/[0.04]`} style={TRANSPARENT}>Ouvrir</button>
          {onFiche && x.agent_id && <button type="button" onClick={() => { setOuvert(false); onFiche(x); }} className={`${action} text-encre hover:bg-encre/[0.04]`} style={TRANSPARENT}>Voir sa fiche</button>}
          <button type="button" onClick={retirer} className={`${action} text-alerte hover:bg-alerte/[0.08]`} style={TRANSPARENT}>Retirer de mes relances</button>
        </span>
      )}
    </span>
  );
}

/** L'appel intégré : la relance est prise (personne d'autre ne l'ouvre), le mode appel s'ouvre dessus ; lâchée en partant. */
function AppelIntegre({ carte, onFini, onEcran, demarrer = false }) {
  const [courante, setCourante] = useState(null);
  const [erreur, setErreur] = useState(null);
  useEffect(() => {
    let vivant = true;
    let prise = null;
    base44.request("POST", "/api/prospection/relances/prendre", { body: { cle: carte.cle } })
      .then((r) => { prise = carte.cle; if (vivant) setCourante({ cle: carte.cle, agence_id: r.agence_id, nom: carte.nom || null, niveau: carte.niveau || null }); })
      .catch((e) => { if (vivant) setErreur(e?.message || "Cette relance est ouverte par quelqu'un d'autre."); });
    return () => { vivant = false; if (prise) lacherRelance(prise); };
  }, [carte.cle]);
  if (erreur) return <p className="m-0 py-10 text-center text-[14px] text-ardoise">{erreur}</p>;
  if (!courante) return <p className="m-0 py-10 text-center text-[14px] text-ardoise">Ouverture de l'appel…</p>;
  return <ModeAppel key={courante.cle} relances pageRelances demarrer={demarrer} onEcran={onEcran} relance={courante} onSuivante={() => onFini(true)} onRetour={() => onFini(false)} onSupprimerRelance={async () => { await base44.request("POST", "/api/prospection/mes-relances/supprimer", { body: { cle: carte.cle } }).catch(() => {}); onFini(true); }} />;
}

/** Le fil des échanges, comme une messagerie : nos mails à droite, ses réponses à gauche, les appels et fiches au milieu. */
function FilEchanges({ fil, chargement, nu = false }) {
  return (
    <div className={nu ? "flex flex-col gap-3" : "flex max-h-[460px] min-h-[220px] flex-col gap-3 overflow-auto rounded-[28px] border border-bord-doux bg-surface p-5"}>
      {chargement && <p className="m-0 text-[13.5px] text-ardoise">Chargement de l'historique…</p>}
      {!chargement && !fil.length && <p className="m-0 text-[13.5px] text-ardoise">Aucun échange encore avec cet agent.</p>}
      {fil.map((e, i) => {
        if (e.type === "mail") return (
          <div key={i} className="ml-auto flex w-[88%] flex-col gap-1 rounded-[14px] bg-relief px-3.5 py-2.5">
            <span className="text-[12px] text-ardoise">{[e.par, QUAND(e.le)].filter(Boolean).join(" · ")}</span>
            {e.objet && <span className="text-[13.5px] text-encre">{e.objet}</span>}
            <span className="whitespace-pre-wrap text-[13.5px] leading-[1.5] text-craie">{e.texte}</span>
          </div>
        );
        if (e.type === "reponse") return (
          <div key={i} className="mr-auto flex w-[88%] flex-col gap-1 rounded-[14px] border border-bord-doux px-3.5 py-2.5">
            <span className="text-[12px] text-ardoise">Sa réponse · {QUAND(e.le)}{e.pieces ? ` · ${e.pieces} pièce${e.pieces > 1 ? "s" : ""} jointe${e.pieces > 1 ? "s" : ""}` : ""}</span>
            {e.objet && <span className="text-[13.5px] text-encre">{e.objet}</span>}
            {e.texte && <span className="whitespace-pre-wrap text-[13.5px] leading-[1.5] text-craie">{e.texte}</span>}
          </div>
        );
        return (
          <div key={i} className="flex items-start gap-2 px-1 text-[12.5px] text-ardoise">
            {e.type === "appel" ? <Phone className="mt-0.5 h-3.5 w-3.5 flex-none" /> : <Check className="mt-0.5 h-3.5 w-3.5 flex-none" />}
            <span className="min-w-0">
              <span className="text-craie">{e.type === "appel" ? "Appel" : e.type === "fiche" ? "Fiche reçue" : "Note"}{e.par ? ` · ${e.par}` : ""} · {QUAND(e.le)}</span>
              {" "}{e.lien ? <a href={e.lien} className="text-encre underline-offset-2 hover:underline">{e.texte}</a> : e.texte}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Aujourd'hui, en boîte de réception (13 déc. 2026, Jules : version G de /PlancheRelances, « construis-le en vrai » ; « enlève
// la barre de progression 0/8 ») : à gauche les relances du jour en lignes, appels d'abord ; au centre la relance choisie
// (un appel : le résumé et ce qu'il faut lui dire, puis Appeler lance le mode appel d'aujourd'hui ; un mail : le brouillon
// préparé, qu'on corrige sur place et qu'on envoie) ; à droite tout ce qui s'est passé avec l'agent. En haut, une ligne dit
// ce qui reste. Clavier : ↑ ↓ pour circuler, Entrée pour appeler ou envoyer, P pour passer (hors des champs).
// Rien de nouveau ne paie : le résumé et la façon de reprendre sont ceux du mode appel (`reprise`, gardée tant que rien ne
// change), l'historique celui de la page d'avant (`filAgent`, Gmail lu sans IA).
// ---------------------------------------------------------------------------

const premiereLigne = (t) => String(t || "").split("\n").map((l) => l.trim()).filter(Boolean).find((l) => !/^(bonjour|hello|salut|madame|monsieur)\b/i.test(l)) || "";
const dansUnChamp = (e) => !!e.target.closest?.("input,textarea,select,[contenteditable=true]");

// La journée, dans la colonne de droite (13 déc. 2026, Jules : « à la place du truc à droite avec les échanges, quand il
// n'y a pas eu d'échange, le résumé des relances : restant, 7 sur 28, en minutes »). Plus de ligne « Il te reste » en haut.
const minutesDe = (reste) => Math.max(1, Math.round(reste.filter((x) => x.appel).length * 5 + reste.filter((x) => !x.appel).length * 0.5));
function TaJournee({ cartes, recap, complet = true }) {
  const reste = cartes.filter((x) => !x.fait);
  const appels = reste.filter((x) => x.appel).length;
  const mails = reste.length - appels;
  const lignes = complet ? [
    ["Appels", appels ? pluriel(appels, "restant", "restants") : "tous faits"],
    ["Mails", mails ? pluriel(mails, "restant", "restants") : "tous partis"],
    recap ? ["Faits aujourd'hui", recap.appels ? `${pluriel(recap.appels, "appel", "appels")}, ${recap.joints} joint${recap.joints > 1 ? "s" : ""}` : "aucun appel encore"] : null,
    recap?.fiches_promises ? ["Fiches promises", String(recap.fiches_promises)] : null,
    recap?.fiches_recues ? ["Fiches reçues", String(recap.fiches_recues)] : null,
    recap ? ["Demain", recap.relances_demain ? pluriel(recap.relances_demain, "relance", "relances") : "rien de prévu"] : null,
  ].filter(Boolean) : [];
  return (
    <div className="flex flex-col gap-3">
      <span className="text-[12.5px] text-brume">Ta journée</span>
      {reste.length ? (
        <div className="flex items-baseline justify-between gap-3">
          <span><span className="font-[family-name:var(--k-police-titre)] text-[26px] tabular-nums text-encre">{reste.length}</span><span className="text-[14px] text-ardoise"> sur {cartes.length} restant{reste.length > 1 ? "s" : ""}</span></span>
          <span className="text-[13.5px] tabular-nums text-ardoise">≈ {minutesDe(reste)} min</span>
        </div>
      ) : <span className="flex items-center gap-2 text-[14px] text-menthe-texte"><Check className="h-4 w-4" />Tout est fait pour aujourd'hui.</span>}
      {lignes.length > 0 && (
        <div className="flex flex-col">
          {lignes.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3 border-t border-trait py-2 text-[13.5px]"><span className="text-ardoise">{k}</span><span className="text-encre">{v}</span></div>)}
        </div>
      )}
    </div>
  );
}

/** Une ligne de la boîte : le nom et la ville, le motif ou l'objet, un aperçu ; « ⋯ » au survol. Plus d'icône ronde (13 déc.
 * 2026, Jules : « je ne veux plus que autour de l'appel ça soit blanc, le petit téléphone ; il y a trop »), plus de trait
 * entre les lignes : la ligne choisie a son fond arrondi. */
function LigneJour({ x, ici, onChoisir, onRetiree }) {
  const titre = x.appel ? x.motif?.libelle || "Relance" : x.mail?.objet || x.motif?.libelle || "Mail";
  const apercu = x.appel ? x.phrase || x.raison || "" : premiereLigne(x.mail?.corps);
  return (
    <li className={`group relative flex items-start rounded-[14px] transition-colors ${ici ? "bg-seg-on" : "hover:bg-encre/[0.04]"}`}>
      <button type="button" onClick={() => onChoisir(x)} aria-current={ici ? "true" : undefined} className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left" style={TRANSPARENT}>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate text-[14.5px] ${x.fait ? "text-brume line-through" : "font-medium text-encre"}`}>{x.nom || x.agence || "Agent"}</span>
            {x.ville && <span className="flex-none text-[12px] text-brume transition-opacity group-hover:opacity-0">{x.ville}</span>}
          </span>
          <span className="block truncate text-[13px] text-craie">{titre}</span>
          {apercu && <span className="block truncate text-[12px] text-brume">{apercu}</span>}
        </span>
      </button>
      <span className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <MenuLigne x={x} onOuvrir={() => onChoisir(x)} onRetiree={onRetiree} onFiche={voirFiche} />
      </span>
    </li>
  );
}

/** L'en-tête de la relance : la tête, le nom (sa fiche au clic), le niveau, l'agence et la ville. Plus l'étiquette « Mail ·
 * Client dans sa zone » (14 déc. 2026, Jules : « enlève »). */
function EnteteRelance({ carte }) {
  return (
    <div className="flex items-start gap-3">
      <Visage x={carte} taille={48} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          {carte.agent_id
            ? <button type="button" onClick={() => voirFiche(carte)} className="truncate p-0 text-left text-[19px] text-encre underline-offset-2 hover:underline" style={TRANSPARENT} title="Ouvrir sa fiche">{carte.nom || carte.agence || "Agent"}</button>
            : <span className="truncate text-[19px] text-encre">{carte.nom || carte.agence || "Agent"}</span>}
          <Niveau n={carte.niveau} />
        </div>
        <span className="block truncate text-[13.5px] text-ardoise">{[carte.agence && carte.agence !== carte.nom ? carte.agence : null, carte.ville].filter(Boolean).join(" · ")}</span>
      </div>
    </div>
  );
}

const Touche = ({ children }) => <kbd className="ml-1.5 rounded-[5px] bg-encre/[0.08] px-1.5 py-0.5 font-sans text-[11px] text-ardoise">{children}</kbd>;

/** Un appel à préparer : le résumé et ce qu'il faut lui dire (la reprise du mode appel, et ses promesses encore ouvertes). */
function BriefAppel({ carte, onAppeler, onPasser }) {
  const q = useQuery({
    queryKey: ["reprise-relance", carte.agence_id || `agent:${carte.agent_id}`, carte.motif?.libelle, "situation"],
    queryFn: () => base44.request("GET", `/api/prospection/mes-relances/reprise?agence=${encodeURIComponent(carte.agence_id || "")}&agent=${encodeURIComponent(carte.agent_id || "")}&motif=${encodeURIComponent(carte.motif?.libelle || "")}&raison=${encodeURIComponent(carte.phrase || carte.raison || "")}`),
    enabled: !!(carte.agence_id || carte.agent_id), staleTime: 5 * 60_000, retry: false,
  });
  const fil = useQuery({ queryKey: ["relances-fil", carte.agent_id], queryFn: () => base44.request("GET", `/api/prospection/relances/fil?agent=${encodeURIComponent(carte.agent_id)}`), enabled: !!carte.agent_id });
  const ouvertes = (fil.data?.promesses || []).filter((p) => p.tenue !== true);
  const resume = q.data?.resume || q.data?.situation || carte.phrase || carte.raison || null;
  const dire = [q.data?.angle, ...ouvertes.map((p) => `${p.nous ? "Ce qu'on lui avait promis" : "Ce qu'il nous avait promis"} : ${p.texte}`)].filter(Boolean);
  useEffect(() => {
    const clavier = (e) => {
      if (dansUnChamp(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Enter") { e.preventDefault(); onAppeler(); }
      if (e.key.toLowerCase() === "p") { e.preventDefault(); onPasser(); }
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [onAppeler, onPasser]);
  const chargement = q.isLoading ? <span className="inline-flex items-center gap-1.5 text-[13.5px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Je prépare la reprise…</span> : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 max-2xl:grid-cols-1">
        <div className="flex flex-col gap-2 rounded-[18px] bg-relief px-5 py-4">
          <span className="text-[12.5px] text-brume">Le résumé</span>
          {chargement || <p className="m-0 whitespace-pre-line text-[14px] leading-[1.55] text-craie">{resume || "Pas encore d'échange noté avec cet agent."}</p>}
        </div>
        <div className="flex flex-col gap-2 rounded-[18px] bg-relief px-5 py-4">
          <span className="text-[12.5px] text-brume">Ce qu'il faut lui dire</span>
          {chargement || (dire.length
            ? <ol className="m-0 flex list-none flex-col gap-2 p-0">{dire.map((t, i) => (
              <li key={i} className="flex gap-2.5 text-[14px] leading-[1.55] text-encre">
                <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-menthe/20 text-[11px] text-menthe-texte">{i + 1}</span>{t}
              </li>))}</ol>
            : <p className="m-0 text-[14px] text-ardoise">Rien de particulier : prendre des nouvelles, parler de nos recherches dans sa ville.</p>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={onPasser} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><ChevronRight className="h-4 w-4" />Passer<Touche>P</Touche></button>
        <button type="button" onClick={onAppeler} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5"><Phone className="h-4 w-4" />Appeler<Touche>Entrée</Touche></button>
      </div>
    </div>
  );
}

/** Un mail préparé : corrigé sur place, envoyé de la boîte Gmail de l'analyste ; Écarter le retire. */
// Le type de mail, au choix (13 déc. 2026, Jules : « un bouton pour sélectionner les différents types de mails ; on peut en
// sélectionner un autre si on n'a pas envie ») : le mail préparé pour cette relance, ou l'un de ses canevas (les quatre
// modèles de Garder le contact au départ, puis ceux qu'il a modifiés ou créés : « Personnaliser mes relances »,
// server/prospection/canevas-relance.js), rempli pour l'agent sans IA. Les recherches de sa zone sont
// reprises du mail préparé quand il les liste ; sinon la phrase générale du modèle. La signature reste celle de l'envoi.
function mailDuModele(m, carte, brouillon, analyste = "") {
  const recherches = [...String(brouillon.corps || "").matchAll(/^- (.+)$/gm)].map((x) => x[1].trim());
  const vars = { ...variablesRelance({ prenom: String(carte.nom || "").trim().split(/\s+/)[0] || "", ville: carte.ville || "", recherches, analyste, appel: carte.dernier_appel }), signature: "{signature}" };
  const r = remplirModele({ objet: m.objet, texte: m.texte }, vars);
  return { ...brouillon, objet: r.objet, corps: r.texte };
}

function MailDuJour({ carte, brouillon, onFini, onPasser, raccourcis = true }) {
  const queryClient = useQueryClient();
  const [t, setT] = useState(brouillon);
  const [change, setChange] = useState(false);
  const [type, setType] = useState("prepare");
  const canevas = useCanevas();
  const { user } = useAuth();
  const cleCanevas = (m) => m.id || `p:${m.cle}`;
  const restantes = accoladesRestantes(t.objet, t.corps);
  useEffect(() => { setT(brouillon); setChange(false); setType("prepare"); }, [brouillon.id]);
  const choisirType = (k) => {
    setType(k);
    if (k === "prepare") { setT(brouillon); setChange(false); return; }
    const m = canevas.find((x) => cleCanevas(x) === k);
    if (!m) return;
    setT({ ...mailDuModele(m, carte, brouillon, user?.full_name || ""), a: t.a });
    setChange(true);
  };
  const types = [["prepare", carte.motif?.libelle || "Mail préparé"], ...canevas.map((m) => [cleCanevas(m), m.nom])];
  const finir = (mot) => { toast.success(mot); for (const k of [["relances-fil", carte.agent_id], ["relances-aujourdhui"], ["relances-calendrier"]]) queryClient.invalidateQueries({ queryKey: k }); onFini?.(); };
  const envoyer = useMutation({
    mutationFn: async () => {
      if (change) await base44.request("POST", `/api/prospection/relances/mails/${t.id}`, { body: { a: t.a, objet: t.objet, corps: t.corps } });
      return base44.request("POST", `/api/prospection/relances/mails/${t.id}/envoyer`);
    },
    onSuccess: () => finir(`Mail parti à ${t.a}`),
    onError: (e) => toast.error(e?.message || "Le mail n'est pas parti."),
  });
  const ecarter = useMutation({
    mutationFn: () => base44.request("POST", `/api/prospection/relances/mails/${t.id}/ignorer`),
    onSuccess: () => finir("Mail écarté"),
    onError: (e) => toast.error(e?.message || "Le mail n'a pas été écarté."),
  });
  // « Ne plus le contacter » (14 déc. 2026, Jules) : confirmé d'un second clic ; ni relance, ni mail, ni programme ensuite.
  const [confirmerStop, setConfirmerStop] = useState(false);
  const stop = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/relances/ne-plus-contacter", { body: { agent_id: carte.agent_id, mail_id: t.id } }),
    onSuccess: () => { setConfirmerStop(false); finir(`${carte.nom || "L'agent"} ne sera plus contacté`); },
    onError: (e) => toast.error(e?.message || "Ce n'est pas enregistré."),
  });
  const occupe = envoyer.isPending || ecarter.isPending || stop.isPending;
  useEffect(() => {
    if (!raccourcis) return undefined;
    const clavier = (e) => {
      if (dansUnChamp(e) || e.metaKey || e.ctrlKey || e.altKey || occupe) return;
      if (e.key === "Enter") { e.preventDefault(); if (!restantes.length) envoyer.mutate(); }
      if (e.key.toLowerCase() === "p") { e.preventDefault(); onPasser(); }
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [raccourcis, occupe, onPasser, t, change, restantes.length]);
  // {signature} devient le nom de l'analyste à l'envoi (prospection/mails.js) : caché du texte, rappelé dessous.
  const signe = /\{signature\}/.test(String(t.corps || ""));
  const visible = String(t.corps || "").replace(/\s*\{signature\}\s*$/, "");
  const champ = (k) => (e) => { setT({ ...t, [k]: k === "corps" && signe ? `${e.target.value.replace(/\s+$/, "")}\n{signature}` : e.target.value }); setChange(true); };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Type de mail">
        {types.map(([k, mot]) => <button key={k} type="button" aria-pressed={type === k} onClick={() => choisirType(k)} disabled={occupe} className="k-pastille-ronde !px-3 !text-[13px]">{mot}</button>)}
      </div>
      <div className="flex flex-col gap-2 rounded-[18px] bg-relief px-5 py-4">
        <input value={t.a} onChange={champ("a")} aria-label="Destinataire" className="w-full border-0 bg-transparent p-0 text-[12.5px] text-brume outline-none focus:text-encre max-md:text-[16px]" />
        <input value={t.objet} onChange={champ("objet")} aria-label="Objet" className="w-full border-0 bg-transparent p-0 text-[15px] text-encre outline-none max-md:text-[16px]" />
        <textarea value={visible} onChange={champ("corps")} aria-label="Le mail" rows={Math.min(16, Math.max(7, visible.split("\n").length + 1))}
          className="w-full resize-y border-0 bg-transparent p-0 pt-1 text-[14.5px] leading-[1.6] text-craie outline-none max-md:text-[16px]" />
        {signe && <span className="text-[12.5px] text-brume">+ ta signature</span>}
      </div>
      <AccoladesAFinir restantes={restantes} appel={carte.dernier_appel} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={() => ecarter.mutate()} disabled={occupe} className="inline-flex h-10 items-center rounded-full px-3 text-[13.5px] text-ardoise hover:text-encre disabled:opacity-40" style={TRANSPARENT}>Écarter ce mail</button>
          {carte.agent_id && (confirmerStop
            ? <span className="inline-flex items-center gap-1">
                <button type="button" onClick={() => stop.mutate()} disabled={occupe} className="inline-flex h-10 items-center rounded-full px-3 text-[13.5px] text-alerte disabled:opacity-40" style={TRANSPARENT}>{stop.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}Oui, ne plus le contacter</button>
                <button type="button" onClick={() => setConfirmerStop(false)} disabled={occupe} className="inline-flex h-10 items-center rounded-full px-3 text-[13.5px] text-ardoise hover:text-encre" style={TRANSPARENT}>Non</button>
              </span>
            : <button type="button" onClick={() => setConfirmerStop(true)} disabled={occupe} className="inline-flex h-10 items-center rounded-full px-3 text-[13.5px] text-ardoise hover:text-alerte disabled:opacity-40" style={TRANSPARENT}>Ne plus le contacter</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onPasser && <button type="button" onClick={onPasser} disabled={occupe} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4 disabled:opacity-40"><ChevronRight className="h-4 w-4" />Passer{raccourcis && <Touche>P</Touche>}</button>}
          <button type="button" onClick={() => envoyer.mutate()} disabled={occupe || !t.a || !t.objet || restantes.length > 0} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5 disabled:opacity-40">
            {envoyer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}Envoyer{raccourcis && <Touche>Entrée</Touche>}
          </button>
        </div>
      </div>
      <p className="m-0 text-[12px] text-brume">Il part de ta boîte Gmail. Cliquer dans le texte pour le corriger.</p>
    </div>
  );
}

/** À droite : tout ce qui s'est passé avec l'agent (mails lus dans Gmail, ses réponses, appels, fiches). */
function AvecLui({ carte, cartes, recap }) {
  const { data, isLoading } = useQuery({ queryKey: ["relances-fil", carte.agent_id], queryFn: () => base44.request("GET", `/api/prospection/relances/fil?agent=${encodeURIComponent(carte.agent_id)}`), enabled: !!carte.agent_id });
  const prenom = String(carte.nom || "").trim().split(/\s+/)[0] || "lui";
  const fil = data?.fil || [];
  // Sans échange avec lui, la colonne dit la journée en entier ; avec, la journée tient en une ligne et le fil suit.
  const sansEchange = !carte.agent_id || (!isLoading && !fil.length);
  return (
    <aside className="flex min-h-0 min-w-0 flex-col gap-5 p-5" aria-label="Ta journée et l'historique">
      <TaJournee cartes={cartes} recap={recap} complet={sansEchange} />
      {carte.agent_id && <div className="border-t border-trait pt-4"><SesDerniersMails fil={fil} chargement={isLoading} prenom={prenom} /></div>}
      <div className="flex min-h-0 flex-col gap-3 border-t border-trait pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12.5px] text-brume">Avec {prenom}</span>
          {data?.source === "gmail" && <span className="text-[11.5px] text-brume">mails lus dans Gmail</span>}
        </div>
        {sansEchange
          ? <p className="m-0 text-[13.5px] text-ardoise">{carte.agent_id ? "Aucun échange encore." : "Pas de fiche d'agent : pas d'historique."}</p>
          : <div className="min-h-0 overflow-y-auto [scrollbar-width:none] xl:max-h-[520px]"><FilEchanges fil={fil} chargement={isLoading} nu /></div>}
      </div>
    </aside>
  );
}

// Sur un écran étroit (moins de 1024 px), la relance s'ouvre sous sa ligne (version F de la planche) au lieu d'à côté.
function useEtroit() {
  const requete = "(max-width: 1023px)";
  const [etroit, setEtroit] = useState(() => typeof window !== "undefined" && window.matchMedia(requete).matches);
  useEffect(() => {
    const m = window.matchMedia(requete);
    const ecouter = () => setEtroit(m.matches);
    m.addEventListener("change", ecouter);
    return () => m.removeEventListener("change", ecouter);
  }, []);
  return etroit;
}

/** Une relance ouverte depuis la vue d'ensemble : sa ligne vient à l'écran dans la liste, une fois les données lues. */
function useLigneAuDepart(depart, pret) {
  const fait = React.useRef(false);
  useEffect(() => {
    if (!depart || !pret || fait.current) return;
    fait.current = true;
    requestAnimationFrame(() => document.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" }));
  }, [depart, pret]);
}

function Aujourdhui({ depart = null }) {
  const queryClient = useQueryClient();
  const etroit = useEtroit();
  const { data, isLoading, error } = useQuery({ queryKey: ["relances-aujourdhui"], queryFn: () => base44.request("GET", "/api/prospection/relances/aujourdhui"), staleTime: 30_000, refetchInterval: 120_000 });
  const [choisie, setChoisie] = useState(depart);
  const [orphelins, setOrphelins] = useState(false);
  useLigneAuDepart(depart, !!data);
  // L'appel lancé depuis la page : le mode appel d'aujourd'hui prend toute la largeur (11 déc. 2026, Jules : « exactement
  // le même layout que l'onglet Relances du mode appel »), puis on revient à la boîte.
  const [appel, setAppel] = useState(null);
  // Le mode Mails (13 déc. 2026) : seulement les mails, celui préparé pour un agent à appeler compris ; les appels sont
  // dans le mode Appels. « Ta journée » compte toujours tout (`journee`).
  const journee = data?.cartes || [];
  const cartes = journee.flatMap((x) => (!x.appel ? [x] : x.mail ? [{ ...x, cle: `mail:${x.mail.id}`, appel: false, fait: false }] : []));
  const sansAnalyste = data?.sans_analyste || [];
  // Les appels d'abord, puis les mails ; les faites en fin de liste, cochées.
  const ordre = (l) => [...l.filter((x) => x.appel), ...l.filter((x) => !x.appel)];
  const rangees = [...ordre(cartes.filter((x) => !x.fait)), ...cartes.filter((x) => x.fait)];
  const toutes = [...rangees, ...(orphelins ? sansAnalyste : [])];
  // « __aucune » : sur téléphone, la relance ouverte a été refermée d'un second tap.
  const carte = choisie === "__aucune" && etroit ? null : toutes.find((x) => x.cle === choisie) || rangees.find((x) => !x.fait) || toutes[0] || null;
  const rafraichir = () => { for (const k of [["relances-aujourdhui"], ["relances-calendrier"], ["mes-relances"]]) queryClient.invalidateQueries({ queryKey: k }); };
  const suivante = () => {
    const i = toutes.findIndex((x) => x.cle === carte?.cle);
    const prochaine = [...toutes.slice(i + 1), ...toutes.slice(0, Math.max(i, 0))].find((x) => !x.fait && x.cle !== carte?.cle);
    if (prochaine) setChoisie(prochaine.cle);
  };
  useEffect(() => {
    if (appel) return undefined;
    const clavier = (e) => {
      if (dansUnChamp(e) || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
      e.preventDefault();
      const i = Math.max(0, toutes.findIndex((x) => x.cle === carte?.cle));
      const j = e.key === "ArrowDown" ? Math.min(toutes.length - 1, i + 1) : Math.max(0, i - 1);
      if (toutes[j]) setChoisie(toutes[j].cle);
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [appel, toutes, carte?.cle]);
  if (isLoading) return <p className="py-10 text-center text-[14px] text-ardoise">Chargement des relances du jour…</p>;
  if (error || !data?.ok) return <p className="py-10 text-center text-[14px] text-ardoise">Les relances ne se chargent pas. Réessayez dans un instant.</p>;
  if (!cartes.length && !sansAnalyste.length) return <p className="py-10 text-center text-[14px] text-ardoise">Aucun mail de relance à envoyer aujourd'hui.</p>;

  if (appel) {
    const c = toutes.find((x) => x.cle === appel) || carte;
    return <AppelIntegre key={appel} carte={c} demarrer onEcran={() => {}} onFini={(avancer) => { setAppel(null); rafraichir(); if (avancer) suivante(); }} />;
  }

  const brouillonDe = (x) => (x?.mail ? { id: x.mail.id, a: x.mail.a || x.email || "", objet: x.mail.objet || "", corps: x.mail.corps || "" } : null);
  const detail = !carte ? null : (
          <div className="flex min-w-0 flex-col gap-4 p-6 max-md:p-4">
            <EnteteRelance carte={carte} />
            {carte.fait
              ? <p className="m-0 text-[14px] text-ardoise">{carte.appel ? "Appel fait aujourd'hui." : "Mail parti aujourd'hui."} ↓ pour la suivante.</p>
              : carte.appel
                ? <>
                  <BriefAppel key={carte.cle} carte={carte} onAppeler={() => setAppel(carte.cle)} onPasser={suivante} />
                  {carte.mail && (
                    <div className="flex flex-col gap-2 border-t border-trait pt-4">
                      <span className="text-[12.5px] text-brume">Un mail est aussi préparé pour lui</span>
                      <MailDuJour key={carte.mail.id} carte={carte} brouillon={brouillonDe(carte)} raccourcis={false} onFini={rafraichir} />
                    </div>
                  )}
                </>
                : brouillonDe(carte)
                  ? <MailDuJour key={carte.cle} carte={carte} brouillon={brouillonDe(carte)} onFini={() => { rafraichir(); suivante(); }} onPasser={suivante} />
                  : <p className="m-0 text-[14px] text-ardoise">Pas de mail préparé pour cette relance.</p>}
          </div>
  );
  // Sur téléphone : la relance et son historique sous la ligne choisie.
  const ligne = (x) => (
    <React.Fragment key={x.cle}>
      <LigneJour x={x} ici={carte?.cle === x.cle} onChoisir={(y) => setChoisie(etroit && carte?.cle === y.cle ? "__aucune" : y.cle)} onRetiree={rafraichir} />
      {etroit && carte?.cle === x.cle && <li className="flex flex-col gap-3 py-2"><div className="rounded-[18px] bg-surface">{detail}</div><div className="rounded-[18px] bg-surface"><AvecLui carte={carte} cartes={journee} recap={data.recap} /></div></li>}
    </React.Fragment>
  );
  // Trois parties, plus un seul bloc (13 déc. 2026, Jules : « pas un seul bloc, divisé en différents trucs ; une colonne à
  // gauche, pas forcément avec des lignes ; en gardant le layout ») : la boîte à nu à gauche, la relance et la journée
  // chacune dans sa carte grise sans bord (style des cartes, 1er déc.), un espace entre elles.
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col">
          <ul className="m-0 flex list-none flex-col gap-1 p-0 lg:max-h-[720px] lg:overflow-y-auto">
            {rangees.map(ligne)}
          </ul>
          {sansAnalyste.length > 0 && (
            <div className="mt-2">
              <button type="button" onClick={() => setOrphelins((v) => !v)} className="w-full px-4 py-2.5 text-left text-[13px] text-craie hover:text-encre" style={TRANSPARENT}>
                {orphelins ? "Masquer les mails d'agents sans analyste" : `Voir les ${sansAnalyste.length} mails d'agents sans analyste`}
              </button>
              {orphelins && <ul className="m-0 flex list-none flex-col gap-1 p-0">{sansAnalyste.map(ligne)}</ul>}
            </div>
          )}
        </div>
        {carte && !etroit && <div className="min-w-0 rounded-[18px] bg-surface">{detail}</div>}
        {carte && !etroit && <div className="min-w-0 rounded-[18px] bg-surface lg:col-span-2 xl:col-span-1"><AvecLui carte={carte} cartes={journee} recap={data.recap} /></div>}
      </div>
    </div>
  );
}

/**
 * Fiches promises, en boîte (19 déc. 2026, Jules : « ce tableau-là, avec des cartes pleines, à la place de ce qu'on a ; à
 * gauche comme une boîte mail, le contexte ; à droite le mail ; et on doit pouvoir envoyer directement »). À gauche, une
 * carte par agent qui a promis une fiche, cité un bien, ou dit en avoir peut-être, sans rien envoyer depuis, appelé il y a
 * au moins sept jours : le groupe, la date et qui a vraiment appelé (lu dans la transcription), l'agence, le téléphone, ce
 * qu'il a dit, et ses appels avec leur transcription au clic. À droite, le mail préparé sur le modèle de Jules, corrigé sur
 * place, qui part de la boîte Gmail de qui clique. Sans IA (server/prospection/boite-promesses.js).
 */
const GROUPES_PROMESSE = [["tous", "Tous"], ["bien", "Bien cité"], ["promis", "A promis"], ["peut_etre", "Peut-être"]];
const LIBELLE_GROUPE = { bien: "Bien précis cité, rien reçu", promis: "A promis d'envoyer, rien reçu", peut_etre: "Peut-être, envoyez-moi un mail" };
const sansGuillemets = (t) => String(t || "").trim().replace(/^«\s*|\s*»$/g, "");
const COMMENT_APPELANT = { transcription: "lu dans la transcription", "résumé": "lu dans le résumé", douteux: "plusieurs noms, à vérifier", compte: "aucun nom dans l'appel", pas_enregistre: "appel non enregistré", "aucun indice": "aucun nom dans la transcription : compte", "pas d'enregistrement": "pas enregistré : compte" };
const ISSUES_LIBELLES = { a_des_murs: "A un bien", veut_mail: "Veut un mail", interesse: "Intéressé", a_rappeler: "À rappeler", autre: "Autre", pas_de_murs: "Pas de bien", repondeur: "Répondeur", pas_de_reponse: "Pas de réponse", pas_interesse: "Pas intéressé" };

function AppelsDeLaCarte({ agentId, appelId = null }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["fiches-promises-appels", agentId],
    queryFn: () => base44.request("GET", `/api/prospection/fiches-promises/appels?agent=${encodeURIComponent(agentId)}`),
    staleTime: 60_000,
  });
  if (isLoading) return <p className="m-0 flex items-center gap-2 text-[13px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Lecture des appels…</p>;
  if (error) return <p className="m-0 text-[13px] text-ardoise">Les appels ne se lisent pas.</p>;
  const appels = data?.appels || [];
  if (!appels.length) return <p className="m-0 text-[13px] text-ardoise">Aucun appel gardé.</p>;
  return (
    <div className="flex flex-col">
      {appels.map((x) => (
        <div key={x.id} className="flex flex-col gap-1.5 border-t border-trait py-3 first:border-t-0 first:pt-0">
          <span className="text-[12px] text-brume">{jourCourt(x.le)} · {x.appelant?.qui || "?"} · {ISSUES_LIBELLES[x.issue] || x.issue || "—"}{x.id === appelId ? " · l'appel de la ligne" : ""}</span>
          {x.resume && <p className="m-0 text-[13px] leading-[1.5] text-craie">{x.resume}</p>}
          {x.notes && <p className="m-0 text-[12.5px] text-ardoise">Notes : {x.notes}</p>}
          {x.transcription
            ? <p className="m-0 max-h-[320px] overflow-y-auto whitespace-pre-wrap rounded-[12px] bg-relief px-3 py-2 text-[13px] leading-[1.55] text-encre">{x.transcription}</p>
            : x.citations.length
              ? <div className="flex flex-col gap-1"><span className="text-[12px] text-brume">Transcription non gardée. Ses phrases :</span>{x.citations.map((c, i) => <span key={i} className="text-[13px] text-encre">« {c} »</span>)}</div>
              : <span className="text-[12px] text-brume">Ni transcription ni phrase gardée.</span>}
        </div>
      ))}
    </div>
  );
}

function CartePromesse({ c, ici, onChoisir }) {
  const [ouverte, setOuverte] = useState(false);
  const ap = c.appelant || {};
  return (
    <li className={`flex flex-col gap-2 border-b border-bord-doux px-3 py-4 transition-colors ${ici ? "bg-relief/60" : "hover:bg-relief/30"}`}>
      <button type="button" onClick={() => onChoisir(c)} aria-current={ici ? "true" : undefined} className="flex flex-col gap-2 p-0 text-left" style={TRANSPARENT}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {c.rang && <span className="text-[12px] tabular-nums text-brume">{c.rang}</span>}
          <span className={`rounded-full px-2 py-[1px] text-[12px] ${c.genre === "promis" || c.genre === "bien" ? "bg-menthe text-sur-menthe" : "bg-ctl text-encre"}`}>{LIBELLE_GROUPE[c.genre] || c.groupe}</span>
          <span className="text-[12.5px] tabular-nums text-ardoise">{jourCourt(c.le)} · {ap.qui}</span>
          {ap.compte && ap.qui !== ap.compte && <span className="rounded-full bg-alerte/10 px-2 py-[1px] text-[11.5px] text-alerte">enregistré au nom de {ap.compte}</span>}
          {c.envoye_le && <span className="ml-auto flex items-center gap-1 text-[12.5px] text-menthe-texte"><Check className="h-3.5 w-3.5" />Mail parti le {jourCourt(c.envoye_le)}</span>}
          {c.ecarte_le && <span className="ml-auto text-[12.5px] text-brume">Écarté</span>}
        </span>
        <span className={`text-[15px] ${c.envoye_le || c.ecarte_le ? "text-brume line-through" : "font-medium text-encre"}`}>{c.nom}</span>
        <span className="text-[13px] text-ardoise">{[c.agence, c.ville, c.telephone].filter(Boolean).join(" · ") || "—"}</span>
        <span className="text-[13.5px] leading-[1.5] text-craie">« {sansGuillemets(c.phrase)} »</span>
      </button>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
        <button type="button" onClick={() => setOuverte((v) => !v)} aria-expanded={ouverte} className="inline-flex items-center gap-1 p-0 text-encre underline-offset-2 hover:underline" style={TRANSPARENT}>
          <ChevronRight className={`h-3.5 w-3.5 transition-transform ${ouverte ? "rotate-90" : ""}`} />Transcription
        </button>
        <button type="button" onClick={() => voirFiche(c)} className="p-0 text-ardoise underline-offset-2 hover:text-encre hover:underline" style={TRANSPARENT}>Sa fiche</button>
        <span className="text-brume" title={ap.preuve || ""}>{COMMENT_APPELANT[ap.comment] || ""}</span>
      </span>
      {ap.preuve && <span className="text-[12px] leading-[1.45] text-brume">« {String(ap.preuve).slice(0, 140)} »</span>}
      {ouverte && <div className="pt-1"><AppelsDeLaCarte agentId={c.agent_id} appelId={c.appel_id} /></div>}
    </li>
  );
}

function MailPromesse({ c, onFini, onPasser }) {
  const queryClient = useQueryClient();
  const [t, setT] = useState(c.mail);
  useEffect(() => { setT(c.mail); }, [c.cle]);
  const envoyer = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/fiches-promises/envoyer", { body: { agent_id: c.agent_id, appel_id: c.appel_id, a: t.a, objet: t.objet, corps: t.corps } }),
    onSuccess: () => { toast.success(`Mail parti à ${t.a}`); queryClient.invalidateQueries({ queryKey: ["fiches-promises-boite"] }); onFini?.(); },
    onError: (e) => toast.error(e?.message || "Le mail n'est pas parti."),
  });
  const [demande, setDemande] = useState("");
  const reecrire = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/fiches-promises/reecrire", { body: { agent_id: c.agent_id, appel_id: c.appel_id, objet: t.objet, corps: t.corps, demande } }),
    onSuccess: (r) => { setT({ ...t, objet: r.objet || t.objet, corps: r.corps }); setDemande(""); },
    onError: (e) => toast.error(e?.message || "Le mail n'a pas pu être réécrit."),
  });
  const champ = (k) => (e) => setT({ ...t, [k]: e.target.value });
  const CARTE = "rounded-[18px] bg-surface px-6 py-3 pb-5";
  if (c.envoye_le) return <p className="m-0 rounded-[18px] bg-surface px-6 py-5 flex items-center gap-2 text-[14px] text-ardoise"><Check className="h-4 w-4 text-menthe-texte" />Mail parti le {jourCourt(c.envoye_le)}{c.envoye_par ? ` par ${prenomDe(c.envoye_par)}` : ""}.</p>;
  if (c.ecarte_le) return <p className="m-0 rounded-[18px] bg-surface px-6 py-5 text-[14px] text-ardoise">Écarté le {jourCourt(c.ecarte_le)}.</p>;
  const ligne = "flex items-center gap-3 border-b border-trait py-2.5";
  const etiquette = "w-12 shrink-0 text-[13.5px] text-brume";
  const saisie = "min-w-0 flex-1 border-0 bg-transparent p-0 text-[14.5px] text-encre outline-none max-md:text-[16px]";
  return (
    <div className="flex flex-col gap-3">
     <div className={`flex flex-col ${CARTE}`}>
      <label className={ligne}><span className={etiquette}>À</span><input value={t.a} onChange={champ("a")} className={saisie} /></label>
      <label className={ligne}><span className={etiquette}>Objet</span><input value={t.objet} onChange={champ("objet")} className={saisie} /></label>
      <textarea value={t.corps} onChange={champ("corps")} aria-label="Le mail" rows={Math.min(20, Math.max(12, String(t.corps).split("\n").length + 3))}
        className="w-full resize-y border-0 bg-transparent p-0 pt-4 text-[14.5px] leading-[1.65] text-craie outline-none max-md:text-[16px]" />
      <div className="flex items-center justify-end gap-2 pt-4">
        {onPasser && <button type="button" onClick={onPasser} disabled={envoyer.isPending} className="k-btn k-btn--secondaire inline-flex h-10 items-center px-4 disabled:opacity-40">Passer</button>}
        <button type="button" onClick={() => envoyer.mutate()} disabled={envoyer.isPending || !t.a || !t.objet || !t.corps} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5 disabled:opacity-40">
          {envoyer.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Envoyer
        </button>
      </div>
     </div>
      <form onSubmit={(e) => { e.preventDefault(); if (demande.trim() && !reecrire.isPending) reecrire.mutate(); }}
        className="flex items-center gap-2 rounded-full bg-surface py-1.5 pl-4 pr-1.5">
        <input value={demande} onChange={(e) => setDemande(e.target.value)} disabled={reecrire.isPending} aria-label="Ce que tu veux changer"
          placeholder="Dis ce que tu veux changer : plus court, parle de son local…" className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        <button type="submit" disabled={!demande.trim() || reecrire.isPending} className="k-btn k-btn--secondaire inline-flex h-8 items-center gap-1.5 px-3.5 text-[13px] disabled:opacity-40">
          {reecrire.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Modifier
        </button>
      </form>
    </div>
  );
}

// Le filtre de la boîte : un seul menu déroulant (groupe, puis mes appels ou toute l'équipe).
function ChoixPromesses({ groupe, setGroupe, qui, setQui }) {
  const [ouvert, setOuvert] = useState(false);
  const ref = React.useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (!ref.current?.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", fermer); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const APPELS = [["moi", "Mes appels"], ["tous", "Toute l'équipe"]];
  const mot = [GROUPES_PROMESSE.find(([g]) => g === groupe)?.[1], qui && APPELS.find(([k]) => k === qui)?.[1]].filter(Boolean).join(" · ");
  const choix = (actif, texte, faire) => (
    <button key={texte} type="button" role="menuitemradio" aria-checked={actif} onClick={() => { faire(); setOuvert(false); }}
      className="flex w-full items-center justify-between gap-6 rounded-[10px] px-3 py-2 text-left text-[13.5px] text-craie hover:bg-relief" style={TRANSPARENT}>
      {texte}{actif && <Check className="h-3.5 w-3.5 text-encre" />}
    </button>
  );
  return (
    <span ref={ref} className="relative">
      <button type="button" onClick={() => setOuvert((v) => !v)} aria-haspopup="menu" aria-expanded={ouvert}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-trait bg-transparent px-3.5 text-[13.5px] text-craie hover:text-encre">
        {mot}<ChevronRight className={`h-3.5 w-3.5 transition-transform ${ouvert ? "-rotate-90" : "rotate-90"}`} />
      </button>
      {ouvert && (
        <div role="menu" className="absolute left-0 top-11 z-30 flex min-w-[220px] flex-col rounded-[14px] bg-surface p-1.5 shadow-lg">
          {GROUPES_PROMESSE.map(([g, t]) => choix(groupe === g, t, () => setGroupe(g)))}
          {qui && <div className="mx-2 my-1 h-px bg-bord-doux" />}
          {qui && APPELS.map(([k, t]) => choix(qui === k, t, () => setQui(k)))}
        </div>
      )}
    </span>
  );
}

function FichesPromises({ depart = null }) {
  const etroit = useEtroit();
  const { user } = useAuth();
  const moi = EQUIPE.find((m) => m.email === String(user?.email || "").toLowerCase())?.prenom || null;
  const [groupe, setGroupe] = useState("tous");
  const [qui, setQui] = useState(null);
  const [choisie, setChoisie] = useState(depart);
  const { data, isLoading, error } = useQuery({
    queryKey: ["fiches-promises-boite"],
    queryFn: () => base44.request("GET", "/api/prospection/fiches-promises/boite"),
    refetchInterval: 120_000,
  });
  useLigneAuDepart(depart, !!data);
  const toutes = data?.cartes || [];
  // Mes appels d'abord, quand j'en ai ; sinon toute l'équipe.
  const filtreQui = qui || "tous";
  const cartes = toutes.filter((c) => (groupe === "tous" || c.genre === groupe) && (filtreQui === "tous" || c.appelant?.qui === moi));
  const carte = choisie === "__aucune" && etroit ? null : cartes.find((c) => c.cle === choisie) || cartes.find((c) => !c.envoye_le && !c.ecarte_le) || null;
  const suivante = () => {
    const i = cartes.findIndex((c) => c.cle === carte?.cle);
    const prochaine = [...cartes.slice(i + 1), ...cartes.slice(0, Math.max(i, 0))].find((c) => !c.envoye_le && !c.ecarte_le && c.cle !== carte?.cle);
    setChoisie(prochaine?.cle || null);
  };
  if (isLoading) return <div className="flex items-center gap-2 py-10 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Lecture des appels et de la Mémoire…</div>;
  if (error || !data?.ok) return <p className="py-10 text-[14px] text-ardoise">La liste n'a pas pu être lue.</p>;
  const restants = cartes.filter((c) => !c.envoye_le && !c.ecarte_le).length;
  const mail = carte && <MailPromesse key={carte.cle} c={carte} onFini={suivante} onPasser={suivante} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ChoixPromesses groupe={groupe} setGroupe={setGroupe} qui={moi ? filtreQui : null} setQui={setQui} />
        <span className="text-[13.5px] text-ardoise">{cartes.length} personnes · {pluriel(restants, "mail à envoyer", "mails à envoyer")}{data.figee ? ` · liste du ${jourCourt(data.fige_le)}` : ""}</span>
      </div>
      {!cartes.length && <p className="py-6 text-[14px] text-ardoise">Personne pour l'instant.</p>}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
        <ul className="m-0 flex list-none flex-col border-t border-bord-doux p-0 lg:max-h-[calc(100vh-220px)] lg:overflow-y-auto [scrollbar-width:thin]">
          {cartes.map((c) => (
            <React.Fragment key={c.cle}>
              <CartePromesse c={c} ici={carte?.cle === c.cle} onChoisir={(x) => setChoisie(etroit && carte?.cle === x.cle ? "__aucune" : x.cle)} />
              {etroit && carte?.cle === c.cle && <li className="border-b border-bord-doux px-3 py-4">{mail}</li>}
            </React.Fragment>
          ))}
        </ul>
        {carte && !etroit && (
          <div className="min-w-0 lg:sticky lg:top-4">{mail}</div>
        )}
      </div>
    </div>
  );
}

/**
 * La file des relances (19 déc. 2026, Jules : « on arrive sur l'écran Relances : soit l'écran d'appel à gauche, avec à
 * droite Relances restantes et Historique ; soit, si ça commence par un mail, à gauche juste le mail, et à droite toujours
 * Relances restantes et Historique »). Une seule file, appels et mails mêlés : les fiches promises de mes appels, puis
 * les appels du jour (dans l'ordre du lot), puis les autres fiches promises, puis les mails du jour. Un appel s'ouvre dans
 * le mode appel (la relance est prise, puis lâchée) ; un mail à sa place, au même endroit. Mêmes lectures que les vues.
 */
const mailsDuJour = (cartes = []) => cartes.flatMap((x) => (!x.appel ? [x] : x.mail ? [{ ...x, cle: `mail:${x.mail.id}`, appel: false, fait: false }] : []));

// Cinq à faire, pas 94 (20 déc. 2026, Jules : « on garde toute la liste, mais on doit juste voir qu'on en a 5 à faire ») :
// en tête « Aujourd'hui », ce qui reste de l'objectif du jour (5 moins les faites) ; dessous, « Ensuite », le reste de la
// file, ouvert, que son titre replie.
function ListeDeLaFile({ file, ici, onOuvrir, duJour = 5 }) {
  const fondu = { maskImage: "linear-gradient(#000 calc(100% - 36px), transparent)", WebkitMaskImage: "linear-gradient(#000 calc(100% - 36px), transparent)" };
  const jour = file.slice(0, duJour);
  const ensuite = file.slice(duJour);
  const iciEnsuite = ensuite.some((f) => f.cle === ici);
  // Ouvert de base (20 déc. 2026, Jules : « je veux que ce soit ouvert comme ça de base ») ; le titre le replie.
  const [voirEnsuite, setVoirEnsuite] = useState(true);
  const ouvert = voirEnsuite || iciEnsuite || !jour.length;
  const ligne = (f, k) => {
    const enCours = f.cle === ici;
    const Icone = f.type === "appel" ? Phone : Mail;
    const contenu = (
      <>
        <span className="w-6 flex-none font-titre tabular-nums text-ardoise">{k + 1}</span>
        <Icone className="h-3.5 w-3.5 flex-none self-center text-brume" strokeWidth={1.8} />
        <span className="min-w-0 flex-1 truncate text-encre">{f.x.nom || f.x.agence || "Agent"}</span>
        {enCours ? <span className="flex-none text-[13px] text-ardoise">En cours</span> : f.type === "promesse" ? <span className="flex-none text-[12.5px] text-brume">fiche promise</span> : null}
      </>
    );
    return (
      <li key={f.cle} aria-current={enCours || undefined}>
        {enCours ? <div className={ligneColonne(k)}>{contenu}</div> : <button type="button" onClick={() => onOuvrir(f.cle)} className={ligneColonne(k)} style={TRANSPARENT}>{contenu}</button>}
      </li>
    );
  };
  return (
    // Toute la hauteur de la colonne (19 déc. 2026, Jules : « toutes les relances restantes à droite ») : la liste défile
    // dans la place qu'elle a, sans allonger la page.
    <section className="relative flex min-h-0 flex-auto flex-col" aria-label="Relances du jour">
      <div className="flex items-baseline justify-between gap-3 px-1 pb-3">
        <h3 className="k-section-titre k-titre-degrade">{jour.length ? "Aujourd'hui" : "Objectif du jour atteint"}</h3>
        {jour.length > 0 && <span className="k-section-info tabular-nums">{jour.length} à faire</span>}
      </div>
      <div className="relative min-h-[420px] flex-auto">
      <div className="absolute inset-0 overflow-y-auto overscroll-contain pb-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={fondu}>
        {file.length ? (
          <>
            {jour.length > 0 && <ul className="m-0 list-none p-0">{jour.map((f, k) => ligne(f, k))}</ul>}
            {ensuite.length > 0 && (
              <>
                <button type="button" onClick={() => setVoirEnsuite((v) => !v)} aria-expanded={ouvert}
                  className={`flex w-full items-center gap-1.5 px-1 pb-2 text-left text-[13.5px] text-ardoise transition-colors hover:text-encre ${jour.length ? "mt-6" : ""}`} style={TRANSPARENT}>
                  {jour.length ? `Ensuite, si tu veux continuer · ${ensuite.length}` : `Tu peux continuer · ${ensuite.length}`}
                  <ChevronRight className={`h-3.5 w-3.5 transition-transform ${ouvert ? "rotate-90" : ""}`} strokeWidth={2.2} />
                </button>
                {ouvert && <ul className="m-0 list-none p-0 opacity-80">{ensuite.map((f, k) => ligne(f, jour.length + k))}</ul>}
              </>
            )}
          </>
        ) : <p className="m-0 border-t border-divider px-3 py-2.5 text-[14px] text-ardoise">Toutes les relances du jour sont faites.</p>}
      </div>
      </div>
    </section>
  );
}

/**
 * La fenêtre du crayon, à droite de « Le mail » (19 déc. 2026, Jules : « une pop-up avec à droite le mail et à gauche les
 * différents modèles qu'on a déjà enregistrés et les mails classiques »). À gauche, les mails classiques (le mail préparé,
 * les modèles proposés de Personnaliser mes relances) puis nos modèles (ceux qu'on a créés) ; à droite, le mail tel qu'il
 * partira, modifiable, et la réécriture en disant ce qu'on veut (Haiku, au clic). Rien ne change sur l'écran tant qu'on
 * n'a pas cliqué « Utiliser ce mail ». Échap ou un clic sur le fond la ferme.
 */
function FenetreModeles({ classiques, siens, type, mailPour, depart, x, onUtiliser, onFermer }) {
  const [k, setK] = useState(type);
  const [m, setM] = useState(depart);
  const [demande, setDemande] = useState("");
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("keydown", echap);
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", echap); document.body.style.overflow = avant; };
  }, [onFermer]);
  const reecrire = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/fiches-promises/reecrire", { body: { agent_id: x.agent_id, appel_id: x.appel_id || null, objet: m.objet, corps: m.corps, demande } }),
    onSuccess: (r) => { setM({ ...m, objet: r.objet || m.objet, corps: r.corps }); setDemande(""); },
    onError: (e) => toast.error(e?.message || "Le mail n'a pas pu être réécrit."),
  });
  const choisir = (cle) => { setK(cle); setM({ ...mailPour(cle), a: m.a }); };
  const signe = /\{signature\}/.test(String(m.corps || ""));
  const visible = String(m.corps || "").replace(/\s*\{signature\}\s*$/, "");
  const champ = (c) => (e) => setM({ ...m, [c]: c === "corps" && signe ? `${e.target.value.replace(/\s+$/, "")}\n{signature}` : e.target.value });
  const ligne = ([cle, mot]) => (
    <button key={cle} type="button" onClick={() => choisir(cle)} disabled={reecrire.isPending} aria-pressed={k === cle}
      className={`flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2.5 text-left text-[15px] transition-colors disabled:opacity-40 ${k === cle ? "bg-relief text-encre" : "text-ardoise hover:bg-ctl hover:text-encre"}`} style={k === cle ? undefined : TRANSPARENT}>
      <span className="min-w-0 truncate">{mot}</span>{k === cle && <Check className="h-4 w-4 flex-none" />}
    </button>
  );
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/55 p-4 duration-150 animate-in fade-in-0" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div role="dialog" aria-modal="true" aria-label="Modifier le mail"
        className="grid h-[min(660px,90vh)] w-[min(1000px,96vw)] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[24px] border border-card-border bg-panel-solid shadow-[0_24px_60px_rgb(0_0_0/0.55)] md:grid-cols-[280px_minmax(0,1fr)] md:grid-rows-1">
        <nav className="flex min-h-0 flex-col gap-1 overflow-y-auto border-trait p-3 max-md:max-h-[34vh] max-md:border-b md:border-r" aria-label="Les modèles">
          <span className="px-3 pb-1 pt-2 text-[12px] text-ardoise">Mails classiques</span>
          {classiques.map(ligne)}
          <div className="mx-3 my-2 h-px bg-divider" />
          <span className="px-3 pb-1 text-[12px] text-ardoise">Nos modèles</span>
          {siens.length ? siens.map(ligne) : <p className="m-0 px-3 py-1 text-[13.5px] leading-5 text-brume">Aucun pour l'instant : on les crée dans Personnaliser mes relances.</p>}
        </nav>
        <section className="flex min-h-0 flex-col" aria-label="Le mail">
          <div className="flex items-center justify-between gap-3 px-6 pb-1 pt-5">
            <h3 className="k-section-titre m-0">Le mail</h3>
            {reecrire.isPending && <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Réécriture…</span>}
          </div>
          <div className="flex min-h-0 flex-auto flex-col overflow-y-auto px-6">
            <label className="flex items-center gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 flex-none text-ardoise">À</span><input value={m.a} onChange={champ("a")} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-encre outline-none max-md:text-[16px]" /></label>
            <label className="flex items-center gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 flex-none text-ardoise">Objet</span><input value={m.objet} onChange={champ("objet")} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-encre outline-none max-md:text-[16px]" /></label>
            <textarea value={visible} onChange={champ("corps")} aria-label="Le texte du mail" disabled={reecrire.isPending}
              className="mt-3 min-h-[200px] w-full flex-auto resize-none border-0 bg-transparent p-0 text-[15px] leading-[23px] text-encre outline-none max-md:text-[16px]" />
            {signe && <span className="pb-2 pt-1 text-[12.5px] text-brume">+ ta signature</span>}
          </div>
          <div className="flex flex-col gap-3 border-t border-trait px-6 pb-5 pt-4">
            <form onSubmit={(e) => { e.preventDefault(); if (demande.trim() && !reecrire.isPending) reecrire.mutate(); }} className="flex items-center gap-2">
              <input value={demande} onChange={(e) => setDemande(e.target.value)} disabled={reecrire.isPending} aria-label="Ce que tu veux changer"
                placeholder="Le réécrire : plus court, parle de son local…" className="h-10 min-w-0 flex-1 rounded-full border-0 bg-relief px-4 text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
              <button type="submit" disabled={!demande.trim() || reecrire.isPending} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4 text-[13.5px] disabled:opacity-40">
                {reecrire.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Réécrire
              </button>
            </form>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={onFermer} className="inline-flex h-10 items-center rounded-full px-4 text-[14px] text-ardoise hover:text-encre" style={TRANSPARENT}>Annuler</button>
              <button type="button" onClick={() => onUtiliser(k, m)} disabled={reecrire.isPending || !m.corps} className="k-btn k-btn--principal inline-flex h-10 items-center px-5 text-[14px] disabled:opacity-40">Utiliser ce mail</button>
            </div>
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}

/**
 * L'écran du mail dans la file (19 déc. 2026, Jules : version A de /PlancheMailRelance, « le plus possible comme le truc
 * d'appel ») : la grande carte de l'appel (EnteteAgence) avec ses ronds, Envoyer à la place d'Appeler, Passer et Plus
 * (écarter, ne plus le contacter) ; dessous, la carte Résumé IA, qui montre aussi l'historique, et le mail à la place des
 * collaborateurs ; le crayon à droite de « Le mail » ouvre l'éditeur (nos modèles, la réécriture). À droite, seulement
 * Relances restantes.
 */
function EcranMail({ item, rang, total, restantes, onFini, onPasserRaison }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canevas = useCanevas();
  const x = item.x;
  const promesse = item.type === "promesse";
  const ap = x.appelant || {};
  const brouillon = promesse
    ? { a: x.mail?.a || x.email || "", objet: x.mail?.objet || "", corps: x.mail?.corps || "" }
    : { id: x.mail?.id, a: x.mail?.a || x.email || "", objet: x.mail?.objet || "", corps: x.mail?.corps || "" };
  const [t, setT] = useState(brouillon);
  const [change, setChange] = useState(false);
  const [type, setType] = useState("prepare");
  const [vue, setVue] = useState("resume");
  const [plus, setPlus] = useState(false);
  const [passerOuvert, setPasserOuvert] = useState(false);
  const [confirmerStop, setConfirmerStop] = useState(false);
  const [editeur, setEditeur] = useState(false);
  const fil = useQuery({ queryKey: ["relances-fil", x.agent_id], queryFn: () => base44.request("GET", `/api/prospection/relances/fil?agent=${encodeURIComponent(x.agent_id)}`), enabled: !!x.agent_id, retry: false });
  const accolades = accoladesRestantes(t.objet, t.corps);
  const finir = (mot) => { toast.success(mot); queryClient.invalidateQueries({ queryKey: ["relances-fil", x.agent_id] }); onFini(); };
  const envoyer = useMutation({
    mutationFn: async () => {
      if (promesse) return base44.request("POST", "/api/prospection/fiches-promises/envoyer", { body: { agent_id: x.agent_id, appel_id: x.appel_id, a: t.a, objet: t.objet, corps: t.corps } });
      if (change) await base44.request("POST", `/api/prospection/relances/mails/${t.id}`, { body: { a: t.a, objet: t.objet, corps: t.corps } });
      return base44.request("POST", `/api/prospection/relances/mails/${t.id}/envoyer`);
    },
    onSuccess: () => finir(`Mail parti à ${t.a}`),
    onError: (e) => toast.error(e?.message || "Le mail n'est pas parti."),
  });
  const ecarter = useMutation({
    mutationFn: () => (promesse
      ? base44.request("POST", "/api/prospection/fiches-promises/ecarter", { body: { agent_id: x.agent_id, appel_id: x.appel_id } })
      : base44.request("POST", `/api/prospection/relances/mails/${t.id}/ignorer`)),
    onSuccess: () => finir("Mail écarté"),
    onError: (e) => toast.error(e?.message || "Le mail n'a pas été écarté."),
  });
  const stop = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/relances/ne-plus-contacter", { body: { agent_id: x.agent_id, mail_id: t.id || null } }),
    onSuccess: () => { setConfirmerStop(false); finir(`${x.nom || "L'agent"} ne sera plus contacté`); },
    onError: (e) => toast.error(e?.message || "Ce n'est pas enregistré."),
  });
  const occupe = envoyer.isPending || ecarter.isPending || stop.isPending;
  const peutEnvoyer = !occupe && !!t.a && !!t.objet && !!t.corps && !accolades.length;
  // Entrée envoie, P ouvre les raisons de passer, hors d'un champ ; rien tant que la fenêtre du crayon est ouverte.
  useEffect(() => {
    const clavier = (e) => {
      if (editeur || dansUnChamp(e) || e.metaKey || e.ctrlKey || e.altKey || occupe) return;
      if (e.key === "Enter") { e.preventDefault(); if (peutEnvoyer) envoyer.mutate(); }
      if (e.key.toLowerCase() === "p") { e.preventDefault(); setPasserOuvert(true); }
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [editeur, occupe, peutEnvoyer, t, change]);
  // Les modèles (Personnaliser mes relances) : les proposés, gardés ou modifiés, sont les mails classiques avec le mail
  // préparé ; ceux qu'on a créés sont « nos modèles ». Le choix et la réécriture se font dans la fenêtre du crayon.
  const cleCanevas = (m) => m.id || `p:${m.cle}`;
  const classiques = [["prepare", promesse ? "La fiche promise" : x.motif?.libelle || "Mail préparé"], ...canevas.filter((m) => m.propose || m.modifie).map((m) => [cleCanevas(m), m.nom])];
  const siens = canevas.filter((m) => !m.propose && !m.modifie).map((m) => [cleCanevas(m), m.nom]);
  const mailPour = (k) => {
    if (k === "prepare") return brouillon;
    const m = canevas.find((y) => cleCanevas(y) === k);
    return m ? mailDuModele(m, x, brouillon, user?.full_name || "") : brouillon;
  };
  const utiliser = (k, m) => { setType(k); setT({ ...t, a: m.a, objet: m.objet, corps: m.corps }); setChange(true); setEditeur(false); };
  // {signature} devient le nom de qui envoie (prospection/mails.js) : caché du texte, rappelé dessous.
  const signe = /\{signature\}/.test(String(t.corps || ""));
  const visible = String(t.corps || "").replace(/\s*\{signature\}\s*$/, "");
  const champ = (k) => (e) => { setT({ ...t, [k]: k === "corps" && signe ? `${e.target.value.replace(/\s+$/, "")}\n{signature}` : e.target.value }); setChange(true); };

  const blocs = promesse
    ? [[`A promis une fiche${ap.qui ? ` à ${ap.qui}` : ""}${x.le ? ` le ${jourCourt(x.le)}` : ""}`.replace(/\.?$/, "."), x.phrase ? `« ${sansGuillemets(x.phrase)} »` : null],
       ["Rien reçu depuis.", null]]
    : [[x.raison || x.motif?.libelle || "Relance par mail.", null],
       x.dernier_appel ? [`Dernier appel le ${jourCourt(x.dernier_appel.le)}`.replace(/\.?$/, "."), x.dernier_appel.resume || null] : ["Pas encore d'appel noté.", null]];
  const prenom = String(x.nom || "").trim().split(/\s+/)[0] || "Lui";
  const lignes = (fil.data?.fil || []).map((e) => ({
    quand: e.le ? jourCourt(e.le) : null,
    qui: e.type === "reponse" ? prenom : e.par,
    quoi: e.type === "reponse" ? "mail reçu" : e.type === "fiche" ? "fiche" : e.type,
    texte: [e.objet, e.texte].filter(Boolean).join("\n"),
  }));
  const choixPlus = [
    ["Écarter ce mail", () => ecarter.mutate()],
    x.agent_id ? ["Ne plus le contacter", () => setConfirmerStop(true), true] : null,
  ].filter(Boolean);
  const actions = (
    <>
      <ActionRonde icone={Send} mot="Envoyer" accent onClick={() => envoyer.mutate()} disabled={!peutEnvoyer} titre="Il part de ta boîte Gmail (Entrée)" />
      <BoutonPasser onChoisir={onPasserRaison} disabled={occupe} ouvert={passerOuvert} setOuvert={setPasserOuvert} />
      <div className="relative">
        <ActionRonde icone={MoreHorizontal} mot="Plus" onClick={() => setPlus((v) => !v)} pressed={plus} />
        {plus && <MenuPlus choix={choixPlus} onFermer={() => setPlus(false)} />}
      </div>
    </>
  );
  const ville = x.ville || null;
  const agence = { id: x.agent_id || item.cle, titre: x.nom || x.agence, nom: x.agence || x.nom || "", ville };
  const motif = promesse ? "Fiche promise" : x.motif?.libelle || null;
  return (
    <div className="grid grid-cols-1 items-stretch gap-x-5 gap-y-8 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-8">
        {/* Le numéro de la relance en filigrane, au milieu de la carte, sur deux chiffres : 01, 02… (19 déc. 2026, Jules : « il
            manque un truc au milieu » ; « le chiffre vraiment au milieu, et 01, 02 »). */}
        <EnteteAgence compacte a={agence} rang={{ n: rang, total, filigrane: String(rang).padStart(2, "0") }} sur={[rang <= total ? `Relance ${rang} sur ${total}` : `Relance ${rang} · en plus de l'objectif`, "Mail", ville].filter(Boolean).join(" · ")} actions={actions} sansPastilles dernierAppel={null}
          pastillesFin={<>{motif && <span className={PASTILLE_AGENCE}>{motif}</span>}{t.a && <span className="select-all font-titre text-[18px] leading-9 text-ardoise">{t.a}</span>}</>}
          />
        {confirmerStop && (
          <div className="-mt-4 flex flex-wrap items-center gap-2 px-1 text-[14px] text-ardoise">
            Ne plus contacter {x.nom || "cet agent"} : ni relance, ni mail ensuite ?
            <button type="button" onClick={() => stop.mutate()} disabled={occupe} className="inline-flex h-9 items-center rounded-full px-3 text-alerte" style={TRANSPARENT}>{stop.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Oui</button>
            <button type="button" onClick={() => setConfirmerStop(false)} className="inline-flex h-9 items-center rounded-full px-3 hover:text-encre" style={TRANSPARENT}>Non</button>
          </div>
        )}
        {/* La carte Résumé IA monte jusqu'au titre « Le mail » et descend jusqu'au bas de la carte du mail (19 déc. 2026,
            Jules : « elle monte jusqu'en haut de le mail ; le bas aligné, pas le haut »). */}
        <div className="grid grid-cols-1 items-stretch gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,35fr)_minmax(0,65fr)] lg:grid-rows-[auto_1fr]">
          <div className="relative flex items-center justify-between gap-3 px-1 lg:col-start-2 lg:row-start-1">
            <h3 className="k-section-titre m-0">Le mail</h3>
            <span className="flex items-center gap-3">
              <span className="k-section-info">part de ta boîte Gmail</span>
              <button type="button" onClick={() => setEditeur(true)} aria-haspopup="dialog" aria-label="Modifier le mail" title="Modifier le mail : nos modèles, ou dire ce qu'on veut changer"
                className={`grid h-8 w-8 place-items-center rounded-full transition-colors ${editeur ? "bg-ctl text-encre" : "text-ardoise hover:bg-ctl hover:text-encre"}`} style={editeur ? undefined : TRANSPARENT}>
                <Pencil className="h-4 w-4" strokeWidth={1.8} />
              </button>
            </span>
            {editeur && (
              <FenetreModeles classiques={classiques} siens={siens} type={type} mailPour={mailPour} depart={t} x={x}
                onUtiliser={utiliser} onFermer={() => setEditeur(false)} />
            )}
          </div>
          <section className="relative min-w-0 max-lg:order-last max-lg:min-h-[260px] lg:col-start-1 lg:row-span-2 lg:row-start-1" aria-label="Résumé de Klock">
            <div className="k-card flex flex-col lg:absolute lg:inset-0">
              <TeteResumeHisto vue={vue} setVue={setVue} nb={lignes.length} />
              <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-[22px] pb-5 pt-1 [scrollbar-width:none]">
                {vue === "resume" ? <BlocsResume blocs={blocs} />
                  : <>
                    {fil.isLoading ? <p className="m-0 text-[14px] text-ardoise">Lecture de l'historique…</p> : <FriseHistorique lignes={lignes} />}
                    {x.agent_id && <div className="border-t border-trait pt-3"><AppelsTranscrits agentId={x.agent_id} appelId={x.appel_id} /></div>}
                  </>}
              </div>
            </div>
          </section>
          <section className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-start-2" aria-label="Le mail">
            <div className="k-card relative flex flex-col px-[22px] pb-4 pt-2">
              <label className="flex items-center gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 flex-none text-ardoise">À</span><input value={t.a} onChange={champ("a")} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-encre outline-none max-md:text-[16px]" /></label>
              <label className="flex items-center gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 flex-none text-ardoise">Objet</span><input value={t.objet} onChange={champ("objet")} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-encre outline-none max-md:text-[16px]" /></label>
              <textarea value={visible} onChange={champ("corps")} aria-label="Le texte du mail" rows={Math.min(20, Math.max(12, visible.split("\n").length + 2))}
                className="mt-3 w-full resize-y border-0 bg-transparent p-0 text-[15px] leading-[23px] text-encre outline-none max-md:text-[16px]" />
              {signe && <span className="pt-1 text-[12.5px] text-brume">+ ta signature</span>}
            </div>
            <AccoladesAFinir restantes={accolades} appel={x.dernier_appel} />
          </section>
        </div>
      </div>
      <aside className="flex min-w-0 flex-col gap-8">{restantes}</aside>
    </div>
  );
}

function FileDesRelances({ depart = null, onType = null, demande = null, onObjectif = null }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const moi = EQUIPE.find((m) => m.email === String(user?.email || "").toLowerCase())?.prenom || null;
  const jour = useQuery({ queryKey: ["relances-aujourdhui"], queryFn: () => base44.request("GET", "/api/prospection/relances/aujourdhui"), staleTime: 30_000, refetchInterval: 120_000 });
  const boite = useQuery({ queryKey: ["fiches-promises-boite"], queryFn: () => base44.request("GET", "/api/prospection/fiches-promises/boite"), refetchInterval: 120_000 });
  const [ici, setIci] = useState(depart ? `a:${depart}` : null);
  const [courante, setCourante] = useState(null);
  const [prise, setPrise] = useState(null);
  // Ce qui est fait pendant la séance sort de la file tout de suite, sans attendre la relecture.
  const [faites, setFaites] = useState(() => new Set());
  const cartes = jour.data?.cartes || [];
  const promesses = (boite.data?.cartes || []).filter((c) => !c.envoye_le && !c.ecarte_le).map((c) => ({ cle: `p:${c.cle}`, type: "promesse", x: c }));
  // Les garde-fous (19 déc. 2026, Jules) : quand s'arrêter, une ligne par agent (la plus urgente : la file est dans
  // l'ordre), pas d'agence qu'un collègue a touchée aujourd'hui, les « Passer » (server/prospection/file-relances-regles.js).
  const brute = [
    ...promesses.filter((f) => moi && f.x.appelant?.qui === moi),
    ...cartes.filter((x) => x.appel && !x.fait).map((x) => ({ cle: `a:${x.cle}`, type: "appel", x })),
    ...promesses.filter((f) => !moi || f.x.appelant?.qui !== moi),
    ...mailsDuJour(cartes).filter((x) => !x.fait && x.mail).map((x) => ({ cle: `m:${x.cle}`, type: "mail", x })),
  ];
  const file = filtrerLaFile(brute, jour.data?.garde_fous, { jour: jour.data?.jour }).file.filter((f) => !faites.has(f.cle));
  const item = file.find((f) => f.cle === ici) || file[0] || null;

  const rafraichir = () => { for (const k of [["relances-aujourdhui"], ["mes-relances"], ["fiches-promises-boite"], ["relances-calendrier"]]) queryClient.invalidateQueries({ queryKey: k }); };
  // Le menu de la tête (Appels, Mails) s'allume sur ce qu'il faut faire ; un clic va au prochain de ce genre.
  const genre = item ? (item.type === "appel" ? "appel" : "mail") : null;
  useEffect(() => { onType?.(genre); }, [genre]);
  const objectif = jour.data?.objectif || null;
  useEffect(() => { if (objectif) onObjectif?.(objectif); }, [objectif?.faites, objectif?.cible]);
  // « Passer » avec sa raison : gardée, puis la suivante.
  const passer = async (raison, jourChoisi = null) => {
    if (!item) return;
    try {
      const r = await base44.request("POST", "/api/prospection/relances/passer", { body: {
        cle_file: item.cle, cle: item.x.cle || null, type: item.type, agent_id: item.x.agent_id || null, motif: item.type === "promesse" ? "promesse" : item.x.motif?.cle || null,
        raison, jour: jourChoisi, mail_id: item.type === "mail" ? item.x.mail?.id || null : null, appel_id: item.x.appel_id || null,
      } });
      toast.success(raison === "pas_maintenant" ? `Il revient le ${new Date(`${r.jusqu_au}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}` : raison === "deja_envoye" ? "Notée comme déjà faite" : "Notée : mauvais agent");
      suivante({ fait: true });
    } catch (e) { toast.error(e?.message || "Ce n'est pas enregistré."); }
  };
  useEffect(() => {
    if (!demande?.n || !file.length) return;
    const i = Math.max(0, file.findIndex((f) => f.cle === item?.cle));
    const tour = [...file.slice(i + 1), ...file.slice(0, i + 1)];
    const cible = tour.find((f) => (f.type === "appel" ? "appel" : "mail") === demande.type);
    if (cible) setIci(cible.cle);
  }, [demande?.n]);
  const suivante = ({ fait = false } = {}) => {
    if (!item) return;
    const i = file.findIndex((f) => f.cle === item.cle);
    const prochaine = file[i + 1] || file.find((f) => f.cle !== item.cle) || null;
    if (fait) setFaites((s) => new Set(s).add(item.cle));
    setIci(prochaine?.cle || null);
    rafraichir();
  };

  // Un appel : la relance est prise pour l'ouvrir dans le mode appel, et lâchée en passant à une autre.
  const cleAppel = item?.type === "appel" ? item.x.cle : null;
  useEffect(() => {
    if (!cleAppel || courante?.cle === cleAppel) return undefined;
    let fini = false;
    setPrise(cleAppel);
    (async () => {
      if (courante) await lacher(courante.cle);
      try {
        const c = await prendre(item.x);
        if (!fini) setCourante(c);
      } catch {
        // Ouverte par quelqu'un d'autre : la suivante.
        if (!fini) { setCourante(null); setFaites((s) => new Set(s).add(`a:${cleAppel}`)); }
      }
    })();
    return () => { fini = true; };
  }, [cleAppel]);
  const ref = React.useRef(null);
  useEffect(() => { ref.current = courante; }, [courante]);
  useEffect(() => () => { if (ref.current) lacher(ref.current.cle); }, []);
  useEffect(() => {
    if (!cleAppel && courante) { lacher(courante.cle); setCourante(null); }
  }, [cleAppel]);

  if (jour.isLoading || boite.isLoading) return <p className="py-10 text-center text-[14px] text-ardoise">Chargement des relances du jour…</p>;
  if (jour.error && boite.error) return <p className="py-10 text-center text-[14px] text-ardoise">Les relances ne se chargent pas. Réessayez dans un instant.</p>;
  // L'objectif du jour (5) moins les faites : ce qui reste à faire aujourd'hui, en tête de la liste.
  const cible = objectif?.cible || 5;
  const faitesJour = objectif?.faites || 0;
  const duJour = Math.max(0, cible - faitesJour);
  const restantes = <ListeDeLaFile file={file} ici={item?.cle} onOuvrir={setIci} duJour={duJour} />;
  if (!item) return <div className="mx-auto max-w-[420px] py-16 text-center text-[15px] text-ardoise">Toutes les relances du jour sont faites.</div>;

  if (item.type === "appel") {
    if (courante?.cle !== item.x.cle) return <p className="py-10 text-center text-[14px] text-ardoise">{prise ? "Ouverture de la relance…" : ""}</p>;
    return (
      <div className="k-cartes-carrees w-full duration-300 animate-in fade-in-0" style={{ zoom: 0.9 }}>
        <ModeAppel key={courante.cle} relances relance={courante} restantes={restantes}
          onSuivante={() => suivante({ fait: true })} onRetour={() => suivante()} onPasserRaison={passer}
          onSupprimerRelance={async () => { await base44.request("POST", "/api/prospection/mes-relances/supprimer", { body: { cle: courante.cle } }).catch(() => {}); suivante({ fait: true }); }} />
      </div>
    );
  }

  // Un mail : à la place de l'écran d'appel, au même dessin (EcranMail) ; à droite la même colonne.
  return (
    <div className="k-cartes-carrees w-full duration-300 animate-in fade-in-0" style={{ zoom: 0.9 }}>
      <EcranMail key={item.cle} item={item} rang={faitesJour + file.findIndex((f) => f.cle === item.cle) + 1} total={cible} restantes={restantes}
        onFini={() => suivante({ fait: true })} onPasserRaison={passer} />
    </div>
  );
}

export default function Relances() {
  // Relances (le travail du jour) ou Nouveaux, choisis par les titres de l'entrée « Agents ». Le calendrier (?vue=tableau)
  // est retiré le 17 déc. 2026 (Jules : « on s'en sert pas trop en vrai ») : à sa place, Nouveaux, les agents ajoutés
  // depuis l'extension et leur premier mail ; un ancien lien ?vue=tableau y mène.
  const location = useLocation();
  const navigate = useNavigate();
  const q = new URLSearchParams(location.search);
  const vue = ["nouveaux", "tableau"].includes(q.get("vue")) ? "nouveaux" : "relances";
  // Deux modes en haut, Appels et Mails (13 déc. 2026, Jules : « on doit presque avoir deux modes ; le mode des appels,
  // c'est comme l'onglet Relances de la Prospection, le même layout avec l'historique ; les mails, c'est ce qu'on a
  // actuellement dans Relances ») ; ?mode=mails pour le second.
  // Depuis le 19 déc. 2026, /Relances ouvre la file des relances (FileDesRelances : appels et mails mêlés, l'écran
  // d'appel ou le mail à gauche, Relances restantes et Historique à droite) ; ?cle=… (Relances restantes, « À faire »)
  // l'ouvre sur cet appel. Les anciennes vues restent à ?mode=appels|mails|promesses.
  const mode = ["appels", "mails", "promesses"].includes(q.get("mode")) ? q.get("mode") : "tout";
  const cle = q.get("cle");
  const [courante, setCourante] = useState(null);
  const versTout = () => navigate("/Relances");
  const [genreIci, setGenreIci] = useState(null);
  const [demande, setDemande] = useState({ type: null, n: 0 });
  const aller = (type) => setDemande((d) => ({ type, n: d.n + 1 }));
  // L'objectif du jour (19 déc. 2026, Jules : « cinq par jour ; une fois atteint, on peut continuer, ce n'est pas
  // obligatoire ») : « 3 / 5 aujourd'hui » après Appels · Mails, puis « Objectif atteint », dit une fois en passant le cap.
  const [objectif, setObjectif] = useState(null);
  const avantObjectif = React.useRef(null);
  useEffect(() => {
    if (!objectif) return;
    if (avantObjectif.current !== null && avantObjectif.current < objectif.cible && objectif.faites >= objectif.cible) toast.success(`Objectif du jour atteint : ${objectif.cible} relances. Tu peux continuer, rien ne t'y oblige.`);
    avantObjectif.current = objectif.faites;
  }, [objectif?.faites, objectif?.cible]);
  const atteint = objectif && objectif.faites >= objectif.cible;
  return (
    <div className="mx-auto w-full max-w-[1500px] px-5 pb-16 pt-[22px] md:px-8">
      {/* La même tête que la Prospection (LIGNE_RELATION : 19 déc. 2026, Jules). */}
      <div className={`k-entete mb-6 ${LIGNE_RELATION}`}>
        {/* Prospection et Relances en onglets (19 déc. 2026, Jules : version E de /PlancheOngletsRelation). */}
        <OngletsRelation ici={vue} retour={vue === "relances" && mode !== "tout" ? versTout : null}
          modes={vue === "relances" && mode === "tout" ? [{ cle: "appel", mot: "Appels", actif: genreIci === "appel", onClick: () => aller("appel") }, { cle: "mail", mot: "Mails", actif: genreIci === "mail", onClick: () => aller("mail") }] : null}>
          {vue === "relances" && mode === "tout" && objectif ? (
            <span className="ml-5 whitespace-nowrap text-[14px] text-ardoise" title={`Objectif : ${objectif.cible} relances par jour ; on peut continuer après`}>
              {atteint
                ? <><Check className="mr-1.5 inline h-4 w-4 align-[-3px] text-encre" strokeWidth={2} /><span className="text-encre">Objectif atteint</span> · <span className="tabular-nums">{objectif.faites}</span> aujourd'hui</>
                : <><span className="font-titre tabular-nums text-encre">{objectif.faites}</span> / {objectif.cible} aujourd'hui</>}
            </span>
          ) : null}
        </OngletsRelation>
        {/* « Personnaliser mes relances », à gauche de la tête (13 déc. 2026, Jules), dans les deux modes. */}
        {vue === "relances" && (
          <div className="ml-auto flex flex-none items-center gap-2.5 pl-2.5">
            <BoutonPersonnaliserRelances />
            {/* Le rond qui ouvre ou ferme la colonne de droite du mode appel s'y pose, comme dans la Prospection. */}
            {(mode === "appels" || mode === "tout") && <div id="prospection-droite" className="contents" />}
          </div>
        )}
      </div>
      {vue === "nouveaux" && <NouveauxAgents />}
      {vue === "relances" && mode === "tout" && <FileDesRelances key={cle || "file"} depart={cle} onType={setGenreIci} demande={demande} onObjectif={setObjectif} />}
      {vue === "relances" && mode === "appels" && (
        <div className="k-cartes-carrees w-full duration-300 animate-in fade-in-0" style={{ zoom: 0.9 }}>
          <ModeAppelUnique key={cle || "appels"} courante={courante} setCourante={setCourante} mesRelances seulRelances cleDepart={cle} />
        </div>
      )}
      {vue === "relances" && mode === "mails" && <Aujourdhui key={cle || "mails"} depart={cle} />}
      {vue === "relances" && mode === "promesses" && <FichesPromises key={cle || "promesses"} depart={cle} />}
      {/* Garder le contact RETIRÉ (14 déc. 2026, Jules : « je ne veux plus de cette pop-up ») : plus rien ne
          l'ouvre ; le composant et le serveur sont gardés (src/components/dashboard/GarderContact.jsx). */}
      {/* La fiche (agent, client, bien), au centre, comme dans le CRM. */}
      <FicheDossierHote cote="centre" />
    </div>
  );
}
