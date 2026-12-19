import React, { useState } from "react";
import { ArrowRight, ChevronRight, Mail, Phone } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche de la vue d'ensemble des Relances (19 déc. 2026, Jules : « je veux qu'on explore différents designs, et
// les fiches promises aussi : mises comme ça, j'aime moins »). Cinq façons de voir tout ce qu'il y a à faire, appeler
// ou écrire, et de montrer qu'un agent a promis une fiche. La page réelle (/Relances) n'est pas touchée.
// Agents inventés, rien ne part, aucune IA. Réservée à l'équipe, hors menu (adresse /PlancheVueRelances).

const APPELS = [
  { id: "a1", nom: "Camille Ferrand", agence: "Riviera Commerce", ville: "Nice", pourquoi: "A envoyé une fiche hier : lui répondre", urgent: true, depuis: "hier" },
  { id: "a2", nom: "Geoffrey Duhayon", agence: "Imoseo pro", ville: "Libourne", pourquoi: "Trois mois sans appel", depuis: "12 sept." },
  { id: "a3", nom: "Francois Divisia", agence: "Abault", ville: "Bordeaux", pourquoi: "Trois mois sans appel", depuis: "4 sept." },
  { id: "a4", nom: "Alec Sari-Bert", agence: "Avinim Réseau Brokers", ville: "Bordeaux", pourquoi: "Un client cherche dans sa zone", urgent: true, depuis: "2 déc." },
  { id: "a5", nom: "Esthelle d'Alphonse", agence: "Evolis", ville: "Bordeaux", pourquoi: "Trois mois sans appel", depuis: "28 août" },
  { id: "a6", nom: "Nicolas Torres", agence: "Emplacement N°1", ville: "Montpellier", pourquoi: "Rappel promis pour aujourd'hui", urgent: true, depuis: "5 déc." },
];
const MAILS = [
  { id: "p1", nom: "Gilles Peyron", agence: "Ofys Real Estate", ville: "Lyon", promis: "Un retail park à Aubenas", le: "11 déc.", par: "Maxime", depuis: "11 déc." },
  { id: "p2", nom: "Po Dubois", agence: "Imvalor", ville: "Nancy", promis: "A des biens commerciaux, rarement", le: "7 déc.", par: "Coralie", depuis: "7 déc." },
  { id: "p3", nom: "Xavier Crouzet", agence: "Capval Immobilier", ville: "Toulon", promis: "A un bien intéressant", le: "3 déc.", par: "Jules", depuis: "3 déc." },
  { id: "m1", nom: "Axel Nechiche", agence: "The Market Group", ville: "Paris 17", pourquoi: "Nos recherches clients du mois", depuis: "19 nov." },
  { id: "m2", nom: "Claire Dauriac", agence: "Dauriac Immobilier", ville: "Paris", pourquoi: "Nos recherches clients du mois", depuis: "15 nov." },
  { id: "m3", nom: "Fanny Peters", agence: "Cabinet Vogue", ville: "Nice", pourquoi: "Prendre des nouvelles", depuis: "2 nov." },
  { id: "m4", nom: "Alessandro Borghetti", agence: "Maison Cino", ville: "Nice", pourquoi: "Prendre des nouvelles", depuis: "30 oct." },
];
const TOTAL = { appels: 15, mails: 90, promis: 63 };
const promesse = (x) => `A promis une fiche le ${x.le} (${x.par}) : « ${x.promis} »`;
const raison = (x) => (x.promis ? promesse(x) : x.pourquoi);
const T = { background: "transparent" };

function Initiales({ nom, taille = 36 }) {
  const i = nom.split(/\s+/).map((m) => m[0]).slice(0, 2).join("").toUpperCase();
  return <span className="flex flex-none items-center justify-center rounded-full bg-relief text-[12px] text-ardoise" style={{ width: taille, height: taille }}>{i}</span>;
}

