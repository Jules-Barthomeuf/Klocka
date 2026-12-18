import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { toast } from "@/components/ui/avis";

// La planche du 18 déc. 2026 (Jules : « fais une planche des différents trucs, trois possibilités à chaque fois ; je clique
// sur un bouton pour choisir définitivement, et tu as directement le résultat »). Cinq sujets : la partie Équipe des
// Statistiques, les projets en cours, la Ruche, le contexte d'une fiche client, celui d'une fiche agent. Les chiffres et les
// noms sont inventés pour l'exemple. Les choix s'enregistrent dans server/data/planches/dashboard-contexte.json
// (server/routes/planche-choix.js). Réservée à l'équipe, hors menu (adresse /PlancheChoix).

const PLANCHE = "dashboard-contexte";
const teinte = (a = 1) => `rgb(var(--k-couleur-rgb) / ${a})`;
const Filet = ({ part, a = 1 }) => <span className="block h-[3px] rounded-full" style={{ width: `${Math.max(3, part * 100)}%`, background: teinte(a) }} />;
const Initiale = ({ nom, taille = 26 }) => (
  <span className="grid flex-none place-items-center rounded-full bg-ctl text-[11px] font-medium text-encre" style={{ width: taille, height: taille }}>{nom.slice(0, 1)}</span>
);
const Pastille = ({ children }) => <span className="rounded-full bg-relief px-2 py-0.5 text-[12px] tabular-nums text-encre">{children}</span>;
const Ligne = ({ children, className = "" }) => <div className={`flex items-center gap-3 border-t border-divider py-2 text-[13px] first:border-t-0 ${className}`}>{children}</div>;

// L'exemple inventé.
const ETAPES = [["Fiches reçues", 132], ["Dossiers", 48], ["Projets", 15], ["Offres", 6], ["Actes", 2]];
const ANALYSTES = [["Maxime", 44, 18, 6], ["Coralie", 38, 12, 4], ["Nora", 29, 11, 3], ["Paul", 21, 7, 2]];
const PROJETS = [["Murs Carrefour City, Nice", "Maxime", "Jules"], ["Pharmacie, Antibes", "Coralie", null], ["Local Picard, Grenoble", "Nora", "Maxime"], ["Boulangerie, Cannes", "Jules", "Paul"]];
const PRESENTS = [["Maxime", "appelle un agent"], ["Coralie", "dans un dossier"], ["Nora", "sur la Prospection"]];

