import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { toast } from "@/components/ui/avis";
import { initialesDe } from "@/components/preanalyse/CarteDossier";
import { Historique, TitreChevron } from "@/components/fiche-dossier/FicheClient";
import { EXEMPLE_NOM, FicheDense, HISTORIQUE_EXEMPLE, OngletProjets, ResumeExemple } from "@/pages/PlancheFicheClient";

// La planche du contexte d'une fiche client (18 déc. 2026, Jules : « fais une planche avec les différentes possibilités
// pour que je voie ce que ça donnerait »). La fiche d'Antoine Morel, client inventé de /PlancheFicheClient, telle qu'elle
// est aujourd'hui, puis avec A (le Résumé), B (les Détails) ou C (l'Historique). Ce que chaque version ajoute porte la
// mention « Ajouté par … ». Les choix (un ou plusieurs, et une remarque) s'enregistrent dans
// server/data/planches/fiche-client-contexte.json (server/routes/planche-choix.js). Réservée à l'équipe, hors menu
// (adresse /PlancheContexteClient).

const PLANCHE = "fiche-client-contexte";
const ONGLETS = ["Résumé", "Détails", "Projets", "Historique"];
const HALO = "radial-gradient(ellipse 640px 280px at 50% 0%, rgb(var(--k-halo-rgb) / 0.28) 0%, rgb(var(--k-halo-rgb) / 0.13) 45%, rgb(var(--k-halo-rgb) / 0) 100%)";
const VERSIONS = [
  ["actuelle", "Aujourd'hui", "Résumé", "La fiche telle qu'elle est : le résumé, les détails, les projets présentés et leur avis, l'historique."],
  ["a", "A · Le Résumé", "Résumé", "Trois lignes « avant d'appeler » en tête, puis trois rubriques qu'on n'a pas : ce qu'il refuse, son financement, qui décide avec lui."],
  ["b", "B · Les Détails", "Détails", "Ses critères en tête des Détails, chacun avec d'où il vient et quand ; un clic sur la source ouvre le passage."],
  ["c", "C · L'Historique", "Historique", "Un seul fil : en plus des rendez-vous et des appels, ses visites du simulateur, ses mails et ses avis ; en tête, ce qu'on retient."],
];

function Ajoute({ par, children }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[11.5px] uppercase tracking-[0.06em]" style={{ color: "rgb(var(--k-couleur-rgb))" }}>Ajouté par {par}</span>
      {children}
    </div>
  );
}

// ———————————————————————— A · le Résumé
function ResumeA() {
  const rubriques = [
    ["Ce qu'il refuse", "Un bail de moins de six ans (la boulangerie de Villeurbanne, 8 déc.) ; les restaurants et les bars ; les rues sans passage.", "Avis sur 2 projets"],
    ["Financement", "150 k€ d'apport, 200 k€ s'il vend un studio. CIC : accord de principe à 80 % sur 20 ans, le 12 déc. Pas de courtier.", "Mail du 12 déc."],
    ["Décide avec", "Sa femme, kinésithérapeute, associée de la future SCI. Elle doit être à la visite et à la visio.", "Appel du 2 déc."],
  ];
  return (
    <div className="flex flex-col gap-8">
      <Ajoute par="A">
        <div className="rounded-[18px] p-5" style={{ background: "rgb(var(--k-couleur-rgb) / 0.1)" }}>
          <p className="m-0 mb-2 font-titre text-[15px] font-medium text-encre">Avant d'appeler</p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[14.5px] leading-[1.5] text-encre">
            <li>Il cherche des murs occupés à Lyon, 650 k€, 7 % brut au moins.</li>
            <li>Le local de la rue Duguesclin lui plaît : visite avec sa femme le 20 déc. à 18 h.</li>
            <li>On lui doit les trois derniers bilans du locataire.</li>
          </ul>
        </div>
      </Ajoute>
      <Ajoute par="A">
        <div className="flex flex-col">
          {rubriques.map(([t, v, s]) => (
            <div key={t} className="grid grid-cols-[150px_minmax(0,1fr)] gap-4 border-t border-divider py-3 first:border-t-0 max-md:grid-cols-1 max-md:gap-1">
              <span className="text-[13.5px] text-ardoise">{t}</span>
              <span className="text-[14.5px] leading-[1.5] text-encre">{v} <span className="text-[12px] text-brume">· {s}</span></span>
            </div>
          ))}
        </div>
      </Ajoute>
      <ResumeExemple />
    </div>
  );
}

