import React, { useState } from "react";
import { useUser } from "@/components/providers/UserProvider";

// La planche des onglets du module Relation (19 déc. 2026, Jules : « mets Prospection et Relances aussi de la même
// manière [en onglets], et Appels, Mails, Fiches promises peut-être différemment ; fais une planche à part »).
// En haut, Prospection et Relances en onglets soulignés ; cinq façons de montrer le second niveau de Relances.
// La page réelle (/Relances, version D) n'est pas touchée. Agents inventés, rien ne part, aucune IA.
// Réservée à l'équipe, hors menu (adresse /PlancheOngletsRelation).

const MODELE = (civ, date, evoque) => `Bonjour${civ ? ` ${civ}` : ""},

Je me permets de vous recontacter au sujet de ma recherche de murs commerciaux. Nous nous étions appelés le ${date} et ${evoque}.

Pour rappel, je travaille pour un portefeuille d'investisseurs privés cherchant des murs commerciaux loués, donc n'hésitez pas à m'envoyer les biens que vous avez actuellement et je me ferai un plaisir de vous faire un retour rapide à ce sujet.

Bien à vous,`;

const AGENCES = [
  { id: "a1", nom: "Adour Immobilier d'entreprise", sous: "Bayonne · 05 59 00 00 01", note: "Jamais contactée", dit: "Vend des murs loués en centre-ville." },
  { id: "a2", nom: "Basque Commerces", sous: "Bayonne · 05 59 00 00 02", note: "Jamais contactée", dit: "Fonds et murs de commerce sur la côte basque." },
  { id: "a3", nom: "Nive Transactions", sous: "Bayonne · 05 59 00 00 03", note: "Répondeur le 16 déc.", dit: "Quelques locaux en pied d'immeuble." },
  { id: "a4", nom: "Anglet Pro", sous: "Anglet · 05 59 00 00 04", note: "Jamais contactée", dit: "Bureaux et locaux d'activité." },
];
const RELANCES = [
  { id: "r1", nom: "Camille Ferrand", sous: "Riviera Commerce, Nice · 06 00 00 00 51", note: "Fiche sans réponse · 15 déc. · Maxime", dit: "Attend deux mandats en janvier sur la Promenade des Anglais.",
    a: "camille@riviera.test", objet: "Suite à notre échange du 15 décembre", corps: MODELE("madame", "15 décembre", "vous m'aviez parlé de deux mandats sur la Promenade des Anglais en janvier") },
  { id: "r2", nom: "Geoffrey Duhayon", sous: "Duhayon Immobilier, Lille · 06 00 00 00 52", note: "Relance A · 2 déc. · Coralie", dit: "Intéressé, rien en ce moment.",
    a: "g.duhayon@duhayon.test", objet: "Suite à notre échange du 2 décembre", corps: MODELE("monsieur", "2 décembre", "vous n'aviez rien en portefeuille à ce moment-là") },
  { id: "r3", nom: "Francois Divisia", sous: "Divisia Conseil, Bordeaux · 06 00 00 00 53", note: "Relance B · 28 nov. · Nora", dit: "Travaille surtout les bureaux.",
    a: "f.divisia@divisia.test", objet: "Suite à notre échange du 28 novembre", corps: MODELE("monsieur", "28 novembre", "vous m'aviez dit travailler surtout les bureaux") },
];
const PROMESSES = [
  { id: "p1", nom: "Gilles Peyron", sous: "Ofys Real Estate, Lyon · 04 37 00 00 61", note: "Bien cité, rien reçu · 11 déc. · Maxime", dit: "« Un retail park à Aubenas »",
    a: "", objet: "Suite à notre échange du 11 décembre", corps: MODELE("monsieur", "11 décembre", "vous m'aviez parlé du retail park d'Aubenas que vous avez en portefeuille") },
  { id: "p2", nom: "Po Dubois", sous: "Imvalor, Nancy · 06 00 00 00 62", note: "A promis d'envoyer · 7 déc. · Coralie", dit: "« A des biens commerciaux, rarement »",
    a: "po@imvalor.test", objet: "Suite à notre échange du 7 décembre", corps: MODELE("", "7 décembre", "vous m'aviez dit avoir parfois des biens commerciaux") },
  { id: "p3", nom: "Gregory Hevin", sous: "Firm Estate, Nancy · 06 00 00 00 63", note: "Peut-être · 7 déc. · Coralie", dit: "« J'en ai, de temps en temps »",
    a: "g.hevin@firm.test", objet: "Suite à notre échange du 7 décembre", corps: MODELE("monsieur", "7 décembre", "vous m'aviez dit avoir des murs de temps en temps") },
];

// Le second niveau de Relances, avec ce qui reste à faire aujourd'hui (inventé).
const MODES = [["appels", "Appels", 8, RELANCES], ["mails", "Mails", 36, RELANCES], ["promesses", "Fiches promises", 63, PROMESSES]];

