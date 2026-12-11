import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Loader2, Mail, MoreHorizontal, Phone, Search } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { toast } from "@/components/ui/avis";
import TitresAgents from "@/components/prospection/TitresAgents";
import { FicheDossierHote } from "@/components/fiche-dossier/FicheDossier";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import ModeAppel, { EnteteAgence, MenuPlus, PASTILLE_AGENCE } from "@/components/prospection/ModeAppel";
import ActionRonde from "@/components/prospection/ActionRonde";
import { FenetreCarte, ligneColonne, TitreDeCarte } from "@/components/prospection/JourneeAppel";

// L'onglet Relances (10 déc. 2026, refait le 11 déc., Jules) :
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

/**
 * « À faire » : une ligne par agent du jour (11 déc. 2026, Jules : « enlève les cases, garde la tête, enlève le bouton
 * appel et le B ; à la place, Appel ou Mail puis la ville ; à droite trois petits points ; la barre beaucoup plus
 * réduite »). Une relance faite reste en bas, barrée.
 */
function RelancesRestantesPage({ lignes, sansAnalyste, carte, onChoisir, orphelins, setOrphelins, faites, total, onRetiree, onFiche = null }) {
  // Au dessin de « Relances restantes » du mode appel (11 déc. 2026, Jules : « le même design que ce qu'il y avait avant ») :
  // des lignes en bandes alternées, filet au-dessus, le rang en chiffre, le nom ; la photo seulement s'il y en a une.
  const ligne = (x, k) => {
    const ici = carte?.cle === x.cle;
    return (
      <li key={x.cle} className={`${ligneColonne(k)} !items-center !gap-2 !py-2 !pr-1.5 ${ici ? "!bg-encre/[0.08]" : ""}`}>
        <button type="button" onClick={() => onChoisir(x)} aria-current={ici ? "true" : undefined} className="flex min-w-0 flex-1 items-center gap-3 text-left" style={TRANSPARENT}>
          <span className="w-5 flex-none font-titre tabular-nums text-ardoise">{k + 1}</span>
          {x.photo && <Visage x={x} taille={22} />}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={`truncate ${x.fait ? "text-ardoise line-through decoration-ardoise" : "text-encre"}`}>{x.nom || x.agence || "Agent"}</span>
            <span className="truncate text-[12.5px] leading-4 text-ardoise">{[x.appel ? "Appel" : "Mail", x.ville].filter(Boolean).join(" · ")}</span>
          </span>
        </button>
        <MenuLigne x={x} onOuvrir={() => onChoisir(x)} onRetiree={onRetiree} onFiche={onFiche} />
      </li>
    );
  };
  // Quinze lignes visibles au plus, le reste défile dans la colonne (11 déc. 2026, Jules : « max 15, ensuite on scrolle
  // dedans »). La hauteur se mesure sur les lignes elles-mêmes, la quinzième comprise.
  const liste = React.useRef(null);
  const [hauteur, setHauteur] = useState(null);
  React.useLayoutEffect(() => {
    const ul = liste.current;
    const els = ul ? ul.children : [];
    if (els.length <= 15) { setHauteur(null); return; }
    const derniere = els[14];
    setHauteur(derniere.offsetTop - els[0].offsetTop + derniere.offsetHeight);
  }, [lignes]);
  return (
    <section className="flex flex-col" aria-label="À faire">
      <div className="flex items-baseline justify-between gap-3 px-1 pb-3">
        <h3 className="k-section-titre m-0">À faire</h3>
        <span className="k-section-info tabular-nums">{faites} sur {total}</span>
      </div>
      <ul ref={liste} className="relative m-0 list-none overflow-y-auto overscroll-contain p-0" style={hauteur ? { maxHeight: hauteur } : undefined}>{lignes.map(ligne)}</ul>
      {sansAnalyste.length > 0 && (
        <>
          <button type="button" onClick={() => setOrphelins((v) => !v)} className="mt-2 self-start rounded-full px-2 py-1 text-[13px] text-craie hover:text-encre" style={TRANSPARENT}>
            {orphelins ? "Masquer les mails d'agents sans analyste" : `Voir les ${sansAnalyste.length} mails d'agents sans analyste`}
          </button>
          {orphelins && <ul className="m-0 list-none p-0">{sansAnalyste.map(ligne)}</ul>}
        </>
      )}
    </section>
  );
}

