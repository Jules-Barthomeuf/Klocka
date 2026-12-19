import React, { useMemo, useState } from "react";
import { Check, Mail as IconeMail, Phone, Plus, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La maquette « Mes suivis » (19 déc. 2026, Jules, après la lecture des remarques de l'équipe : Nora, « un onglet Rappels
// où l'on ajoute à la main “attente adresse mail par SMS”, “attente fiche par mail”, et après juste fait ou pas fait » ;
// Coralie, « changer et rajouter les rappels à la main » ; Maxime, « pas de relance quand le numéro est faux », « retrouver
// les agents avec qui j'ai échangé récemment »). Relances devient une liste qui appartient à l'analyste : qui j'attends,
// quoi, pour quand, fait ou pas fait. Agents inventés, rien ne part, aucune IA. Hors menu (adresse /PlancheSuivis).

const AUJOURDHUI = "2026-12-19";
const AGENTS = {
  1: { nom: "Hugo Marchal", agence: "Marchal Commerce", ville: "Lyon", tel: "06 00 00 00 01", mail: "h.marchal@marchal.test", dit: "Deux fiches de murs loués à envoyer cette semaine.", dernier: "2026-12-11", histo: ["11 déc. · appel · a promis deux fiches", "11 déc. · mail de présentation parti"] },
  2: { nom: "Léa Fontaine", agence: "Fontaine Immobilier d'entreprise", ville: "Annecy", tel: "06 00 00 00 02", mail: "lea@fontaine.test", dit: "Un retail park de 12 cellules à Seynod, tout est loué.", dernier: "2026-12-07", histo: ["7 déc. · appel · retail park cité"] },
  3: { nom: "Inès Robin", agence: "Robin Transactions", ville: "Nancy", tel: "06 00 00 00 03", mail: "", dit: "Envoyez-moi un mail, je regarde ce que j'ai.", dernier: "2026-12-17", histo: ["17 déc. · appel · veut un mail, adresse à envoyer par SMS"] },
  4: { nom: "Paul Girard", agence: "Girard & Fils", ville: "Grenoble", tel: "06 00 00 00 04", mail: "paul@girard.test", dit: "Une pharmacie à Échirolles, le vendeur hésite.", dernier: "2026-11-28", histo: ["16 sept. · fiche reçue", "28 nov. · appel · pharmacie évoquée"] },
  5: { nom: "Sarah Benali", agence: "Côte Commerces", ville: "Nice", tel: "06 00 00 00 05", mail: "sarah@cote.test", dit: "Des murs loués en vente à la découpe, en mandat en fin d'année.", dernier: "2026-12-02", histo: ["2 déc. · appel · vente à la découpe"] },
  6: { nom: "Marc Lambert", agence: "Lambert Pro", ville: "Bordeaux", tel: "06 00 00 00 06", mail: "marc@lambert.test", dit: "Rien en ce moment, rappelez-moi en janvier.", dernier: "2026-12-18", histo: ["18 déc. · appel · rappeler en janvier"] },
  7: { nom: "Julien Morel", agence: "Morel Immo", ville: "Rennes", tel: "06 00 00 00 07", mail: "j.morel@morel.test", dit: "Surtout du résidentiel, parfois un local en pied d'immeuble.", dernier: "2026-12-16", histo: ["16 déc. · appel"] },
};
const DEPART = [
  { id: 1, agent: 1, quoi: "Attente fiche par mail (deux murs loués)", le: "2026-12-16", origine: "Après l'appel du 11 déc." },
  { id: 2, agent: 3, quoi: "Attente adresse mail par SMS", le: "2026-12-19", origine: "Ajouté à la main" },
  { id: 3, agent: 2, quoi: "Attente dossier du retail park de Seynod", le: "2026-12-19", origine: "Fiche promise" },
  { id: 4, agent: 4, quoi: "Le rappeler : la pharmacie d'Échirolles", le: "2026-12-22", origine: "Après l'appel du 28 nov." },
  { id: 5, agent: 5, quoi: "Attente mandat de la vente à la découpe", le: "2026-12-29", origine: "Fiche promise" },
  { id: 6, agent: 6, quoi: "Le rappeler en janvier", le: "2027-01-06", origine: "Après l'appel du 18 déc." },
];
const MODELES = ["Attente fiche par mail", "Attente adresse mail par SMS", "Le rappeler", "Attente dossier"];

const jour = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const plus = (n) => { const d = new Date(`${AUJOURDHUI}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function groupe(le) {
  if (le < AUJOURDHUI) return "En retard";
  if (le === AUJOURDHUI) return "Aujourd'hui";
  if (le <= plus(7)) return "Cette semaine";
  return "Plus tard";
}
const GROUPES = ["En retard", "Aujourd'hui", "Cette semaine", "Plus tard"];

/** Une ligne : la case Fait, l'agent, ce qu'on attend (modifiable), la date (modifiable). */
function LigneSuivi({ s, ici, onChoisir, onChanger, onFait }) {
  const a = AGENTS[s.agent];
  return (
    <div className={`group flex items-start gap-3 border-b max-md:flex-wrap border-bord-doux px-3 py-3 ${ici ? "bg-relief/60" : "hover:bg-relief/30"}`}>
      <button type="button" onClick={onFait} aria-label={s.fait ? "Pas fait" : "Fait"} title={s.fait ? "Remettre à faire" : "Fait"}
        className={`mt-0.5 grid h-[18px] w-[18px] flex-none place-items-center rounded-[5px] border-[1.5px] ${s.fait ? "border-menthe bg-menthe text-sur-menthe" : "border-brume hover:border-encre"}`} style={s.fait ? undefined : { background: "transparent" }}>
        {s.fait && <Check className="h-3 w-3" strokeWidth={3} />}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button type="button" onClick={onChoisir} className={`w-fit p-0 text-left text-[15px] ${s.fait ? "text-brume line-through" : "text-encre"}`} style={{ background: "transparent" }}>
          {a.nom} <span className="text-[13px] text-ardoise">· {a.agence}, {a.ville}</span>
        </button>
        <input value={s.quoi} onChange={(e) => onChanger({ quoi: e.target.value })} aria-label="Ce qu'on attend"
          className={`w-full border-0 bg-transparent p-0 text-[14px] outline-none focus:text-encre ${s.fait ? "text-brume" : "text-craie"}`} />
        <span className="text-[12px] text-brume">{s.origine}</span>
      </div>
      <input type="date" value={s.le} onChange={(e) => e.target.value && onChanger({ le: e.target.value })} aria-label="Pour quand"
        className={`w-[124px] flex-none rounded-full border border-transparent bg-transparent px-2.5 py-1 text-[13px] max-md:ml-[30px] max-md:-mt-2 max-md:basis-[calc(100%-30px)] max-md:px-0 outline-none hover:border-trait focus:border-trait ${s.le < AUJOURDHUI && !s.fait ? "text-alerte" : "text-ardoise"}`} />
    </div>
  );
}

/** La ligne qu'on ajoute à la main : l'agent, ce qu'on attend (ou un modèle d'un clic), pour quand. */
function Ajout({ onAjouter, onFermer }) {
  const [agent, setAgent] = useState("");
  const [quoi, setQuoi] = useState("");
  const [le, setLe] = useState(plus(3));
  const ok = agent && quoi.trim();
  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-surface px-5 py-4">
      <div className="flex items-center justify-between"><span className="text-[15px] text-encre">Nouveau suivi</span><button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-7 w-7 place-items-center rounded-full text-ardoise hover:bg-ctl" style={{ background: "transparent" }}><X className="h-4 w-4" /></button></div>
      <div className="grid grid-cols-[1fr_1.4fr_140px] gap-2 max-md:grid-cols-1">
        <select value={agent} onChange={(e) => setAgent(e.target.value)} className="h-10 rounded-[12px] border border-trait bg-transparent px-3 text-[14px] text-craie outline-none">
          <option value="">Quel agent ?</option>
          {Object.entries(AGENTS).map(([id, a]) => <option key={id} value={id}>{a.nom} · {a.ville}</option>)}
        </select>
        <input value={quoi} onChange={(e) => setQuoi(e.target.value)} placeholder="Ce que j'attends" className="h-10 rounded-[12px] border border-trait bg-transparent px-3 text-[14px] text-encre outline-none placeholder:text-brume" />
        <input type="date" value={le} onChange={(e) => setLe(e.target.value)} className="h-10 rounded-[12px] border border-trait bg-transparent px-3 text-[14px] text-craie outline-none" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {MODELES.map((m) => <button key={m} type="button" onClick={() => setQuoi(m)} className="rounded-full bg-ctl px-3 py-1 text-[12.5px] text-craie hover:text-encre">{m}</button>)}
        <button type="button" disabled={!ok} onClick={() => onAjouter({ agent: Number(agent), quoi: quoi.trim(), le })} className="k-btn k-btn--principal ml-auto inline-flex h-9 items-center px-4 disabled:opacity-40">Ajouter</button>
      </div>
    </div>
  );
}

/** Ce qui arrive après un appel : le suivi proposé, à garder, changer ou refuser (mauvais numéro, pas intéressé). */
function Propose({ onGarder, onRefuser }) {
  const [quoi, setQuoi] = useState("Attente fiche par mail");
  const [le, setLe] = useState(plus(4));
  return (
    <div className="flex flex-col gap-2.5 rounded-[18px] bg-surface px-5 py-4">
      <span className="text-[13px] text-ardoise">Tu viens d'appeler <span className="text-encre">Julien Morel</span> (Morel Immo, Rennes). Suivi proposé :</span>
      <div className="flex flex-wrap items-center gap-2">
        <input value={quoi} onChange={(e) => setQuoi(e.target.value)} className="h-9 min-w-[220px] flex-1 rounded-[10px] border border-trait bg-transparent px-3 text-[14px] text-encre outline-none" />
        <input type="date" value={le} onChange={(e) => setLe(e.target.value)} className="h-9 rounded-[10px] border border-trait bg-transparent px-3 text-[13.5px] text-craie outline-none" />
        <button type="button" onClick={() => onGarder({ agent: 7, quoi, le, origine: "Après l'appel d'aujourd'hui" })} className="k-btn k-btn--principal inline-flex h-9 items-center px-4">Garder</button>
        <button type="button" onClick={onRefuser} className="k-btn k-btn--secondaire inline-flex h-9 items-center px-4">Pas de relance</button>
      </div>
      <span className="text-[12px] text-brume">« Pas de relance » : mauvais numéro, pas intéressé, rien à attendre.</span>
    </div>
  );
}

/** L'agent, à droite : ce qu'il a dit, ses échanges, Appeler et le mail. */
function Agent({ id, onFermer }) {
  const a = AGENTS[id];
  const [mail, setMail] = useState(false);
  return (
    <div key={id} className="flex flex-col gap-4 rounded-[18px] bg-surface px-6 py-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1"><span className="text-[20px] text-encre">{a.nom}</span><span className="text-[13.5px] text-ardoise">{a.agence} · {a.ville} · <span className="text-craie">{a.tel}</span></span></div>
        <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:bg-ctl lg:hidden" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
      </div>
      <p className="m-0 text-[14.5px] text-craie">« {a.dit} »</p>
      <div className="flex gap-2">
        <button type="button" className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-4"><Phone className="h-4 w-4" />Appeler</button>
        <button type="button" onClick={() => setMail((v) => !v)} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><IconeMail className="h-4 w-4" />Écrire</button>
      </div>
      {mail && (
        <div className="flex flex-col rounded-[14px] bg-relief px-4 py-2">
          <span className="border-b border-trait py-2 text-[13.5px] text-craie"><span className="mr-3 text-brume">À</span>{a.mail || <span className="text-alerte">pas d'adresse</span>}</span>
          <span className="border-b border-trait py-2 text-[13.5px] text-encre"><span className="mr-3 text-brume">Objet</span>Suite à notre échange</span>
          <span className="py-2 text-[13.5px] leading-[1.55] text-craie">Bonjour, je me permets de vous recontacter au sujet de ma recherche de murs commerciaux…</span>
        </div>
      )}
      <div className="flex flex-col"><span className="pb-1 text-[12.5px] text-brume">Nos échanges</span>{a.histo.map((h) => <span key={h} className="border-b border-bord-doux py-1.5 text-[13px] text-craie last:border-b-0">{h}</span>)}</div>
    </div>
  );
}

export default function PlancheSuivis() {
  const user = useUser();
  const [suivis, setSuivis] = useState(DEPART);
  const [vue, setVue] = useState("suivis");
  const [choisi, setChoisi] = useState(1);
  const [ajout, setAjout] = useState(false);
  const [propose, setPropose] = useState(true);
  const [voirFaits, setVoirFaits] = useState(false);
  const changer = (id, champs) => setSuivis((ss) => ss.map((s) => (s.id === id ? { ...s, ...champs } : s)));
  const ajouter = (s) => { setSuivis((ss) => [...ss, { id: Date.now(), origine: "Ajouté à la main", ...s }]); setAjout(false); };
  const recents = useMemo(() => Object.entries(AGENTS).sort(([, p], [, q]) => q.dernier.localeCompare(p.dernier)), []);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const visibles = suivis.filter((s) => voirFaits || !s.fait).sort((p, q) => p.le.localeCompare(q.le));
  const aFaire = suivis.filter((s) => !s.fait && s.le <= AUJOURDHUI).length;
  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0">Mes suivis</h1>
        <span className="text-[14px] text-ardoise">{aFaire} à faire aujourd'hui</span>
        <span className="ml-auto text-[13px] text-brume">Maquette : agents inventés, rien ne part</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[["suivis", "Suivis"], ["agents", "Agents récents"]].map(([k, mot]) => <button key={k} type="button" onClick={() => setVue(k)} className={`k-pastille-ronde ${vue === k ? "" : "!text-ardoise hover:!text-encre"}`}>{mot}</button>)}
        {vue === "suivis" && <button type="button" onClick={() => setAjout(true)} className="k-btn k-btn--principal ml-auto inline-flex h-9 items-center gap-1.5 px-4"><Plus className="h-4 w-4" />Ajouter un suivi</button>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-start gap-6 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4">
          {vue === "suivis" && (
            <>
              {ajout && <Ajout onAjouter={ajouter} onFermer={() => setAjout(false)} />}
              {propose && <Propose onGarder={(s) => { ajouter(s); setPropose(false); }} onRefuser={() => setPropose(false)} />}
              {GROUPES.map((g) => {
                const ss = visibles.filter((s) => groupe(s.le) === g);
                if (!ss.length) return null;
                return (
                  <div key={g} className="flex flex-col">
                    <span className={`pb-1.5 text-[13px] ${g === "En retard" ? "text-alerte" : "text-ardoise"}`}>{g} · {ss.length}</span>
                    <div className="flex flex-col border-t border-bord-doux">
                      {ss.map((s) => <LigneSuivi key={s.id} s={s} ici={choisi === s.agent} onChoisir={() => setChoisi(s.agent)} onChanger={(c) => changer(s.id, c)} onFait={() => changer(s.id, { fait: !s.fait })} />)}
                    </div>
                  </div>
                );
              })}
              <button type="button" onClick={() => setVoirFaits((v) => !v)} className="w-fit p-0 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
                {voirFaits ? "Cacher les suivis faits" : `Voir les suivis faits (${suivis.filter((s) => s.fait).length})`}
              </button>
            </>
          )}
          {vue === "agents" && (
            <div className="flex flex-col border-t border-bord-doux">
              {recents.map(([id, a]) => (
                <button key={id} type="button" onClick={() => setChoisi(Number(id))} className={`grid grid-cols-[1fr_auto] items-center gap-3 border-b border-bord-doux px-3 py-3 text-left ${choisi === Number(id) ? "bg-relief/60" : "hover:bg-relief/30"}`} style={choisi === Number(id) ? undefined : { background: "transparent" }}>
                  <span className="min-w-0"><span className="block text-[15px] text-encre">{a.nom}</span><span className="block truncate text-[13px] text-ardoise">{a.agence} · {a.ville}</span></span>
                  <span className="text-[13px] text-ardoise">{a.dernier === AUJOURDHUI ? "aujourd'hui" : jour(a.dernier)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {choisi && <div className="lg:sticky lg:top-4"><Agent id={choisi} onFermer={() => setChoisi(null)} /></div>}
      </div>
    </div>
  );
}
