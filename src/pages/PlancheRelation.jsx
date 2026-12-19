import React, { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, Mail as IconeMail, Phone, Search } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche du module Relation (19 déc. 2026, Jules : « revoir l'espace Relation, pas le design, comment c'est organisé :
// les relances, la prospection, comment ils interagissent ; donne-moi plusieurs possibilités, que je décide »).
// Cinq organisations, toutes cliquables : appeler, écrire, simuler une fiche reçue, et voir où l'agent passe ensuite.
// Agents inventés, rien ne part, aucune IA. Réservée à l'équipe, hors menu (adresse /PlancheRelation).

const DEPART = [
  { id: 1, nom: "Hugo Marchal", agence: "Marchal Commerce", ville: "Lyon", etat: "relance", raison: "promis", du: 0, par: "Maxime", dit: "J'ai deux fiches de murs loués à vous envoyer cette semaine.", histo: ["11 déc. · appel · a promis deux fiches"] },
  { id: 2, nom: "Léa Fontaine", agence: "Fontaine Immobilier d'entreprise", ville: "Lyon", etat: "relance", raison: "bien", du: 0, par: "Coralie", dit: "Un retail park de 12 cellules, tout est loué.", histo: ["7 déc. · appel · retail park cité"] },
  { id: 3, nom: "Paul Girard", agence: "Girard & Fils", ville: "Lyon", etat: "actif", fiches: 3, derniere: "il y a 12 j", par: "Jules", dit: "Trois fiches depuis septembre, une signée.", histo: ["16 sept. · fiche reçue", "9 déc. · offre signée"] },
  { id: 4, nom: "Agence Bellecour", agence: "Agence Bellecour", ville: "Lyon", etat: "inconnu", standard: "04 78 00 00 04", histo: [] },
  { id: 5, nom: "Rhône Commerces", agence: "Rhône Commerces", ville: "Lyon", etat: "inconnu", standard: "04 78 00 00 05", histo: [] },
  { id: 6, nom: "Inès Robin", agence: "Robin Transactions", ville: "Nice", etat: "relance", raison: "peut_etre", du: 0, par: "Nora", dit: "Peut-être, envoyez-moi un mail.", histo: ["4 déc. · appel · veut un mail"] },
  { id: 7, nom: "Sarah Benali", agence: "Côte Commerces", ville: "Nice", etat: "relance", raison: "a", du: 0, par: "Coralie", dit: "Des murs loués en vente à la découpe en fin d'année.", histo: ["2 déc. · appel · vente à la découpe"] },
  { id: 8, nom: "Riviera Pro", agence: "Riviera Pro", ville: "Nice", etat: "inconnu", standard: "04 93 00 00 08", histo: [] },
  { id: 9, nom: "Nadia Costa", agence: "Azur Locaux", ville: "Nice", etat: "actif", fiches: 1, derniere: "il y a 64 j", par: "Maxime", dit: "Une fiche en octobre, rien depuis.", histo: ["15 oct. · fiche reçue"] },
  { id: 10, nom: "Marc Lambert", agence: "Lambert Pro", ville: "Bordeaux", etat: "relance", raison: "b", du: 3, par: "Maxime", dit: "Rien en ce moment, à relancer dans un mois.", histo: ["20 nov. · appel · plus tard"] },
  { id: 11, nom: "Julien Morel", agence: "Morel Immo", ville: "Bordeaux", etat: "relance", raison: "nouveau", du: 0, par: "Nora", dit: "Ajouté depuis une annonce de murs loués à Mérignac.", histo: ["17 déc. · ajouté par l'extension"] },
  { id: 12, nom: "Garonne Immobilier", agence: "Garonne Immobilier", ville: "Bordeaux", etat: "inconnu", standard: "05 56 00 00 12", histo: [] },
  { id: 13, nom: "Chartrons Commerce", agence: "Chartrons Commerce", ville: "Bordeaux", etat: "inconnu", standard: "05 56 00 00 13", histo: [] },
];

const RAISONS = {
  promis: ["A promis d'envoyer", true], bien: ["Bien cité", true], peut_etre: ["Peut-être", false], a: ["Relance A", true],
  b: ["Relance B", false], c: ["Relance C", false], nouveau: ["Nouveau", false], silencieux: ["Silencieux", true],
};
const ETAPES = { inconnu: "À prospecter", relance: "En relance", actif: "Envoie des fiches", ecarte: "Écarté" };
const VILLES = ["Lyon", "Nice", "Bordeaux"];
const prenomDe = (n) => n.split(" ")[0];

// Les règles qui font passer un agent d'une étape à l'autre : c'est ce que la planche montre, quelle que soit la version.
function useModule() {
  const [agents, setAgents] = useState(DEPART);
  const [bouge, setBouge] = useState(null);
  const maj = (id, champs, phrase, histo) => {
    setAgents((as) => as.map((a) => (a.id === id ? { ...a, ...champs, histo: [`aujourd'hui · ${histo}`, ...a.histo] } : a)));
    setBouge(phrase);
  };
  const act = {
    issue: (a, issue) => {
      if (issue === "interesse") maj(a.id, { etat: "relance", raison: "a", du: 7, dit: "Intéressé, à relancer." }, `${a.nom} passe en Relances (A, dans 7 jours).`, "appel · intéressé");
      if (issue === "mail") maj(a.id, { etat: "relance", raison: "peut_etre", du: 7, dit: "Veut un mail." }, `${a.nom} passe en Relances (Peut-être, dans 7 jours).`, "appel · veut un mail");
      if (issue === "murs") maj(a.id, { etat: "relance", raison: "promis", du: 3, dit: "A des murs, va envoyer." }, `${a.nom} passe en Relances (A promis, dans 3 jours).`, "appel · a des murs");
      if (issue === "non") maj(a.id, { etat: "ecarte" }, `${a.nom} est écarté.`, "appel · pas intéressé");
      if (issue === "repondeur") maj(a.id, { du: 1 }, `${a.nom} : répondeur, il revient demain.`, "répondeur");
    },
    envoye: (a) => maj(a.id, { du: 14, raison: a.raison === "nouveau" ? "b" : a.raison }, `Mail parti à ${a.nom}. Prochaine relance dans 14 jours.`, "mail de relance"),
    appele: (a) => maj(a.id, { du: 14 }, `${a.nom} appelé. Prochaine relance dans 14 jours.`, "appel de relance"),
    fiche: (a) => maj(a.id, { etat: "actif", fiches: (a.fiches || 0) + 1, derniere: "aujourd'hui", raison: null }, `Fiche reçue de ${a.nom} : il passe dans Mes agents.`, "fiche reçue"),
    silence: (a) => maj(a.id, { etat: "relance", raison: "silencieux", du: 0 }, `${a.nom} n'envoie plus rien depuis 60 jours : il revient en Relances.`, "60 jours sans fiche"),
  };
  const aujourdhui = (a) => (a.etat === "relance" && a.du === 0) || (a.etat === "actif" && a.derniere === "il y a 64 j");
  return { agents, act, bouge, aujourdhui };
}

const Pastille = ({ a }) => {
  if (a.etat === "relance") { const [mot, chaud] = RAISONS[a.raison]; return <span className={`rounded-full px-2 py-[1px] text-[12px] ${chaud ? "bg-menthe text-sur-menthe" : "bg-ctl text-encre"}`}>{mot}</span>; }
  return <span className="rounded-full bg-ctl px-2 py-[1px] text-[12px] text-encre">{ETAPES[a.etat]}</span>;
};

const Quand = ({ a }) => (a.etat === "relance" ? <span className="text-[12px] text-ardoise">{a.du === 0 ? "aujourd'hui" : `dans ${a.du} j`}</span>
  : a.etat === "actif" ? <span className="text-[12px] text-ardoise">{a.fiches} fiche{a.fiches > 1 ? "s" : ""} · {a.derniere}</span> : null);

function Ligne({ a, ici, onClick, sansVille = false }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full flex-col gap-1 border-b border-bord-doux px-3 py-3 text-left ${ici ? "bg-relief/60" : "hover:bg-relief/30"}`} style={ici ? undefined : { background: "transparent" }}>
      <span className="flex flex-wrap items-center gap-2"><Pastille a={a} /><Quand a={a} />{!sansVille && <span className="ml-auto text-[12px] text-brume">{a.ville}</span>}</span>
      <span className="text-[15px] text-encre">{a.nom}</span>
      <span className="truncate text-[13px] text-ardoise">{a.etat === "inconnu" ? `Standard ${a.standard}` : a.dit}</span>
    </button>
  );
}

function Liste({ agents, choisi, setChoisi, vide = "Personne ici.", sansVille }) {
  if (!agents.length) return <p className="m-0 border-t border-bord-doux px-3 py-4 text-[13.5px] text-brume">{vide}</p>;
  return <div className="flex flex-col border-t border-bord-doux">{agents.map((a) => <Ligne key={a.id} a={a} ici={a.id === choisi} onClick={() => setChoisi(a.id)} sansVille={sansVille} />)}</div>;
}

/** La fiche de l'agent : qui, où il en est, et les gestes de son étape. */
function Fiche({ a, act }) {
  const [appel, setAppel] = useState(false);
  if (!a) return <p className="m-0 rounded-[18px] bg-surface px-6 py-5 text-[14px] text-ardoise">Choisis un agent.</p>;
  const bouton = (mot, faire, principal = false, Icone = null) => (
    <button key={mot} type="button" onClick={() => { faire(); setAppel(false); }} className={`k-btn ${principal ? "k-btn--principal" : "k-btn--secondaire"} inline-flex h-10 items-center gap-1.5 px-4`}>{Icone && <Icone className="h-4 w-4" />}{mot}</button>
  );
  const issues = a.etat === "inconnu"
    ? [["Intéressé", "interesse"], ["Veut un mail", "mail"], ["A des murs", "murs"], ["Répondeur", "repondeur"], ["Pas intéressé", "non"]]
    : [["Va envoyer", "murs"], ["Toujours intéressé", "interesse"], ["Répondeur", "repondeur"], ["Plus intéressé", "non"]];
  return (
    <div key={a.id} className="flex flex-col gap-4 rounded-[18px] bg-surface px-6 py-5">
      <div className="flex flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2"><Pastille a={a} /><Quand a={a} />{a.par && <span className="text-[12px] text-brume">· {a.par}</span>}</span>
        <span className="text-[20px] text-encre">{a.nom}</span>
        <span className="text-[13px] text-ardoise">{a.agence} · {a.ville}</span>
        {a.dit && <span className="text-[14px] text-craie">« {a.dit} »</span>}
      </div>
      {a.etat === "relance" && (
        <div className="rounded-[14px] bg-relief px-4 py-3 text-[13.5px] leading-[1.55] text-craie">
          <span className="block text-brume">Suite à notre échange</span>
          Bonjour, je me permets de vous recontacter au sujet de ma recherche de murs commerciaux…
        </div>
      )}
      {appel ? (
        <div className="flex flex-col gap-2">
          <span className="text-[13px] text-brume">Comment s'est passé l'appel ?</span>
          <div className="flex flex-wrap gap-2">{issues.map(([mot, k]) => bouton(mot, () => act.issue(a, k)))}</div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {a.etat === "inconnu" && bouton("Appeler", () => setAppel(true), true, Phone)}
          {a.etat === "relance" && <>{bouton("Envoyer", () => act.envoye(a), true, IconeMail)}<button type="button" onClick={() => setAppel(true)} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><Phone className="h-4 w-4" />Appeler</button></>}
          {a.etat === "actif" && bouton("Appeler", () => act.appele(a), false, Phone)}
        </div>
      )}
      {a.etat !== "inconnu" && a.etat !== "ecarte" && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-trait pt-3 text-[12.5px]">
          <span className="text-brume">Simuler :</span>
          {a.etat === "relance" && <button type="button" onClick={() => act.fiche(a)} className="p-0 text-encre underline-offset-2 hover:underline" style={{ background: "transparent" }}>une fiche reçue</button>}
          {a.etat === "actif" && <button type="button" onClick={() => act.silence(a)} className="p-0 text-encre underline-offset-2 hover:underline" style={{ background: "transparent" }}>60 jours sans fiche</button>}
        </div>
      )}
      {a.histo.length > 0 && (
        <div className="flex flex-col">
          <span className="pb-1 text-[12.5px] text-brume">Avec {prenomDe(a.nom)}</span>
          {a.histo.map((h, i) => <span key={i} className="border-b border-bord-doux py-1.5 text-[13px] text-craie last:border-b-0">{h}</span>)}
        </div>
      )}
    </div>
  );
}

const Bouge = ({ m }) => (m.bouge ? <p className="m-0 flex items-center gap-2 rounded-full bg-relief px-4 py-2 text-[13.5px] text-encre"><ArrowRight className="h-4 w-4 text-menthe-texte" />{m.bouge}</p> : <p className="m-0 px-4 py-2 text-[13.5px] text-brume">Appelle, écris ou simule une fiche : la ligne dit où l'agent passe.</p>);

const Titres = ({ items, ici, setIci }) => (
  <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
    {items.map(([k, mot, n]) => (
      <button key={k} type="button" onClick={() => setIci(k)} className={`p-0 text-[24px] ${ici === k ? "text-encre" : "text-brume hover:text-craie"}`} style={{ background: "transparent" }}>
        {mot}{n != null && <span className="ml-1.5 align-top text-[13px] text-ardoise">{n}</span>}
      </button>
    ))}
  </div>
);

/** A : trois étapes. Prospection, Relances, Mes agents ; chaque agent est à un seul endroit. */
function VersionEtapes() {
  const m = useModule();
  const [ici, setIci] = useState("relance");
  const [choisi, setChoisi] = useState(null);
  const liste = m.agents.filter((a) => a.etat === ici).sort((p, q) => (p.du ?? 0) - (q.du ?? 0));
  const a = m.agents.find((x) => x.id === choisi);
  return (
    <div className="flex flex-col gap-4">
      <Titres ici={ici} setIci={setIci} items={[["inconnu", "Prospection", m.agents.filter((x) => x.etat === "inconnu").length], ["relance", "Relances", m.agents.filter((x) => x.etat === "relance" && x.du === 0).length], ["actif", "Mes agents", m.agents.filter((x) => x.etat === "actif").length]]} />
      <Bouge m={m} />
      <div className="grid grid-cols-[minmax(0,440px)_minmax(0,1fr)] items-start gap-5 max-lg:grid-cols-1">
        <Liste agents={liste} choisi={choisi} setChoisi={setChoisi} />
        <Fiche a={a} act={m.act} />
      </div>
    </div>
  );
}

/** B : ma journée. Une seule file : les relances du jour d'abord, puis des agences à prospecter ; Suivant. */
function VersionJournee() {
  const m = useModule();
  const file = useMemo(() => [
    ...m.agents.filter((a) => m.aujourdhui(a)).sort((p, q) => (RAISONS[q.raison]?.[1] ? 1 : 0) - (RAISONS[p.raison]?.[1] ? 1 : 0)),
    ...m.agents.filter((a) => a.etat === "inconnu").slice(0, 4),
  ], [m.agents]);
  const [choisi, setChoisi] = useState(null);
  const a = m.agents.find((x) => x.id === choisi) || file[0];
  const fait = m.agents.length - file.length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4"><span className="text-[24px] text-encre">Ma journée</span><span className="text-[13.5px] text-ardoise">{file.length} à faire · les relances d'abord, puis la prospection</span></div>
      <Bouge m={m} />
      <div className="grid grid-cols-[minmax(0,440px)_minmax(0,1fr)] items-start gap-5 max-lg:grid-cols-1">
        <div className="flex flex-col">
          <Liste agents={file} choisi={a?.id} setChoisi={setChoisi} vide="Journée finie." />
          <span className="px-3 pt-3 text-[12.5px] text-brume">{fait} agents hors de la journée (plus tard, envoient déjà, écartés)</span>
        </div>
        <Fiche a={a} act={m.act} />
      </div>
    </div>
  );
}

/** C : le tableau par étape. Des colonnes, l'agent glisse de l'une à l'autre quand on agit ; sa fiche s'ouvre à droite. */
function VersionTableau() {
  const m = useModule();
  const [choisi, setChoisi] = useState(null);
  const a = m.agents.find((x) => x.id === choisi);
  const cols = [["inconnu", "À prospecter"], ["relance", "En relance"], ["actif", "Envoient des fiches"], ["ecarte", "Écartés"]];
  return (
    <div className="flex flex-col gap-4">
      <Bouge m={m} />
      <div className={`grid items-start gap-5 ${a ? "grid-cols-[minmax(0,1fr)_minmax(0,400px)]" : "grid-cols-1"} max-lg:grid-cols-1`}>
        <div className="grid grid-cols-4 gap-4 max-md:grid-cols-1">
          {cols.map(([k, mot]) => {
            const as = m.agents.filter((x) => x.etat === k);
            return (
              <div key={k} className="flex min-w-0 flex-col gap-2">
                <span className="text-[14px] text-encre">{mot} <span className="text-[12.5px] text-brume">{as.length}</span></span>
                {as.map((x) => (
                  <button key={x.id} type="button" onClick={() => setChoisi(x.id)} className={`flex flex-col gap-1 rounded-[14px] px-3 py-2.5 text-left ${x.id === choisi ? "bg-relief" : "bg-surface hover:bg-relief/60"}`}>
                    <span className="flex flex-wrap items-center gap-1.5">{k === "relance" && <Pastille a={x} />}<Quand a={x} /></span>
                    <span className="truncate text-[14px] text-encre">{x.nom}</span>
                    <span className="text-[12px] text-brume">{x.ville}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        {a && <Fiche a={a} act={m.act} />}
      </div>
    </div>
  );
}

/** D : par ville. On choisit sa ville ; dedans, trois parties : à appeler, à relancer, ils envoient. */
function VersionVille() {
  const m = useModule();
  const [ville, setVille] = useState("Lyon");
  const [choisi, setChoisi] = useState(null);
  const a = m.agents.find((x) => x.id === choisi);
  const dans = m.agents.filter((x) => x.ville === ville);
  const partie = (titre, as, vide) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-[15px] text-encre">{titre} <span className="text-[12.5px] text-brume">{as.length}</span></span>
      <Liste agents={as} choisi={choisi} setChoisi={setChoisi} vide={vide} sansVille />
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="relative">
          <select value={ville} onChange={(e) => { setVille(e.target.value); setChoisi(null); }} className="h-9 appearance-none rounded-full border border-trait bg-transparent pl-3.5 pr-8 text-[13.5px] text-craie outline-none">
            {VILLES.map((v) => <option key={v}>{v}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-ardoise" />
        </span>
        <span className="text-[13.5px] text-ardoise">Tout ce qui se passe dans la ville, sur une page</span>
      </div>
      <Bouge m={m} />
      <div className="grid grid-cols-[minmax(0,440px)_minmax(0,1fr)] items-start gap-5 max-lg:grid-cols-1">
        <div className="flex flex-col gap-6">
          {partie("À relancer", dans.filter((x) => x.etat === "relance").sort((p, q) => p.du - q.du), "Aucune relance dans cette ville.")}
          {partie("À prospecter", dans.filter((x) => x.etat === "inconnu"), "Toutes les agences sont appelées.")}
          {partie("Ils envoient", dans.filter((x) => x.etat === "actif"), "Personne encore.")}
        </div>
        <Fiche a={a} act={m.act} />
      </div>
    </div>
  );
}

/** E : tous les agents, un tableau. Une recherche, un filtre ; chaque ligne dit son étape et sa prochaine action. */
function VersionTous() {
  const m = useModule();
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState("jour");
  const [choisi, setChoisi] = useState(null);
  const a = m.agents.find((x) => x.id === choisi);
  const FILTRES = [["jour", "À faire aujourd'hui"], ["relance", "En relance"], ["actif", "Envoient"], ["inconnu", "À prospecter"], ["tous", "Tous"]];
  const as = m.agents.filter((x) => (filtre === "tous" || (filtre === "jour" ? m.aujourdhui(x) : x.etat === filtre)) && `${x.nom} ${x.agence} ${x.ville}`.toLowerCase().includes(q.toLowerCase()));
  const prochaine = (x) => (x.etat === "inconnu" ? "Premier appel" : x.etat === "relance" ? (x.du === 0 ? "Relancer aujourd'hui" : `Relancer dans ${x.du} j`) : x.etat === "actif" ? (x.derniere === "il y a 64 j" ? "Silencieux : relancer aujourd'hui" : "Rien, il envoie") : "Aucune");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-9 w-[280px] items-center gap-2 rounded-full border border-trait px-3.5"><Search className="h-4 w-4 text-ardoise" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Agent, agence, ville" className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13.5px] text-encre outline-none" /></label>
        {FILTRES.map(([k, mot]) => <button key={k} type="button" onClick={() => setFiltre(k)} className={`k-pastille-ronde ${filtre === k ? "" : "!text-ardoise hover:!text-encre"}`}>{mot}</button>)}
      </div>
      <Bouge m={m} />
      <div className={`grid items-start gap-5 ${a ? "grid-cols-[minmax(0,1fr)_minmax(0,400px)]" : "grid-cols-1"} max-lg:grid-cols-1`}>
        <div className="flex flex-col border-t border-bord-doux">
          <div className="grid grid-cols-[1.4fr_1fr_0.8fr_1fr] gap-3 border-b border-bord-doux px-3 py-2 text-[12px] text-brume max-md:hidden"><span>Agent</span><span>Étape</span><span>Ville</span><span>Prochaine action</span></div>
          {as.map((x) => (
            <button key={x.id} type="button" onClick={() => setChoisi(x.id)} className={`grid grid-cols-[1.4fr_1fr_0.8fr_1fr] items-center gap-3 border-b border-bord-doux px-3 py-2.5 text-left max-md:grid-cols-1 ${x.id === choisi ? "bg-relief/60" : "hover:bg-relief/30"}`} style={x.id === choisi ? undefined : { background: "transparent" }}>
              <span className="truncate text-[14px] text-encre">{x.nom}</span>
              <span><Pastille a={x} /></span>
              <span className="text-[13px] text-ardoise">{x.ville}</span>
              <span className={`text-[13px] ${prochaine(x).includes("aujourd'hui") ? "text-encre" : "text-ardoise"}`}>{prochaine(x)}</span>
            </button>
          ))}
          {!as.length && <p className="m-0 px-3 py-4 text-[13.5px] text-brume">Personne.</p>}
        </div>
        {a && <Fiche a={a} act={m.act} />}
      </div>
    </div>
  );
}

const VERSIONS = [
  ["a", "A · Trois étapes", "Prospection, Relances, Mes agents : un titre par étape de la relation. Chaque agent est à un seul endroit et passe au suivant tout seul.", VersionEtapes],
  ["b", "B · Ma journée", "Une seule file : les relances du jour d'abord, puis des agences à prospecter. Rien à choisir, on fait la suivante.", VersionJournee],
  ["c", "C · Le tableau", "Les étapes en colonnes, comme un tableau de deals : on voit tout le monde, l'agent change de colonne quand on agit.", VersionTableau],
  ["d", "D · Par ville", "On choisit sa ville ; dedans, à relancer, à prospecter et ceux qui envoient, sur une page.", VersionVille],
  ["e", "E · Tous les agents", "Un tableau de tous les agents avec leur étape et leur prochaine action ; « À faire aujourd'hui » par défaut.", VersionTous],
];

export default function PlancheRelation() {
  const user = useUser();
  const [v, setV] = useState("a");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, , phrase, V] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">Relation</h1>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-brume"><Check className="h-4 w-4" />Planche : agents inventés, rien ne part</span>
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 text-[14px] text-ardoise">{phrase}</p>
      <V key={v} />
    </div>
  );
}