/** A · Une seule file : tout mêlé, rangé par priorité ; l'icône dit appeler ou écrire, la promesse est une phrase. */
function VersionFile() {
  const [filtre, setFiltre] = useState("tout");
  const tout = [
    ...APPELS.filter((x) => x.urgent).map((x) => ({ ...x, geste: "appel" })),
    ...MAILS.filter((x) => x.promis).map((x) => ({ ...x, geste: "mail" })),
    ...APPELS.filter((x) => !x.urgent).map((x) => ({ ...x, geste: "appel" })),
    ...MAILS.filter((x) => !x.promis).map((x) => ({ ...x, geste: "mail" })),
  ].filter((x) => filtre === "tout" || x.geste === filtre);
  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-4">
      <div className="flex items-center gap-1.5">
        {[["tout", `Tout · ${TOTAL.appels + TOTAL.mails}`], ["appel", `Appeler · ${TOTAL.appels}`], ["mail", `Écrire · ${TOTAL.mails}`]].map(([k, mot]) => (
          <button key={k} type="button" onClick={() => setFiltre(k)} className={`k-pastille-ronde ${filtre === k ? "" : "!text-ardoise hover:!text-encre"}`}>{mot}</button>
        ))}
      </div>
      <div className="flex flex-col">
        {tout.map((x) => (
          <button key={x.id} type="button" className="group flex items-center gap-4 border-b border-bord-doux px-2 py-3.5 text-left hover:bg-relief/50" style={T}>
            {x.geste === "appel" ? <Phone className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.7} /> : <Mail className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.7} />}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[15px] text-encre">{x.nom}<span className="text-ardoise"> · {x.agence}, {x.ville}</span></span>
              <span className={`truncate text-[13px] ${x.urgent || x.promis ? "text-craie" : "text-brume"}`}>{raison(x)}</span>
            </span>
            <span className="flex-none text-[13px] text-brume">{x.geste === "appel" ? "Appeler" : "Écrire"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** B · Deux portes : appeler ou écrire, en grandes cartes ; on entre dans la suite d'un clic. */
function VersionPortes() {
  const Porte = ({ icone: Icone, titre, n, sous, lignes, bouton }) => (
    <div className="flex flex-col gap-5 rounded-[22px] bg-surface p-7">
      <div className="flex items-center gap-3"><Icone className="h-5 w-5 text-ardoise" strokeWidth={1.6} /><span className="text-[17px] text-ardoise">{titre}</span></div>
      <div className="flex items-baseline gap-3"><span className="text-[56px] leading-none tabular-nums text-encre">{n}</span><span className="text-[14px] text-ardoise">{sous}</span></div>
      <div className="flex flex-col">
        {lignes.map((x) => (
          <div key={x.id} className="flex items-center gap-3 border-t border-bord-doux py-3">
            <Initiales nom={x.nom} taille={32} />
            <span className="flex min-w-0 flex-col"><span className="truncate text-[14px] text-encre">{x.nom}</span><span className="truncate text-[12.5px] text-brume">{raison(x)}</span></span>
          </div>
        ))}
      </div>
      <button type="button" className="mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-full bg-encre text-[15px] text-fond">{bouton}<ArrowRight className="h-4 w-4" /></button>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-6 max-md:grid-cols-1">
      <Porte icone={Phone} titre="Appeler" n={TOTAL.appels} sous="3 urgents" lignes={APPELS.filter((x) => x.urgent)} bouton="Commencer les appels" />
      <Porte icone={Mail} titre="Écrire" n={TOTAL.mails} sous={`dont ${TOTAL.promis} fiches promises`} lignes={MAILS.slice(0, 3)} bouton="Commencer les mails" />
    </div>
  );
}

/** C · Le tableau : comme le CRM, une ligne par agent, colonnes Quoi, Pourquoi, Depuis. */
function VersionTableau() {
  const lignes = [...APPELS.map((x) => ({ ...x, geste: "Appeler" })), ...MAILS.map((x) => ({ ...x, geste: "Écrire" }))];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse text-left text-[14px]">
        <thead>
          <tr className="border-b border-trait text-[12.5px] text-brume">
            <th className="px-3 py-2.5 font-normal">Agent</th><th className="px-3 py-2.5 font-normal">Quoi</th><th className="px-3 py-2.5 font-normal">Pourquoi</th><th className="px-3 py-2.5 font-normal">Dernier contact</th><th />
          </tr>
        </thead>
        <tbody>
          {lignes.map((x) => (
            <tr key={x.id} className="group border-b border-bord-doux hover:bg-relief/50">
              <td className="px-3 py-3"><span className="flex items-center gap-3"><Initiales nom={x.nom} taille={30} /><span className="flex flex-col"><span className="text-encre">{x.nom}</span><span className="text-[12.5px] text-brume">{x.agence}, {x.ville}</span></span></span></td>
              <td className="px-3 py-3 text-craie">{x.geste}</td>
              <td className="px-3 py-3 text-craie">{x.promis ? <span>Fiche promise · <span className="text-ardoise">« {x.promis} »</span></span> : x.pourquoi}</td>
              <td className="px-3 py-3 text-ardoise">{x.depuis}</td>
              <td className="px-3 py-3 text-right"><ChevronRight className="inline h-4 w-4 text-brume opacity-0 group-hover:opacity-100" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** D · Par urgence : D'abord (fiches reçues, promises, rappels), Aujourd'hui, Quand tu peux ; appeler ou écrire dans chaque ligne. */
function VersionUrgence() {
  const groupes = [
    ["D'abord", "Ils attendent quelque chose de nous", [...APPELS.filter((x) => x.urgent).map((x) => ({ ...x, geste: "appel" })), ...MAILS.filter((x) => x.promis).map((x) => ({ ...x, geste: "mail" }))]],
    ["Aujourd'hui", "Le suivi prévu", APPELS.filter((x) => !x.urgent).map((x) => ({ ...x, geste: "appel" }))],
    ["Quand tu peux", "Les mails de nouvelles", MAILS.filter((x) => !x.promis).map((x) => ({ ...x, geste: "mail" }))],
  ];
  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-9">
      {groupes.map(([titre, sous, ls]) => (
        <section key={titre} className="flex flex-col">
          <header className="flex items-baseline gap-3 pb-2"><h2 className="m-0 text-[17px] font-normal text-encre">{titre}</h2><span className="text-[13px] text-brume">{sous} · {ls.length}</span></header>
          {ls.map((x) => (
            <div key={x.id} className="flex items-center gap-4 border-t border-bord-doux py-3">
              <Initiales nom={x.nom} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] text-encre">{x.nom}<span className="text-ardoise"> · {x.agence}</span></span>
                <span className="truncate text-[13px] text-ardoise">{raison(x)}</span>
              </span>
              <button type="button" className="inline-flex h-9 flex-none items-center gap-2 rounded-full bg-relief px-4 text-[13.5px] text-encre">
                {x.geste === "appel" ? <Phone className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}{x.geste === "appel" ? "Appeler" : "Écrire"}
              </button>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** E · La prochaine : une seule grande carte, ce qu'il faut faire maintenant ; la suite en petit dessous. */
function VersionProchaine() {
  const [i, setI] = useState(0);
  const file = [...APPELS.filter((x) => x.urgent).map((x) => ({ ...x, geste: "appel" })), ...MAILS.filter((x) => x.promis).map((x) => ({ ...x, geste: "mail" })), ...APPELS.filter((x) => !x.urgent).map((x) => ({ ...x, geste: "appel" }))];
  const x = file[i % file.length];
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6">
      <p className="m-0 text-[14px] text-ardoise">{TOTAL.appels} appels et {TOTAL.mails} mails aujourd'hui · voici la prochaine.</p>
      <div className="flex flex-col gap-5 rounded-[24px] bg-surface p-8">
        <div className="flex items-center gap-4"><Initiales nom={x.nom} taille={52} />
          <span className="flex flex-col"><span className="text-[24px] text-encre">{x.nom}</span><span className="text-[14px] text-ardoise">{x.agence}, {x.ville}</span></span></div>
        <p className="m-0 text-[16px] leading-relaxed text-craie">{raison(x)}</p>
        <div className="flex gap-2">
          <button type="button" className="inline-flex h-11 items-center gap-2 rounded-full bg-encre px-6 text-[15px] text-fond">{x.geste === "appel" ? <Phone className="h-4 w-4" /> : <Mail className="h-4 w-4" />}{x.geste === "appel" ? "Appeler" : "Écrire le mail"}</button>
          <button type="button" onClick={() => setI(i + 1)} className="k-pastille-ronde h-11 px-5">Passer</button>
        </div>
      </div>
      <div className="flex flex-col">
        <span className="pb-2 text-[13px] text-brume">Ensuite</span>
        {file.slice(i + 1, i + 5).map((y) => (
          <div key={y.id} className="flex items-center gap-3 border-t border-bord-doux py-2.5 text-[14px]">
            {y.geste === "appel" ? <Phone className="h-3.5 w-3.5 text-brume" /> : <Mail className="h-3.5 w-3.5 text-brume" />}
            <span className="text-encre">{y.nom}</span><span className="truncate text-brume">{raison(y)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const VERSIONS = [
  ["a", "A · Une seule file", "Tout dans une liste, rangé par priorité ; une icône dit appeler ou écrire. La promesse est une phrase, sans pastille.", VersionFile],
  ["b", "B · Deux portes", "Appeler ou écrire, deux grandes cartes avec le nombre et les premiers ; un bouton lance la suite. Les fiches promises comptées dans Écrire.", VersionPortes],
  ["c", "C · Tableau", "Comme le CRM : une ligne par agent, colonnes Quoi, Pourquoi, Dernier contact.", VersionTableau],
  ["d", "D · Par urgence", "D'abord ceux qui attendent quelque chose (fiche reçue, fiche promise, rappel), puis le suivi, puis les mails de nouvelles ; le geste en bouton.", VersionUrgence],
  ["e", "E · La prochaine", "Une seule grande carte : ce qu'il faut faire maintenant. La suite en petit dessous.", VersionProchaine],
];

export default function PlancheVueRelances() {
  const user = useUser();
  const [v, setV] = useState("a");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, , phrase, V] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">Relances, la vue d'ensemble</h1>
        <span className="text-[13px] text-brume">Planche : agents inventés, rien ne part</span>
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 mb-4 text-[14px] text-ardoise">{phrase}</p>
      <V key={v} />
    </div>
  );
}
