import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Search } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useCurrentUser } from "@/components/hooks/useCurrentUser";
import { toast } from "@/components/ui/avis";
import { kEuros as montant } from "@/lib/clients-commerces";

/*
 * La Mémoire en cercle (17 déc. 2026, Jules : « au lieu d'un tableau, un point central avec Klocka ; autour, un premier
 * cercle avec les personnes, Maxime, Jules, Nora, Coralie, Paul ; ensuite toutes les fiches associées à chaque personne ;
 * un rond, comme la ruche, mais version améliorée »).
 *   - Klocka au centre, les cinq sur le premier cercle, puis l'éventail des fiches de chacun dans son secteur.
 *   - Un secteur est d'autant plus large que la personne a envoyé de fiches : les éventails finissent tous à la même
 *     distance, le tout reste un rond, quel que soit le nombre de fiches.
 *   - Une fiche = un point : la plus récente au plus près de la personne ; sa taille suit le prix (en racine) ; miel
 *     plein cette semaine, miel pâle ce mois-ci, gris avant, vert en dossier (le vocabulaire de la Ruche).
 *   - Un clic sur une personne : son secteur reste vif, le panneau dit ses villes, ses agents, ses fiches. Un clic sur un
 *     point : la fiche dans le panneau, avec Fiche, Dossier et Supprimer.
 * Les fiches viennent de /api/memoire/cercle (server/memoire/cercle.js), qui les range par personne comme le record.
 */

export const ORIGINES = { suppression: "dossier supprimé", abandon: "dossier abandonné", dossier: "dossier en cours", veille: "veille des boîtes", scraper: "lecture des boîtes", transfert: "transfert à sourcing@", equimmox: "annonce Equimmox", appel: "appel", crm: "ligne du CRM", whatsapp: "WhatsApp", drive: "Drive" };