// ———————————————————————— 1 · Statistiques, partie Équipe
function EquipeA() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2">
        {ETAPES.slice(0, 3).map(([mot, n], i) => (
          <React.Fragment key={mot}>
            {i > 0 && <span className="self-center pb-4"><Pastille>{Math.round((n / ETAPES[i - 1][1]) * 100)} %</Pastille></span>}
            <div className="flex flex-1 flex-col gap-1"><span className="font-titre text-[22px] leading-7 text-encre">{n}</span><span className="text-[12px] text-ardoise">{mot}</span><Filet part={n / 132} a={1 - i * 0.25} /></div>
          </React.Fragment>
        ))}
      </div>
      <div>{ANALYSTES.map(([p, f, d, pr]) => <Ligne key={p}><span className="flex-1 text-encre">{p}</span><span className="w-10 text-right tabular-nums">{f}</span><span className="w-10 text-right tabular-nums text-ardoise">{d}</span><span className="w-10 text-right tabular-nums text-ardoise">{pr}</span></Ligne>)}</div>
    </div>
  );
}
function EquipeB() {
  return (
    <div className="flex flex-col gap-1">
      {[["Équipe", 132, 48, 15], ...ANALYSTES].map(([p, f, d, pr], i) => (
        <Ligne key={p} className={i === 0 ? "pb-3" : ""}>
          <span className={`w-16 ${i === 0 ? "font-medium text-encre" : "text-encre"}`}>{p}</span>
          <div className="flex flex-1 flex-col gap-1">
            <Filet part={f / 132} /><Filet part={d / 132} a={0.6} /><Filet part={pr / 132} a={0.35} />
          </div>
          <span className="w-12 text-right tabular-nums text-encre">{Math.round((pr / f) * 100)} %</span>
        </Ligne>
      ))}
      <p className="m-0 mt-1 text-[11.5px] text-brume">Trois filets par ligne : fiches, dossiers, projets. À droite, de la fiche au projet.</p>
    </div>
  );
}
function EquipeC() {
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[12.5px] text-ardoise">Équipe : 132 fiches → 48 dossiers → 15 projets → 6 offres → 2 actes</p>
      <div className="grid grid-cols-2 gap-2">
        {ANALYSTES.map(([p, f, d, pr]) => (
          <div key={p} className="rounded-[14px] bg-relief p-3">
            <div className="flex items-center gap-2"><Initiale nom={p} taille={22} /><span className="text-[13px] text-encre">{p}</span></div>
            <p className="m-0 mt-2 font-titre text-[22px] leading-7 text-encre">{Math.round((pr / f) * 100)} %</p>
            <p className="m-0 text-[11.5px] text-ardoise">{f} fiches · {d} dossiers · {pr} projets</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ———————————————————————— 2 · Les projets en cours
function ProjetsA() {
  return (
    <div>
      <p className="m-0 mb-2 text-[13px] font-medium text-encre">Projets en cours</p>
      <Ligne className="text-[12px] text-ardoise"><span className="flex-1">Nom</span><span className="w-14 text-right">Leader</span><span className="w-14 text-right">Co-lead.</span><span className="w-10 text-right">Total</span></Ligne>
      {[["Maxime", 2, 1], ["Jules", 1, 1], ["Coralie", 1, 0], ["Nora", 1, 0]].map(([p, l, c]) => <Ligne key={p}><span className="flex-1 text-encre">{p}</span><span className="w-14 text-right tabular-nums">{l}</span><span className="w-14 text-right tabular-nums">{c}</span><span className="w-10 text-right tabular-nums">{l + c}</span></Ligne>)}
      <p className="m-0 mt-2 text-[11.5px] text-brume">Sous les chiffres, sur la Vue d'ensemble (posé en local aujourd'hui).</p>
    </div>
  );
}
function ProjetsB() {
  return (
    <div className="grid grid-cols-[1fr_150px] gap-3">
      <div className="grid gap-2">{["Chiffres", "Kanban des deals", "Nos clients"].map((x) => <div key={x} className="grid h-12 place-items-center rounded-[12px] border border-dashed border-trait text-[11.5px] text-brume">{x}</div>)}</div>
      <div className="rounded-[14px] bg-relief p-2.5">
        <p className="m-0 mb-1 text-[12px] font-medium text-encre">En cours · 4</p>
        {PROJETS.map(([n, l]) => <div key={n} className="border-t border-divider py-1.5 first:border-t-0"><p className="m-0 truncate text-[11.5px] text-encre">{n}</p><p className="m-0 text-[11px] text-ardoise">{l}</p></div>)}
      </div>
    </div>
  );
}
function ProjetsC() {
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        {[["Maxime", 2, 1], ["Jules", 1, 1], ["Coralie", 1, 0], ["Nora", 1, 0]].map(([p, l, c]) => (
          <div key={p} className="flex items-center gap-2.5 rounded-[14px] bg-relief p-2.5">
            <Initiale nom={p} />
            <div className="min-w-0 flex-1"><p className="m-0 text-[13px] text-encre">{p}</p><p className="m-0 text-[11px] text-ardoise">{l} leader · {c} co-leader</p></div>
            <span className="font-titre text-[20px] text-encre">{l + c}</span>
          </div>
        ))}
      </div>
      <p className="m-0 text-[11.5px] text-brume">Une carte par personne ; un clic montre ses deals.</p>
    </div>
  );
}

// ———————————————————————— 3 · La Ruche
function RucheA() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between rounded-[14px] bg-relief px-3 py-2">
        <span className="text-[13px] font-medium text-encre">Dashboard</span>
        <span className="flex items-center gap-1.5">
          <span className="flex -space-x-1.5">{PRESENTS.map(([p]) => <span key={p} className="rounded-full ring-2 ring-[rgb(var(--k-fond-rgb))]"><Initiale nom={p} taille={24} /></span>)}</span>
          <span className="h-2 w-2 rounded-full bg-pos" /><span className="text-[11.5px] text-ardoise">3 là</span>
        </span>
      </div>
      <p className="m-0 text-[12px] text-ardoise">Les photos des connectés en haut du Dashboard ; un clic ouvre la Ruche en grand. Elle quitte le menu.</p>
    </div>
  );
}
function RucheB() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1.5">{["Fiches", "Équipe", "En direct", "Usage"].map((x) => <span key={x} className={`rounded-full px-2.5 py-1 text-[12px] ${x === "En direct" ? "bg-seg-on text-encre" : "bg-ctl text-ardoise"}`}>{x}</span>)}</div>
      <div className="grid h-20 place-items-center rounded-[14px] bg-relief text-[11.5px] text-brume">La Ruche, en grand</div>
      <p className="m-0 text-[12px] text-ardoise">Une partie « En direct » dans Statistiques, à côté de Fiches et Équipe.</p>
    </div>
  );
}
function RucheC() {
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-[14px] bg-relief p-3">
        <p className="m-0 mb-1 text-[12.5px] font-medium text-encre">En ce moment</p>
        {PRESENTS.map(([p, q]) => <Ligne key={p}><Initiale nom={p} taille={20} /><span className="text-encre">{p}</span><span className="text-ardoise">{q}</span></Ligne>)}
        <p className="m-0 mt-1 flex items-center gap-1 text-[11.5px] text-ardoise">Voir la Ruche <ArrowRight className="h-3 w-3" /></p>
      </div>
      <p className="m-0 text-[12px] text-ardoise">Un petit bloc sur la Vue d'ensemble, à côté des chiffres.</p>
    </div>
  );
}

