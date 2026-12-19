import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Building2, ChevronRight, PanelRight } from "lucide-react";
import CerveauIso, { scene } from "@/components/dashboard/CerveauIso";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { kEuros as montant } from "@/lib/clients-commerces";

/*
 * Le Cerveau, la carte de l'entreprise (19 déc. 2026, Jules : « au centre Klocka, ensuite autour nous ; on clique sur une
 * personne : on ne voit que son graphique, tous les projets qu'il a rentrés et toutes ses fiches autour ; dans chaque
 * projet, les clients assignés ; qui collabore sur quel dossier. Une map entière de l'entreprise »).
 *   - Klocka : Klocka au centre, l'équipe sur le premier cercle, l'éventail des projets (carrés) puis des fiches (points)
 *     de chacun ; un arc entre deux personnes qui travaillent sur les mêmes projets, d'autant plus épais qu'ils sont nombreux.
 *   - Une personne : elle seule au centre, ses projets en tuiles tout autour (photo, titre, ville, les têtes de qui y
 *     travaille avec elle), puis ses fiches en points.
 *   - Un projet : le projet au centre, l'équipe en haut, les clients assignés en bas, la fiche d'origine et la transaction
 *     sur les côtés.
 * Le fil (Klocka › Maxime › Murs Lyon) et Échap remontent d'un niveau. Données : /api/dashboard-equipe/cerveau
 * (server/cerveau-carte.js), sans IA.
 */