const R_PERSONNES = 205;
const R_FICHES = 330; // le premier rang de fiches
const PAS = 15; // la place d'un point, en pixels
const ECART = 0.07; // entre deux secteurs, en radians
const ambre = (a) => `rgb(var(--k-lu-ia-rgb) / ${a})`;
const vert = (a) => `rgb(var(--k-vert-rgb) / ${a})`;
const lavande = (a) => `rgb(var(--k-pervenche-rgb) / ${a})`;
const encre = (a) => `rgb(var(--k-encre-rgb) / ${a})`;
const polaire = (r, a) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
const euros = (n) => (n == null ? "" : `${Math.round(n).toLocaleString("fr-FR")} €`);
const dateCourte = (j) => (j ? new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" }) : "");
const pluriel = (n, mot, motP = `${mot}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? motP : mot}`;

// Les familles de points, dans la légende (un clic montre ou cache, comme la carte des transactions).
const FAMILLES = [
  ["semaine", "Cette semaine", ambre(1)],
  ["mois", "Ce mois-ci", ambre(0.5)],
  ["avant", "Avant", encre(0.32)],
  ["dossier", "En dossier", vert(0.9)],
];
function familleDe(f, maintenant) {
  if (f.statut === "dossier") return "dossier";
  const jours = f.recu ? (maintenant - Date.parse(`${f.recu}T12:00:00Z`)) / 86400000 : Infinity;
  return jours <= 7 ? "semaine" : jours <= 31 ? "mois" : "avant";
}
const COULEUR = Object.fromEntries(FAMILLES.map(([k, , c]) => [k, c]));

/** Les secteurs, la place de chaque fiche et le rayon du tout. */
function disposer(personnes, fiches) {
  const total = fiches.length;
  const plancher = Math.max(1, total * 0.09); // une personne sans fiche garde un secteur, et sa place sur le cercle
  const poids = personnes.map((p) => Math.max(p.n, plancher));
  const somme = poids.reduce((a, b) => a + b, 0) || 1;
  const libre = 2 * Math.PI - ECART * personnes.length;
  let a = -Math.PI / 2 - (libre * poids[0]) / somme / 2; // la première personne en haut
  const secteurs = new Map();
  personnes.forEach((p, i) => {
    const large = (libre * poids[i]) / somme;
    secteurs.set(p.email, { debut: a, fin: a + large, milieu: a + large / 2, large, rFin: R_FICHES });
    a += large + ECART;
  });
  const places = new Map();
  const curseurs = new Map();
  let rMax = R_FICHES;
  for (const f of fiches) {
    const s = secteurs.get(f.qui);
    if (!s) continue;
    const c = curseurs.get(f.qui) || { rang: 0, j: 0 };
    let r = R_FICHES + c.rang * PAS;
    let cases = Math.max(1, Math.floor((s.large * r) / PAS));
    if (c.j >= cases) { c.rang += 1; c.j = 0; r = R_FICHES + c.rang * PAS; cases = Math.max(1, Math.floor((s.large * r) / PAS)); }
    places.set(f.id, { ...polaire(r, s.debut + ((c.j + 0.5) * s.large) / cases), rang: c.rang });
    c.j += 1;
    curseurs.set(f.qui, c);
    s.rFin = Math.max(s.rFin, r);
    rMax = Math.max(rMax, r);
  }
  return { secteurs, places, rMax };
}

/** Un secteur d'anneau, en chemin SVG. */
function secteur(r1, r2, a1, a2) {
  const p = (r, a) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  const grand = a2 - a1 > Math.PI ? 1 : 0;
  return `M ${p(r1, a1)} L ${p(r2, a1)} A ${r2} ${r2} 0 ${grand} 1 ${p(r2, a2)} L ${p(r1, a2)} A ${r1} ${r1} 0 ${grand} 0 ${p(r1, a1)} Z`;
}

function Avatar({ p, taille = 44 }) {
  const autres = p.email === "autres";
  return (
    <span className={`grid flex-none place-items-center overflow-hidden rounded-full font-medium ${autres ? "bg-relief text-ardoise ring-1 ring-encre/[0.16]" : "bg-pervenche/15 text-pervenche ring-1 ring-pervenche/40"}`}
      style={{ width: taille, height: taille, fontSize: Math.round(taille * 0.38) }}>
      {p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" draggable={false} /> : autres ? "…" : (p.prenom || "?")[0]}
    </span>
  );
}

function Barre({ part, couleur = lavande(0.8) }) {
  return <span className="block h-1.5 w-full overflow-hidden rounded-full bg-relief"><span className="block h-full rounded-full" style={{ width: `${Math.max(3, Math.round(part * 100))}%`, background: couleur }} /></span>;
}

const TITRE_PANNEAU = "m-0 text-[13px] font-medium uppercase tracking-[0.06em] text-brume";
const BOUTON = "inline-flex h-9 items-center gap-2 rounded-[12px] bg-relief px-3.5 text-[14px] text-encre transition-colors hover:bg-encre/[0.07]";
const LIGNE = "-mx-2 flex flex-col gap-1.5 rounded-[12px] px-2 py-1.5 text-left transition-colors hover:bg-encre/[0.05]";

/** Les n premiers d'un décompte, du plus au moins fréquent. */
function premiers(fiches, cle, n = 6) {
  const m = new Map();
  for (const f of fiches) { const v = cle(f); if (v) m.set(v, (m.get(v) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

function LigneFiche({ f, onFiche }) {
  return (
    <button type="button" onClick={() => onFiche(f.id)} className="-mx-2 flex items-baseline gap-3 rounded-[12px] px-2 py-1.5 text-left transition-colors hover:bg-encre/[0.05]">
      <span className="min-w-0 flex-1 truncate text-[14px] text-encre">{f.rue || f.ville || "Adresse inconnue"}{f.rue && f.ville && <span className="text-ardoise"> · {f.ville}</span>}</span>
      <span className="flex-none text-[13px] tabular-nums text-craie">{montant(f.prix) || ""}</span>
      <span className="w-[68px] flex-none text-right text-[12.5px] tabular-nums text-brume">{dateCourte(f.recu)}</span>
    </button>
  );
}

function Accueil({ personnes, fiches, maintenant, onPersonne, boites }) {
  const max = Math.max(1, ...personnes.map((p) => p.n));
  const ceMois = fiches.filter((f) => ["semaine", "mois"].includes(familleDe(f, maintenant))).length;
  return (
    <div className="flex flex-col gap-7">
      <div className="grid grid-cols-3 gap-2">
        {[[fiches.length.toLocaleString("fr-FR"), "fiches"], [ceMois.toLocaleString("fr-FR"), "ce mois-ci"], [new Set(fiches.map((f) => f.agent).filter(Boolean)).size.toLocaleString("fr-FR"), "agents"]].map(([v, l]) => (
          <span key={l} className="flex flex-col rounded-[14px] bg-relief px-3 py-2.5"><span className="text-[19px] tabular-nums text-encre">{v}</span><span className="text-[12px] text-brume">{l}</span></span>
        ))}
      </div>
      <section className="flex flex-col gap-1">
        <h3 className={TITRE_PANNEAU}>Par personne</h3>
        {personnes.map((p) => (
          <button key={p.email} type="button" onClick={() => onPersonne(p.email)} className={LIGNE}>
            <span className="flex items-center gap-2.5"><Avatar p={p} taille={26} /><span className="flex-1 text-[14px] text-encre">{p.prenom}</span><span className="text-[13px] tabular-nums text-ardoise">{pluriel(p.n, "fiche")}</span></span>
            <Barre part={p.n / max} couleur={p.email === "autres" ? encre(0.25) : lavande(0.8)} />
          </button>
        ))}
      </section>
      {boites}
    </div>
  );
}

function PanneauPersonne({ p, fiches, maintenant, onFiche }) {
  const [combien, setCombien] = useState(40);
  const siennes = fiches.filter((f) => f.qui === p.email);
  const villes = premiers(siennes, (f) => f.ville);
  const agents = premiers(siennes, (f) => f.agent, 5);
  const maxV = Math.max(1, ...villes.map(([, n]) => n));
  const ceMois = siennes.filter((f) => ["semaine", "mois"].includes(familleDe(f, maintenant))).length;
  return (
    <div className="flex flex-col gap-6">
      <span className="flex items-center gap-3"><Avatar p={p} taille={38} /><span className="flex flex-col"><span className="text-[19px] text-encre">{p.prenom}</span><span className="text-[13px] text-brume">{pluriel(siennes.length, "fiche envoyée", "fiches envoyées")}</span></span></span>
      <div className="grid grid-cols-3 gap-2">
        {[[ceMois, "ce mois-ci"], [siennes.filter((f) => f.statut === "dossier").length, "en dossier"], [new Set(siennes.map((f) => f.agent).filter(Boolean)).size, "agents"]].map(([v, l]) => (
          <span key={l} className="flex flex-col rounded-[14px] bg-relief px-3 py-2.5"><span className="text-[17px] tabular-nums text-encre">{v}</span><span className="text-[12px] text-brume">{l}</span></span>
        ))}
      </div>
      {villes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={TITRE_PANNEAU}>Ses villes</h3>
          {villes.map(([v, n]) => (
            <span key={v} className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-2 text-[14px]"><span className="truncate text-encre">{v}</span><span className="flex-none tabular-nums text-ardoise">{n}</span></span>
              <Barre part={n / maxV} couleur={ambre(0.8)} />
            </span>
          ))}
        </section>
      )}
      {agents.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className={TITRE_PANNEAU}>Ses agents</h3>
          {agents.map(([a, n]) => <span key={a} className="flex items-baseline justify-between gap-2 py-1 text-[14px]"><span className="truncate text-encre">{a}</span><span className="flex-none tabular-nums text-ardoise">{pluriel(n, "fiche")}</span></span>)}
        </section>
      )}
      <section className="flex flex-col">
        <h3 className={`${TITRE_PANNEAU} mb-1`}>Ses fiches</h3>
        {!siennes.length && <p className="m-0 text-[14px] text-ardoise">Aucune fiche pour l'instant.</p>}
        {siennes.slice(0, combien).map((f) => <LigneFiche key={f.id} f={f} onFiche={onFiche} />)}
        {siennes.length > combien && <button type="button" onClick={() => setCombien((n) => n + 100)} className="mt-2 self-start text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Voir {Math.min(100, siennes.length - combien)} de plus</button>}
      </section>
    </div>
  );
}

function PanneauFiche({ f, personne, maintenant, exemple, onPersonne, onSupprimee }) {
  const queryClient = useQueryClient();
  const moi = String(useCurrentUser().data?.email || "").toLowerCase();
  // Prendre une fiche d'« Autres » pour soi, ou la rendre (19 déc. 2026, Jules : « on doit pouvoir claim des fiches »).
  const prendre = useMutation({
    mutationFn: (rendre) => base44.request("POST", `/api/memoire/${encodeURIComponent(f.id)}/prendre`, { body: { rendre } }),
    onSuccess: (_r, rendre) => { queryClient.invalidateQueries({ queryKey: ["memoire"] }); queryClient.invalidateQueries({ queryKey: ["memoire-cercle"] }); toast.success(rendre ? "Fiche remise dans Autres" : "Fiche ajoutée à tes fiches"); },
    onError: (e) => toast.error(e?.message || "Impossible"),
  });
  const peutPrendre = !exemple && f.qui === "autres" && !f.pris_par;
  const peutRendre = !exemple && !!moi && f.pris_par === moi;
  const [confirmer, setConfirmer] = useState(false);
  const supprimer = useMutation({
    mutationFn: () => base44.request("DELETE", `/api/memoire/${encodeURIComponent(f.id)}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["memoire"] }); queryClient.invalidateQueries({ queryKey: ["memoire-cercle"] }); toast.success("Fiche supprimée de la Mémoire"); onSupprimee(); },
    onError: (e) => toast.error(e?.message || "Suppression refusée"),
  });
  const famille = FAMILLES.find(([k]) => k === familleDe(f, maintenant));
  const faits = [
    ["Reçue", dateCourte(f.recu)],
    ["Loyer / an", euros(f.loyer)],
    ["Prix", montant(f.prix) || ""],
    ["Surface", f.m2 ? `${f.m2} m²` : ""],
    ["Locataire", f.locataire],
    ["Agent", f.agent],
    ["Agence", f.agence],
    ["Origine", f.statut === "dossier" ? "dossier en cours" : ORIGINES[f.origine] || f.origine],
  ].filter(([, v]) => v);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-2"><span className="h-3 w-3 flex-none rounded-full" style={{ background: famille?.[2] }} /><span className="text-[12.5px] text-brume">{famille?.[1]}</span></span>
        <span className="text-[19px] leading-6 text-encre">{f.rue || "Adresse inconnue"}</span>
        <span className="text-[14px] text-ardoise">{[f.cp, f.ville].filter(Boolean).join(" ")}</span>
      </div>
      <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 text-[14px]">
        {faits.map(([k, v]) => <React.Fragment key={k}><dt className="text-ardoise">{k}</dt><dd className="m-0 min-w-0 text-encre">{v}</dd></React.Fragment>)}
        {personne && <><dt className="text-ardoise">Envoyée par</dt><dd className="m-0"><button type="button" onClick={() => onPersonne(personne.email)} className="inline-flex items-center gap-2 text-encre hover:underline" style={{ background: "transparent" }}><Avatar p={personne} taille={20} />{personne.prenom}</button></dd></>}
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {f.url && <a href={f.url} target="_blank" rel="noreferrer" className={BOUTON}>Fiche</a>}
        {f.deal_id && f.statut === "dossier" && <Link to={`/Dossiers?dossier=${encodeURIComponent(f.deal_id)}`} className={BOUTON}>Dossier</Link>}
        {peutPrendre && <button type="button" disabled={prendre.isPending} onClick={() => prendre.mutate(false)} className={`${BOUTON} disabled:opacity-50`}>C'est la mienne</button>}
        {peutRendre && <button type="button" disabled={prendre.isPending} onClick={() => prendre.mutate(true)} className={`${BOUTON} disabled:opacity-50`}>Rendre</button>}
        <span className="flex-1" />
        {exemple ? null : confirmer ? (
          <span className="inline-flex items-center gap-3">
            <button type="button" disabled={supprimer.isPending} onClick={() => supprimer.mutate()} className="p-0 text-[13.5px] text-alerte hover:underline disabled:opacity-50" style={{ background: "transparent" }}>Supprimer ?</button>
            <button type="button" onClick={() => setConfirmer(false)} className="p-0 text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Non</button>
          </span>
        ) : <button type="button" onClick={() => setConfirmer(true)} className="p-0 text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Supprimer</button>}
      </div>
    </div>
  );
}

// ———————————————————————————————————————— l'exemple inventé (local seulement) : le rond avec beaucoup de fiches
const VILLES = ["Lyon", "Nice", "Marseille", "Montpellier", "Toulouse", "Bordeaux", "Nantes", "Lille", "Grenoble", "Antibes", "Sète", "Dijon"];
const RUES = ["rue de la République", "avenue Jean Médecin", "cours Gambetta", "rue Nationale", "boulevard Victor Hugo", "place du Marché", "rue Paradis", "quai de la Fosse"];
const AGENTS = [["Léa Martin", "Agence du Port"], ["Hugo Ravel", "Cushman"], ["Sophie Arnaud", "Arthur Loyd"], ["Marc Petit", "BNP Real Estate"], ["Julie Roux", "Agence Centrale"], ["Karim Benali", "Michel Simond"]];
function exempleCercle() {
  let graine = 7;
  const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
  const cinq = [["maxime.p@klocka.immo", "Maxime", 520], ["jules.b@klocka.immo", "Jules", 310], ["nora.l@klocka.immo", "Nora", 260], ["coralie.g@klocka.immo", "Coralie", 190], ["paul.dz@klocka.immo", "Paul", 60], ["autres", "Autres", 45]];
  const fiches = [];
  for (const [email, , n] of cinq) {
    for (let i = 0; i < n; i += 1) {
      const [agent, agence] = AGENTS[Math.floor(hasard() * AGENTS.length)];
      const jours = Math.floor(hasard() ** 1.6 * 400);
      fiches.push({ id: `x${fiches.length}`, qui: email, rue: `${1 + Math.floor(hasard() * 120)} ${RUES[Math.floor(hasard() * RUES.length)]}`, ville: VILLES[Math.floor(hasard() * VILLES.length)], cp: null,
        loyer: Math.round(8000 + hasard() * 90000), prix: hasard() < 0.15 ? null : Math.round(80000 + hasard() ** 2 * 2500000), m2: Math.round(30 + hasard() * 300), locataire: null, agent, agence,
        origine: "transfert", statut: hasard() < 0.06 ? "dossier" : "memoire", recu: new Date(Date.now() - jours * 86400000).toISOString().slice(0, 10), url: null, deal_id: null });
    }
  }
  fiches.sort((a, b) => b.recu.localeCompare(a.recu));
  return { personnes: cinq.map(([email, prenom, n]) => ({ email, prenom, photo: null, n })), fiches };
}

// ———————————————————————————————————————— le cercle
export default function CercleMemoire({ entete, boites }) {
  const lu = useQuery({ queryKey: ["memoire-cercle"], queryFn: () => base44.request("GET", "/api/memoire/cercle"), refetchInterval: 60_000 });
  const [exemple, setExemple] = useState(false);
  const donneesExemple = useMemo(() => (exemple ? exempleCercle() : null), [exemple]);
  const data = exemple ? donneesExemple : lu.data;
  const isLoading = !exemple && lu.isLoading;
  const personnes = data?.personnes || [];
  const fiches = data?.fiches || [];
  const maintenant = Date.now();
  const [sel, setSel] = useState(null); // { personne: email } ou { fiche: id }
  const [retour, setRetour] = useState(null); // la personne d'où l'on a ouvert une fiche
  const [survol, setSurvol] = useState(null); // { id } d'un point, ou { personne }
  const [recherche, setRecherche] = useState("");
  const [cachees, setCachees] = useState(() => new Set());
  const [vue, setVue] = useState({ x: 0, y: 0, k: 0.7 });
  const cadre = useRef(null);
  const glisse = useRef(null);
  const doigts = useRef(new Map());
  const pince = useRef(null);

  const parId = useMemo(() => new Map(fiches.map((f) => [f.id, f])), [fiches]);
  const parEmail = useMemo(() => new Map(personnes.map((p) => [p.email, p])), [personnes]);
  const plan = useMemo(() => disposer(personnes, fiches), [personnes, fiches]);
  const prixHaut = useMemo(() => { const l = fiches.map((f) => f.prix).filter((x) => x > 0).sort((a, b) => a - b); return l[Math.floor(l.length * 0.95)] || 1; }, [fiches]);
  const q = recherche.trim().toLowerCase();
  const trouvees = useMemo(() => (q ? new Set(fiches.filter((f) => [f.rue, f.ville, f.cp, f.agent, f.agence, f.locataire].some((x) => String(x || "").toLowerCase().includes(q))).map((f) => f.id)) : null), [q, fiches]);

  const fiche = sel?.fiche ? parId.get(sel.fiche) : null;
  const personne = sel?.personne ? parEmail.get(sel.personne) : null;
  const focus = sel?.personne || fiche?.qui || null; // le secteur qui reste vif
  const enSurvol = survol?.personne || null;

  // Le cadrage : tout le rond dans la fenêtre.
  const cadrage = () => {
    const el = cadre.current;
    if (!el) return { x: 0, y: 0, k: 0.7 };
    const demi = Math.min(el.clientWidth, el.clientHeight) / 2 - 24;
    return { x: 0, y: 0, k: Math.max(0.15, Math.min(1.1, demi / (plan.rMax + 24))) };
  };
  useEffect(() => { if (data) setVue(cadrage()); }, [!!data, plan.rMax]);

  // Échap : on revient à l'accueil du panneau.
  useEffect(() => {
    const f = (e) => { if (e.key === "Escape" && document.activeElement?.tagName !== "INPUT") { setSel(null); setRetour(null); } };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  // La molette : pincement ou molette seule = zoom autour du pointeur ; deux doigts = déplacement (comme la Ruche).
  useEffect(() => {
    const el = cadre.current;
    if (!el) return undefined;
    const f = (e) => {
      e.preventDefault();
      const zoom = e.ctrlKey || e.deltaMode === 1 || (Math.abs(e.deltaX) < 1 && Math.abs(e.deltaY) >= 50);
      if (!zoom) { setVue((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })); return; }
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
      setVue((v) => {
        const k = Math.min(4, Math.max(0.12, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, []);
  // Klocka et les prénoms restent lisibles quand le rond est loin : ils grossissent à l'inverse du zoom, jusqu'à 1,6 fois.
  const loupe = Math.min(1.6, Math.max(1, 0.8 / vue.k));
  const zoomer = (f) => setVue((v) => { const k = Math.min(4, Math.max(0.12, v.k * f)); return { k, x: (v.x * k) / v.k, y: (v.y * k) / v.k }; });

  const choisirPersonne = (email) => { setSel({ personne: email }); setRetour(null); };
  const choisirFiche = (id, depuis = null) => { setSel({ fiche: id }); setRetour(depuis); };

  // Les points : dessinés une fois par changement de données, de sélection ou de recherche ; le survol n'y touche pas.
  const points = useMemo(() => fiches.map((f, i) => {
    const pl = plan.places.get(f.id);
    if (!pl) return null;
    const fam = familleDe(f, maintenant);
    const r = f.prix > 0 ? 2.6 + 3.8 * Math.sqrt(Math.min(1, f.prix / prixHaut)) : 2.6;
    const eteint = cachees.has(fam) || (trouvees && !trouvees.has(f.id)) || (focus && f.qui !== focus);
    return (
      <circle key={f.id} data-id={f.id} cx={pl.x} cy={pl.y} r={r} fill={COULEUR[fam]}
        className="memoire-point" style={{ opacity: eteint ? 0.1 : 1, animationDelay: `${Math.min(1.2, pl.rang * 0.035 + (i % 7) * 0.01)}s`, cursor: "pointer" }}
        stroke={sel?.fiche === f.id ? "rgb(var(--k-encre-rgb))" : trouvees?.has(f.id) ? encre(0.7) : "none"} strokeWidth={sel?.fiche === f.id ? 2 : 1} />
    );
  }), [fiches, plan, prixHaut, cachees, trouvees, focus, sel?.fiche]);

  const pointSurvole = survol?.id ? parId.get(survol.id) : null;
  const placeSurvol = pointSurvole ? plan.places.get(pointSurvole.id) : null;
  const decompte = FAMILLES.map(([k]) => fiches.filter((f) => familleDe(f, maintenant) === k).length);

  return (
    <div className="flex min-h-0 flex-1 max-md:flex-col">
      <style>{`
        @keyframes memoire-apparait { from { opacity: 0; } }
        .memoire-point { animation: memoire-apparait .6s ease both; transition: opacity .35s ease; }
        .memoire-secteur { transition: fill .3s ease, opacity .3s ease; }
        @media (prefers-reduced-motion: reduce) { .memoire-point { animation: none; } }
      `}</style>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-none flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-3 pt-4">
          <div className="flex items-center gap-3">{entete}{exemple && <span className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-[12.5px] text-alerte">Exemple inventé</span>}</div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-[30px] w-[260px] items-center gap-2 rounded-full bg-relief px-3 text-[13.5px] max-md:w-full">
              <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
              <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Ville, adresse, agent, agence" className="min-w-0 flex-1 bg-transparent text-encre outline-none placeholder:text-brume" />
              {trouvees && <span className="flex-none tabular-nums text-ardoise">{trouvees.size}</span>}
            </label>
            {import.meta.env.DEV && <button type="button" onClick={() => { setExemple((x) => !x); setSel(null); setRetour(null); }} className="k-pastille-ronde k-pastille-ronde--texte">{exemple ? "Revenir au vrai" : "Voir un exemple"}</button>}
            <button type="button" onClick={() => zoomer(1 / 1.25)} className="k-pastille-ronde !px-3 text-[17px]" aria-label="Dézoomer">−</button>
            <button type="button" onClick={() => zoomer(1.25)} className="k-pastille-ronde !px-3 text-[17px]" aria-label="Zoomer">+</button>
            <button type="button" onClick={() => { setVue(cadrage()); setSel(null); setRetour(null); }} className="k-pastille-ronde">Recentrer</button>
          </div>
        </div>

        <div ref={cadre} className="relative min-h-0 flex-1 cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing max-md:h-[64svh] max-md:min-h-[420px] max-md:flex-none"
          onPointerDown={(e) => {
            doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (doigts.current.size === 2) { const [a, b] = [...doigts.current.values()]; pince.current = { d: Math.hypot(a.x - b.x, a.y - b.y), v: vue }; glisse.current = null; return; }
            if (e.button !== 0 || e.target.closest("button")) return;
            glisse.current = { x: e.clientX, y: e.clientY, v: vue, bouge: false, id: e.target.dataset?.id || null };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (doigts.current.has(e.pointerId)) doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            const pc = pince.current;
            if (pc && doigts.current.size === 2) {
              const [a, b] = [...doigts.current.values()];
              const k = Math.min(4, Math.max(0.12, pc.v.k * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pc.d))));
              setVue({ k, x: (pc.v.x * k) / pc.v.k, y: (pc.v.y * k) / pc.v.k });
              return;
            }
            const g = glisse.current;
            if (!g) { const id = e.target.dataset?.id || null; if ((survol?.id || null) !== id) setSurvol(id ? { id } : null); return; }
            if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 4) { g.bouge = true; if (survol) setSurvol(null); }
            setVue({ ...g.v, x: g.v.x + e.clientX - g.x, y: g.v.y + e.clientY - g.y });
          }}
          onPointerLeave={() => setSurvol(null)}
          onPointerUp={(e) => {
            doigts.current.delete(e.pointerId);
            if (pince.current) { if (doigts.current.size < 2) pince.current = null; glisse.current = null; return; }
            const g = glisse.current; glisse.current = null;
            if (!g || g.bouge) return;
            if (g.id) choisirFiche(g.id); else { setSel(null); setRetour(null); }
          }}
          onPointerCancel={(e) => { doigts.current.delete(e.pointerId); pince.current = null; glisse.current = null; }}>
          <div className="absolute left-1/2 top-1/2" style={{ transform: `translate(${vue.x}px, ${vue.y}px) scale(${vue.k})`, transformOrigin: "0 0" }}>
            <svg className="absolute overflow-visible" style={{ left: 0, top: 0 }} width="1" height="1">
              {/* Les secteurs : le fond de l'éventail de chacun, plus vif au survol et à la sélection. */}
              {personnes.map((p) => {
                const s = plan.secteurs.get(p.email);
                const vif = focus === p.email || enSurvol === p.email;
                return (
                  <g key={p.email}>
                    <path d={secteur(R_FICHES - 16, s.rFin + 14, s.debut - 0.012, s.fin + 0.012)} className="memoire-secteur pointer-events-none"
                      fill={vif ? lavande(0.09) : encre(0.025)} style={{ opacity: focus && focus !== p.email ? 0.4 : 1 }} />
                    <path d={secteur(R_FICHES - 17, R_FICHES - 15, s.debut, s.fin)} className="memoire-secteur pointer-events-none" fill={vif ? lavande(0.7) : encre(0.12)} />
                    {/* Le fil de Klocka à la personne, et de la personne à son éventail. */}
                    {(() => { const a = polaire(64, s.milieu), b = polaire(R_PERSONNES - 30, s.milieu), c = polaire(R_PERSONNES + 46, s.milieu), d = polaire(R_FICHES - 18, s.milieu); return (
                      <g className="pointer-events-none" stroke={vif ? lavande(0.6) : encre(0.14)} strokeWidth="1">
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeDasharray="2 5" />
                        <line x1={c.x} y1={c.y} x2={d.x} y2={d.y} />
                      </g>); })()}
                  </g>
                );
              })}
              <g>{points}</g>
            </svg>

            {/* Klocka au centre. */}
            <div className="pointer-events-none absolute grid h-[120px] w-[120px] place-items-center rounded-full bg-surface-pleine ring-1 ring-encre/[0.16]" style={{ transform: `translate(-50%, -50%) scale(${loupe})` }}>
              <span className="flex flex-col items-center gap-0.5">
                <span className="font-titre text-[23px] tracking-[-0.01em] text-encre">Klocka</span>
                <span className="text-[12px] tabular-nums text-ardoise">{pluriel(fiches.length, "fiche")}</span>
              </span>
            </div>

            {/* Le premier cercle : les personnes. */}
            {personnes.map((p) => {
              const s = plan.secteurs.get(p.email);
              const pl = polaire(R_PERSONNES, s.milieu);
              const vif = !focus || focus === p.email;
              return (
                <button key={p.email} type="button" onClick={() => choisirPersonne(p.email)}
                  onPointerEnter={() => setSurvol({ personne: p.email })} onPointerLeave={() => setSurvol(null)}
                  className="absolute flex flex-col items-center gap-1.5 rounded-[18px] px-2 pb-1.5 pt-0 transition-opacity"
                  style={{ left: pl.x, top: pl.y, opacity: vif ? 1 : 0.35, background: "transparent", transform: `translate(-50%, -22px) scale(${loupe})`, transformOrigin: "50% 22px" }}>
                  <span className="rounded-full transition-shadow" style={{ boxShadow: focus === p.email || enSurvol === p.email ? `0 0 0 4px ${lavande(0.18)}, 0 0 22px 2px ${lavande(0.4)}` : "none" }}><Avatar p={p} /></span>
                  <span className="flex flex-col items-center leading-tight">
                    <span className="whitespace-nowrap text-[14.5px] text-encre">{p.prenom}</span>
                    <span className="whitespace-nowrap text-[12px] tabular-nums text-ardoise">{p.n.toLocaleString("fr-FR")}</span>
                  </span>
                </button>
              );
            })}
            {!isLoading && !fiches.length && <span className="absolute w-[280px] -translate-x-1/2 pt-[80px] text-center text-[14px] text-ardoise">Aucune fiche encore : la Mémoire se remplit quand un dossier est supprimé ou abandonné, et dès qu'une boîte est autorisée.</span>}
          </div>

          {/* L'étiquette du point survolé, hors du zoom pour rester lisible. */}
          {pointSurvole && placeSurvol && (
            <div className="pointer-events-none absolute z-10 max-w-[280px] -translate-x-1/2 rounded-[12px] bg-surface-pleine px-3 py-2 shadow-lg ring-1 ring-encre/[0.12]"
              style={{ left: `calc(50% + ${vue.x + placeSurvol.x * vue.k}px)`, top: `calc(50% + ${vue.y + placeSurvol.y * vue.k + 12}px)` }}>
              <span className="block truncate text-[13.5px] text-encre">{pointSurvole.rue || "Adresse inconnue"}</span>
              <span className="block truncate text-[12.5px] text-ardoise">{[pointSurvole.ville, montant(pointSurvole.prix), dateCourte(pointSurvole.recu)].filter(Boolean).join(" · ")}</span>
            </div>
          )}
          {isLoading && <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[14px] text-ardoise">Chargement…</span>}
        </div>

        {/* La légende : un clic cache ou montre une famille. */}
        <div className="flex flex-none flex-wrap items-center gap-2 pb-5 pt-2">
          {FAMILLES.map(([k, mot, c], i) => (
            <button key={k} type="button" aria-pressed={!cachees.has(k)} onClick={() => setCachees((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
              className={`k-pastille-ronde ${cachees.has(k) ? "!text-brume line-through decoration-brume/60" : ""}`}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c, opacity: cachees.has(k) ? 0.35 : 1 }} />{mot}<span className="tabular-nums text-ardoise">{decompte[i].toLocaleString("fr-FR")}</span>
            </button>
          ))}
          <span className="ml-1 text-[12.5px] text-brume">La taille d'un point suit le prix ; la plus récente au plus près de la personne.</span>
        </div>
      </div>

      <aside className="w-[420px] flex-none overflow-y-auto border-l border-divider pb-8 pl-6 pt-4 max-md:w-full max-md:overflow-visible max-md:border-l-0 max-md:border-t max-md:pl-0">
        {sel && (
          <button type="button" onClick={() => { if (retour) { setSel({ personne: retour }); setRetour(null); } else setSel(null); }} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
            <ArrowLeft className="h-3.5 w-3.5" />{retour ? parEmail.get(retour)?.prenom : "Toute la Mémoire"}
          </button>
        )}
        {fiche ? <PanneauFiche key={fiche.id} f={fiche} personne={parEmail.get(fiche.qui)} maintenant={maintenant} exemple={exemple} onPersonne={choisirPersonne} onSupprimee={() => { setSel(retour ? { personne: retour } : null); setRetour(null); }} />
          : personne ? <PanneauPersonne key={personne.email} p={personne} fiches={fiches} maintenant={maintenant} onFiche={(id) => choisirFiche(id, personne.email)} />
          : <Accueil personnes={personnes} fiches={fiches} maintenant={maintenant} onPersonne={choisirPersonne} boites={boites} />}
      </aside>
    </div>
  );
}
