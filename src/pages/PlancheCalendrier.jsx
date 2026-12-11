import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche du Tableau de bord des agents (11 déc. 2026, Jules : « garde notre layout actuel, le même calendrier, change
// seulement ce qu'il y a à l'intérieur de la case ») : le calendrier actuel six fois, le jour au-dessus des cartes, seul leur contenu change
// ; données inventées (aucune API, aucune IA). Réservée à l'équipe, hors menu, à /PlancheCalendrier.

const TRANSPARENT = { background: "transparent" };
const NOMS = ["François Divisia", "Marc Leroy", "Sophie Durand", "Nicolas Parroche", "Claire Martin", "Hugo Bernard", "Léa Petit", "Paul Morel", "Inès Garnier", "Tom Faure", "Julie Roux", "Yanis Blanc", "Emma Girard", "Lucas Bonnet", "Chloé Mercier", "Adam Lambert", "Sarah Fontaine", "Louis Chevalier"];
const VILLES = ["Nice", "Antibes", "Cannes", "Lyon", "Toulon", "Marseille"];
const EQUIPE = ["Jules", "Coralie", "Maxime", "Nora"];
const ISSUES = ["A des murs", "Répondeur", "Pas de murs", "À rappeler", "Intéressé", "Pas de réponse"];
const MOTIFS = ["Point de suivi", "Client dans sa zone", "Fiche à traiter", "Rappel convenu", "Agent A"];
const PLAFOND = 15;

const iso = (d) => d.toISOString().slice(0, 10);
const plus = (j, n) => { const d = new Date(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const semaineDe = (j) => { const d = new Date(`${j}T12:00:00Z`); return plus(j, -((d.getUTCDay() + 6) % 7)); };
const ouvre = (j) => ![0, 6].includes(new Date(`${j}T12:00:00Z`).getUTCDay());
const long = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(/^./, (x) => x.toUpperCase());
const court = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", timeZone: "UTC" }).replace(".", "");
const nomCourt = (n) => { const m = n.split(" "); return `${m[0]} ${m[m.length - 1][0]}.`; };
const pl = (n, un, plusieurs) => (n ? `${n} ${n > 1 ? plusieurs : un}` : `Aucun${un.startsWith("relance") ? "e" : ""} ${un}`);

/** Des données inventées, toujours les mêmes : six semaines avant aujourd'hui, six après. */
function donnees() {
  const auj = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const jours = [];
  for (let k = -42; k <= 42; k++) {
    const j = plus(auj, k);
    if (!ouvre(j)) continue;
    const graine = Math.abs(k * 7 + 3);
    const nRel = k < 0 ? 0 : k === 0 ? 9 : [4, 15, 8, 12, 3, 15, 6, 10, 2, 14][graine % 10];
    const nApp = k > 0 ? 0 : k === 0 ? 4 : 3 + (graine % 9);
    const relances = Array.from({ length: nRel }, (_, i) => ({
      id: `r${k}-${i}`, nom: NOMS[(i * 5 + graine) % NOMS.length], ville: VILLES[(i + graine) % VILLES.length], niveau: ["A", "B", "C"][(i + k) % 3],
      motif: MOTIFS[(i + graine) % MOTIFS.length], urgente: i === 0 && graine % 3 === 0, par: EQUIPE[(i + graine) % 4], fait: k === 0 && i < 3,
    })).map((x) => ({ ...x, moi: x.par === "Jules" }));
    const appels = Array.from({ length: nApp }, (_, i) => ({
      id: `a${k}-${i}`, nom: NOMS[(i * 7 + graine + 2) % NOMS.length], ville: VILLES[(i * 2 + graine) % VILLES.length], issue: ISSUES[(i + graine) % ISSUES.length],
      par: EQUIPE[(i + graine + 1) % 4], heure: `${String(9 + (i % 8)).padStart(2, "0")}:${String((i * 17) % 60).padStart(2, "0")}`,
    })).map((x) => ({ ...x, moi: x.par === "Jules" }));
    jours.push({ jour: j, passe: k < 0, auj: k === 0, relances, appels });
  }
  return { auj, jours, parJour: new Map(jours.map((x) => [x.jour, x])) };
}

/** La bascule « Toute l'équipe / Les miens », commune aux dessins. */
function Qui({ qui, setQui }) {
  return (
    <span className="inline-flex rounded-full border border-trait p-0.5" role="group" aria-label="De qui">
      {[["tous", "Toute l'équipe"], ["moi", "Les miens"]].map(([k, mot]) => (
        <button key={k} type="button" onClick={() => setQui(k)} aria-pressed={qui === k}
          className={`h-8 rounded-full px-3.5 text-[13px] transition-colors ${qui === k ? "bg-relief text-encre" : "text-ardoise hover:text-encre"}`} style={qui === k ? undefined : TRANSPARENT}>{mot}</button>
      ))}
    </span>
  );
}
const filtrer = (qui) => (l) => l.filter((x) => qui === "tous" || x.moi);

/** La liste d'un jour, commune : les relances prévues puis les appels faits. */
function ListeDuJour({ x, qui, grand = false }) {
  if (!x) return <p className="m-0 text-[13.5px] text-ardoise">Rien ce jour-là.</p>;
  const f = filtrer(qui);
  const rel = f(x.relances);
  const app = f(x.appels);
  const t = grand ? "text-[15px]" : "text-[14px]";
  return (
    <div className="flex flex-col gap-4">
      {!x.passe && (
        <div className="flex flex-col">
          <span className="pb-1.5 text-[13px] text-ardoise">{rel.length ? pl(rel.length, "relance prévue", "relances prévues") : "Pas de relance prévue."}</span>
          {rel.map((r) => (
            <div key={r.id} className="flex items-baseline gap-2.5 border-t border-trait py-2">
              <span className="w-4 flex-none text-[12.5px] text-ardoise">{r.niveau}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={`truncate ${t} ${r.fait ? "text-brume line-through" : "text-encre"}`}>{r.nom}</span>
                <span className="truncate text-[12.5px] text-ardoise">{r.urgente && <span className="text-alerte">Urgente · </span>}{[r.motif, r.ville, r.moi ? null : r.par].filter(Boolean).join(" · ")}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {(x.passe || x.auj) && (
        <div className="flex flex-col">
          <span className="pb-1.5 text-[13px] text-ardoise">{app.length ? pl(app.length, "appel fait", "appels faits") : "Aucun appel."}</span>
          {app.map((a) => (
            <div key={a.id} className="flex items-baseline gap-2.5 border-t border-trait py-2">
              <span className="w-11 flex-none text-[12.5px] tabular-nums text-ardoise">{a.heure}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={`truncate ${t} text-encre`}>{a.nom}</span>
                <span className="truncate text-[12.5px] text-ardoise">{[a.issue, a.ville, a.moi ? "moi" : a.par].join(" · ")}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Le mois en cases (lundi au vendredi), toujours le même : le jour au-dessus de la carte en « MAR 3 » (11 déc. 2026,
 * Jules : une constante) ; seul change le contenu de la carte (`rendu`). */
function GrilleMois({ d, mois, choisi, setChoisi, rendu }) {
  const [a, m] = mois.split("-").map(Number);
  const premier = new Date(Date.UTC(a, m - 1, 1));
  const debut = new Date(premier); debut.setUTCDate(1 - ((premier.getUTCDay() + 6) % 7));
  const tout = Array.from({ length: 42 }, (_, i) => { const x = new Date(debut); x.setUTCDate(debut.getUTCDate() + i); return x; });
  const cases = (tout.slice(35).some((y) => y.getUTCMonth() === premier.getUTCMonth()) ? tout : tout.slice(0, 35)).filter((x) => ouvre(iso(x)));
  return (
    <div className="grid min-w-0 flex-1 grid-cols-5 gap-x-1.5 gap-y-3">
      {cases.map((c) => {
        const j = iso(c);
        const x = d.parJour.get(j);
        const dans = c.getUTCMonth() === premier.getUTCMonth();
        const ton = x?.auj ? "rounded-full bg-menthe px-2 text-sur-menthe" : x?.passe ? "text-brume" : "text-craie";
        return (
          <div key={j} className={`flex flex-col gap-1.5 ${!dans || !x ? "opacity-30" : ""}`}>
            <span className={`self-start px-1 text-[12px] uppercase tabular-nums tracking-[0.12em] ${ton}`}>{court(j)}</span>
            <button type="button" disabled={!dans || !x} onClick={() => setChoisi(j)}
              className={`flex min-h-[110px] flex-1 flex-col gap-1 rounded-[18px] border p-2.5 text-left transition-colors ${choisi === j ? "border-bord-vif bg-relief" : "border-bord-doux bg-surface hover:border-bord-vif"}`}>
              {dans && x && rendu(x, j)}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function EnTeteMois({ mois, setMois, qui, setQui }) {
  const lib = new Date(`${mois}-01T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).replace(/^./, (x) => x.toUpperCase());
  const bouger = (n) => { const [a, m] = mois.split("-").map(Number); setMois(new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7)); };
  const fleche = "grid h-9 w-9 place-items-center rounded-full border border-trait text-craie";
  return (
    <div className="flex flex-wrap items-center gap-3 pb-4">
      <button type="button" onClick={() => bouger(-1)} aria-label="Mois précédent" className={fleche} style={TRANSPARENT}><ChevronLeft className="h-4 w-4" /></button>
      <span className="min-w-[150px] text-center text-[16px] text-encre">{lib}</span>
      <button type="button" onClick={() => bouger(1)} aria-label="Mois suivant" className={fleche} style={TRANSPARENT}><ChevronRight className="h-4 w-4" /></button>
      <Qui qui={qui} setQui={setQui} />
    </div>
  );
}

/** Le calendrier actuel, entier (mois, bascule, grille, panneau du jour) ; `rendu` fait la seule différence. */
function Calendrier({ d, rendu }) {
  const [mois, setMois] = useState(d.auj.slice(0, 7));
  const [choisi, setChoisi] = useState(d.auj);
  const [qui, setQui] = useState("tous");
  const f = filtrer(qui);
  return (
    <>
      <EnTeteMois mois={mois} setMois={setMois} qui={qui} setQui={setQui} />
      <div className="flex gap-5">
        <GrilleMois d={d} mois={mois} choisi={choisi} setChoisi={setChoisi}
          rendu={(x) => rendu({ x, rel: f(x.relances), app: f(x.appels), qui })} />
        <aside className="flex w-[340px] flex-none flex-col gap-3 rounded-[28px] border border-bord-doux bg-surface p-5">
          <span className="font-titre text-[20px] text-encre">{long(choisi)}</span>
          <ListeDuJour x={d.parJour.get(choisi)} qui={qui} />
        </aside>
      </div>
    </>
  );
}

const ligneNom = (y) => `truncate text-[12.5px] ${y.fait ? "text-brume line-through" : y.urgente ? "text-alerte" : "text-ardoise"}`;
const Noms = ({ l, n = 3 }) => (
  <>
    {l.slice(0, n).map((y) => <span key={y.id} className={ligneNom(y)}>{nomCourt(y.nom)}</span>)}
    {l.length > n && <span className="text-[12px] text-brume">+{l.length - n} autre{l.length - n > 1 ? "s" : ""}</span>}
  </>
);
const urgentes = (rel) => rel.filter((y) => y.urgente && !y.fait).length;

// 1 · L'actuel, pour comparer.
const rendu1 = ({ x, rel, app }) => (
  <>
    <span className="text-[13px] text-encre">{x.passe ? pl(app.length, "appel", "appels") : [rel.length ? pl(rel.length, "relance", "relances") : "", x.auj ? pl(app.length, "appel fait", "appels faits") : ""].filter(Boolean).join(" · ")}</span>
    <Noms l={x.passe ? app : rel} />
  </>
);

// 2 · Le grand chiffre : un nombre en grand et son mot dessous, rien d'autre ; aujourd'hui « 3 faites sur 9 ».
const rendu2 = ({ x, rel, app }) => {
  const n = x.passe ? app.length : rel.length;
  const faites = rel.filter((y) => y.fait).length;
  return (
    <span className="mt-auto flex flex-col">
      <span className="text-[28px] leading-none tabular-nums text-encre">{n || "–"}</span>
      <span className="mt-1 text-[12.5px] text-ardoise">{x.passe ? (n > 1 ? "appels faits" : "appel fait") : x.auj ? `relances, ${faites} faites` : n > 1 ? "relances prévues" : "relance prévue"}</span>
      {urgentes(rel) > 0 && !x.passe && <span className="text-[12.5px] text-alerte">{pl(urgentes(rel), "urgente", "urgentes")}</span>}
    </span>
  );
};

// 3 · Les noms d'abord : quatre noms avec leur lettre A, B ou C, le compte tout en bas.
const rendu3 = ({ x, rel, app }) => {
  const l = x.passe ? app : rel;
  return (
    <>
      {l.slice(0, 4).map((y) => (
        <span key={y.id} className="flex items-baseline gap-1.5">
          {y.niveau && <span className="w-3 flex-none text-[11.5px] text-brume">{y.niveau}</span>}
          <span className={ligneNom(y)}>{nomCourt(y.nom)}</span>
        </span>
      ))}
      <span className="mt-auto text-[12px] text-brume">{l.length > 4 ? `+${l.length - 4} · ` : ""}{x.passe ? pl(app.length, "appel", "appels") : pl(rel.length, "relance", "relances")}</span>
    </>
  );
};

// 4 · Fait et à faire : une barre de 15 (le plafond du jour) ; aujourd'hui, ce qui est fait la remplit en vert.
const rendu4 = ({ x, rel, app, qui }) => {
  if (x.passe) return <><span className="text-[13px] text-encre">{pl(app.length, "appel", "appels")}</span><Noms l={app} n={2} /></>;
  const faites = rel.filter((y) => y.fait).length;
  // Aujourd'hui : la part faite de la journée ; plus tard, dans « Les miens » : la charge sur les 15 du jour.
  const barre = x.auj ? [faites / (rel.length || 1), (rel.length - faites) / (rel.length || 1)] : qui === "moi" ? [0, rel.length / PLAFOND] : null;
  return (
    <>
      <span className="text-[13px] text-encre">{x.auj ? `${faites} sur ${rel.length} faites` : pl(rel.length, "relance", "relances")}</span>
      <Noms l={rel.filter((y) => !y.fait)} n={2} />
      {barre && (
        <span className="mt-auto flex h-1.5 overflow-hidden rounded-full bg-relief">
          <span className="h-full bg-menthe" style={{ width: `${Math.min(100, barre[0] * 100)}%` }} />
          <span className="h-full bg-craie" style={{ width: `${Math.min(100, barre[1] * 100)}%` }} />
        </span>
      )}
      {qui === "moi" && rel.length >= PLAFOND && <span className="text-[12px] text-craie">Plein</span>}
    </>
  );
};

// 5 · Qui fait quoi : une ligne par personne de l'équipe avec son nombre ; « Les miens » montre les noms.
const rendu5 = ({ x, rel, app, qui }) => {
  const l = x.passe ? app : rel;
  if (qui === "moi") return <><span className="text-[13px] text-encre">{x.passe ? pl(app.length, "appel", "appels") : pl(rel.length, "relance", "relances")}</span><Noms l={l} /></>;
  const par = EQUIPE.map((p) => [p, l.filter((y) => y.par === p).length]).filter(([, n]) => n);
  return (
    <>
      <span className="text-[13px] text-encre">{x.passe ? pl(app.length, "appel", "appels") : pl(rel.length, "relance", "relances")}</span>
      {par.map(([p, n]) => (
        <span key={p} className="flex items-baseline justify-between text-[12.5px]">
          <span className={p === "Jules" ? "text-encre" : "text-ardoise"}>{p === "Jules" ? "Moi" : p}</span>
          <span className="tabular-nums text-ardoise">{n}</span>
        </span>
      ))}
    </>
  );
};

// 6 · L'essentiel en une ligne : le nombre en haut à droite, une seule phrase dessous (« 2 urgentes », « Nicolas P. et 8 autres »).
const rendu6 = ({ x, rel, app }) => {
  const l = x.passe ? app : rel;
  const u = urgentes(rel);
  const phrase = !l.length ? "" : l.length === 1 ? nomCourt(l[0].nom) : `${nomCourt(l[0].nom)} et ${l.length - 1} autre${l.length > 2 ? "s" : ""}`;
  return (
    <>
      <span className="self-end text-[20px] leading-none tabular-nums text-encre">{l.length || ""}</span>
      <span className="mt-auto text-[12.5px] text-ardoise">{x.passe ? (l.length > 1 ? "appels" : l.length ? "appel" : "") : l.length > 1 ? "relances" : l.length ? "relance" : ""}</span>
      <span className="truncate text-[12.5px] text-craie">{phrase}</span>
      {!x.passe && u > 0 && <span className="text-[12px] text-alerte">{pl(u, "urgente", "urgentes")}</span>}
    </>
  );
};

const ESSAIS = [
  ["1", "L'actuel", "« 9 relances », trois noms, « +6 autres ».", rendu1],
  ["2", "Le grand chiffre", "Un seul nombre en grand et son mot, les urgentes en rouge. Aucun nom : on les lit à droite.", rendu2],
  ["3", "Les noms d'abord", "Quatre noms avec leur lettre A, B ou C, le compte tout en bas.", rendu3],
  ["4", "Fait et à faire", "Aujourd'hui « 3 sur 9 faites », deux noms qui restent et une barre (vert ce qui est fait, clair ce qui reste) ; dans « Les miens », la barre des jours à venir dit la charge sur 15, et « Plein ».", rendu4],
  ["5", "Qui fait quoi", "Le total puis une ligne par personne (Moi, Coralie, Maxime, Nora) avec son nombre. « Les miens » remet les noms.", rendu5],
  ["6", "L'essentiel en une ligne", "Le nombre en haut à droite, une seule phrase en bas (« Hugo B. et 8 autres »), les urgentes en rouge.", rendu6],
];

export default function PlancheCalendrier() {
  const user = useUser();
  const d = useMemo(donnees, []);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-12 px-6 py-8 max-md:px-4">
      <div>
        <h1 className="m-0 text-[24px] font-normal text-encre">Tableau de bord des agents : le contenu des cases</h1>
        <p className="m-0 mt-1 max-w-[860px] text-[13.5px] text-ardoise">Le même calendrier six fois, avec le panneau du jour à droite ; le jour au-dessus de chaque carte (« MAR 3 ») partout ; seul change ce qu'il y a dans la carte. Données inventées ; tout se clique. Dites le numéro qui vous plaît, ou ce qu'il faut prendre dans plusieurs.</p>
      </div>
      {ESSAIS.map(([n, nom, texte, rendu]) => (
        <section key={n} className="flex flex-col gap-3">
          <div>
            <p className="m-0 text-[17px] text-encre">{n} · {nom}</p>
            <p className="m-0 mt-0.5 max-w-[860px] text-[13px] text-ardoise">{texte}</p>
          </div>
          <div className="rounded-[32px] border border-bord-doux bg-fond p-6"><Calendrier d={d} rendu={rendu} /></div>
        </section>
      ))}
    </div>
  );
}