const pervenche = (a) => `rgb(var(--k-pervenche-rgb) / ${a})`;
const miel = (a) => `rgb(var(--k-lu-ia-rgb) / ${a})`;
const encre = (a) => `rgb(var(--k-encre-rgb) / ${a})`;
const vert = (a) => `rgb(var(--k-vert-rgb) / ${a})`;
const polaire = (r, a) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
const pluriel = (n, mot, motP = `${mot}s`) => `${(n || 0).toLocaleString("fr-FR")} ${n > 1 ? motP : mot}`;
const dateCourte = (j) => (j ? new Date(String(j).length > 10 ? j : `${j}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" }) : "");
// Le nom d'un projet sans son adresse (« Sugar by Emma - 35 Bd Maréchal Juin » → « Sugar by Emma »).
const nomCourt = (t) => { const s = String(t || "").split(" - ")[0].trim(); return s.length >= 3 ? s : String(t || "").trim(); };
const court = (t, n = 26) => { const s = String(t || "").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

// ———————————————————————————————————————— les dispositions, une par niveau
/** Une personne : ses projets en anneaux (le plus récent en haut), puis ses fiches. */
function planPersonne(projets, fiches) {
  const places = new Map();
  let r = 250, i = 0, anneau = 0;
  while (i < projets.length) {
    const place = Math.max(6, Math.floor((2 * Math.PI * r) / 150));
    const k = Math.min(place, projets.length - i);
    for (let j = 0; j < k; j += 1) places.set(projets[i + j].id, polaire(r, -Math.PI / 2 + ((j + (anneau % 2) * 0.5) * 2 * Math.PI) / k));
    i += k; anneau += 1;
    if (i < projets.length) r += 150;
  }
  const rProjets = projets.length ? r : 120;
  const points = [];
  let rang = 0, j = 0;
  for (const f of fiches) {
    let rf = rProjets + 120 + rang * 15;
    let cases = Math.max(1, Math.floor((2 * Math.PI * rf) / 15));
    if (j >= cases) { rang += 1; j = 0; rf = rProjets + 120 + rang * 15; cases = Math.max(1, Math.floor((2 * Math.PI * rf) / 15)); }
    points.push({ id: f.id, ...polaire(rf, -Math.PI / 2 + ((j + 0.5) * 2 * Math.PI) / cases), rang });
    j += 1;
  }
  const rMax = points.length ? rProjets + 120 + rang * 15 : rProjets + 70;
  return { places, points, rMax };
}

/** Un projet : l'équipe en haut, les clients en bas. */
function planProjet(equipe, clients) {
  const R = Math.max(210, (clients.length * 120) / Math.PI);
  const eventail = (n, de, a) => Array.from({ length: n }, (_, i) => (n === 1 ? (de + a) / 2 : de + ((a - de) * i) / (n - 1)));
  const haut = eventail(equipe.length, -Math.PI + 0.55, -0.55).map((a) => polaire(Math.max(200, R * 0.85), a));
  const bas = eventail(clients.length, Math.PI - 0.35, 0.35).map((a) => polaire(R, a));
  return { haut, bas, cote: R + 40, rMax: R + 90 };
}

// ———————————————————————————————————————— les pièces
function Tete({ p, taille = 44, anneau = false }) {
  const autres = p?.email === "autres";
  return (
    <span className={`grid flex-none place-items-center overflow-hidden rounded-full font-medium ${autres ? "bg-relief text-ardoise ring-1 ring-encre/[0.16]" : "bg-pervenche/15 text-pervenche ring-1 ring-pervenche/40"}`}
      style={{ width: taille, height: taille, fontSize: Math.round(taille * 0.38), boxShadow: anneau ? `0 0 0 4px ${pervenche(0.16)}, 0 0 26px 2px ${pervenche(0.45)}` : "none" }}>
      {p?.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" draggable={false} /> : autres ? "…" : (p?.prenom || "?")[0]}
    </span>
  );
}

function Initiales({ nom, taille = 40 }) {
  const l = String(nom || "?").replace(/@.*/, "").split(/[\s.]+/).filter(Boolean);
  const ini = ((l[0]?.[0] || "") + (l[1]?.[0] || "")).toUpperCase() || "?";
  return <span className="grid flex-none place-items-center rounded-full bg-relief text-[13px] font-medium text-craie ring-1 ring-encre/[0.14]" style={{ width: taille, height: taille }}>{ini}</span>;
}

function Tuile({ projet, taille = 44 }) {
  return (
    <span className="grid flex-none place-items-center overflow-hidden rounded-[12px] bg-surface-pleine ring-1 ring-pervenche/30" style={{ width: taille, height: taille }}>
      {projet.photo ? <img src={projet.photo} alt="" className="h-full w-full object-cover" loading="lazy" referrerPolicy="no-referrer" draggable={false} /> : <Building2 className="h-1/2 w-1/2 text-pervenche" strokeWidth={1.8} />}
    </span>
  );
}

const TITRE = "m-0 text-[13px] font-medium uppercase tracking-[0.06em] text-brume";
const LIGNE = "-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-1.5 text-left transition-colors hover:bg-encre/[0.05]";
const BOUTON = "inline-flex h-9 items-center gap-2 rounded-[12px] bg-relief px-3.5 text-[14px] text-encre transition-colors hover:bg-encre/[0.07]";

function Chiffres({ l }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {l.map(([v, mot]) => <span key={mot} className="flex flex-col rounded-[14px] bg-relief px-3 py-2.5"><span className="text-[19px] tabular-nums text-encre">{(v || 0).toLocaleString("fr-FR")}</span><span className="text-[12px] text-brume">{mot}</span></span>)}
    </div>
  );
}

function LigneProjet({ x, onProjet, parEmail }) {
  return (
    <button type="button" onClick={() => onProjet(x.id)} className={LIGNE}>
      <Tuile projet={x} taille={34} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[14px] text-encre">{x.titre}</span>
        <span className="truncate text-[12.5px] text-ardoise">{[x.ville, montant(x.prix), x.clients.length ? pluriel(x.clients.length, "client") : null].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex flex-none -space-x-1.5">{x.equipe.filter((e) => e !== x.qui).slice(0, 3).map((e) => <Tete key={e} p={parEmail.get(e)} taille={20} />)}</span>
    </button>
  );
}

// ———————————————————————————————————————— les panneaux
function PanneauKlocka({ d, parEmail, onPersonne }) {
  const max = Math.max(1, ...d.personnes.map((p) => p.projets + p.fiches));
  const clients = new Set(d.projets.flatMap((x) => x.clients.map((c) => c.email))).size;
  return (
    <div className="flex flex-col gap-7">
      <Chiffres l={[[d.projets.length, "projets"], [d.fiches.length, "fiches"], [clients, "clients"]]} />
      <section className="flex flex-col gap-1">
        <h3 className={TITRE}>L'équipe</h3>
        {d.personnes.map((p) => (
          <button key={p.email} type="button" onClick={() => onPersonne(p.email)} className={`${LIGNE} flex-col !items-stretch gap-1.5`}>
            <span className="flex items-center gap-2.5"><Tete p={p} taille={26} /><span className="flex-1 text-[14px] text-encre">{p.prenom}</span><span className="text-[13px] tabular-nums text-ardoise">{pluriel(p.projets, "projet")} · {pluriel(p.fiches, "fiche")}</span></span>
            <span className="block h-1.5 w-full overflow-hidden rounded-full bg-relief"><span className="block h-full rounded-full" style={{ width: `${Math.max(3, Math.round(((p.projets + p.fiches) / max) * 100))}%`, background: p.email === "autres" ? encre(0.25) : pervenche(0.8) }} /></span>
          </button>
        ))}
      </section>
      <section className="flex flex-col gap-1">
        <h3 className={TITRE}>Qui travaille avec qui</h3>
        {!d.liens.length && <p className="m-0 text-[14px] text-ardoise">Aucun projet partagé pour l'instant : un projet compte quand deux personnes y travaillent (créé, assigné, suivi dans Twenty, responsable du dossier).</p>}
        {d.liens.slice(0, 8).map((l) => (
          <span key={`${l.a}|${l.b}`} className="flex items-center gap-2.5 py-1">
            <span className="flex -space-x-1.5"><Tete p={parEmail.get(l.a)} taille={22} /><Tete p={parEmail.get(l.b)} taille={22} /></span>
            <span className="flex-1 text-[14px] text-encre">{parEmail.get(l.a)?.prenom} et {parEmail.get(l.b)?.prenom}</span>
            <span className="text-[13px] tabular-nums text-ardoise">{pluriel(l.n, "projet")}</span>
          </span>
        ))}
      </section>
    </div>
  );
}

function PanneauPersonne({ p, d, parEmail, onProjet, onPersonne }) {
  const [combien, setCombien] = useState(30);
  const siens = d.projets.filter((x) => x.qui === p.email);
  const fiches = d.fiches.filter((f) => f.qui === p.email);
  const avec = d.liens.filter((l) => l.a === p.email || l.b === p.email).map((l) => ({ e: l.a === p.email ? l.b : l.a, n: l.n }));
  return (
    <div className="flex flex-col gap-6">
      <span className="flex items-center gap-3"><Tete p={p} taille={38} /><span className="flex flex-col"><span className="text-[19px] text-encre">{p.prenom}</span><span className="text-[13px] text-brume">{pluriel(siens.length, "projet rentré", "projets rentrés")}</span></span></span>
      <Chiffres l={[[siens.length, "projets"], [fiches.length, "fiches"], [p.clients, "clients"]]} />
      {avec.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className={TITRE}>Travaille avec</h3>
          {avec.map(({ e, n }) => (
            <button key={e} type="button" onClick={() => onPersonne(e)} className={LIGNE}>
              <Tete p={parEmail.get(e)} taille={24} /><span className="flex-1 text-[14px] text-encre">{parEmail.get(e)?.prenom || e}</span><span className="text-[13px] tabular-nums text-ardoise">{pluriel(n, "projet")}</span>
            </button>
          ))}
        </section>
      )}
      <section className="flex flex-col">
        <h3 className={`${TITRE} mb-1`}>Ses projets</h3>
        {!siens.length && <p className="m-0 text-[14px] text-ardoise">Aucun projet rentré pour l'instant.</p>}
        {siens.slice(0, combien).map((x) => <LigneProjet key={x.id} x={x} onProjet={onProjet} parEmail={parEmail} />)}
        {siens.length > combien && <button type="button" onClick={() => setCombien((n) => n + 50)} className="mt-2 self-start text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Voir {Math.min(50, siens.length - combien)} de plus</button>}
      </section>
    </div>
  );
}

function PanneauProjet({ x, parEmail, onPersonne }) {
  const faits = [
    ["Ville", x.ville], ["Prix", montant(x.prix)], ["Locataire", x.locataire], ["Rentré le", dateCourte(x.cree_le)],
    ["Transaction", x.transaction ? [x.transaction.etape || "sans étape", x.transaction.nom].filter(Boolean).join(" · ") : null],
    ["Dossier", x.dossier?.nom],
  ].filter(([, v]) => v);
  return (
    <div className="flex flex-col gap-6">
      <span className="flex items-center gap-3"><Tuile projet={x} taille={48} /><span className="flex min-w-0 flex-col"><span className="text-[19px] leading-6 text-encre">{x.titre}</span>{x.adresse && <span className="truncate text-[13px] text-ardoise">{x.adresse}</span>}</span></span>
      <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 text-[14px]">
        {faits.map(([k, v]) => <React.Fragment key={k}><dt className="text-ardoise">{k}</dt><dd className="m-0 min-w-0 text-encre">{v}</dd></React.Fragment>)}
        {x.qui === "autres" && x.auteur && <><dt className="text-ardoise">Rentré par</dt><dd className="m-0 truncate text-encre">{x.auteur}</dd></>}
      </dl>
      <section className="flex flex-col gap-1">
        <h3 className={TITRE}>Qui y travaille</h3>
        {!x.equipe.length && <p className="m-0 text-[14px] text-ardoise">Personne de l'équipe n'y est relié.</p>}
        {x.equipe.map((e) => (
          <button key={e} type="button" onClick={() => onPersonne(e)} className={LIGNE}>
            <Tete p={parEmail.get(e)} taille={24} /><span className="flex-1 text-[14px] text-encre">{parEmail.get(e)?.prenom || e}</span><span className="text-[12.5px] text-brume">{e === x.qui ? "l'a rentré" : ""}</span>
          </button>
        ))}
      </section>
      <section className="flex flex-col gap-1">
        <h3 className={TITRE}>Clients assignés · {x.clients.length}</h3>
        {!x.clients.length && <p className="m-0 text-[14px] text-ardoise">Présenté à personne pour l'instant.</p>}
        {x.clients.map((c) => (
          <button key={c.email} type="button" disabled={!c.cle} onClick={() => c.cle && ouvrirFiche(c.cle, { nom: c.nom, onglet: "resume" })} className={`${LIGNE} disabled:cursor-default disabled:hover:bg-transparent`}>
            <Initiales nom={c.nom} taille={26} />
            <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[14px] text-encre">{c.nom}</span><span className="truncate text-[12.5px] text-ardoise">{[dateCourte(c.le) + (c.estimee ? " (estimée)" : ""), c.par ? `par ${parEmail.get(c.par)?.prenom || c.par}` : null].filter(Boolean).join(" · ")}</span></span>
            {c.cle && <ChevronRight className="h-4 w-4 flex-none text-brume" />}
          </button>
        ))}
      </section>
      <div className="flex flex-wrap gap-2">
        <Link to={`${createPageUrl("ProjetDetail")}?id=${encodeURIComponent(x.id)}`} className={BOUTON}>Ouvrir le projet</Link>
        {x.dossier?.id && <Link to={`/Analyse?deal_id=${encodeURIComponent(x.dossier.id)}`} className={BOUTON}>Le dossier</Link>}
      </div>
    </div>
  );
}

function PanneauFiche({ f, parEmail, onPersonne }) {
  const faits = [["Reçue", dateCourte(f.recu)], ["Prix", montant(f.prix)], ["Loyer / an", f.loyer ? `${Math.round(f.loyer).toLocaleString("fr-FR")} €` : null], ["Agent", f.agent], ["Agence", f.agence]].filter(([, v]) => v);
  const p = parEmail.get(f.qui);
  return (
    <div className="flex flex-col gap-6">
      <span className="flex flex-col gap-1"><span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: miel(0.9) }} /><span className="text-[12.5px] text-brume">Fiche</span></span><span className="text-[19px] leading-6 text-encre">{f.rue || "Adresse inconnue"}</span><span className="text-[14px] text-ardoise">{[f.cp, f.ville].filter(Boolean).join(" ")}</span></span>
      <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 text-[14px]">
        {faits.map(([k, v]) => <React.Fragment key={k}><dt className="text-ardoise">{k}</dt><dd className="m-0 min-w-0 text-encre">{v}</dd></React.Fragment>)}
        {p && <><dt className="text-ardoise">Reçue par</dt><dd className="m-0"><button type="button" onClick={() => onPersonne(p.email)} className="inline-flex items-center gap-2 text-encre hover:underline" style={{ background: "transparent" }}><Tete p={p} taille={20} />{p.prenom}</button></dd></>}
      </dl>
      <div className="flex flex-wrap gap-2">
        {f.url && <a href={f.url} target="_blank" rel="noreferrer" className={BOUTON}>La fiche</a>}
        <Link to={createPageUrl("MemoireKlocka")} className={BOUTON}>Dans la Mémoire</Link>
      </div>
    </div>
  );
}

// ———————————————————————————————————————— l'exemple inventé (local seulement)
function exempleCerveau() {
  let graine = 11;
  const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
  const pick = (l) => l[Math.floor(hasard() * l.length)];
  const cinq = [["maxime.p@klocka.immo", "Maxime", 34, 60], ["jules.b@klocka.immo", "Jules", 52, 40], ["nora.l@klocka.immo", "Nora", 12, 30], ["coralie.g@klocka.immo", "Coralie", 18, 25], ["paul.dz@klocka.immo", "Paul", 9, 8]];
  const commerces = ["Caviste", "Opticien", "Pharmacie", "Librairie", "Pressing", "Boulangerie", "Fleuriste", "Coiffeur", "Supérette", "Primeur", "Boucherie"];
  const villes = ["Metz", "Nîmes", "Dijon", "Reims", "Cholet", "Agen", "Niort", "Angers", "Pau", "Tours", "Albi", "Vannes", "Laval"];
  const noms = ["M. Vasseur", "Mme Arnaud", "M. Tran", "SCI Bellerive", "Mme Kessler", "M. Ferrand", "M. Delcourt", "Holding Auriol", "Mme Roussel", "M. Lenoir"];
  const projets = [], fiches = [];
  for (const [email, , np, nf] of cinq) {
    for (let i = 0; i < np; i += 1) {
      const equipe = [email, ...cinq.filter(([e]) => e !== email && hasard() < 0.12).map(([e]) => e)];
      const nc = Math.floor(hasard() ** 1.5 * 4);
      projets.push({ id: `p${projets.length}`, titre: `${pick(commerces)} ${pick(villes)}`, ville: null, prix: Math.round(150000 + hasard() ** 2 * 1800000), photo: null, cree_le: new Date(Date.now() - Math.floor(hasard() * 300) * 86400000).toISOString().slice(0, 10), qui: email, equipe,
        clients: Array.from({ length: nc }, (_, k) => ({ email: `c${projets.length}-${k}@exemple.fr`, nom: pick(noms), cle: null, le: new Date(Date.now() - Math.floor(hasard() * 60) * 86400000).toISOString(), estimee: false, par: email })),
        transaction: hasard() < 0.2 ? { etape: pick(["LOI en cours", "Offre acceptée", "Compromis"]), nom: "Exemple" } : null, dossier: null, fiche_id: null });
    }
    for (let i = 0; i < nf; i += 1) fiches.push({ id: `f${fiches.length}`, qui: email, rue: `${1 + Math.floor(hasard() * 90)} rue Nationale`, ville: pick(villes), prix: Math.round(100000 + hasard() * 900000), recu: new Date(Date.now() - Math.floor(hasard() * 200) * 86400000).toISOString().slice(0, 10), agent: pick(["Agence Morel", "Agence Pons", "Cabinet Roussel", "Agence Lenoir"]) });
  }
  projets.sort((a, b) => b.cree_le.localeCompare(a.cree_le));
  const paires = new Map();
  for (const x of projets) { const l = x.equipe.slice().sort(); for (let i = 0; i < l.length; i += 1) for (let j = i + 1; j < l.length; j += 1) { const k = `${l[i]}|${l[j]}`; const v = paires.get(k) || { a: l[i], b: l[j], n: 0, projets: [] }; v.n += 1; v.projets.push(x.id); paires.set(k, v); } }
  const personnes = cinq.map(([email, prenom]) => ({ email, prenom, photo: null, projets: projets.filter((x) => x.qui === email).length, fiches: fiches.filter((f) => f.qui === email).length, clients: new Set(projets.filter((x) => x.qui === email).flatMap((x) => x.clients.map((c) => c.email))).size }));
  return { personnes, projets, fiches, liens: [...paires.values()].sort((a, b) => b.n - a.n) };
}

// ———————————————————————————————————————— la carte
export default function CarteCerveau({ onRetour = null }) {
  const lu = useQuery({ queryKey: ["dashboard-cerveau"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/cerveau"), staleTime: 30_000 });
  const [exemple, setExemple] = useState(false);
  const donneesExemple = useMemo(() => (exemple ? exempleCerveau() : null), [exemple]);
  const d = exemple ? donneesExemple : lu.data;
  const personnes = d?.personnes || [];
  const projets = d?.projets || [];
  const fiches = d?.fiches || [];
  const liens = d?.liens || [];
  const parEmail = useMemo(() => new Map(personnes.map((p) => [p.email, p])), [personnes]);
  const parProjet = useMemo(() => new Map(projets.map((x) => [x.id, x])), [projets]);
  const parFiche = useMemo(() => new Map(fiches.map((f) => [f.id, f])), [fiches]);
  // Qui est en ligne, et sur quoi (le direct de la Ruche) : la bulle et la lumière de la vue d'ensemble.
  const direct = useQuery({ queryKey: ["dashboard-plateau"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/plateau"), refetchInterval: 30_000, enabled: !exemple });
  const navigate = useNavigate();
  // Le panneau de droite : fermé à l'arrivée (19 déc. 2026, Jules), ouvert par son bouton ou par une fiche.
  const [ouvert, setOuvert] = useState(false);

  // Le niveau : Klocka, une personne, un projet ; `fiche` : une fiche ouverte dans le panneau.
  const [niveau, setNiveau] = useState({ genre: "klocka" });
  const [fiche, setFiche] = useState(null);
  const [survol, setSurvol] = useState(null);
  const personne = niveau.genre === "personne" ? parEmail.get(niveau.email) : null;
  const projet = niveau.genre === "projet" ? parProjet.get(niveau.id) : null;
  const depuis = niveau.genre === "projet" ? parEmail.get(niveau.depuis) : null;
  const allerKlocka = () => { setNiveau({ genre: "klocka" }); setFiche(null); };
  const allerPersonne = (email) => { if (parEmail.has(email)) { setNiveau({ genre: "personne", email }); setFiche(null); } };
  const allerProjet = (id) => { if (parProjet.has(id)) { setNiveau((n) => ({ genre: "projet", id, depuis: n.genre === "personne" ? n.email : n.depuis || parProjet.get(id).qui })); setFiche(null); } };
  const remonter = () => {
    if (fiche) setFiche(null);
    else if (niveau.genre === "projet" && niveau.depuis) allerPersonne(niveau.depuis);
    else allerKlocka();
  };

  // Le zoom et le déplacement (comme le cercle de la Mémoire).
  const cadre = useRef(null);
  const glisse = useRef(null);
  const [vue, setVue] = useState({ x: 0, y: 0, k: 0.8 });
  const plan = useMemo(() => {
    if (personne) return { genre: "personne", ...planPersonne(projets.filter((x) => x.qui === personne.email), fiches.filter((f) => f.qui === personne.email)) };
    if (projet) return { genre: "projet", ...planProjet(projet.equipe, projet.clients) };
    return { genre: "klocka", ...scene({ personnes, projets, fiches }) };
  }, [personne, projet, personnes, projets, fiches]);
  const ext = plan.ext || { x: plan.rMax, y: plan.rMax };
  const cadrage = () => {
    const el = cadre.current;
    if (!el) return { x: 0, y: 0, k: 0.8 };
    const k = Math.min((el.clientWidth / 2 - 40) / (ext.x + 30), (el.clientHeight / 2 - 70) / (ext.y + 30));
    const kk = Math.max(0.18, Math.min(1.1, k));
    return { x: -(ext.cx || 0) * kk, y: -(ext.cy || 0) * kk + 10, k: kk };
  };
  useEffect(() => { if (d) setVue(cadrage()); }, [!!d, niveau.genre, niveau.email, niveau.id, ext.x, ext.y, ouvert]);
  useEffect(() => {
    const el = cadre.current;
    if (!el) return undefined;
    const f = (e) => {
      e.preventDefault();
      const zoom = e.ctrlKey || e.deltaMode === 1 || (Math.abs(e.deltaX) < 1 && Math.abs(e.deltaY) >= 50);
      if (!zoom) { setVue((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })); return; }
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
      setVue((v) => { const k = Math.min(3, Math.max(0.12, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)))); return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k }; });
    };
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, []);
  useEffect(() => {
    const f = (e) => { if (e.key === "Escape" && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) remonter(); };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });
  // Les noms restent lisibles quand on dézoome.
  const loupe = Math.min(1.8, Math.max(1, 0.85 / vue.k));

  // ———— ce qui se dessine, par niveau
  let svg = null, noeuds = null;
  if (plan.genre === "klocka") {
    svg = (
      <CerveauIso plan={plan} carte={d || {}} direct={exemple ? [] : direct.data?.equipe || []}
        onPersonne={allerPersonne} onProjet={allerProjet} onFiche={(id) => { setFiche(id); setOuvert(true); }}
        onClient={(c, x) => (c.cle ? ouvrirFiche(c.cle, { nom: c.nom, onglet: "resume" }) : allerProjet(x.id))}
        onLecons={() => navigate(createPageUrl("Cerveau"))} />
    );
  } else if (plan.genre === "personne" && personne) {
    const siens = projets.filter((x) => x.qui === personne.email);
    const siennes = fiches.filter((f) => f.qui === personne.email);
    const focus = survol?.projet || null;
    svg = (
      <>
        {siens.map((x) => { const p = plan.places.get(x.id); return p ? <line key={x.id} x1={p.x * 0.3} y1={p.y * 0.3} x2={p.x} y2={p.y} stroke={pervenche(focus === x.id ? 0.7 : 0.16)} className="cerveau-trait" /> : null; })}
        {plan.points.map((pt) => <circle key={pt.id} data-fiche={pt.id} cx={pt.x} cy={pt.y} r="3.6" fill={miel(fiche === pt.id ? 1 : 0.7)} stroke={fiche === pt.id ? encre(1) : "none"} strokeWidth="1.5" className="cerveau-point" style={{ animationDelay: `${Math.min(1, pt.rang * 0.05)}s`, cursor: "pointer" }} />)}
      </>
    );
    noeuds = (
      <>
        <div className="pointer-events-none absolute flex flex-col items-center gap-2" style={{ transform: "translate(-50%, -50%)" }}>
          <Tete p={personne} taille={84} anneau />
          <span className="flex flex-col items-center leading-tight"><span className="font-titre text-[22px] text-encre">{personne.prenom}</span><span className="whitespace-nowrap text-[12.5px] tabular-nums text-ardoise">{pluriel(siens.length, "projet")} · {pluriel(siennes.length, "fiche")}</span></span>
        </div>
        {siens.map((x, i) => {
          const p = plan.places.get(x.id);
          if (!p) return null;
          const avec = x.equipe.filter((e) => e !== personne.email);
          return (
            <button key={x.id} type="button" onClick={() => allerProjet(x.id)} onPointerEnter={() => setSurvol({ projet: x.id })} onPointerLeave={() => setSurvol(null)}
              className="cerveau-noeud absolute flex w-[118px] flex-col items-center gap-1 text-center" style={{ left: p.x, top: p.y, background: "transparent", animationDelay: `${Math.min(0.8, i * 0.012)}s`, transform: "translate(-50%, -22px)" }}>
              <span className="relative rounded-[12px] transition-shadow" style={{ boxShadow: focus === x.id ? `0 0 0 4px ${pervenche(0.16)}, 0 0 22px 2px ${pervenche(0.4)}` : "none" }}>
                <Tuile projet={x} />
                {x.clients.length > 0 && <span className="absolute -right-2 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-menthe px-1 text-[11px] font-medium tabular-nums text-fond">{x.clients.length}</span>}
              </span>
              <span className="w-full truncate text-[12.5px] leading-[15px] text-encre" title={x.titre}>{nomCourt(x.titre)}</span>
              {x.ville && <span className="-mt-0.5 w-full truncate text-[11.5px] leading-[14px] text-brume">{x.ville}</span>}
              {avec.length > 0 && <span className="flex -space-x-1.5">{avec.slice(0, 3).map((e) => <Tete key={e} p={parEmail.get(e)} taille={18} />)}</span>}
            </button>
          );
        })}
        {!siens.length && !siennes.length && <span className="absolute w-[260px] -translate-x-1/2 pt-[90px] text-center text-[14px] text-ardoise">Ni projet ni fiche pour l'instant.</span>}
      </>
    );
  } else if (plan.genre === "projet" && projet) {
    svg = (
      <>
        {plan.haut.map((p, i) => <line key={`h${i}`} x1="0" y1="0" x2={p.x} y2={p.y} stroke={pervenche(0.4)} className="cerveau-trait" />)}
        {plan.bas.map((p, i) => <line key={`b${i}`} x1="0" y1="0" x2={p.x} y2={p.y} stroke={vert(0.35)} className="cerveau-trait" />)}
        {projet.transaction && <line x1="0" y1="0" x2={plan.cote} y2="0" stroke={encre(0.18)} strokeDasharray="3 5" />}
        {projet.fiche_id && <line x1="0" y1="0" x2={-plan.cote} y2="0" stroke={miel(0.5)} strokeDasharray="3 5" />}
      </>
    );
    noeuds = (
      <>
        <div className="pointer-events-none absolute flex w-[220px] flex-col items-center gap-2 text-center" style={{ transform: `translate(-50%, -60px) scale(${loupe})`, transformOrigin: "50% 60px" }}>
          <span className="rounded-[18px]" style={{ boxShadow: `0 0 0 5px ${pervenche(0.14)}, 0 0 40px 4px ${pervenche(0.35)}` }}><Tuile projet={projet} taille={96} /></span>
          <span className="font-titre text-[19px] leading-6 text-encre">{nomCourt(projet.titre)}</span>
          <span className="text-[12.5px] text-ardoise">{[projet.ville, montant(projet.prix)].filter(Boolean).join(" · ")}</span>
        </div>
        {projet.equipe.map((e, i) => {
          const p = plan.haut[i]; const q = parEmail.get(e);
          return (
            <button key={e} type="button" onClick={() => allerPersonne(e)} className="cerveau-noeud absolute flex flex-col items-center gap-1.5" style={{ left: p.x, top: p.y, background: "transparent", transform: `translate(-50%, -24px) scale(${loupe})`, transformOrigin: "50% 24px" }}>
              <Tete p={q} taille={48} /><span className="whitespace-nowrap text-[14px] text-encre">{q?.prenom || e}</span><span className="text-[12px] text-brume">{e === projet.qui ? "l'a rentré" : "y travaille"}</span>
            </button>
          );
        })}
        {projet.clients.map((c, i) => {
          const p = plan.bas[i];
          return (
            <button key={c.email} type="button" onClick={() => c.cle && ouvrirFiche(c.cle, { nom: c.nom, onglet: "resume" })} className={`cerveau-noeud absolute flex w-[130px] flex-col items-center gap-1.5 text-center ${c.cle ? "" : "cursor-default"}`} style={{ left: p.x, top: p.y, background: "transparent", animationDelay: `${i * 0.04}s`, transform: `translate(-50%, -20px) scale(${loupe})`, transformOrigin: "50% 20px" }}>
              <Initiales nom={c.nom} /><span className="w-full truncate text-[13.5px] text-encre">{c.nom}</span><span className="text-[12px] text-brume">{dateCourte(c.le)}</span>
            </button>
          );
        })}
        {projet.transaction && (
          <span className="cerveau-noeud absolute flex flex-col items-start gap-0.5 rounded-[12px] bg-relief px-3 py-2" style={{ left: plan.cote, top: 0, transform: `translate(0, -50%) scale(${loupe})`, transformOrigin: "0 50%" }}>
            <span className="text-[12px] text-brume">Transaction</span><span className="whitespace-nowrap text-[14px] text-encre">{projet.transaction.etape || "Sans étape"}</span>
          </span>
        )}
        {projet.fiche_id && parFiche.get(projet.fiche_id) && (
          <button type="button" onClick={() => setFiche(projet.fiche_id)} className="cerveau-noeud absolute flex flex-col items-end gap-0.5 rounded-[12px] bg-relief px-3 py-2 text-right" style={{ left: -plan.cote, top: 0, transform: `translate(-100%, -50%) scale(${loupe})`, transformOrigin: "100% 50%" }}>
            <span className="text-[12px] text-brume">Né de la fiche</span><span className="whitespace-nowrap text-[14px] text-encre">{court(parFiche.get(projet.fiche_id).rue || parFiche.get(projet.fiche_id).ville, 24)}</span>
          </button>
        )}
        {!projet.clients.length && <span className="absolute w-[240px] -translate-x-1/2 pt-[150px] text-center text-[13.5px] text-ardoise">Présenté à aucun client pour l'instant.</span>}
      </>
    );
  }

  const ficheOuverte = fiche ? parFiche.get(fiche) : null;
  const fil = [["Klocka", niveau.genre !== "klocka" || fiche ? allerKlocka : null]];
  if (personne) fil.push([personne.prenom, fiche ? () => setFiche(null) : null]);
  if (projet) { if (depuis) fil.push([depuis.prenom, () => allerPersonne(depuis.email)]); fil.push([court(nomCourt(projet.titre), 30), fiche ? () => setFiche(null) : null]); }

  // Les deux grilles de la maquette : des traits fins sur les deux axes isométriques, qui suivent le zoom.
  const pas = 68 * vue.k;
  return (
    <section className="relative flex h-full min-h-0 w-full" aria-label="Le cerveau">
      <style>{`
        @keyframes cerveau-apparait { from { opacity: 0; } }
        @keyframes cerveau-leve { from { opacity: 0; filter: blur(4px); } }
        .cerveau-point { animation: cerveau-apparait .6s ease both; transition: opacity .3s ease; }
        .cerveau-noeud { animation: cerveau-leve .5s cubic-bezier(.22,1,.36,1) both; }
        .cerveau-trait { transition: stroke .3s ease; }
        /* Un fondu sans flou sur la vue d'ensemble : le flou laissait les noms coupés à la taille du dessin. */
        .cerveau-fondu { animation: cerveau-apparait .5s ease both; }
        @media (prefers-reduced-motion: reduce) { .cerveau-point, .cerveau-noeud { animation: none; } }
      `}</style>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={cadre} className="relative min-h-0 flex-1 cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing"
          style={{
            backgroundImage: `repeating-linear-gradient(26.565deg, ${encre(0.045)} 0 1px, transparent 1px ${pas * 0.4472}px), repeating-linear-gradient(-26.565deg, ${encre(0.045)} 0 1px, transparent 1px ${pas * 0.4472}px)`,
            backgroundPosition: `calc(50% + ${vue.x}px) calc(50% + ${vue.y}px)`,
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || e.target.closest("button, [data-noeud]")) return;
            glisse.current = { x: e.clientX, y: e.clientY, v: vue, bouge: false, projet: e.target.dataset?.projet || null, fiche: e.target.dataset?.fiche || null };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const g = glisse.current;
            if (!g) return;
            if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 4) g.bouge = true;
            setVue({ ...g.v, x: g.v.x + e.clientX - g.x, y: g.v.y + e.clientY - g.y });
          }}
          onPointerUp={() => {
            const g = glisse.current; glisse.current = null;
            if (!g || g.bouge) return;
            if (g.projet) allerProjet(g.projet);
            else if (g.fiche) { setFiche(g.fiche); setOuvert(true); }
          }}
          onPointerCancel={() => { glisse.current = null; }}>
          {plan.genre !== "klocka" && <div className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] rounded-full" style={{ transform: `translate(calc(-50% + ${vue.x}px), calc(-50% + ${vue.y}px))`, background: `radial-gradient(circle, ${pervenche(0.16)} 0%, transparent 62%)` }} />}
          <div key={`${niveau.genre}:${niveau.email || niveau.id || ""}:${exemple}`} className={`${plan.genre === "klocka" ? "cerveau-fondu" : "k-doux"} absolute left-1/2 top-1/2`} style={{ transform: `translate(${vue.x}px, ${vue.y}px) scale(${vue.k})`, transformOrigin: "0 0" }}>
            {plan.genre === "klocka" ? svg : <svg className="absolute overflow-visible" style={{ left: 0, top: 0 }} width="1" height="1">{svg}</svg>}
            {noeuds}
          </div>
          {!d && <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[14px] text-ardoise">{lu.isError ? "La carte n'a pas pu se lire." : "Chargement…"}</span>}
        </div>

        {/* En haut à gauche : Retour, puis où l'on est. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-5">
          <div className="pointer-events-auto flex min-w-0 items-center gap-3">
            {onRetour && <button type="button" onClick={onRetour} className="k-pastille-ronde flex-none"><ArrowLeft strokeWidth={2.4} />Retour</button>}
            {(niveau.genre !== "klocka" || fiche) && (
              <nav aria-label="Où l'on est" className="flex min-w-0 items-center gap-1.5 text-[14px]">
                {fil.map(([mot, aller], i) => (
                  <React.Fragment key={i}>
                    {i > 0 && <ChevronRight className="h-3.5 w-3.5 flex-none text-brume" />}
                    {aller ? <button type="button" onClick={aller} className="truncate text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>{mot}</button> : <span className="truncate text-encre">{mot}</span>}
                  </React.Fragment>
                ))}
              </nav>
            )}
            {exemple && <span className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-[12.5px] text-alerte">Exemple inventé</span>}
          </div>
          <div className="pointer-events-auto flex flex-none items-center gap-2">
            {import.meta.env.DEV && <button type="button" onClick={() => { setExemple((x) => !x); allerKlocka(); }} className="k-pastille-ronde k-pastille-ronde--texte">{exemple ? "Revenir au vrai" : "Voir un exemple"}</button>}
            <button type="button" onClick={() => setVue((v) => ({ ...v, k: Math.max(0.12, v.k / 1.25), x: v.x / 1.25, y: v.y / 1.25 }))} className="k-pastille-ronde !px-3 text-[17px]" aria-label="Dézoomer">−</button>
            <button type="button" onClick={() => setVue((v) => ({ ...v, k: Math.min(3, v.k * 1.25), x: v.x * 1.25, y: v.y * 1.25 }))} className="k-pastille-ronde !px-3 text-[17px]" aria-label="Zoomer">+</button>
            <button type="button" onClick={() => setVue(cadrage())} className="k-pastille-ronde">Recentrer</button>
            <button type="button" onClick={() => setOuvert((o) => !o)} aria-pressed={ouvert} aria-label={ouvert ? "Fermer le panneau" : "Ouvrir le panneau"} title={ouvert ? "Fermer le panneau" : "Ouvrir le panneau"} className="k-pastille-ronde !px-3"><PanelRight strokeWidth={2.2} /></button>
          </div>
        </div>
        <p className="pointer-events-none absolute bottom-4 left-5 m-0 text-[12.5px] text-brume">
          {plan.genre === "klocka" ? "Une boutique : un projet rentré ; un pion blanc : un client à qui il a été présenté ; pointillé jaune : présentation à confirmer. Un clic sur quelqu'un ouvre tout ce qu'il a fait."
            : plan.genre === "personne" ? "Le chiffre vert : les clients à qui le projet a été présenté ; les têtes : qui y travaille aussi."
              : "En haut, qui y travaille ; en bas, les clients assignés."}
        </p>
      </div>
      {ouvert && (
        <aside className="k-doux w-[400px] flex-none overflow-y-auto border-l border-divider bg-fond/80 px-6 pb-8 pt-20 backdrop-blur-[6px] max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:w-[88vw]">
          {!d ? null : ficheOuverte ? <PanneauFiche key={ficheOuverte.id} f={ficheOuverte} parEmail={parEmail} onPersonne={allerPersonne} />
            : projet ? <PanneauProjet key={projet.id} x={projet} parEmail={parEmail} onPersonne={allerPersonne} />
              : personne ? <PanneauPersonne key={personne.email} p={personne} d={{ projets, fiches, liens }} parEmail={parEmail} onProjet={allerProjet} onPersonne={allerPersonne} />
                : <PanneauKlocka d={{ personnes, projets, fiches, liens }} parEmail={parEmail} onPersonne={allerPersonne} />}
        </aside>
      )}
    </section>
  );
}