// ———————————————————————— 4 · Le contexte d'une fiche client
function ClientA() {
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-[14px] p-3" style={{ background: teinte(0.12) }}>
        <p className="m-0 mb-1 text-[12px] font-medium text-encre">Avant d'appeler</p>
        <p className="m-0 text-[12px] leading-[1.5] text-encre">Cherche des murs occupés à Nice, 600 à 800 k€. A refusé la pharmacie (bail trop court). Attend l'accord de sa banque le 22.</p>
      </div>
      {[["Ce qu'il refuse", "Bail de moins de 6 ans, rue secondaire"], ["Financement", "Apport 200 k€, CIC, accord de principe"], ["Décide avec", "Sa femme, associée de la SCI"]].map(([t, v]) => <Ligne key={t}><span className="w-28 text-ardoise">{t}</span><span className="flex-1 text-encre">{v}</span></Ligne>)}
    </div>
  );
}
function ClientB() {
  const cases = [["Budget", "600-800 k€", "RDV 12 déc."], ["Ville", "Nice, Antibes", "Appel 3 déc."], ["Rendement", "6 % minimum", "RDV 12 déc."], ["Financement", "Apport 200 k€", "Mail 15 déc."], ["Décide avec", "Sa femme", "RDV 12 déc."], ["Refuse", "Bail court", "Avis pharmacie"]];
  return (
    <div className="grid grid-cols-2 gap-2">
      {cases.map(([t, v, s]) => (
        <div key={t} className="rounded-[12px] bg-relief p-2.5">
          <p className="m-0 text-[11px] text-ardoise">{t}</p>
          <p className="m-0 text-[13px] text-encre">{v}</p>
          <p className="m-0 text-[10.5px] text-brume">{s}</p>
        </div>
      ))}
    </div>
  );
}
function ClientC() {
  const fil = [["18 déc.", "Simulateur", "A rejoué la pharmacie 3 fois"], ["15 déc.", "Mail", "Envoie son plan de financement"], ["12 déc.", "Rendez-vous", "Veut du 6 % minimum"], ["10 déc.", "Avis", "Pharmacie : non, bail trop court"]];
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[12px] text-ardoise"><span className="text-encre">Retenu :</span> murs occupés, Nice, 6 % minimum, bail long.</p>
      <div>{fil.map(([d, t, v]) => <Ligne key={d + t}><span className="w-12 text-[11.5px] text-brume">{d}</span><span className="w-20 text-[11.5px] text-ardoise">{t}</span><span className="flex-1 text-encre">{v}</span></Ligne>)}</div>
    </div>
  );
}

