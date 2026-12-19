import React, { useState } from "react";
import { ArrowRight, Check, Mail as IconeMail, Phone, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche des mises en page du module Relation (19 déc. 2026, Jules : « redesign toute cette partie Relation, je
// n'aime pas du tout le layout actuel »). Quatre cadres, chacun appliqué aux quatre vues (Prospection, Appels, Mails,
// Fiches promises) : on compare sur le même parcours. Agences et agents inventés, rien ne part, aucune IA.
// Réservée à l'équipe, hors menu (adresse /PlancheRelationLayout).

const MODELE = (civ, date, evoque) => `Bonjour${civ ? ` ${civ}` : ""},

Je me permets de vous recontacter au sujet de ma recherche de murs commerciaux. Nous nous étions appelés le ${date} et ${evoque}.

Pour rappel, je travaille pour un portefeuille d'investisseurs privés cherchant des murs commerciaux loués, donc n'hésitez pas à m'envoyer les biens que vous avez actuellement et je me ferai un plaisir de vous faire un retour rapide à ce sujet.

Bien à vous,`;

const AGENCES = [
  { id: "a1", nom: "Adour Immobilier d'entreprise", ville: "Bayonne", tel: "05 59 00 00 01", etat: "Jamais contactée", resume: "Agence tournée vers le commerce et les bureaux, à Bayonne et Anglet. Vend des murs loués en centre-ville.", priorite: "Appeler en priorité Claire Etcheverry, responsable commerce.",
    collab: [["Claire Etcheverry", "Responsable commerce", "06 00 00 00 11"], ["Pierre Laborde", "Négociateur", "06 00 00 00 12"]] },
  { id: "a2", nom: "Basque Commerces", ville: "Bayonne", tel: "05 59 00 00 02", etat: "Jamais contactée", resume: "Spécialiste des fonds et murs de commerce sur la côte basque.", priorite: "Appeler le standard, demander le service commerce.", collab: [["Jon Arrieta", "Gérant", "06 00 00 00 21"]] },
  { id: "a3", nom: "Nive Transactions", ville: "Bayonne", tel: "05 59 00 00 03", etat: "Répondeur le 16 déc.", resume: "Agence généraliste, quelques locaux commerciaux en pied d'immeuble.", priorite: "Rappeler le matin.", collab: [["Sophie Iriarte", "Agent", "06 00 00 00 31"]] },
  { id: "a4", nom: "Anglet Pro", ville: "Anglet", tel: "05 59 00 00 04", etat: "Jamais contactée", resume: "Bureaux et locaux d'activité.", priorite: "Appeler Marc Duhalde.", collab: [["Marc Duhalde", "Associé", "06 00 00 00 41"]] },
];
const RELANCES = [
  { id: "r1", nom: "Camille Ferrand", agence: "Riviera Commerce", ville: "Nice", tel: "06 00 00 00 51", raison: "Fiche sans réponse", chaud: true, le: "15 déc.", par: "Maxime", dit: "Attend deux mandats en janvier sur la Promenade des Anglais.",
    histo: ["15 déc. · appel · deux mandats en janvier", "18 déc. · fiche reçue · brasserie"], a: "camille@riviera.test", objet: "Suite à notre échange du 15 décembre", corps: MODELE("madame", "15 décembre", "vous m'aviez parlé de deux mandats sur la Promenade des Anglais en janvier") },
  { id: "r2", nom: "Geoffrey Duhayon", agence: "Duhayon Immobilier", ville: "Lille", tel: "06 00 00 00 52", raison: "Relance A", chaud: true, le: "2 déc.", par: "Coralie", dit: "Intéressé, rien en ce moment.",
    histo: ["2 déc. · appel · intéressé"], a: "g.duhayon@duhayon.test", objet: "Suite à notre échange du 2 décembre", corps: MODELE("monsieur", "2 décembre", "vous n'aviez rien en portefeuille à ce moment-là") },
  { id: "r3", nom: "Francois Divisia", agence: "Divisia Conseil", ville: "Bordeaux", tel: "06 00 00 00 53", raison: "Relance B", chaud: false, le: "28 nov.", par: "Nora", dit: "Travaille surtout les bureaux.",
    histo: ["28 nov. · appel"], a: "f.divisia@divisia.test", objet: "Suite à notre échange du 28 novembre", corps: MODELE("monsieur", "28 novembre", "vous m'aviez dit travailler surtout les bureaux") },
];
const PROMESSES = [
  { id: "p1", nom: "Gilles Peyron", agence: "Ofys Real Estate", ville: "Lyon", tel: "04 37 00 00 61", raison: "Bien cité", chaud: true, le: "11 déc.", par: "Maxime", dit: "Un retail park à Aubenas.",
    histo: ["11 déc. · appel · retail park à Aubenas"], a: "", objet: "Suite à notre échange du 11 décembre", corps: MODELE("monsieur", "11 décembre", "vous m'aviez parlé du retail park d'Aubenas que vous avez en portefeuille") },
  { id: "p2", nom: "Po Dubois", agence: "Imvalor", ville: "Nancy", tel: "06 00 00 00 62", raison: "A promis d'envoyer", chaud: true, le: "7 déc.", par: "Coralie", dit: "A des biens commerciaux, rarement.",
    histo: ["7 déc. · appel · va envoyer"], a: "po@imvalor.test", objet: "Suite à notre échange du 7 décembre", corps: MODELE("", "7 décembre", "vous m'aviez dit avoir parfois des biens commerciaux") },
  { id: "p3", nom: "Gregory Hevin", agence: "Firm Estate", ville: "Nancy", tel: "06 00 00 00 63", raison: "Peut-être", chaud: false, le: "7 déc.", par: "Coralie", dit: "J'en ai, de temps en temps.",
    histo: ["7 déc. · appel · veut un mail"], a: "g.hevin@firm.test", objet: "Suite à notre échange du 7 décembre", corps: MODELE("monsieur", "7 décembre", "vous m'aviez dit avoir des murs de temps en temps") },
];
const VUES = [
  { cle: "prospection", mot: "Prospection", liste: AGENCES, geste: "appel" },
  { cle: "appels", mot: "Appels", groupe: "Relances", liste: RELANCES, geste: "appel" },
  { cle: "mails", mot: "Mails", groupe: "Relances", liste: RELANCES, geste: "mail" },
  { cle: "promesses", mot: "Fiches promises", groupe: "Relances", liste: PROMESSES, geste: "mail" },
];

function useVue() {
  const [vue, setVue] = useState("prospection");
  const [choix, setChoix] = useState({});
  const [faits, setFaits] = useState({});
  const V = VUES.find((v) => v.cle === vue);
  const x = V.liste.find((r) => r.id === choix[vue]) || V.liste.find((r) => !faits[r.id]) || V.liste[0];
  const choisir = (id) => setChoix((c) => ({ ...c, [vue]: id }));
  const faire = (id) => {
    setFaits((f) => ({ ...f, [id]: true }));
    const suiv = V.liste.find((r) => r.id !== id && !faits[r.id]);
    if (suiv) choisir(suiv.id);
  };
  return { vue, setVue, V, x, choisir, faits, faire };
}

const Pastille = ({ r }) => (r.raison ? <span className={`rounded-full px-2 py-[1px] text-[12px] ${r.chaud ? "bg-menthe text-sur-menthe" : "bg-ctl text-encre"}`}>{r.raison}</span>
  : <span className="rounded-full bg-ctl px-2 py-[1px] text-[12px] text-encre">{r.etat}</span>);

/** La navigation du module, en trois dessins : la colonne, les onglets du haut, le menu. */
function NavColonne({ m }) {
  return (
    <nav className="flex w-[168px] flex-none flex-col gap-0.5">
      {VUES.map((v, i) => (
        <React.Fragment key={v.cle}>
          {v.groupe && i === 1 && <span className="px-3 pb-1 pt-3 text-[12px] text-brume">Relances</span>}
          <button type="button" onClick={() => m.setVue(v.cle)} className={`flex h-9 items-center rounded-[10px] px-3 text-left text-[14px] ${m.vue === v.cle ? "bg-ctl font-semibold text-encre" : "text-craie hover:bg-ctl/60"}`} style={m.vue === v.cle ? undefined : { background: "transparent" }}>{v.mot}</button>
        </React.Fragment>
      ))}
    </nav>
  );
}
function NavOnglets({ m }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {VUES.map((v, i) => (
        <React.Fragment key={v.cle}>
          {i === 1 && <span className="mx-1.5 h-5 w-px bg-trait" />}
          <button type="button" onClick={() => m.setVue(v.cle)} className={`k-pastille-ronde ${m.vue === v.cle ? "" : "!text-ardoise hover:!text-encre"}`}>{v.mot}</button>
        </React.Fragment>
      ))}
    </div>
  );
}

function Ligne({ r, ici, fait, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full flex-col gap-1 border-b border-bord-doux px-3 py-3 text-left ${ici ? "bg-relief/60" : "hover:bg-relief/30"}`} style={ici ? undefined : { background: "transparent" }}>
      <span className="flex items-center gap-2"><Pastille r={r} />{r.le && <span className="text-[12px] text-ardoise">{r.le} · {r.par}</span>}{fait && <Check className="ml-auto h-3.5 w-3.5 text-menthe-texte" />}</span>
      <span className={`text-[15px] ${fait ? "text-brume line-through" : "text-encre"}`}>{r.nom}</span>
      <span className="truncate text-[13px] text-ardoise">{r.agence ? `${r.agence} · ${r.ville}` : `${r.ville} · ${r.tel}`}</span>
    </button>
  );
}
const Liste = ({ m, className = "" }) => (
  <div className={`flex flex-col border-t border-bord-doux ${className}`}>{m.V.liste.map((r) => <Ligne key={r.id} r={r} ici={r.id === m.x.id} fait={m.faits[r.id]} onClick={() => m.choisir(r.id)} />)}</div>
);

/** L'en-tête de la personne ou de l'agence, avec les gestes de la vue. */
function Tete({ m, grand = false }) {
  const x = m.x;
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col items-start gap-1">
        <Pastille r={x} />
        <span className={grand ? "text-[28px] leading-tight text-encre" : "text-[20px] text-encre"}>{x.nom}</span>
        <span className="text-[13.5px] text-ardoise">{x.agence ? `${x.agence} · ${x.ville}` : x.ville} · <span className="text-craie">{x.tel}</span></span>
      </div>
      <div className="flex gap-2">
        {m.V.geste === "appel" && <button type="button" onClick={() => m.faire(x.id)} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-4"><Phone className="h-4 w-4" />Appeler</button>}
        {m.V.geste === "mail" && <button type="button" onClick={() => m.faire(x.id)} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><Phone className="h-4 w-4" />Appeler</button>}
        <button type="button" onClick={() => m.faire(x.id)} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><ArrowRight className="h-4 w-4" />Passer</button>
      </div>
    </div>
  );
}

/** Ce qu'on sait : le résumé et les collaborateurs d'une agence, ou ce que l'agent a dit et son fil. */
function Savoir({ m }) {
  const x = m.x;
  if (!x.agence) return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1"><span className="text-[12.5px] text-brume">Résumé</span><p className="m-0 text-[14px] leading-[1.55] text-craie">{x.resume}</p><p className="m-0 text-[14px] text-encre">{x.priorite}</p></div>
      <div className="flex flex-col"><span className="pb-1 text-[12.5px] text-brume">Collaborateurs</span>
        {x.collab.map(([n, r, t]) => <div key={n} className="grid grid-cols-[1fr_auto] gap-3 border-b border-bord-doux py-2 last:border-b-0"><span className="text-[14px] text-encre">{n}<span className="block text-[12.5px] text-ardoise">{r}</span></span><span className="self-center text-[13.5px] text-craie">{t}</span></div>)}
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1"><span className="text-[12.5px] text-brume">Ce qu'il a dit · {x.le}, {x.par}</span><p className="m-0 text-[14.5px] text-craie">« {x.dit} »</p></div>
      <div className="flex flex-col"><span className="pb-1 text-[12.5px] text-brume">Avec {x.nom.split(" ")[0]}</span>{x.histo.map((h) => <span key={h} className="border-b border-bord-doux py-1.5 text-[13px] text-craie last:border-b-0">{h}</span>)}</div>
    </div>
  );
}

/** Le mail, pour les vues Mails et Fiches promises ; au pied, le champ qui le retouche. */
function LeMail({ m, sansCarte = false }) {
  const x = m.x;
  const [t, setT] = useState({ a: x.a, objet: x.objet, corps: x.corps });
  const saisie = "min-w-0 flex-1 border-0 bg-transparent p-0 text-[14.5px] text-encre outline-none";
  return (
    <div key={x.id} className="flex flex-col gap-3">
      <div className={sansCarte ? "flex flex-col" : "flex flex-col rounded-[18px] bg-surface px-5 py-2 pb-4"}>
        <label className="flex items-center gap-3 border-b border-trait py-2.5"><span className="w-12 text-[13.5px] text-brume">À</span><input value={t.a} onChange={(e) => setT({ ...t, a: e.target.value })} className={saisie} /></label>
        <label className="flex items-center gap-3 border-b border-trait py-2.5"><span className="w-12 text-[13.5px] text-brume">Objet</span><input value={t.objet} onChange={(e) => setT({ ...t, objet: e.target.value })} className={saisie} /></label>
        <textarea value={t.corps} onChange={(e) => setT({ ...t, corps: e.target.value })} rows={10} className="w-full resize-none border-0 bg-transparent p-0 pt-3 text-[14px] leading-[1.6] text-craie outline-none" />
        <div className="flex justify-end pt-2"><button type="button" onClick={() => m.faire(x.id)} disabled={!t.a} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5 disabled:opacity-40"><IconeMail className="h-4 w-4" />Envoyer</button></div>
      </div>
      <div className="flex items-center gap-2 rounded-full bg-surface py-1.5 pl-4 pr-1.5"><span className="flex-1 text-[14px] text-brume">Dis ce que tu veux changer…</span><span className="k-btn k-btn--secondaire inline-flex h-8 items-center px-3.5 text-[13px] opacity-40">Modifier</span></div>
    </div>
  );
}

/** Pendant un appel : les notes. Ici, une case à remplir, pour montrer la place qu'elles prennent. */
const Notes = () => (
  <div className="flex flex-col gap-1.5"><span className="text-[12.5px] text-brume">Notes de l'appel</span><div className="h-[120px] rounded-[14px] bg-relief px-4 py-3 text-[14px] text-brume">Ce qu'il dit, au fil de l'appel…</div></div>
);

/** A : trois colonnes fixes. La navigation, la file, le travail ; le même cadre pour les quatre vues. */
function VersionTrois() {
  const m = useVue();
  return (
    <div className="grid grid-cols-[168px_minmax(0,340px)_minmax(0,1fr)] items-start gap-6 max-lg:grid-cols-1">
      <NavColonne m={m} />
      <div className="flex flex-col gap-2"><span className="text-[13px] text-ardoise">{m.V.liste.length} {m.vue === "prospection" ? "agences à appeler · Bayonne" : "à faire aujourd'hui"}</span><Liste m={m} /></div>
      <div className="flex min-w-0 flex-col gap-5 rounded-[18px] bg-surface p-6">
        <Tete m={m} />
        <div className={`grid gap-6 ${m.V.geste === "mail" ? "grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]" : "grid-cols-1"} max-xl:grid-cols-1`}>
          <Savoir m={m} />
          {m.V.geste === "mail" ? <LeMail key={m.x.id} m={m} sansCarte /> : <Notes />}
        </div>
      </div>
    </div>
  );
}

/** B : la liste et un panneau. Les onglets en haut, la file en tableau sur toute la largeur ; un clic ouvre le travail à droite. */
function VersionPanneau() {
  const m = useVue();
  const [ouvert, setOuvert] = useState(true);
  return (
    <div className="flex flex-col gap-4">
      <NavOnglets m={m} />
      <div className={`grid items-start gap-5 ${ouvert ? "grid-cols-[minmax(0,1fr)_minmax(0,560px)]" : "grid-cols-1"} max-lg:grid-cols-1`}>
        <div className="flex flex-col border-t border-bord-doux">
          <div className="grid grid-cols-[1.3fr_1fr_1fr_0.8fr] gap-3 border-b border-bord-doux px-3 py-2 text-[12px] text-brume"><span>{m.vue === "prospection" ? "Agence" : "Agent"}</span><span>Pourquoi</span><span>Ville</span><span>Dernier contact</span></div>
          {m.V.liste.map((r) => (
            <button key={r.id} type="button" onClick={() => { m.choisir(r.id); setOuvert(true); }} className={`grid grid-cols-[1.3fr_1fr_1fr_0.8fr] items-center gap-3 border-b border-bord-doux px-3 py-3 text-left ${r.id === m.x.id && ouvert ? "bg-relief/60" : "hover:bg-relief/30"}`} style={r.id === m.x.id && ouvert ? undefined : { background: "transparent" }}>
              <span className={`truncate text-[14.5px] ${m.faits[r.id] ? "text-brume line-through" : "text-encre"}`}>{r.nom}</span>
              <span><Pastille r={r} /></span>
              <span className="text-[13px] text-ardoise">{r.ville}</span>
              <span className="text-[13px] text-ardoise">{r.le || "Jamais"}</span>
            </button>
          ))}
        </div>
        {ouvert && (
          <div className="flex min-w-0 flex-col gap-5 rounded-[18px] bg-surface p-6">
            <div className="flex justify-end"><button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:bg-ctl" style={{ background: "transparent" }}><X className="h-4 w-4" /></button></div>
            <Tete m={m} />
            <Savoir m={m} />
            {m.V.geste === "mail" ? <LeMail key={m.x.id} m={m} /> : <Notes />}
          </div>
        )}
      </div>
    </div>
  );
}

/** C : une carte à la fois. Les onglets en haut, les suivants en bandeau ; une grande carte au centre, rien d'autre. */
function VersionCarte() {
  const m = useVue();
  const i = m.V.liste.findIndex((r) => r.id === m.x.id);
  return (
    <div className="flex flex-col items-center gap-5">
      <NavOnglets m={m} />
      <div className="flex w-full max-w-[920px] flex-wrap items-center gap-2">
        <span className="text-[13px] text-ardoise">{i + 1} sur {m.V.liste.length}</span>
        {m.V.liste.map((r) => <button key={r.id} type="button" onClick={() => m.choisir(r.id)} className={`rounded-full px-3 py-1 text-[13px] ${r.id === m.x.id ? "bg-encre text-fond" : m.faits[r.id] ? "bg-ctl text-brume line-through" : "bg-ctl text-craie"}`}>{r.nom}</button>)}
      </div>
      <div className="flex w-full max-w-[920px] flex-col gap-6 rounded-[22px] bg-surface p-8">
        <Tete m={m} grand />
        <div className={`grid gap-8 ${m.V.geste === "mail" ? "grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]" : "grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"} max-lg:grid-cols-1`}>
          <Savoir m={m} />
          {m.V.geste === "mail" ? <LeMail key={m.x.id} m={m} sansCarte /> : <Notes />}
        </div>
      </div>
    </div>
  );
}

/** D : la file à gauche, une carte à onglets à droite (Appel ou Mail, Ce qu'on sait, Historique) : la carte ne change jamais de taille. */
function VersionOnglets() {
  const m = useVue();
  const [onglet, setOnglet] = useState("geste");
  const ONGLETS = [["geste", m.V.geste === "mail" ? "Mail" : "Appel"], ["savoir", m.x.agence ? "Ce qu'il a dit" : "L'agence"]];
  return (
    <div className="flex flex-col gap-4">
      <NavOnglets m={m} />
      <div className="grid grid-cols-[minmax(0,360px)_minmax(0,1fr)] items-start gap-6 max-lg:grid-cols-1">
        <Liste m={m} />
        <div className="flex min-w-0 flex-col gap-5 rounded-[18px] bg-surface p-6">
          <Tete m={m} />
          <div className="flex gap-1 border-b border-trait">
            {ONGLETS.map(([k, mot]) => <button key={k} type="button" onClick={() => setOnglet(k)} className={`-mb-px border-b-2 px-3 pb-2 text-[14px] ${onglet === k ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`} style={{ background: "transparent" }}>{mot}</button>)}
          </div>
          <div className="min-h-[360px]">{onglet === "savoir" ? <Savoir m={m} /> : m.V.geste === "mail" ? <LeMail key={m.x.id} m={m} sansCarte /> : <Notes />}</div>
        </div>
      </div>
    </div>
  );
}

const VERSIONS = [
  ["a", "A · Trois colonnes", "Toujours le même cadre : la navigation, la file, le travail. Prospection et Relances se ressemblent enfin ; la carte géante et la colonne de droite disparaissent.", VersionTrois],
  ["b", "B · Liste et panneau", "Comme le CRM : la file en tableau sur toute la largeur, la fiche s'ouvre à droite et se ferme d'une croix.", VersionPanneau],
  ["c", "C · Une carte à la fois", "Rien à côté : les suivants en bandeau, une grande carte au centre avec ce qu'on sait et le geste à faire.", VersionCarte],
  ["d", "D · Carte à onglets", "La file à gauche ; à droite une carte de taille fixe, ses onglets passent du geste (appel ou mail) à ce qu'on sait.", VersionOnglets],
];

export default function PlancheRelationLayout() {
  const user = useUser();
  const [v, setV] = useState("a");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, , phrase, V] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">Relation, la mise en page</h1>
        <span className="text-[13px] text-brume">Planche : agences et agents inventés, rien ne part</span>
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 text-[14px] text-ardoise">{phrase}</p>
      <V key={v} />
    </div>
  );
}