/** Les promesses des derniers appels, des deux côtés (11 déc. 2026) : tenues, ou à reprendre (« la fiche de Grasse, pas reçue »). */
function Promesses({ promesses = [] }) {
  if (!promesses.length) return null;
  const date = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {promesses.map((p, i) => (
        <li key={i} className="flex items-start gap-2 text-[13.5px] leading-[1.45]">
          <span className={`mt-[5px] inline-block h-2 w-2 flex-none rounded-full ${p.tenue === true ? "bg-vert" : p.tenue === false ? "bg-alerte" : "bg-craie"}`} aria-hidden />
          <span className="min-w-0 text-craie">
            <span className="text-ardoise">{p.nous ? "Promis par nous" : "Promis par lui"} · {date(p.le)} · </span>{p.texte}
            <span className="text-ardoise">{p.tenue === true ? " · fait" : p.tenue === false ? (p.nous ? " · pas encore fait" : " · pas reçu") : ""}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Les promesses encore ouvertes, la première chose à reprendre (au téléphone comme par mail). */
function PromessesOuvertes({ agentId }) {
  const { data } = useQuery({ queryKey: ["relances-fil", agentId], queryFn: () => base44.request("GET", `/api/prospection/relances/fil?agent=${encodeURIComponent(agentId)}`), enabled: !!agentId });
  const ouvertes = (data?.promesses || []).filter((p) => p.tenue !== true);
  if (!ouvertes.length) return null;
  return (
    <div className="flex flex-col gap-2 rounded-[18px] border border-bord-doux bg-surface px-4 py-3">
      <span className="text-[12px] uppercase tracking-[0.12em] text-brume">À reprendre en premier</span>
      <Promesses promesses={ouvertes} />
    </div>
  );
}

/** L'appel intégré : la relance est prise (personne d'autre ne l'ouvre), le mode appel s'ouvre dessus ; lâchée en partant. */
function AppelIntegre({ carte, onFini, onEcran }) {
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
  return <ModeAppel key={courante.cle} relances pageRelances onEcran={onEcran} relance={courante} onSuivante={() => onFini(true)} onRetour={() => onFini(false)} onSupprimerRelance={async () => { await base44.request("POST", "/api/prospection/mes-relances/supprimer", { body: { cle: carte.cle } }).catch(() => {}); onFini(true); }} />;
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

/** Le mail préparé pour l'agent, modifiable ; il ne part qu'au clic sur « Envoyer ». */
function MailAEnvoyer({ brouillon, agentId, onFini }) {
  const queryClient = useQueryClient();
  const [texte, setTexte] = useState(null);
  const t = texte && texte.id === brouillon.id ? texte : brouillon;
  const finir = (mot) => { toast.success(mot); setTexte(null); for (const k of [["relances-fil", agentId], ["relances-aujourdhui"], ["relances-calendrier"]]) queryClient.invalidateQueries({ queryKey: k }); onFini?.(); };
  const envoyer = useMutation({
    mutationFn: async () => {
      if (texte) await base44.request("POST", `/api/prospection/relances/mails/${t.id}`, { body: { a: t.a, objet: t.objet, corps: t.corps } });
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
  const changer = (champ) => (e) => setTexte({ ...t, [champ]: e.target.value });
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre m-0">Mail à envoyer</h3>
        <span className="k-section-info">ne part qu'à votre clic</span>
      </div>
      <div className="flex flex-col gap-2.5 rounded-[28px] border border-bord-doux bg-surface p-5">
        <input value={t.a} onChange={changer("a")} aria-label="Destinataire" placeholder="À" className="w-full border-0 border-b border-trait bg-transparent px-0 py-1.5 text-[14px] text-encre outline-none focus:border-bord-vif max-md:text-[16px]" />
        <input value={t.objet} onChange={changer("objet")} aria-label="Objet" placeholder="Objet" className="w-full border-0 border-b border-trait bg-transparent px-0 py-1.5 text-[15px] text-encre outline-none focus:border-bord-vif max-md:text-[16px]" />
        <textarea value={t.corps} onChange={changer("corps")} aria-label="Message" rows={9} className="w-full resize-y border-0 bg-transparent px-0 py-1.5 text-[14px] leading-[1.55] text-craie outline-none max-md:text-[16px]" />
        <span className="flex justify-end gap-2">
          <button type="button" onClick={() => ecarter.mutate()} disabled={ecarter.isPending || envoyer.isPending} className="inline-flex h-10 items-center rounded-full border border-trait px-5 text-[14px] text-craie hover:border-menthe hover:text-encre" style={TRANSPARENT}>Écarter</button>
          <button type="button" onClick={() => envoyer.mutate()} disabled={envoyer.isPending || ecarter.isPending} className="inline-flex h-10 items-center gap-2 rounded-full bg-menthe px-5 text-[14px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-60">
            {envoyer.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Envoyer
          </button>
        </span>
      </div>
    </section>
  );
}

/** Un mail à faire, avec la même structure qu'un appel : la carte du titre, le résumé et le fil côte à côte, puis le mail. */
function RelanceParMail({ carte, rang = null, onFini, onPasser }) {
  const [mailOuvert, setMailOuvert] = useState(false);
  const [plus, setPlus] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["relances-fil", carte.agent_id], queryFn: () => base44.request("GET", `/api/prospection/relances/fil?agent=${encodeURIComponent(carte.agent_id)}`), enabled: !!carte.agent_id });
  const agent = data?.agent || {};
  const [enGrand, setEnGrand] = useState(null);
  const brouillon = data?.brouillon || (carte.mail ? { id: carte.mail.id, a: carte.mail.a || "", objet: carte.mail.objet || "", corps: carte.mail.corps || "" } : null);
  return (
    <div className="flex flex-col gap-6">
      {/* La même carte que pour un appel (11 déc. 2026, Jules : « la même carte titre, sauf qu'à la place d'Appeler il y a
          Email ; on clique, ça affiche l'email, on le relit, on l'envoie ») : le mail préparé n'apparaît qu'au clic. */}
      <EnteteAgence a={{ ...agent, nom: carte.agence || agent.agence || carte.nom || agent.nom || "Agent", titre: carte.nom || agent.nom || null, ville: carte.ville || agent.ville, niveau: carte.niveau || agent.niveau || null }}
        standard={(agent.telephones || [])[0] || null} rang={rang} sur={["Mail", carte.ville].filter(Boolean).join(" · ")} sansPastilles
        pastillesFin={carte.motif?.libelle ? <span className={PASTILLE_AGENCE}>{carte.motif.libelle}</span> : null}
        actions={(
          <>
            <ActionRonde icone={Mail} mot="Email" accent onClick={() => setMailOuvert((v) => !v)} pressed={mailOuvert} disabled={!brouillon}
              titre={brouillon ? "Relire le mail préparé, puis l'envoyer" : "Pas de mail préparé pour cet agent aujourd'hui"} />
            <ActionRonde icone={ArrowRight} mot="Passer" onClick={onPasser} titre="La relance suivante" />
            {/* « Plus », comme pour un appel (11 déc. 2026, Jules) : copier l'adresse, supprimer la relance. */}
            <div className="relative">
              <ActionRonde icone={MoreHorizontal} mot="Plus" onClick={() => setPlus((v) => !v)} pressed={plus} />
              {plus && (
                <MenuPlus onFermer={() => setPlus(false)} choix={[
                  brouillon?.a || carte.email ? ["Copier l'adresse mail", () => navigator.clipboard?.writeText(brouillon?.a || carte.email).then(() => toast.success("Adresse copiée"))] : null,
                  ["Supprimer la relance", async () => { try { await retirerCarte(carte); toast.success("Relance supprimée"); onFini?.(); } catch (e) { toast.error(e?.message || "La relance n'a pas été supprimée."); } }, true],
                ].filter(Boolean)} />
              )}
            </div>
          </>
        )} />
      {/* Le mail s'ouvre entre la carte titre et les deux cartes (11 déc. 2026, Jules). */}
      {mailOuvert && brouillon && <div className="duration-300 animate-in fade-in slide-in-from-top-1"><MailAEnvoyer brouillon={brouillon} agentId={carte.agent_id} onFini={onFini} /></div>}
      {/* Le résumé et l'historique à la même largeur, chacun dans sa carte avec son chevron (11 déc. 2026, Jules) ; plus
          hauts pour lire le fil (11 déc. 2026, Jules : « l'historique n'est pas assez haut »). */}
      <div className="flex flex-wrap items-stretch gap-4">
        <section className="relative flex min-h-[460px] min-w-0 flex-[1_1_0] flex-col max-md:min-w-full md:min-w-[280px]" aria-label="Résumé IA">
          <div className="k-card flex flex-auto flex-col">
            <TitreDeCarte onClick={() => setEnGrand("resume")}>Résumé IA</TitreDeCarte>
            <div className="min-h-0 flex-auto overflow-y-auto px-[22px] pb-5 pt-1 text-[15px] leading-[22px] text-encre [scrollbar-width:none]">
              {agent.resume || agent.remarques || <span className="text-ardoise">Pas encore de résumé pour cet agent.</span>}
            </div>
          </div>
        </section>
        <section className="relative flex min-h-[460px] min-w-0 flex-[1_1_0] flex-col max-md:min-w-full md:min-w-[280px]" aria-label="Historique">
          <div className="k-card flex flex-auto flex-col md:absolute md:inset-0">
            <TitreDeCarte onClick={() => setEnGrand("historique")} droite={data?.source === "gmail" ? <span className="k-section-info">mails lus dans Gmail</span> : null}>Historique</TitreDeCarte>
            <div className="min-h-0 flex-auto overflow-y-auto px-[22px] pb-5 pt-1 [scrollbar-width:none]"><FilEchanges fil={data?.fil || []} chargement={isLoading} nu /></div>
          </div>
        </section>
      </div>
      {enGrand && (
        <FenetreCarte titre={enGrand === "resume" ? "Résumé IA" : "Historique"} nom={carte.nom || carte.agence || "Agent"} onFermer={() => setEnGrand(null)}>
          {enGrand === "resume"
            ? <p className="m-0 whitespace-pre-line text-[15px] leading-[22px] text-encre">{agent.resume || agent.remarques || "Pas encore de résumé pour cet agent."}</p>
            : <FilEchanges fil={data?.fil || []} chargement={isLoading} nu />}
        </FenetreCarte>
      )}
    </div>
  );
}

function Aujourdhui() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["relances-aujourdhui"], queryFn: () => base44.request("GET", "/api/prospection/relances/aujourdhui"), staleTime: 30_000, refetchInterval: 120_000 });
  const [choisie, setChoisie] = useState(null);
  const [orphelins, setOrphelins] = useState(false);
  // Pendant l'appel et la note d'après, « À faire » se retire : la page devient celle du mode appel, à l'identique
  // (11 déc. 2026, Jules : « exactement le même layout que l'onglet Relances du mode appel »).
  const [enAppel, setEnAppel] = useState(false);
  const cartes = data?.cartes || [];
  const sansAnalyste = data?.sans_analyste || [];
  // Les faites en fin de liste, cochées.
  const rangees = [...cartes.filter((x) => !x.fait), ...cartes.filter((x) => x.fait)];
  const toutes = [...rangees, ...(orphelins ? sansAnalyste : [])];
  const carte = toutes.find((x) => x.cle === choisie) || rangees.find((x) => !x.fait) || toutes[0] || null;
  const rafraichir = () => { for (const k of [["relances-aujourdhui"], ["relances-calendrier"], ["mes-relances"]]) queryClient.invalidateQueries({ queryKey: k }); };
  // Après un appel ou un mail : la ligne se coche, la suivante à faire s'ouvre.
  const suivante = (avancer = true) => {
    rafraichir();
    if (!avancer) return;
    const i = rangees.findIndex((x) => x.cle === carte?.cle);
    const prochaine = [...rangees.slice(i + 1), ...rangees.slice(0, Math.max(i, 0))].find((x) => !x.fait && x.cle !== carte?.cle);
    if (prochaine) setChoisie(prochaine.cle);
  };
  if (isLoading) return <p className="py-10 text-center text-[14px] text-ardoise">Chargement des relances du jour…</p>;
  if (error || !data?.ok) return <p className="py-10 text-center text-[14px] text-ardoise">Les relances ne se chargent pas. Réessayez dans un instant.</p>;
  if (!cartes.length && !sansAnalyste.length) return <p className="border-y border-trait py-10 text-center text-[14px] text-ardoise">Rien à relancer aujourd'hui.</p>;
  return (
    <div className="flex flex-col gap-5">
    {/* Le récap du jour en une ligne retiré (11 déc. 2026, Jules : « enlève Aujourd'hui : 0 appel… Demain : 15 relances »). */}
    <section className="flex flex-col gap-6 xl:flex-row">
      {!enAppel && <div className="flex w-full flex-none flex-col xl:w-[250px]">
        <RelancesRestantesPage lignes={rangees} sansAnalyste={sansAnalyste} carte={carte} onChoisir={(x) => setChoisie(x.cle)} onFiche={voirFiche} orphelins={orphelins} setOrphelins={setOrphelins}
          faites={cartes.filter((x) => x.fait).length} total={cartes.length} onRetiree={rafraichir} />
      </div>}
      {carte && (
        <div className="flex min-w-0 flex-1 flex-col gap-8">
          {carte.agent_id && !carte.fait && !enAppel && <PromessesOuvertes agentId={carte.agent_id} />}
          {carte.appel && !carte.fait && <AppelIntegre key={carte.cle} carte={carte} onFini={(x) => { setEnAppel(false); suivante(x); }} onEcran={(e) => setEnAppel(e !== "fiche")} />}
          {carte.appel && carte.fait && <p className="m-0 rounded-[28px] border border-bord-doux bg-surface p-5 text-[14px] text-craie">Appel fait aujourd'hui avec {carte.nom || carte.agence}.</p>}
          {carte.appel
            ? (carte.mail && <MailAEnvoyer key={carte.mail.id} brouillon={{ id: carte.mail.id, a: carte.mail.a || "", objet: carte.mail.objet || "", corps: carte.mail.corps || "" }} agentId={carte.agent_id} onFini={() => suivante(false)} />)
            : carte.agent_id
              ? <RelanceParMail key={carte.cle} carte={carte} rang={rangees.indexOf(carte) >= 0 ? { n: rangees.indexOf(carte) + 1, total: rangees.length } : null} onFini={() => suivante(true)} onPasser={() => suivante(true)} />
              : <p className="m-0 text-[13.5px] text-ardoise">Pas de fiche d'agent pour cette relance : l'historique n'est pas disponible.</p>}
        </div>
      )}
    </section>
    </div>
  );
}

export default function Relances() {
  // Relances (le travail du jour) ou Tableau de bord (le calendrier, d'avant à après), choisis par les titres de
  // l'entrée « Agents » (11 déc. 2026, Jules) ; ?vue=tableau pour le second.
  const location = useLocation();
  const navigate = useNavigate();
  const vue = new URLSearchParams(location.search).get("vue") === "tableau" ? "tableau" : "relances";
  return (
    <div className="w-full px-5 pb-16 pt-5 md:px-8">
      <div className="flex flex-wrap items-center gap-3 pb-10 pt-2">
        <TitresAgents ici={vue} />
      </div>
      {vue === "tableau" && <VueEnsemble ouvrirAujourdhui={() => navigate("/Relances")} />}
      {vue === "relances" && <Aujourdhui />}
      {/* La fiche (agent, client, bien), au centre, comme dans le CRM. */}
      <FicheDossierHote cote="centre" />
    </div>
  );
}