/** Prospection et Relances : le premier niveau, en onglets soulignés (commun aux cinq versions). */
function OngletsHaut({ haut, setHaut, apres = null }) {
  return (
    <div className="flex w-full items-end gap-7 border-b border-trait" role="tablist" aria-label="Agents">
      {[["prospection", "Prospection"], ["relances", "Relances"]].map(([k, mot]) => (
        <button key={k} type="button" role="tab" aria-selected={haut === k} onClick={() => setHaut(k)}
          className={`-mb-px border-b-2 px-0.5 pb-3 text-[20px] ${haut === k ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`}
          style={{ background: "transparent" }}>{mot}</button>
      ))}
      {apres}
    </div>
  );
}

function Compte({ n, actif }) {
  return <span className={`ml-1.5 text-[12px] tabular-nums ${actif ? "text-ardoise" : "text-brume"}`}>{n}</span>;
}

/** A : une seconde ligne d'onglets, plus petite, sans filet. */
function SousOnglets({ mode, setMode }) {
  return (
    <div className="flex gap-6" role="tablist" aria-label="Relances">
      {MODES.map(([k, mot, n]) => (
        <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
          className={`border-b-2 px-0.5 pb-1.5 text-[14px] ${mode === k ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`}
          style={{ background: "transparent" }}>{mot}<Compte n={n} actif={mode === k} /></button>
      ))}
    </div>
  );
}

/** B : un sélecteur à segments, le choix sur fond ctl dans un rail gris. */
function Segments({ mode, setMode }) {
  return (
    <div className="inline-flex self-start rounded-full bg-relief p-1" role="tablist" aria-label="Relances">
      {MODES.map(([k, mot, n]) => (
        <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
          className={`rounded-full px-4 py-1.5 text-[14px] ${mode === k ? "bg-ctl text-encre" : "text-ardoise hover:text-encre"}`}
          style={mode === k ? undefined : { background: "transparent" }}>{mot}<Compte n={n} actif={mode === k} /></button>
      ))}
    </div>
  );
}

/** C : une petite colonne à gauche, dans la page. */
function Colonne({ mode, setMode }) {
  return (
    <nav className="flex flex-col gap-0.5 max-md:flex-row max-md:overflow-x-auto" aria-label="Relances">
      {MODES.map(([k, mot, n]) => (
        <button key={k} type="button" onClick={() => setMode(k)} aria-current={mode === k ? "page" : undefined}
          className={`flex flex-none items-center justify-between gap-4 rounded-[10px] px-3 py-2 text-left text-[14px] ${mode === k ? "bg-relief text-encre" : "text-ardoise hover:text-encre"}`}
          style={mode === k ? undefined : { background: "transparent" }}>{mot}<span className="text-[12px] tabular-nums text-brume">{n}</span></button>
      ))}
    </nav>
  );
}

/** D : le choix devient la tête de la liste, en petits mots gris. */
function TeteDeListe({ mode, setMode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-bord-doux pb-3" role="tablist" aria-label="Relances">
      {MODES.map(([k, mot, n]) => (
        <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
          className={`text-[13px] ${mode === k ? "text-encre" : "text-brume hover:text-ardoise"}`} style={{ background: "transparent" }}>
          {mot} <span className="tabular-nums">{n}</span>
        </button>
      ))}
    </div>
  );
}

/** La liste en lignes à filets, comme les Fiches promises réelles. */
function Liste({ lignes, choisi, setChoisi, tete = null }) {
  return (
    <div className="flex min-w-0 flex-col">
      {tete}
      {lignes.map((l) => (
        <button key={l.id} type="button" onClick={() => setChoisi(l.id)}
          className={`flex flex-col gap-1 border-b border-bord-doux px-3 py-4 text-left ${choisi === l.id ? "bg-relief/60" : ""}`}
          style={choisi === l.id ? undefined : { background: "transparent" }}>
          <span className="text-[12px] text-brume">{l.note}</span>
          <span className="text-[15px] text-encre">{l.nom}</span>
          <span className="text-[13px] text-ardoise">{l.sous}</span>
          <span className="text-[13px] text-craie">{l.dit}</span>
        </button>
      ))}
    </div>
  );
}