// ———————————————————————— B · les Détails
function DetailsB() {
  const criteres = [
    ["Budget", "650 k€ acte en main", "Stratégie · 9 déc.", "14:02"],
    ["Ville", "Lyon et 1re couronne", "Stratégie · 9 déc.", "06:40"],
    ["Rendement", "7 % brut au moins", "Stratégie · 9 déc.", "15:30"],
    ["Biens", "Pharmacie, boulangerie, supérette", "Stratégie · 9 déc.", "17:12"],
    ["Refuse", "Bail de moins de 6 ans", "Visio du 8 déc.", "06:14"],
    ["Financement", "Accord CIC, 80 % sur 20 ans", "Mail · 12 déc.", null],
    ["Décide avec", "Sa femme", "Appel · 2 déc.", "21:05"],
    ["Échéance", "Signer avant juin 2027", "Stratégie · 9 déc.", "31:48"],
  ];
  return (
    <div className="flex flex-col gap-8">
      <Ajoute par="B">
        <section>
          <TitreChevron>Ses critères</TitreChevron>
          <div className="mt-3 grid grid-cols-4 gap-3 max-lg:grid-cols-2">
            {criteres.map(([l, v, s, t]) => (
              <div key={l} className="flex flex-col rounded-[16px] bg-carte p-3.5">
                <span className="text-[12px] text-ardoise">{l}</span>
                <span className="mt-0.5 text-[14.5px] leading-[1.35] text-encre">{v}</span>
                <span className="mt-2 text-[11.5px] text-brume">{s}{t && <> · <span className="underline underline-offset-2">à {t}</span></>}</span>
              </div>
            ))}
          </div>
        </section>
      </Ajoute>
      <FicheDense />
    </div>
  );
}

// ———————————————————————— C · l'Historique
const EN_PLUS_C = [
  { id: "c1", le: "2026-12-18T08:12:00", titre: "A rouvert le simulateur", sous: "Simulateur · 14 min", lignes: ["A rejoué le local de la rue Duguesclin trois fois, apport à 200 k€ puis 150 k€."] },
  { id: "c2", le: "2026-12-16T21:30:00", titre: "Visite du site client", sous: "Projets · 6 min", lignes: ["A regardé la pharmacie de Caluire et le local Duguesclin, rien d'autre."] },
  { id: "c3", le: "2026-12-12T18:05:00", titre: "Mail : son plan de financement", sous: "Mail reçu · Gmail de Maxime", lignes: ["Accord de principe du CIC, 80 % sur 20 ans, sous réserve du bien."] },
  { id: "c4", le: "2026-12-08T18:40:00", titre: "Avis : boulangerie de Villeurbanne", sous: "Avis sur un projet", lignes: ["Non : deux ans de bail restants, il en veut six au moins."] },
];
function HistoriqueC() {
  return (
    <div className="flex flex-col gap-8">
      <Ajoute par="C">
        <p className="m-0 rounded-[18px] p-4 text-[14.5px] leading-[1.55] text-encre" style={{ background: "rgb(var(--k-couleur-rgb) / 0.1)" }}>
          <span className="font-medium">Ce qu'on retient : </span>murs occupés à Lyon, 650 k€, 7 % au moins, bail de six ans minimum ; décide avec sa femme ; le local Duguesclin en tête.
        </p>
      </Ajoute>
      <Ajoute par="C (le simulateur, les mails, les avis mêlés au reste)">
        <Historique entrees={[...HISTORIQUE_EXEMPLE, ...EN_PLUS_C]} />
      </Ajoute>
    </div>
  );
}