// ———————————————————————— 5 · Le contexte d'une fiche agent
function AgentA() {
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[12px] font-medium text-encre">Ce que sont devenues ses fiches</p>
      <div className="flex items-start gap-2">
        {[["Fiches", 14], ["Dossiers", 6], ["Projets", 2], ["Offres", 1]].map(([m, n], i) => <div key={m} className="flex flex-1 flex-col gap-1"><span className="font-titre text-[20px] text-encre">{n}</span><span className="text-[11.5px] text-ardoise">{m}</span><Filet part={n / 14} a={1 - i * 0.22} /></div>)}
      </div>
      <Ligne><span className="text-ardoise">Promesses</span><span className="text-encre">3 tenues sur 4</span><span className="text-brume">la dernière : 2 fiches lundi</span></Ligne>
    </div>
  );
}
function AgentB() {
  const cases = [["Villes", "Nice, Cagnes"], ["Biens", "Murs de commerce"], ["Exclusivité", "Rarement"], ["Honoraires", "5 % partagés"], ["Le joindre", "Le matin, par SMS"], ["Agence", "Cimm Immobilier"]];
  return <div className="grid grid-cols-2 gap-2">{cases.map(([t, v]) => <div key={t} className="rounded-[12px] bg-relief p-2.5"><p className="m-0 text-[11px] text-ardoise">{t}</p><p className="m-0 text-[13px] text-encre">{v}</p></div>)}</div>;
}
function AgentC() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-3"><span className="font-titre text-[30px] leading-8 text-encre">A</span><span className="text-[12.5px] text-ardoise">Agent fidèle : 14 fiches en 90 jours, 2 projets</span></div>
      {[["Dernier contact", "il y a 6 jours, appel"], ["Taux", "1 fiche sur 7 devient projet"], ["À faire", "Le rappeler pour la boulangerie promise"]].map(([t, v]) => <Ligne key={t}><span className="w-28 text-ardoise">{t}</span><span className="flex-1 text-encre">{v}</span></Ligne>)}
    </div>
  );
}

const SUJETS = [
  { cle: "equipe", titre: "Statistiques, partie Équipe", sous: "L'entonnoir et les analystes réunis.", options: [
    ["A", "Bande et tableau", "L'entonnoir en bande, puis une ligne par analyste (posé en local).", EquipeA],
    ["B", "Un entonnoir par ligne", "L'équipe en tête, puis chaque analyste avec ses trois filets et son taux.", EquipeB],
    ["C", "Une carte par analyste", "Le taux de la fiche au projet en grand, ses trois chiffres dessous.", EquipeC]] },
  { cle: "projets", titre: "Les projets en cours", sous: "Qu'on les voie tout de suite sur le Dashboard.", options: [
    ["A", "Tableau sous les chiffres", "Leader, co-leader, total ; une ligne se déplie sur ses deals (posé en local).", ProjetsA],
    ["B", "Colonne à droite", "La liste des projets toujours visible, à côté du kanban.", ProjetsB],
    ["C", "Une carte par personne", "Photo, leader et co-leader, total en grand.", ProjetsC]] },
  { cle: "ruche", titre: "La Ruche", sous: "Où la mettre.", options: [
    ["A", "Photos en haut du Dashboard", "Qui est là, d'un coup d'œil ; un clic ouvre la Ruche.", RucheA],
    ["B", "Une partie des Statistiques", "« En direct », à côté de Fiches et Équipe.", RucheB],
    ["C", "Un bloc « En ce moment »", "Qui fait quoi, sur la Vue d'ensemble.", RucheC]] },
  { cle: "client", titre: "Le contexte d'une fiche client", sous: "Ce qu'on ajoute au résumé, aux détails, aux projets et à l'historique.", options: [
    ["A", "« Avant d'appeler » et trois rubriques", "Trois lignes en tête, puis ce qu'il refuse, son financement, qui décide.", ClientA],
    ["B", "Des cases sourcées", "Chaque critère dans sa case, avec d'où il vient et quand.", ClientB],
    ["C", "Un seul fil", "Ce qu'on retient en une ligne, puis tout dans l'ordre : simulateur, mails, rendez-vous, avis.", ClientC]] },
  { cle: "agent", titre: "Le contexte d'une fiche agent", sous: "Ce qu'on sait de lui, au-delà des appels.", options: [
    ["A", "Ses fiches et ses promesses", "Ce que sont devenues ses fiches, et s'il tient parole.", AgentA],
    ["B", "Son profil en cases", "Villes, biens, exclusivité, honoraires, comment le joindre.", AgentB],
    ["C", "Sa note et la suite", "Son niveau A/B/C, le dernier contact, ce qu'il faut faire.", AgentC]] },
];

