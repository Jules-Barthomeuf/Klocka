import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Sparkles } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import ProjetContent from "@/components/projet/ProjetContent";
import StreetViewRue from "@/components/projet/StreetViewRue";
import { nombreForce } from "@/components/projet/EditionEnPlace";
import { rendementGlobalNetDuProjet } from "@/components/simulator/CalculFinancier";
import { titreSansAdresse } from "@/lib/titre-projet";
import { adresseAChercher } from "@/lib/adresse-projet";
import { milliers, decimal } from "@/lib/chiffres";

// La planche de l'étape Projet d'un dossier (6 déc. 2026, Jules : « une planche avec différentes possibilités » pour la
// page du projet : la photo et ses chiffres, les onglets, les cartes du marché). Réservée à l'équipe, hors menu ; l'écran
// réel ne bouge pas. Le projet du dossier KFC Lyon 2e, lu comme l'étape Projet le lit (Project.get), en lecture seule :
// rien ne s'enregistre ici. « Actuel » est le vrai ProjetContent ; les pistes recomposent la photo, les chiffres et les
// onglets ici, puis montrent le vrai contenu de l'onglet (ProjetContent en `apercuOnglet`), restylé sous `data-piste`.

// Le projet du dossier KFC Lyon 2e (deal d294530a-0786-4cae-97ab-245df1868826, son `projet_id`).
const PROJET_KFC = "4f678279-4207-44f6-9a32-b4edddd3444f";

const ONGLETS = [
  { v: "marche", l: "Marché" }, { v: "bien", l: "Bien" }, { v: "locataire", l: "Locataire" },
  { v: "bail", l: "Analyse du bail" }, { v: "copropriete", l: "Copropriété" }, { v: "documents_projet", l: "Documents" },
];

const PISTES = [
  ["actuel", "Actuel", "La page d'aujourd'hui, telle que le client la voit : les chiffres posés sur la photo (le rendement à la couleur système, presque invisible sur la photo en mode clair), les onglets dans un segmented, les cartes en verre à grille de points."],
  ["a", "A · Les chiffres sous la photo", "La photo descend à 320 px et ne porte plus que le nom et l'adresse. Les chiffres passent dessous en quatre petites cartes, au dessin des indicateurs du Simulateur : prix de revient, rendement net, loyer, prix de revient au m². Onglets en pastilles rondes séparées ; cartes du marché au voile, sans points ni liseré, titres en DM Sans 17."],
  ["b", "B · Lisible sur la photo", "Le changement le plus petit : la photo garde sa taille et ses chiffres, mais ils se posent sur une plaque de verre sombre et le rendement s'écrit en blanc, lisible dans les deux modes. Onglets en pastilles rondes ; les cartes du marché gardent leur verre et leur liseré, sans la grille de points."],
  ["c", "C · Sans cartes, comme l'Analyse", "Au dessin du Simulateur et des tableaux de l'Analyse : la photo à 280 px, les quatre chiffres en ligne dessous, sans carte. Plus aucune carte dans le marché : chaque bloc commence par un filet et son titre en DM Sans 17, l'espace sépare les colonnes."],
  ["d", "D · Resserré", "Tout l'essentiel sans défiler : la photo à gauche, à la hauteur de la colonne de droite, à droite le nom, l'adresse, les quatre chiffres en deux par deux et « Simulateur complet ». La ligne « Marché » et sa source disparaissent (l'onglet le dit, la courbe cite Le Figaro), les cartes au voile se serrent (12 px entre elles, 20 px dedans, chiffres en 28)."],
];

// Les cartes du projet restylées par piste. Les classes visées sont celles de MarcheProjet (CarteMarche : `.k-carte`, puis
// GridPatternCardBody) et de Cartes.jsx ; rien n'est touché dans ces fichiers.
const P = (p) => `[data-piste="${p}"]`;
const SANS_POINTS = (p) => `${P(p)} .k-carte::before { display: none; }`;
const VOILE = (p) => `${P(p)} .k-carte { background: rgb(var(--k-encre-rgb) / 0.03) !important; border-color: transparent !important; box-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; border-radius: 20px !important; }`;
const TITRES = (p) => `${P(p)} .k-carte span.text-\\[16px\\].font-medium { font-family: var(--k-police-titre); font-size: 17px; line-height: 24px; font-weight: 500; }
  ${P(p)} .projet-editorial h2.text-\\[28px\\] { font-family: var(--k-police-titre); font-size: 22px; font-weight: 400; }`;