function Fiche({ version, onglet, setOnglet }) {
  const contenu = onglet === "Résumé" ? (version === "a" ? <ResumeA /> : <ResumeExemple />)
    : onglet === "Détails" ? (version === "b" ? <DetailsB /> : <FicheDense />)
    : onglet === "Projets" ? <OngletProjets exemple email="" />
    : version === "c" ? <HistoriqueC /> : <Historique entrees={HISTORIQUE_EXEMPLE} />;
  return (
    <div className="relative mx-auto flex h-[calc(100dvh-250px)] min-h-[560px] w-full max-w-[940px] flex-col overflow-hidden rounded-[24px] border border-bord-doux bg-fond">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[260px]" style={{ background: HALO }} />
      <div className="relative flex min-h-0 flex-auto flex-col overflow-y-auto px-8 pb-8 pt-7 max-md:px-5">
        <div className="flex items-start justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 font-titre text-[30px] font-medium leading-tight text-encre">{EXEMPLE_NOM}<ChevronRight className="h-6 w-6 text-ardoise" strokeWidth={2.4} /></span>
          <span className="grid h-14 w-14 flex-none place-items-center rounded-full font-titre text-[18px] text-encre ring-1 ring-encre/10" style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>{initialesDe(EXEMPLE_NOM)}</span>
        </div>
        <div role="tablist" aria-label="Les onglets de la fiche" className="mt-6 flex items-center justify-center gap-1.5">
          {ONGLETS.map((o) => <button key={o} type="button" role="tab" aria-selected={o === onglet} onClick={() => setOnglet(o)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{o}</button>)}
        </div>
        <div className="mt-6">{contenu}</div>
      </div>
    </div>
  );
}

export default function PlancheContexteClient() {
  const user = useUser();
  const { data } = useQuery({ queryKey: ["planche-choix", PLANCHE], queryFn: () => base44.request("GET", `/api/planche-choix/${PLANCHE}`), enabled: user?.role === "admin" });
  const [version, setVersion] = useState("a");
  const [onglet, setOnglet] = useState("Résumé");
  const [choix, setChoix] = useState({});
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [valide, setValide] = useState(false);
  useEffect(() => { if (data) { setChoix(data.choix || {}); setNote(data.notes?.remarque || ""); setValide(!!data.valide); } }, [data]);
  if (user && user.role !== "admin") return <p className="p-8 text-ardoise">Réservé à l'équipe.</p>;
  const voir = (v) => { setVersion(v); setOnglet(VERSIONS.find(([k]) => k === v)[2]); };
  const basculer = (v) => { setValide(false); setChoix((c) => { const n = { ...c }; if (n[v]) delete n[v]; else n[v] = "O"; return n; }); };
  const choisies = ["a", "b", "c"].filter((k) => choix[k]);
  const valider = async () => {
    setEnvoi(true);
    try {
      await base44.request("POST", `/api/planche-choix/${PLANCHE}`, { body: { choix, notes: { remarque: note }, valide: true } });
      setValide(true);
      toast.success("Choix validés : Claude peut les poser.");
    } catch (e) { toast.error(e?.message || "Les choix ne sont pas enregistrés."); } finally { setEnvoi(false); }
  };
  const phrase = VERSIONS.find(([k]) => k === version)[3];
  return (
    <div className="flex w-full flex-col gap-5 px-6 pb-28 pt-6 text-encre max-md:px-4">
      <header className="flex flex-col gap-1">
        <h1 className="k-titre-page m-0">Le contexte d'une fiche client</h1>
        <p className="m-0 text-[13.5px] text-ardoise">Antoine Morel est un client inventé. Chaque version s'ouvre sur l'onglet qu'elle change ; ce qu'elle ajoute porte « Ajouté par ». Tu peux en garder une, deux ou les trois.</p>
      </header>
      <div className="flex flex-wrap items-center gap-1.5">
        {VERSIONS.map(([k, mot]) => (
          <button key={k} type="button" aria-pressed={k === version} onClick={() => voir(k)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">
            {choix[k] && <Check className="h-3.5 w-3.5" />}{mot}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 max-w-[760px] text-[14px] text-encre">{phrase}</p>
        {version !== "actuelle" && (
          <button type="button" onClick={() => basculer(version)} aria-pressed={!!choix[version]} className={`k-btn ${choix[version] ? "k-btn--principal" : "k-btn--verre"}`}>
            {choix[version] ? <><Check className="h-4 w-4" /> Gardée</> : `Garder ${version.toUpperCase()}`}
          </button>
        )}
      </div>
      <Fiche version={version} onglet={onglet} setOnglet={setOnglet} />
      <div className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
        <div className="flex w-full max-w-[720px] items-center gap-3 rounded-full bg-panel py-2 pl-5 pr-2 backdrop-blur-[18px]" style={{ border: "var(--k-card-border)", boxShadow: "var(--k-pop-shadow)" }}>
          <span className="flex-none text-[13.5px] text-ardoise">{valide ? "Validé" : choisies.length ? `Gardées : ${choisies.map((k) => k.toUpperCase()).join(", ")}` : "Rien de gardé"}</span>
          <input value={note} onChange={(e) => { setValide(false); setNote(e.target.value); }} placeholder="Une remarque (facultatif)"
            className="h-9 min-w-0 flex-1 rounded-full border border-trait bg-transparent px-3 text-[13.5px] text-encre outline-none placeholder:text-brume" />
          <button type="button" disabled={envoi || (!choisies.length && !note.trim())} onClick={valider} className="k-btn k-btn--principal flex-none disabled:opacity-50">Valider</button>
        </div>
      </div>
    </div>
  );
}
