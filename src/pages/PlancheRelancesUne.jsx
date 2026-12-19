import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Mail as IconeMail, MoreHorizontal, Phone } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche « une seule boîte » des Relances (19 déc. 2026, Jules, après l'avis produit : « fais-moi plusieurs
// prototypes différents de cette partie »). Les fiches promises et les relances du jour dans une même liste ; l'appel
// ou le mail devient un bouton. Cinq versions. Agents inventés, rien ne part, aucune IA.
// Réservée à l'équipe, hors menu (adresse /PlancheRelancesUne).

const MODELE = (civ, date, evoque) => `Bonjour${civ ? ` ${civ}` : ""},

Je me permets de vous recontacter au sujet de ma recherche de murs commerciaux. Nous nous étions appelés le ${date} et ${evoque}.

Pour rappel, je travaille pour un portefeuille d'investisseurs privés cherchant des murs commerciaux loués, donc n'hésitez pas à m'envoyer les biens que vous avez actuellement et je me ferai un plaisir de vous faire un retour rapide à ce sujet.

Bien à vous,`;

const FILE = [
  { id: 1, raison: "promis", nom: "Hugo Marchal", agence: "Marchal Commerce", ville: "Lyon", tel: "04 72 00 00 11", le: "11 déc.", par: "Maxime", conseil: "mail",
    dit: "J'ai deux fiches de murs loués à vous envoyer cette semaine.",
    transcription: [["Maxime", "Vous avez des murs commerciaux loués en ce moment ?"], ["Hugo", "Oui, j'en ai deux qui rentrent, une boulangerie et un opticien. Je vous envoie les fiches cette semaine."], ["Maxime", "Parfait, je vous laisse mon mail."]],
    histo: ["11 déc. · appel avec Maxime · a promis deux fiches", "11 déc. · mail de présentation parti"],
    a: "h.marchal@marchal-commerce.test", objet: "Suite à notre échange du 11 décembre", corps: MODELE("monsieur", "11 décembre", "vous m'aviez parlé de deux fiches de murs loués, une boulangerie et un opticien") },
  { id: 2, raison: "bien", nom: "Léa Fontaine", agence: "Fontaine Immobilier d'entreprise", ville: "Annecy", tel: "04 50 00 00 22", le: "7 déc.", par: "Coralie", conseil: "appel",
    dit: "Un retail park de 12 cellules à Seynod, tout est loué.",
    transcription: [["Coralie", "Qu'est-ce que vous avez en ce moment ?"], ["Léa", "Un retail park à Seynod, douze cellules, toutes louées. Le propriétaire veut tout vendre d'un coup."], ["Coralie", "Vous pouvez m'envoyer le dossier ?"], ["Léa", "Je le demande au propriétaire et je reviens vers vous."]],
    histo: ["7 déc. · appel avec Coralie · retail park cité", "Rien reçu depuis"],
    a: "lea@fontaine-ie.test", objet: "Suite à notre échange du 7 décembre", corps: MODELE("madame", "7 décembre", "vous m'aviez parlé du retail park de Seynod, douze cellules louées") },
  { id: 3, raison: "relance_a", nom: "Paul Girard", agence: "Girard & Fils", ville: "Grenoble", tel: "04 76 00 00 33", le: "28 nov.", par: "Jules", conseil: "appel",
    dit: "Nous a envoyé trois fiches depuis septembre, dont une signée.",
    transcription: [["Jules", "Merci encore pour le Carrefour City, c'est signé."], ["Paul", "Super. J'ai peut-être une pharmacie à Échirolles, le vendeur hésite."]],
    histo: ["16 sept. · fiche reçue · Carrefour City", "9 déc. · offre signée", "28 nov. · appel · pharmacie à Échirolles évoquée"],
    a: "paul@girard-fils.test", objet: "La pharmacie d'Échirolles", corps: MODELE("monsieur", "28 novembre", "vous m'aviez parlé d'une pharmacie à Échirolles dont le vendeur hésitait encore") },
  { id: 4, raison: "peut_etre", nom: "Inès Robin", agence: "Robin Transactions", ville: "Nancy", tel: "03 83 00 00 44", le: "4 déc.", par: "Nora", conseil: "mail",
    dit: "Peut-être, envoyez-moi un mail et je regarde ce que j'ai.",
    transcription: [["Nora", "Est-ce que vous avez des murs commerciaux à la vente ?"], ["Inès", "Peut-être, je ne sais pas de tête. Envoyez-moi un mail, je regarde ce que j'ai."]],
    histo: ["4 déc. · appel avec Nora · veut un mail", "4 déc. · mail de présentation parti"],
    a: "ines.robin@robin-transactions.test", objet: "Suite à notre échange du 4 décembre", corps: MODELE("madame", "4 décembre", "vous deviez regarder les murs commerciaux que vous aviez en portefeuille") },
  { id: 5, raison: "relance_b", nom: "Marc Lambert", agence: "Lambert Pro", ville: "Bordeaux", tel: "05 56 00 00 55", le: "20 nov.", par: "Maxime", conseil: "mail",
    dit: "Intéressé, rien en ce moment, à relancer dans un mois.",
    transcription: [["Maxime", "On cherche des murs loués sur Bordeaux."], ["Marc", "Rien en ce moment, rappelez-moi dans un mois."]],
    histo: ["20 nov. · appel avec Maxime · à relancer dans un mois"],
    a: "marc@lambert-pro.test", objet: "Suite à notre échange du 20 novembre", corps: MODELE("monsieur", "20 novembre", "vous n'aviez rien en portefeuille à ce moment-là") },
  { id: 6, raison: "bien", nom: "Sarah Benali", agence: "Côte Commerces", ville: "Nice", tel: "04 93 00 00 66", le: "2 déc.", par: "Coralie", conseil: "mail",
    dit: "Des murs loués en vente à la découpe, sûrement en mandat en fin d'année.",
    transcription: [["Coralie", "Vous avez des murs en ce moment ?"], ["Sarah", "Une vente à la découpe, des murs loués, je l'aurai sûrement en mandat en fin d'année."]],
    histo: ["2 déc. · appel avec Coralie · vente à la découpe évoquée"],
    a: "", objet: "Suite à notre échange du 2 décembre", corps: MODELE("madame", "2 décembre", "vous aviez évoqué des murs loués en vente à la découpe que vous auriez sûrement en mandat en fin d'année") },
  { id: 7, raison: "relance_c", nom: "Julien Morel", agence: "Morel Immo", ville: "Rennes", tel: "02 99 00 00 77", le: "12 nov.", par: "Nora", conseil: "mail",
    dit: "Fait surtout du résidentiel, parfois un local en pied d'immeuble.",
    transcription: [["Nora", "Vous faites du commerce ?"], ["Julien", "Surtout du résidentiel. Parfois un local en pied d'immeuble."]],
    histo: ["12 nov. · appel avec Nora"],
    a: "j.morel@morel-immo.test", objet: "Suite à notre échange du 12 novembre", corps: MODELE("monsieur", "12 novembre", "vous m'aviez dit avoir parfois des locaux en pied d'immeuble") },
];

const RAISONS = {
  promis: { mot: "A promis d'envoyer", chaud: true },
  bien: { mot: "Bien cité", chaud: true },
  peut_etre: { mot: "Peut-être", chaud: false },
  relance_a: { mot: "Relance A", chaud: true },
  relance_b: { mot: "Relance B", chaud: false },
  relance_c: { mot: "Relance C", chaud: false },
};
const FILTRES = [["tous", "Tous"], ["promesses", "Fiches promises"], ["relances", "Relances du jour"]];
const estPromesse = (x) => ["promis", "bien", "peut_etre"].includes(x.raison);

function useBoite() {
  const [faits, setFaits] = useState({});
  const [filtre, setFiltre] = useState("tous");
  const liste = FILE.filter((x) => filtre === "tous" || (filtre === "promesses") === estPromesse(x));
  const faire = (id, quoi) => setFaits((f) => ({ ...f, [id]: quoi }));
  const restants = liste.filter((x) => !faits[x.id]).length;
  return { faits, faire, filtre, setFiltre, liste, restants };
}

const Pastille = ({ x }) => (
  <span className={`rounded-full px-2 py-[1px] text-[12px] ${RAISONS[x.raison].chaud ? "bg-menthe text-sur-menthe" : "bg-ctl text-encre"}`}>{RAISONS[x.raison].mot}</span>
);

function Menu({ filtre, setFiltre, restants }) {
  const [ouvert, setOuvert] = useState(false);
  const [equipe, setEquipe] = useState(true);
  const ref = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (!ref.current?.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    return () => document.removeEventListener("mousedown", fermer);
  }, [ouvert]);
  const choix = (actif, mot, faire) => (
    <button key={mot} type="button" onClick={() => { faire(); setOuvert(false); }} className="flex w-full items-center justify-between gap-6 rounded-[10px] px-3 py-2 text-left text-[13.5px] text-craie hover:bg-relief" style={{ background: "transparent" }}>
      {mot}{actif && <Check className="h-3.5 w-3.5 text-encre" />}
    </button>
  );
  return (
    <div className="flex items-center gap-4">
      <span ref={ref} className="relative">
        <button type="button" onClick={() => setOuvert((v) => !v)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-trait bg-transparent px-3.5 text-[13.5px] text-craie hover:text-encre">
          {FILTRES.find(([k]) => k === filtre)[1]} · {equipe ? "Toute l'équipe" : "Mes agents"}<ChevronDown className="h-3.5 w-3.5" />
        </button>
        {ouvert && (
          <div className="absolute left-0 top-11 z-30 flex min-w-[220px] flex-col rounded-[14px] bg-surface p-1.5 shadow-lg">
            {FILTRES.map(([k, mot]) => choix(filtre === k, mot, () => setFiltre(k)))}
            <div className="mx-2 my-1 h-px bg-bord-doux" />
            {choix(!equipe, "Mes agents", () => setEquipe(false))}
            {choix(equipe, "Toute l'équipe", () => setEquipe(true))}
          </div>
        )}
      </span>
      <span className="text-[13.5px] text-ardoise">{restants} à faire</span>
    </div>
  );
}

function Transcription({ x }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-[12px] bg-relief px-3 py-2.5">
      {x.transcription.map(([qui, t], i) => <p key={i} className="m-0 text-[13px] leading-[1.5] text-craie"><span className="text-brume">{qui} : </span>{t}</p>)}
    </div>
  );
}