function Option({ lettre, titre, phrase, Rendu, choisie, onChoisir }) {
  return (
    <article className={`flex flex-col gap-3 rounded-[22px] p-4 transition-shadow ${choisie ? "bg-relief" : ""}`}
      style={{ border: "var(--k-card-border)", boxShadow: choisie ? `inset 0 0 0 2px ${teinte(0.9)}` : undefined }}>
      <div className="flex items-start gap-2">
        <span className="font-titre text-[15px] text-ardoise">{lettre}</span>
        <div className="min-w-0 flex-1"><p className="m-0 text-[14px] font-medium text-encre">{titre}</p><p className="m-0 text-[12.5px] leading-[1.45] text-ardoise">{phrase}</p></div>
      </div>
      <div className="flex-1 rounded-[16px] p-3" style={{ background: "rgb(var(--k-fond-rgb))" }}><Rendu /></div>
      <button type="button" onClick={onChoisir} aria-pressed={choisie} className={`k-btn ${choisie ? "k-btn--principal" : "k-btn--verre"} justify-center`}>
        {choisie ? <><Check className="h-4 w-4" /> Choisie</> : "Choisir"}
      </button>
    </article>
  );
}

export default function PlancheChoix() {
  const user = useUser();
  const { data } = useQuery({ queryKey: ["planche-choix", PLANCHE], queryFn: () => base44.request("GET", `/api/planche-choix/${PLANCHE}`), enabled: user?.role === "admin" });
  const [choix, setChoix] = useState({});
  const [notes, setNotes] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const [valide, setValide] = useState(false);
  useEffect(() => { if (data) { setChoix(data.choix || {}); setNotes(data.notes || {}); setValide(!!data.valide); } }, [data]);
  if (user && user.role !== "admin") return <p className="p-8 text-ardoise">Réservé à l'équipe.</p>;
  const faits = SUJETS.filter((s) => choix[s.cle]).length;
  const enregistrer = async (final) => {
    setEnvoi(true);
    try {
      await base44.request("POST", `/api/planche-choix/${PLANCHE}`, { body: { choix, notes, valide: final } });
      setValide(final);
      toast.success(final ? "Choix validés : Claude peut les poser." : "Choix gardés.");
    } catch (e) { toast.error(e?.message || "Les choix ne sont pas enregistrés."); } finally { setEnvoi(false); }
  };
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-12 px-6 pb-32 pt-8 text-encre max-md:px-4">
      <header className="flex flex-col gap-1">
        <h1 className="m-0 font-titre text-[26px] font-medium">Planche du 18 décembre</h1>
        <p className="m-0 text-[13.5px] text-ardoise">Trois possibilités par sujet. Choisis-en une par ligne, puis « Valider mes choix ». Noms et chiffres inventés pour l'exemple.</p>
      </header>
      {SUJETS.map((s, i) => (
        <section key={s.cle} className="flex flex-col gap-4" aria-label={s.titre}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div><h2 className="m-0 font-titre text-[18px] font-medium">{i + 1}. {s.titre}</h2><p className="m-0 text-[13px] text-ardoise">{s.sous}</p></div>
            {choix[s.cle] && <span className="text-[13px] text-ardoise">Choisie : {choix[s.cle]}</span>}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {s.options.map(([lettre, titre, phrase, Rendu]) => (
              <Option key={lettre} lettre={lettre} titre={titre} phrase={phrase} Rendu={Rendu} choisie={choix[s.cle] === lettre}
                onChoisir={() => { setValide(false); setChoix((c) => ({ ...c, [s.cle]: lettre })); }} />
            ))}
          </div>
          <input value={notes[s.cle] || ""} onChange={(e) => { setValide(false); setNotes((n) => ({ ...n, [s.cle]: e.target.value })); }}
            placeholder="Une remarque sur ce sujet (facultatif)" className="h-10 rounded-[12px] border border-trait bg-transparent px-3 text-[13.5px] text-encre outline-none placeholder:text-brume" />
        </section>
      ))}
      <div className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
        <div className="flex items-center gap-3 rounded-full bg-panel py-2 pl-5 pr-2 backdrop-blur-[18px]" style={{ border: "var(--k-card-border)", boxShadow: "var(--k-pop-shadow)" }}>
          <span className="text-[13.5px] text-ardoise">{valide ? "Validé" : `${faits} sur ${SUJETS.length} choisis`}</span>
          <button type="button" disabled={envoi || !faits} onClick={() => enregistrer(true)} className="k-btn k-btn--principal disabled:opacity-50">Valider mes choix</button>
        </div>
      </div>
    </div>
  );
}