function Travail({ geste, x }) {
  if (geste === "appel") {
    return (
      <div className="flex flex-col gap-4 rounded-[18px] bg-surface p-6">
        <span className="text-[20px] text-encre">{x.nom}</span>
        <span className="text-[14px] text-ardoise">{x.sous}</span>
        <p className="m-0 text-[14px] text-craie">{x.dit}</p>
        <div className="min-h-[220px] rounded-[14px] bg-relief p-4 text-[14px] text-brume">Notes de l'appel…</div>
        <div className="flex justify-end gap-2">
          <button type="button" className="k-pastille-ronde">Passer</button>
          <button type="button" className="rounded-full bg-encre px-5 py-2 text-[14px] text-fond">Appeler</button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col rounded-[18px] bg-surface px-6 pb-5 pt-3">
      <div className="flex gap-4 border-b border-bord-doux py-3 text-[14px]"><span className="w-12 text-brume">À</span><span className="text-encre">{x.a}</span></div>
      <div className="flex gap-4 border-b border-bord-doux py-3 text-[14px]"><span className="w-12 text-brume">Objet</span><span className="text-encre">{x.objet}</span></div>
      <p className="m-0 whitespace-pre-line py-4 text-[14px] leading-relaxed text-encre">{x.corps}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className="k-pastille-ronde">Passer</button>
        <button type="button" className="rounded-full bg-encre px-5 py-2 text-[14px] text-fond">Envoyer</button>
      </div>
    </div>
  );
}

/** Le corps de la page, partagé : la liste à gauche, le geste à droite. */
function Corps({ haut, mode, teteListe = null }) {
  const [choix, setChoix] = useState({});
  const cle = haut === "prospection" ? "prospection" : mode;
  const lignes = haut === "prospection" ? AGENCES : MODES.find(([k]) => k === mode)[3];
  const x = lignes.find((l) => l.id === choix[cle]) || lignes[0];
  const geste = haut === "prospection" || mode === "appels" ? "appel" : "mail";
  return (
    <div className="grid grid-cols-[minmax(0,420px)_minmax(0,1fr)] items-start gap-6 max-lg:grid-cols-1">
      <Liste lignes={lignes} choisi={x.id} setChoisi={(id) => setChoix((c) => ({ ...c, [cle]: id }))} tete={haut === "relances" ? teteListe : null} />
      <Travail geste={geste} x={x} />
    </div>
  );
}

function Version({ v }) {
  const [haut, setHaut] = useState("relances");
  const [mode, setMode] = useState("promesses");
  const rel = haut === "relances";
  const props = { mode, setMode };
  if (v === "a") return (
    <div className="flex flex-col gap-5"><OngletsHaut haut={haut} setHaut={setHaut} />{rel && <SousOnglets {...props} />}<Corps haut={haut} mode={mode} /></div>
  );
  if (v === "b") return (
    <div className="flex flex-col gap-6"><OngletsHaut haut={haut} setHaut={setHaut} />{rel && <Segments {...props} />}<Corps haut={haut} mode={mode} /></div>
  );
  if (v === "c") return (
    <div className="flex flex-col gap-6">
      <OngletsHaut haut={haut} setHaut={setHaut} />
      {rel
        ? <div className="grid grid-cols-[180px_minmax(0,1fr)] items-start gap-6 max-md:grid-cols-1"><Colonne {...props} /><Corps haut={haut} mode={mode} /></div>
        : <Corps haut={haut} mode={mode} />}
    </div>
  );
  if (v === "d") return (
    <div className="flex flex-col gap-6"><OngletsHaut haut={haut} setHaut={setHaut} /><Corps haut={haut} mode={mode} teteListe={<TeteDeListe {...props} />} /></div>
  );
  // E : une seule ligne, Relances se déplie à droite de son onglet.
  return (
    <div className="flex flex-col gap-6">
      <OngletsHaut haut={haut} setHaut={setHaut} apres={rel && (
        <div className="mb-3 ml-1 flex items-center gap-1 border-l border-trait pl-5">
          {MODES.map(([k, mot]) => (
            <button key={k} type="button" onClick={() => setMode(k)}
              className={`rounded-full px-3 py-1 text-[14px] ${mode === k ? "bg-relief text-encre" : "text-ardoise hover:text-encre"}`}
              style={mode === k ? undefined : { background: "transparent" }}>{mot}</button>
          ))}
        </div>
      )} />
      <Corps haut={haut} mode={mode} />
    </div>
  );
}

const VERSIONS = [
  ["a", "A · Deux lignes d'onglets", "Sous Prospection et Relances, une seconde ligne d'onglets plus petits, sans filet, avec ce qui reste à faire."],
  ["b", "B · Segments", "Sous les onglets, un rail gris à trois segments : le choix se lit comme un réglage de la page, pas comme une autre page."],
  ["c", "C · Colonne à gauche", "Appels, Mails, Fiches promises en petite colonne à gauche de la liste, avec leurs comptes (en ligne au téléphone)."],
  ["d", "D · Dans la liste", "Le choix devient la tête de la liste, en petits mots gris : rien de plus en haut que Prospection et Relances."],
  ["e", "E · Une seule ligne", "Relances se déplie à droite de son onglet, sur la même ligne : un seul niveau à lire."],
];

export default function PlancheOngletsRelation() {
  const user = useUser();
  const [v, setV] = useState("a");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, , phrase] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">Relation, les onglets</h1>
        <span className="text-[13px] text-brume">Planche : agents inventés, rien ne part</span>
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 mb-4 text-[14px] text-ardoise">{phrase}</p>
      <Version key={v} v={v} />
    </div>
  );
}