// Seules les cartes du marché (le corps GridPatternCardBody) : les cartes des autres onglets gardent leur marge.
const CORPS = (p, px) => `${P(p)} .k-carte:has(> div.flex-1.flex-col) { padding: 0 !important; }
  ${P(p)} .k-carte > div.flex-1.flex-col { padding: ${px}px !important; }`;
const STYLES = [
  SANS_POINTS("a"), VOILE("a"), TITRES("a"), CORPS("a", 24),
  SANS_POINTS("b"),
  // C : plus de carte ; un filet au-dessus de chaque bloc, le contenu au bord gauche, de l'air entre les colonnes.
  SANS_POINTS("c"), TITRES("c"),
  `${P("c")} .k-carte { background: transparent !important; border: 0 !important; border-top: 1px solid var(--k-divider) !important; border-radius: 0 !important; box-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; padding: 20px 0 8px !important; }
   ${P("c")} .k-carte > div.flex-1.flex-col { padding: 0 !important; }
   ${P("c")} .k-carte .\\-mx-5 { margin-left: 0 !important; margin-right: 0 !important; }
   ${P("c")} .projet-editorial .flex.flex-wrap.gap-4 { column-gap: 48px; }
   ${P("c")} .projet-editorial .flex.flex-col.gap-4 { row-gap: 32px; }
   :root[data-theme="clair"] ${P("c")} { --k-divider: var(--k-border); }`,
  // D : au voile, serré ; le titre de l'onglet retiré.
  SANS_POINTS("d"), VOILE("d"), TITRES("d"), CORPS("d", 20),
  `${P("d")} .projet-editorial .gap-4 { gap: 12px; }
   ${P("d")} .k-carte .text-\\[34px\\] { font-size: 28px; }
   ${P("d")} .k-carte .text-\\[48px\\] { font-size: 38px; }
   ${P("d")} .projet-editorial div:has(> div > h2.text-\\[28px\\]) { display: none; }`,
].join("\n");

/** Les chiffres du haut, calculés comme ProjetContent les calcule (prix de revient, rendement global net). */
function chiffresDuProjet(project) {
  const negocie = project.sim_prix_bien_negocie || 0;
  const fai = project.sim_prix_bien_fai || negocie;
  const caActive = project.sim_commission_agent_active || false;
  const caInclus = project.sim_commission_agent_inclus_fai ?? true;
  const tauxCA = project.sim_commission_agent || 5;
  const honorairesCA = caActive ? ((project.sim_commission_agent_type || "pourcentage") === "fixe" ? tauxCA : negocie * (tauxCA / 100)) : 0;
  const horsDroits = caInclus ? negocie - honorairesCA : negocie;
  const droits = horsDroits * ((project.sim_droits_enregistrement || 8) / 100);
  const tauxFees = project.sim_fees_klocka || 8;
  const fees = (project.sim_fees_klocka_type || "pourcentage") === "fixe" ? tauxFees : negocie * (tauxFees / 100);
  const incentive = Math.max(0, (fai > 0 ? fai : negocie) - negocie) * ((project.sim_incentive_klocka || 20) / 100);
  const divers = (project.sim_frais_dossier_bancaire || 0) + (project.sim_cout_creation_societe || 0) + (project.sim_frais_courtage || 0);
  const prixRevient = nombreForce(project, "prix_revient") ?? (negocie > 0
    ? negocie + droits + fees + incentive + divers + (caInclus ? 0 : honorairesCA)
    : project.sim_prix_revient > 0 ? project.sim_prix_revient : project.prix_acquisition || 0);
  const rendement = nombreForce(project, "rendement_net") ?? rendementGlobalNetDuProjet(project)
    ?? (project.sim_rendement_locatif_global_net > 0 ? project.sim_rendement_locatif_global_net : 0);
  const loyer = project.sim_loyer_initial_ht || project.loyer_annuel_ht || 0;
  const surface = project.sim_surface > 0 ? project.sim_surface : project.surface_m2 || 0;
  return { prixRevient, rendement, loyer, surface, prixM2: surface > 0 && prixRevient > 0 ? prixRevient / surface : 0 };
}