function Contexte({ x, grand = false }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex flex-wrap items-center gap-2"><Pastille x={x} /><span className="text-[12.5px] text-ardoise">{x.le} · {x.par}</span></span>
      <span className={grand ? "text-[22px] text-encre" : "text-[17px] text-encre"}>{x.nom}</span>
      <span className="text-[13px] text-ardoise">{x.agence} · {x.ville} · {x.tel}</span>
      <span className="text-[14px] leading-[1.5] text-craie">« {x.dit} »</span>
      <button type="button" onClick={() => setOuvert((v) => !v)} className="inline-flex w-fit items-center gap-1 p-0 text-[12.5px] text-encre" style={{ background: "transparent" }}>
        <ChevronRight className={`h-3.5 w-3.5 transition-transform ${ouvert ? "rotate-90" : ""}`} />Transcription
      </button>
      {ouvert && <Transcription x={x} />}
    </div>
  );
}

function Historique({ x }) {
  return (
    <div className="flex flex-col">
      {x.histo.map((h, i) => <span key={i} className="border-b border-bord-doux py-2 text-[13px] text-craie last:border-b-0">{h}</span>)}
    </div>
  );
}

/** Le mail : À, Objet, le texte ; Appeler, Passer, Envoyer ; le champ « Dis ce que tu veux changer » sous la carte. */
function Mail({ x, onFait, avecContexte = false, sansCarte = false }) {
  const [t, setT] = useState({ a: x.a, objet: x.objet, corps: x.corps });
  const [demande, setDemande] = useState("");
  const [vu, setVu] = useState(false);
  const ligne = "flex items-center gap-3 border-b border-trait py-2.5";
  const saisie = "min-w-0 flex-1 border-0 bg-transparent p-0 text-[14.5px] text-encre outline-none";
  return (
    <div className="flex flex-col gap-3">
      <div className={sansCarte ? "flex flex-col" : "flex flex-col rounded-[18px] bg-surface px-6 py-3 pb-5"}>
        {avecContexte && <div className="border-b border-trait pb-4 pt-2"><Contexte x={x} /></div>}
        <label className={ligne}><span className="w-12 text-[13.5px] text-brume">À</span><input value={t.a} onChange={(e) => setT({ ...t, a: e.target.value })} className={saisie} /></label>
        <label className={ligne}><span className="w-12 text-[13.5px] text-brume">Objet</span><input value={t.objet} onChange={(e) => setT({ ...t, objet: e.target.value })} className={saisie} /></label>
        <textarea value={t.corps} onChange={(e) => setT({ ...t, corps: e.target.value })} rows={11} className="w-full resize-y border-0 bg-transparent p-0 pt-4 text-[14.5px] leading-[1.65] text-craie outline-none" />
        <div className="flex items-center justify-end gap-2 pt-4">
          <button type="button" onClick={() => onFait("appel")} className={`k-btn ${x.conseil === "appel" ? "k-btn--principal" : "k-btn--secondaire"} inline-flex h-10 items-center gap-1.5 px-4`}><Phone className="h-4 w-4" />Appeler</button>
          <button type="button" onClick={() => onFait("passe")} className="k-btn k-btn--secondaire inline-flex h-10 items-center px-4">Passer</button>
          <button type="button" onClick={() => onFait("mail")} disabled={!t.a} className={`k-btn ${x.conseil === "mail" ? "k-btn--principal" : "k-btn--secondaire"} inline-flex h-10 items-center gap-1.5 px-5 disabled:opacity-40`}><IconeMail className="h-4 w-4" />Envoyer</button>
        </div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (demande.trim()) { setVu(true); setDemande(""); } }} className="flex items-center gap-2 rounded-full bg-surface py-1.5 pl-4 pr-1.5">
        <input value={demande} onChange={(e) => setDemande(e.target.value)} placeholder="Dis ce que tu veux changer : plus court, parle de son local…" className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] text-encre outline-none placeholder:text-brume" />
        <button type="submit" disabled={!demande.trim()} className="k-btn k-btn--secondaire inline-flex h-8 items-center px-3.5 text-[13px] disabled:opacity-40">Modifier</button>
      </form>
      {vu && <p className="m-0 text-[12.5px] text-brume">Dans la vraie page, le mail se réécrit ici.</p>}
    </div>
  );
}