/** Les quatre chiffres, au dessin des indicateurs du Simulateur. */
function lesQuatre(c) {
  return [
    { label: "Prix de revient", nombre: c.prixRevient > 0 ? milliers(c.prixRevient) : null, unite: "€", sous: "frais d'acquisition compris" },
    { label: "Rendement net", nombre: c.rendement > 0 ? decimal(c.rendement, 1) : null, unite: "%", sous: "moyen jusqu'à la revente" },
    { label: "Loyer annuel", nombre: c.loyer > 0 ? milliers(c.loyer) : null, unite: "€ HT", sous: "hors charges" },
    { label: "Prix de revient au m²", nombre: c.prixM2 > 0 ? milliers(c.prixM2) : null, unite: "€/m²", sous: c.surface > 0 ? `sur ${milliers(c.surface)} m²` : null },
  ];
}

function CarteKpi({ k, taille = 26 }) {
  return (
    <div className="k-kpi-carte min-w-0 rounded-[14px] pb-2.5 pl-3.5 pr-2 pt-1.5">
      <div className="truncate text-[14px] leading-[20px] text-ardoise">{k.label}</div>
      <div className="mt-1 whitespace-nowrap font-titre leading-[32px] tracking-[-0.02em] text-encre" style={{ fontSize: taille, fontVariantNumeric: "tabular-nums" }}>
        {k.nombre ?? <span className="text-ardoise">—</span>}
        {k.nombre && <span className="ml-1 text-[14px] text-ardoise">{k.unite}</span>}
      </div>
      {k.sous && <div className="mt-1 truncate text-[12.5px] leading-[18px] text-ardoise">{k.sous}</div>}
    </div>
  );
}