const MOT_FAIT = { mail: "Mail envoyé", appel: "Appelé", passe: "Passé" };

function Ligne({ x, ici, fait, onClick, rang }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full flex-col gap-1 border-b border-bord-doux px-3 py-3.5 text-left ${ici ? "bg-relief/60" : "hover:bg-relief/30"}`} style={ici ? undefined : { background: "transparent" }}>
      <span className="flex items-center gap-2">
        <span className="text-[12px] tabular-nums text-brume">{rang}</span><Pastille x={x} /><span className="text-[12px] text-ardoise">{x.le} · {x.par}</span>
        {fait && <span className="ml-auto flex items-center gap-1 text-[12px] text-menthe-texte"><Check className="h-3.5 w-3.5" />{MOT_FAIT[fait]}</span>}
      </span>
      <span className={`text-[15px] ${fait ? "text-brume line-through" : "text-encre"}`}>{x.nom}</span>
      <span className="truncate text-[13px] text-ardoise">{x.agence} · {x.ville}</span>
      <span className="truncate text-[13px] text-craie">« {x.dit} »</span>
    </button>
  );
}

function useChoix(b) {
  const [id, setId] = useState(b.liste[0]?.id);
  const x = b.liste.find((r) => r.id === id) || b.liste[0];
  const fait = (quoi) => {
    b.faire(x.id, quoi);
    const i = b.liste.findIndex((r) => r.id === x.id);
    const suiv = [...b.liste.slice(i + 1), ...b.liste.slice(0, i)].find((r) => !b.faits[r.id] && r.id !== x.id);
    if (suiv) setId(suiv.id);
  };
  return [x, setId, fait];
}

const Fait = ({ quoi }) => <p className="m-0 rounded-[18px] bg-surface px-6 py-5 text-[14px] text-ardoise"><Check className="mr-2 inline h-4 w-4 text-menthe-texte" />{MOT_FAIT[quoi]}.</p>;

/** A : deux colonnes. Les lignes à gauche ; à droite le contexte en tête de la carte, puis le mail. */
function VersionDeux() {
  const b = useBoite();
  const [x, setId, fait] = useChoix(b);
  return (
    <div className="flex flex-col gap-4">
      <Menu {...b} />
      <div className="grid grid-cols-[minmax(0,460px)_minmax(0,1fr)] items-start gap-5 max-lg:grid-cols-1">
        <div className="flex flex-col border-t border-bord-doux">{b.liste.map((r, n) => <Ligne key={r.id} x={r} rang={n + 1} ici={r.id === x?.id} fait={b.faits[r.id]} onClick={() => setId(r.id)} />)}</div>
        {x && (b.faits[x.id] ? <Fait quoi={b.faits[x.id]} /> : <Mail key={x.id} x={x} onFait={fait} avecContexte />)}
      </div>
    </div>
  );
}

/** B : trois colonnes. Les lignes, le mail au centre, ce qu'on sait de l'agent à droite (ce qu'il a dit, l'appel, le fil). */
function VersionTrois() {
  const b = useBoite();
  const [x, setId, fait] = useChoix(b);
  return (
    <div className="flex flex-col gap-4">
      <Menu {...b} />
      <div className="grid grid-cols-[minmax(0,340px)_minmax(0,1fr)_minmax(0,320px)] items-start gap-5 max-xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)] max-lg:grid-cols-1">
        <div className="flex flex-col border-t border-bord-doux">{b.liste.map((r, n) => <Ligne key={r.id} x={r} rang={n + 1} ici={r.id === x?.id} fait={b.faits[r.id]} onClick={() => setId(r.id)} />)}</div>
        {x && (b.faits[x.id] ? <Fait quoi={b.faits[x.id]} /> : <Mail key={x.id} x={x} onFait={fait} />)}
        {x && (
          <div className="flex flex-col gap-4 max-xl:hidden">
            <Contexte key={x.id} x={x} />
            <div className="flex flex-col gap-1"><span className="text-[12.5px] text-brume">Avec {x.nom.split(" ")[0]}</span><Historique x={x} /></div>
          </div>
        )}
      </div>
    </div>
  );
}

/** C : une seule colonne. La ligne s'ouvre sur place (contexte et mail), se referme faite, la suivante s'ouvre. Va au téléphone. */
function VersionDepliee() {
  const b = useBoite();
  const [x, setId, fait] = useChoix(b);
  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col gap-4">
      <Menu {...b} />
      <div className="flex flex-col border-t border-bord-doux">
        {b.liste.map((r, n) => (r.id === x?.id && !b.faits[r.id]
          ? <div key={r.id} className="flex flex-col gap-4 border-b border-bord-doux bg-relief/30 px-3 py-5"><Contexte x={r} /><Mail x={r} onFait={fait} /></div>
          : <Ligne key={r.id} x={r} rang={n + 1} ici={false} fait={b.faits[r.id]} onClick={() => setId(r.id)} />))}
      </div>
    </div>
  );
}

/** D : le focus. Pas de liste : les suivants en haut, un agent à la fois en grand, son contexte à gauche, le mail à droite. */
function VersionFocus() {
  const b = useBoite();
  const [x, setId, fait] = useChoix(b);
  const faits = b.liste.filter((r) => b.faits[r.id]).length;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Menu {...b} />
        <span className="flex items-center gap-3 text-[13.5px] text-ardoise">{faits} / {b.liste.length}
          <span className="flex gap-1">{b.liste.map((r) => <button key={r.id} type="button" title={r.nom} onClick={() => setId(r.id)} className={`h-1.5 w-6 rounded-full ${b.faits[r.id] ? "bg-menthe" : r.id === x?.id ? "bg-encre" : "bg-relief"}`} />)}</span>
        </span>
      </div>
      {x && (b.faits[x.id] ? <Fait quoi={b.faits[x.id]} /> : (
        <div key={x.id} className="grid grid-cols-[minmax(0,380px)_minmax(0,1fr)] items-start gap-6 max-lg:grid-cols-1">
          <div className="flex flex-col gap-5 pt-2">
            <Contexte x={x} grand />
            <div className="flex flex-col gap-1"><span className="text-[12.5px] text-brume">Avec {x.nom.split(" ")[0]}</span><Historique x={x} /></div>
          </div>
          <Mail x={x} onFait={fait} />
        </div>
      ))}
    </div>
  );
}

/** E : par geste. Deux listes côte à côte, « À appeler » et « À écrire », rangées par ce qu'on conseille ; la fiche s'ouvre en dessous. */
function VersionGeste() {
  const b = useBoite();
  const [x, setId, fait] = useChoix(b);
  const colonne = (titre, quoi, Icone) => {
    const rs = b.liste.filter((r) => r.conseil === quoi);
    return (
      <div className="flex flex-col">
        <span className="flex items-center gap-2 pb-2 text-[15px] text-encre"><Icone className="h-4 w-4 text-ardoise" />{titre}<span className="text-[13px] text-brume">{rs.filter((r) => !b.faits[r.id]).length}</span></span>
        <div className="flex flex-col border-t border-bord-doux">{rs.map((r) => <Ligne key={r.id} x={r} rang={b.liste.indexOf(r) + 1} ici={r.id === x?.id} fait={b.faits[r.id]} onClick={() => setId(r.id)} />)}</div>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <Menu {...b} />
      <div className="grid grid-cols-2 items-start gap-6 max-lg:grid-cols-1">
        {colonne("À appeler", "appel", Phone)}
        {colonne("À écrire", "mail", IconeMail)}
      </div>
      {x && (b.faits[x.id] ? <Fait quoi={b.faits[x.id]} /> : (
        <div key={x.id} className="grid grid-cols-[minmax(0,380px)_minmax(0,1fr)] items-start gap-6 border-t border-bord-doux pt-5 max-lg:grid-cols-1">
          <Contexte x={x} />
          <Mail x={x} onFait={fait} />
        </div>
      ))}
    </div>
  );
}

const VERSIONS = [
  ["a", "A · Deux colonnes", "Les lignes à gauche ; à droite, le contexte en tête de la carte, puis le mail. Ma recommandation.", VersionDeux],
  ["b", "B · Trois colonnes", "Les lignes, le mail au centre, et à droite ce qu'on sait de l'agent : ce qu'il a dit, la transcription, le fil.", VersionTrois],
  ["c", "C · La liste qui se déplie", "Une seule colonne : la ligne s'ouvre sur place, se referme faite, la suivante s'ouvre. La même au téléphone.", VersionDepliee],
  ["d", "D · Un agent à la fois", "Pas de liste : la barre des agents du jour en haut, un seul agent en grand, son contexte à gauche, le mail à droite.", VersionFocus],
  ["e", "E · Par geste", "Deux listes côte à côte, « À appeler » et « À écrire » ; l'agent choisi s'ouvre dessous.", VersionGeste],
];

export default function PlancheRelancesUne() {
  const user = useUser();
  const [v, setV] = useState("a");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, , phrase, V] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">Relances</h1>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-brume"><MoreHorizontal className="h-4 w-4" />Planche : agents inventés, rien ne part</span>
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 text-[14px] text-ardoise">{phrase}</p>
      <V key={v} />
    </div>
  );
}