/** La photo du projet, ses pilules (Vue Maps, Street View, photo suivante) et ce que la piste pose dessus. */
function Photo({ project, hauteur, children = null }) {
  const [mortes, setMortes] = useState(() => new Set());
  const photos = (project.photos || []).filter((u) => u && !mortes.has(u));
  const [index, setIndex] = useState(0);
  const [vue, setVue] = useState(null);
  const mapsKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";
  const adresse = adresseAChercher(project);
  const mapUrl = mapsKey && adresse ? `https://www.google.com/maps/embed/v1/place?key=${mapsKey}&q=${encodeURIComponent(adresse)}&zoom=15` : null;
  const photo = photos.length ? photos[index % photos.length] : null;
  const basculer = (v) => setVue((x) => (x === v ? null : v));
  return (
    <div className="relative min-w-0 overflow-hidden rounded-[18px] bg-relief" style={{ height: hauteur }}>
      {vue === "street" ? <StreetViewRue project={project} />
        : vue === "maps" && mapUrl ? <iframe src={mapUrl} className="absolute inset-0 h-full w-full" style={{ border: 0 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" title="Carte Google du projet" />
        : photo ? <img key={photo} src={photo} alt="" onError={() => setMortes((s) => new Set(s).add(photo))} className="absolute inset-0 h-full w-full object-cover" />
        : null}
      {/* Le voile noir des photos, dans les deux thèmes (l'île sombre `.k-sur-photo`). */}
      {!vue && children && <div className="k-sur-photo pointer-events-none absolute inset-0" style={{ background: "linear-gradient(180deg, rgb(var(--k-fond-rgb) / 0) 38%, rgb(var(--k-fond-rgb) / .62) 100%)" }} />}
      <div className="absolute right-4 top-4 flex items-center gap-2">
        {mapUrl && <button type="button" onClick={() => basculer("maps")} aria-pressed={vue === "maps"} className="k-verre-photo inline-flex h-8 items-center rounded-full px-3.5 text-[13px]">{vue === "maps" ? "Fermer la carte" : "Vue Maps"}</button>}
        {mapsKey && adresse && <button type="button" onClick={() => basculer("street")} aria-pressed={vue === "street"} className="k-verre-photo inline-flex h-8 items-center rounded-full px-3.5 text-[13px]">{vue === "street" ? "Fermer Street View" : "Street View"}</button>}
        {!vue && photos.length > 1 && (
          <button type="button" onClick={() => setIndex((i) => (i + 1) % photos.length)} aria-label="Photo suivante" className="k-verre-photo inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-[13px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            {(index % photos.length) + 1} / {photos.length}<ChevronRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {!vue && children && <div className="k-sur-photo pointer-events-none absolute inset-x-0 bottom-0 px-8 pb-7 text-encre">{children}</div>}
    </div>
  );
}

/** Le nom et l'adresse, posés sur la photo. */
function NomSurPhoto({ project, taille = 34 }) {
  return (
    <div className="min-w-0">
      <h2 className="m-0 font-titre font-normal leading-[1.1] tracking-[-0.02em] text-encre" style={{ fontSize: taille }}>{titreSansAdresse(project.titre, project.adresse_complete)}</h2>
      {project.adresse_complete && <p className="m-0 mt-2 text-[15px] text-craie">{project.adresse_complete}</p>}
    </div>
  );
}

/** Les onglets en pastilles rondes séparées, comme Graphiques / Revente du Simulateur ; « Simulateur complet » à droite. */
function Onglets({ onglets, onglet, setOnglet, simulateur = true }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="tablist" aria-label="Parties du projet" className="flex min-w-0 flex-wrap items-center gap-1.5">
        {onglets.map((o) => (
          <button key={o.v} type="button" role="tab" aria-selected={onglet === o.v} onClick={() => setOnglet(o.v)} className="k-pastille-ronde k-pastille-ronde--texte">{o.l}</button>
        ))}
        {/* L'IA ouvre le chat du projet dans l'éditeur ; ici elle est montrée, inerte. */}
        <button type="button" title="Ouvre le chat du projet dans l'éditeur (inactif sur la planche)" className="k-pastille-ronde ml-1.5">
          <Sparkles strokeWidth={1.6} fill="currentColor" />IA
        </button>
      </div>
      {simulateur && <button type="button" title="Ouvre le simulateur dans l'éditeur (inactif sur la planche)" className="k-btn k-btn--principal !h-9 !text-[14px] !font-medium">Simulateur complet →</button>}
    </div>
  );
}

function ChiffresEnLigne({ quatre }) {
  return (
    <section aria-label="Chiffres du projet" className="grid grid-cols-4 gap-x-10 gap-y-4 max-lg:grid-cols-2">
      {quatre.map((k) => (
        <div key={k.label} className="min-w-0">
          <div className="truncate text-[14px] leading-[20px] text-ardoise">{k.label}</div>
          <div className="mt-1 whitespace-nowrap font-titre text-[26px] leading-[32px] tracking-[-0.02em] text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>
            {k.nombre ?? <span className="text-ardoise">—</span>}{k.nombre && <span className="ml-1 text-[14px] text-ardoise">{k.unite}</span>}
          </div>
          {k.sous && <div className="mt-1 truncate text-[12.5px] leading-[18px] text-ardoise">{k.sous}</div>}
        </div>
      ))}
    </section>
  );
}

function Piste({ piste, project, onglet, setOnglet }) {
  const c = useMemo(() => chiffresDuProjet(project), [project]);
  const quatre = lesQuatre(c);
  const masques = new Set((project.champs_masques || []).filter((x) => String(x).startsWith("onglet:")).map((x) => x.slice(7)));
  const onglets = ONGLETS.filter((o) => !masques.has(o.v));
  const contenu = <div className="-mx-3 -my-3"><ProjetContent project={project} isAdmin={false} showAsClient apercuOnglet={onglet} /></div>;

  if (piste === "actuel") return <ProjetContent project={project} isAdmin={false} showAsClient ongletsCollants={false} sansBarreOnglets />;

  if (piste === "a") return (
    <div className="flex flex-col">
      <div className="font-projet flex flex-col gap-4">
        <Photo project={project} hauteur={320}><NomSurPhoto project={project} /></Photo>
        <section aria-label="Chiffres du projet" className="grid grid-cols-4 gap-2 max-lg:grid-cols-2">{quatre.map((k) => <CarteKpi key={k.label} k={k} />)}</section>
        <div className="mt-6 mb-8"><Onglets onglets={onglets} onglet={onglet} setOnglet={setOnglet} /></div>
      </div>
      {contenu}
    </div>
  );

  if (piste === "b") return (
    <div className="flex flex-col">
      <div className="font-projet flex flex-col">
        <Photo project={project} hauteur={440}>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <NomSurPhoto project={project} taille={40} />
            {/* La plaque de verre sombre : le blanc s'y lit sur n'importe quelle photo, en clair comme en sombre. */}
            <div className="k-verre-photo flex gap-10 rounded-[18px] px-6 py-4" style={{ fontVariantNumeric: "tabular-nums" }}>
              {quatre.slice(0, 2).map((k) => (
                <div key={k.label} className="flex flex-col gap-1">
                  <span className="whitespace-nowrap font-titre text-[36px] leading-[1.1] tracking-[-0.02em] text-encre">{k.nombre ?? "—"}{k.nombre && <span className="ml-1 text-[18px] text-craie">{k.unite}</span>}</span>
                  <span className="text-[13px] text-craie">{k.label}</span>
                </div>
              ))}
            </div>
          </div>
        </Photo>
        <div className="mt-6 mb-8"><Onglets onglets={onglets} onglet={onglet} setOnglet={setOnglet} /></div>
      </div>
      {contenu}
    </div>
  );

  if (piste === "c") return (
    <div className="flex flex-col">
      <div className="font-projet flex flex-col">
        <Photo project={project} hauteur={280}><NomSurPhoto project={project} taille={30} /></Photo>
        <div className="mt-6"><ChiffresEnLigne quatre={quatre} /></div>
        <div className="mt-8 mb-8"><Onglets onglets={onglets} onglet={onglet} setOnglet={setOnglet} /></div>
      </div>
      {contenu}
    </div>
  );

  return (
    <div className="flex flex-col">
      <div className="font-projet flex flex-col">
        <div className="flex items-stretch gap-4 max-lg:flex-col">
          <div className="flex min-h-[300px] min-w-0 flex-1 flex-col"><Photo project={project} hauteur="100%" /></div>
          <div className="flex w-[360px] flex-none flex-col max-lg:w-full">
            <h2 className="m-0 font-titre text-[30px] font-normal leading-[1.2] tracking-[-0.02em] text-encre">{titreSansAdresse(project.titre, project.adresse_complete)}</h2>
            {project.adresse_complete && <p className="m-0 mt-1 text-[14px] text-ardoise">{project.adresse_complete}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2">{quatre.map((k) => <CarteKpi key={k.label} k={k} taille={22} />)}</div>
            <button type="button" title="Ouvre le simulateur dans l'éditeur (inactif sur la planche)" className="k-btn k-btn--principal mt-4 !h-10 w-full !text-[14px] !font-medium">Simulateur complet →</button>
          </div>
        </div>
        <div className="mt-5 mb-6"><Onglets onglets={onglets} onglet={onglet} setOnglet={setOnglet} simulateur={false} /></div>
      </div>
      {contenu}
    </div>
  );
}

export default function PlancheProjet() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  const piste = PISTES.some(([cle]) => cle === params.get("piste")) ? params.get("piste") : "actuel";
  const choisir = (cle) => setParams((p) => { const n = new URLSearchParams(p); n.set("piste", cle); return n; }, { replace: true });
  const [onglet, setOnglet] = useState("marche");
  const { data: project, isLoading, isError } = useQuery({
    queryKey: ["project", PROJET_KFC],
    queryFn: () => base44.entities.Project.get(PROJET_KFC),
    staleTime: 10_000,
  });
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, nom, texte] = PISTES.find(([cle]) => cle === piste);
  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-6 py-8 max-md:px-4">
      <style>{STYLES}</style>
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="m-0 text-[24px] font-normal text-encre">Page Projet</h1>
          <p className="m-0 mt-1 max-w-[820px] text-[13.5px] text-ardoise">L'étape Projet du dossier KFC Lyon 2e, en quatre pistes à côté de l'actuelle : la photo et ses chiffres, les onglets, les cartes du marché. Les vraies données, en lecture seule ; les gestes qui enregistrent sont inertes. À regarder aussi en mode clair.</p>
        </div>
        <div role="group" aria-label="Pistes" className="flex flex-wrap gap-1.5">
          {PISTES.map(([cle, n]) => (
            <button key={cle} type="button" aria-pressed={piste === cle} onClick={() => choisir(cle)} className="k-pastille-ronde k-pastille-ronde--texte">{n.split(" · ")[0]}</button>
          ))}
        </div>
        <div>
          <p className="m-0 text-[15px] text-encre">{nom}</p>
          <p className="m-0 mt-0.5 max-w-[820px] text-[12.5px] leading-[18px] text-ardoise">{texte}</p>
        </div>
      </div>
      {isLoading ? <div className="h-[440px] animate-pulse rounded-[18px] bg-relief" aria-hidden />
        : isError || !project ? <p className="m-0 text-[14px] text-ardoise">Le projet du dossier KFC Lyon 2e ne s'est pas chargé.</p>
        : <div key={piste} data-piste={piste} className="min-w-0"><Piste piste={piste} project={project} onglet={onglet} setOnglet={setOnglet} /></div>}
    </div>
  );
}
