import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FileText, Loader2, Search, Upload, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { ouvrirGoogleDrive } from "@/components/ui/ajout-fichier";
import { BarreMoments, Explication, ListeMoments, Pastille, useFlechesMoments } from "@/components/crm/MomentsForts";
import { SORTES } from "@/lib/moments-forts";
import { useFondFiche } from "@/lib/fond-fiche";

// Les rendez-vous de l'équipe dans Mes clients (17 déc. 2026, Jules : « un truc sur la plateforme pour avoir accès à
// toutes les transcriptions des rendez-vous : le résumé d'une présentation, le projet immobilier… comme les notes de
// Gemini » ; « dans la partie Mes clients, les transcriptions »). La carte de la colonne de droite liste chaque visio
// gardée (extension, transcript importé, compte rendu de Gemini) ; un clic ouvre ses notes et sa transcription.
// « Importer » prend les comptes rendus de Gemini (PDF, Word, texte), plusieurs à la fois, lus par le code sans IA.

const CLE = ["rendez-vous"];
const jour = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }) : "");
const jourLong = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "");
const heure = (s) => { if (!Number.isFinite(s)) return ""; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? `${String(h).padStart(2, "0")}:` : ""}${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`; };
const sansAccents = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const enBase64 = (f) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = ko; r.readAsDataURL(f); });

export function useRendezVous() {
  return useQuery({ queryKey: CLE, queryFn: () => base44.request("GET", "/api/rendez-vous"), staleTime: 30_000 });
}

/** La carte de la colonne de droite : les rendez-vous, du plus récent au plus ancien, et l'import des notes de Gemini. */
export function CarteRendezVous({ replie = false }) {
  const { data, isLoading } = useRendezVous();
  // Fermée d'office dans Mes clients (18 déc. 2026, Jules) : le titre et Importer ; un clic sur le titre l'ouvre.
  const [deplie, setDeplie] = useState(!replie);
  const qc = useQueryClient();
  const [ouvert, setOuvert] = useState(null);
  const [q, setQ] = useState("");
  const [seulsSansClient, setSeulsSansClient] = useState(false);
  const [envoi, setEnvoi] = useState(null); // { fait, total, erreurs: [] }
  const entree = useRef(null);
  const tous = data?.rendez_vous || [];
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  const sansClient = tous.filter((r) => r.sans_client).length;
  const vus = tous.filter((r) => !seulsSansClient || r.sans_client)
    .filter((r) => !mots.length || mots.every((m) => sansAccents([r.client, r.titre, r.sorte, r.accroche, r.resume].join(" ")).includes(m)));

  // Un à un, l'avancée à l'écran : des fichiers de l'ordinateur (`File`) ou du Drive (`{ drive_id, nom }`).
  const importer = async (fichiers) => {
    const l = [...(fichiers || [])].filter((f) => f.drive_id || /\.(pdf|docx|txt|md)$/i.test(f.name));
    if (!l.length) return;
    const etat = { fait: 0, total: l.length, nouveaux: 0, deja: 0, fiches: 0, erreurs: [] };
    setEnvoi({ ...etat });
    for (const f of l) {
      try {
        let r;
        if (f.drive_id) r = await base44.request("POST", "/api/rendez-vous/drive/fichier", { body: { drive_id: f.drive_id, nom: f.nom } });
        else {
          if (f.size > 15_000_000) throw new Error(`${f.name} : trop lourd.`);
          r = await base44.request("POST", "/api/rendez-vous/import", { body: { nom: f.name, contenu: await enBase64(f) } });
        }
        if (r.deja) etat.deja += 1; else etat.nouveaux += 1;
        if (r.fiche?.fait) etat.fiches += 1;
      } catch (e) { etat.erreurs.push(e?.message || f.name || f.nom); }
      etat.fait += 1;
      setEnvoi({ ...etat });
    }
    qc.invalidateQueries({ queryKey: CLE });
    qc.invalidateQueries({ queryKey: ["dashboard-equipe-clients"] });
    qc.invalidateQueries({ queryKey: ["fiche-dossier"] });
  };

  // « Importer » ouvre Google Drive (17 déc. 2026, Jules : « ça me redirige vers le Drive, je sélectionne ce que je veux
  // et ça les remplit ») : un dossier (« Meet Recordings ») ou des fichiers ; le serveur garde les comptes rendus, saute
  // ceux déjà importés. Sans compte Google ou si le sélecteur ne s'ouvre pas, les fichiers de l'ordinateur.
  const [lecture, setLecture] = useState(false);
  const depuisDrive = async () => {
    let choisis;
    try { choisis = await ouvrirGoogleDrive({ multiple: true, dossiers: true }); } catch { choisis = null; }
    if (choisis === null) { entree.current?.click(); return; }
    if (!choisis.length) return;
    setLecture(true);
    try {
      const r = await base44.request("POST", "/api/rendez-vous/drive/liste", { body: { selection: choisis } });
      const nouveaux = (r.fichiers || []).filter((f) => !f.deja);
      if (!nouveaux.length) { setEnvoi({ fait: 0, total: 0, nouveaux: 0, deja: (r.fichiers || []).length, fiches: 0, erreurs: (r.fichiers || []).length ? [] : ["Aucun compte rendu de Gemini dans ce choix."] }); return; }
      setLecture(false);
      await importer(nouveaux);
    } catch (e) { setEnvoi({ fait: 0, total: 0, nouveaux: 0, deja: 0, fiches: 0, erreurs: [e?.message || "Drive illisible."] }); }
    finally { setLecture(false); }
  };

  return (
    <div className="flex flex-col rounded-[18px] bg-carte p-4"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); importer(e.dataTransfer.files); }}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0">
          <button type="button" onClick={() => setDeplie((o) => !o)} aria-expanded={deplie}
            className="group/titre inline-flex items-center gap-1.5 text-[17px] font-normal leading-6 text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
            Rendez-vous{tous.length ? <span className="text-brume"> · {tous.length}</span> : null}
            <ChevronRight aria-hidden className="h-4 w-4 transition-transform duration-300" strokeWidth={2.4} style={{ transform: deplie ? "rotate(90deg)" : "none" }} />
          </button>
        </h3>
        <button type="button" onClick={depuisDrive} disabled={lecture || (envoi && envoi.fait < envoi.total)}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] text-ardoise hover:bg-ctl hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}
          title="Choisir dans Google Drive un dossier ou des comptes rendus de Gemini">
          {lecture ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}Importer
        </button>
        <input ref={entree} type="file" multiple accept=".pdf,.docx,.txt,.md" className="hidden" onChange={(e) => { importer(e.target.files); e.target.value = ""; }} />
      </div>
      {lecture && <p className="m-0 mt-2 flex items-center gap-2 text-[12.5px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Lecture du Drive…</p>}
      {envoi && !lecture && (
        <p className="m-0 mt-2 flex items-center gap-2 text-[12.5px] text-ardoise">
          {envoi.fait < envoi.total ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Lecture {envoi.fait + 1} sur {envoi.total}…</>
            : <span>{[envoi.nouveaux ? `${envoi.nouveaux} ajouté${envoi.nouveaux > 1 ? "s" : ""}` : null, envoi.deja ? `${envoi.deja} déjà là` : null, envoi.fiches ? `${envoi.fiches} fiche${envoi.fiches > 1 ? "s" : ""} remplie${envoi.fiches > 1 ? "s" : ""}` : null, envoi.erreurs.length ? `${envoi.erreurs.length} illisible${envoi.erreurs.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}
              {envoi.erreurs.length > 0 && <span className="block text-alerte">{envoi.erreurs.slice(0, 3).join(" ; ")}</span>}</span>}
        </p>
      )}
      {deplie && <div className="k-doux flex flex-col">
      {tous.length > 4 && (
        <label className="mt-3 flex h-8 items-center gap-2 rounded-full border border-trait px-3 focus-within:border-bord-doux">
          <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Un client, un sujet…" aria-label="Chercher un rendez-vous"
            className="w-full border-none bg-transparent text-[13px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        </label>
      )}
      {/* Les rendez-vous que le code n'a pas su relier (18 déc. 2026, Jules : « l'avis de chaque personne sur les projets
          présentés, c'est crucial ») : un clic les montre seuls ; chacun se relie dans sa fenêtre. */}
      {sansClient > 0 && (
        <button type="button" onClick={() => setSeulsSansClient((v) => !v)} aria-pressed={seulsSansClient}
          className={`mt-3 inline-flex items-center gap-1.5 self-start rounded-full px-3 py-1 text-[12.5px] ${seulsSansClient ? "bg-encre text-fond" : "bg-ctl text-ambre hover:text-encre"}`}>
          {sansClient} sans client{seulsSansClient ? " · tout voir" : " · à relier"}
        </button>
      )}
      {isLoading && !data ? <span className="mt-2 text-[13.5px] text-brume">Lecture…</span>
        : !tous.length ? <span className="mt-2 text-[13.5px] leading-[1.5] text-brume">Aucun rendez-vous gardé. « Importer » ouvre Google Drive : choisissez le dossier des comptes rendus de Gemini (Meet Recordings), ou glissez des fichiers ici.</span>
        : (
          <span className="mt-2 flex flex-col">
            {vus.map((r) => (
              <button key={r.id} type="button" onClick={() => setOuvert(r.id)} className="group/rdv flex min-w-0 flex-col gap-1 border-t border-trait py-3 text-left first:border-t-0 first:pt-1" style={{ background: "transparent" }}>
                <span className="flex min-w-0 items-baseline justify-between gap-2">
                  <span className="truncate text-[14px] text-encre group-hover/rdv:underline">{r.client || r.titre}{r.sans_client && <span className="text-[12px] text-ambre"> · sans client</span>}</span>
                  <span className="flex-none text-[12px] text-ardoise">{jour(r.le)}</span>
                </span>
                <span className="truncate text-[12.5px] text-ardoise">{[r.sorte, r.duree_min ? `${r.duree_min} min` : null, r.par].filter(Boolean).join(" · ")}</span>
                {(r.accroche || r.resume) && <span className="line-clamp-2 text-[12.5px] leading-[1.5] text-ardoise">{r.accroche || r.resume}</span>}
              </button>
            ))}
            {!vus.length && <span className="py-2 text-[13px] text-brume">Aucun rendez-vous pour cette recherche.</span>}
          </span>
        )}
      </div>}
      {ouvert && <FenetreRendezVous id={ouvert} onFermer={() => setOuvert(null)} />}
    </div>
  );
}

/**
 * Les présentations récentes (18 déc. 2026, Jules : « pour les gens qui ne sont pas là cette semaine et qui reviennent :
 * les présentations qu'on a faites et les points soulevés ») : les présentations, la plus récente d'abord, le client, le
 * jour, la phrase d'accroche et un point de couleur par moment fort ; un clic ouvre la présentation sur son premier moment
 * fort, la transcription à droite. Cinq d'abord, « Voir plus » pour la suite.
 */
export function CartePresentations() {
  const { data, isLoading } = useRendezVous();
  const [ouvert, setOuvert] = useState(null);
  const [combien, setCombien] = useState(5);
  const liste = (data?.rendez_vous || []).filter((r) => r.type === "presentation" && !r.pas_un_client);
  return (
    <div className="flex flex-col rounded-[18px] bg-carte p-4">
      <h3 className="m-0 text-[17px] font-normal leading-6 text-ardoise">Présentations récentes</h3>
      {isLoading && !data ? <span className="mt-2 text-[13.5px] text-brume">Lecture…</span>
        : !liste.length ? <span className="mt-2 text-[13.5px] leading-[1.5] text-brume">Aucune présentation gardée pour l'instant.</span>
        : (
          <span className="mt-2 flex flex-col">
            {liste.slice(0, combien).map((r) => (
              <button key={r.id} type="button" onClick={() => setOuvert(r.id)} className="group/pres flex min-w-0 flex-col gap-1 rounded-[12px] py-2.5 text-left first:pt-1 last:pb-0" style={{ background: "transparent" }}>
                <span className="flex min-w-0 items-baseline justify-between gap-2">
                  <span className="truncate text-[14px] text-encre group-hover/pres:underline">{r.client || r.titre}</span>
                  <span className="flex-none text-[12px] text-ardoise">{jour(r.le)}{r.par ? ` · ${r.par}` : ""}</span>
                </span>
                {(r.accroche || r.resume) && <span className="line-clamp-2 text-[12.5px] leading-[1.5] text-ardoise">{r.accroche || r.resume}</span>}
                {r.moments_sortes?.length > 0 && (
                  <span className="flex items-center gap-1 pt-0.5" aria-label={`${r.moments_sortes.length} moments forts`}>
                    {r.moments_sortes.map((s, k) => <span key={k} title={(SORTES[s] || SORTES.question).mot} className={`h-1.5 w-1.5 rounded-full ${(SORTES[s] || SORTES.question).point}`} />)}
                    <span className="ml-1 text-[12px] text-brume">{r.moments_sortes.length} moment{r.moments_sortes.length > 1 ? "s" : ""} fort{r.moments_sortes.length > 1 ? "s" : ""}</span>
                  </span>
                )}
              </button>
            ))}
            {liste.length > combien && (
              <button type="button" onClick={() => setCombien((n) => n + 10)} className="self-start pt-1 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Voir plus</button>
            )}
          </span>
        )}
      {ouvert && <FenetreRendezVous id={ouvert} onFermer={() => setOuvert(null)} />}
    </div>
  );
}

/**
 * Relier un rendez-vous à son client (18 déc. 2026, Jules) : les noms lus dans le titre et les invités sont proposés,
 * sinon on cherche ; un clic relie, et Haiku lit le rendez-vous pour remplir sa fiche (avis sur chaque projet présenté).
 * Un rendez-vous déjà relié montre son client et « Changer ». « Pas un client » le sort de la liste à relier.
 */
function RelierClient({ r }) {
  const qc = useQueryClient();
  const [ouvert, setOuvert] = useState(r.sans_client);
  const [q, setQ] = useState(() => r.candidats?.[0] || "");
  const [etat, setEtat] = useState(null); // { attente } | { fait, texte } | { erreur }
  const { data } = useQuery({ queryKey: ["rendez-vous-clients", q], queryFn: () => base44.request("GET", `/api/rendez-vous/clients?q=${encodeURIComponent(q)}`), enabled: ouvert && q.trim().length >= 2, staleTime: 60_000 });
  const relier = async (corps) => {
    setEtat({ attente: true });
    try {
      const x = await base44.request("POST", `/api/rendez-vous/${r.id}/relier`, { body: corps });
      const f = x.fiche;
      setEtat({ fait: true, texte: corps.pas_un_client ? "Sorti de la liste à relier." : f?.fait ? `Relié et lu : ${f.projets ? `${f.projets} projet${f.projets > 1 ? "s" : ""} et ` : ""}${f.champs || 0} case${f.champs > 1 ? "s" : ""} sur sa fiche.` : f?.raison === "plafond" ? "Relié. Lecture non faite : le plafond de 3 $ est atteint." : f?.raison === "vide" ? "Relié. Rien à lire dans ce rendez-vous." : f?.raison === "deja" ? "Relié (déjà lu)." : `Relié. ${f?.error ? `Lecture impossible : ${f.error}` : ""}` });
      setOuvert(false);
      qc.invalidateQueries({ queryKey: CLE });
      qc.invalidateQueries({ queryKey: ["dashboard-equipe-clients"] });
      qc.invalidateQueries({ queryKey: ["fiche-dossier"] });
      qc.invalidateQueries({ queryKey: ["rendez-vous-dits"] });
    } catch (e) { setEtat({ erreur: e?.message || "Impossible de relier." }); }
  };
  const liste = data?.clients || [];
  return (
    <div className="flex flex-col gap-2 border-b border-trait bg-carte px-6 py-3">
      <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
        {r.client_twenty_id && !ouvert ? (
          <>
            <span className="text-ardoise">Client relié :</span><span className="text-encre">{r.client}</span>
            <button type="button" onClick={() => setOuvert(true)} className="rounded-full px-2.5 py-0.5 text-[12.5px] text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>Changer</button>
          </>
        ) : (
          <>
            <span className={r.sans_client ? "text-ambre" : "text-ardoise"}>{r.sans_client ? "Sans client : à qui est ce rendez-vous ?" : "Changer de client"}</span>
            {(r.candidats || []).map((c) => (
              <button key={c} type="button" onClick={() => setQ(c)} className={`rounded-full px-2.5 py-0.5 text-[12.5px] ${q === c ? "bg-encre text-fond" : "bg-ctl text-ardoise hover:text-encre"}`}>{c}</button>
            ))}
            <label className="flex h-8 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-trait px-3 focus-within:border-bord-doux">
              <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher le client dans Twenty…" aria-label="Chercher le client"
                className="w-full border-none bg-transparent text-[13px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
            </label>
            <button type="button" onClick={() => relier({ pas_un_client: true })} disabled={etat?.attente} className="rounded-full px-2.5 py-1 text-[12.5px] text-ardoise hover:bg-ctl hover:text-encre disabled:opacity-40" style={{ background: "transparent" }} title="Réunion interne, agent, partenaire : il sort de la liste à relier">Pas un client</button>
            {r.client_twenty_id && <button type="button" onClick={() => setOuvert(false)} className="rounded-full px-2.5 py-1 text-[12.5px] text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>Annuler</button>}
          </>
        )}
        {etat?.attente && <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Relié, lecture du rendez-vous…</span>}
        {etat?.fait && <span className="text-[12.5px] text-pos">{etat.texte}</span>}
        {etat?.erreur && <span className="text-[12.5px] text-alerte">{etat.erreur}</span>}
      </div>
      {ouvert && q.trim().length >= 2 && (
        <div className="flex flex-wrap gap-2">
          {liste.map((c) => (
            <button key={c.id} type="button" disabled={etat?.attente} onClick={() => relier({ twenty_id: c.id, nom: c.nom })}
              className="inline-flex min-w-0 items-center gap-2 rounded-full border border-trait px-3 py-1 text-[13px] text-encre hover:border-bord-vif disabled:opacity-40" style={{ background: "transparent" }}>
              <span className="truncate">{c.nom}</span>{(c.lieu || c.statut) && <span className="truncate text-[12px] text-brume">{[c.lieu, c.statut].filter(Boolean).join(" · ")}</span>}
            </button>
          ))}
          {data && !liste.length && <span className="text-[12.5px] text-brume">Aucun client de Twenty à ce nom.</span>}
        </div>
      )}
    </div>
  );
}

// Ce que Haiku a retenu pour la fiche du client (gemini-fiche.js) : les chiffres et les projets, en lignes.
const euros = (n) => `${Math.round(n).toLocaleString("fr-FR")} €`;
function Retenu({ x }) {
  const lignes = [["Budget", x.budget && euros(x.budget)], ["Apport", x.apport && euros(x.apport)], ["Revenus", x.revenus_mensuels && `${euros(x.revenus_mensuels)} par mois`],
    ["Ville", x.ville], ["Métier", x.metier], ["Patrimoine", x.patrimoine], ["Objectif", x.objectif]].filter(([, v]) => v);
  if (!lignes.length && !(x.projets || []).length) return null;
  return (
    <Partie titre="Pour sa fiche">
      <div className="flex flex-col rounded-[14px] bg-carte px-4 py-1">
        {lignes.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 border-t border-trait py-2 text-[14px] first:border-t-0"><span className="text-ardoise">{k}</span><span className="text-encre">{v}</span></div>
        ))}
        {(x.projets || []).map((p, i) => (
          <div key={i} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 border-t border-trait py-2 text-[14px] first:border-t-0"><span className="text-ardoise">{i ? "" : "Projets"}</span><span className="text-encre">{p.nom} <span className="text-ardoise">· {p.avis}</span></span></div>
        ))}
      </div>
      {(x.twenty || []).length > 0 && <span className="text-[12.5px] text-ardoise">Reporté dans Twenty, là où c'était vide.</span>}
    </Partie>
  );
}

function Partie({ titre, children }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h4 className="m-0 text-[15px] font-medium text-encre">{titre}</h4>
      {children}
    </section>
  );
}

/** Pure : les répliques groupées, chaque moment fort (bornes [début, fin] dans la liste) en un seul bloc encadré. */
function blocsDe(repliques, bornes) {
  const out = [];
  for (let k = 0; k < repliques.length; k++) {
    const m = bornes.findIndex(([de]) => de === k);
    if (m < 0) { const der = out[out.length - 1]; if (der && der.k < 0) der.lignes.push(repliques[k]); else out.push({ k: -1, lignes: [repliques[k]] }); continue; }
    const fin = Math.max(k, bornes[m][1]);
    out.push({ k: m, lignes: repliques.slice(k, fin + 1) });
    k = fin;
  }
  return out;
}

/** Un rendez-vous ouvert, comme les notes de Gemini : à gauche les notes, à droite la transcription, chacune défile. */
export function FenetreRendezVous({ id, onFermer, moment = null, projet = null }) {
  // Le fond des fiches client (18 déc. 2026, Jules : « le même fond que la fiche d'un client »).
  const fond = useFondFiche();
  const { data, isLoading, error } = useQuery({ queryKey: [...CLE, id], queryFn: () => base44.request("GET", `/api/rendez-vous/${id}`), staleTime: 60_000 });
  const qc = useQueryClient();
  const [cherche, setCherche] = useState("");
  // Le moment fort choisi (18 déc. 2026, version A de /PlancheMomentsForts) : son explication remplace le résumé.
  const [actif, setActif] = useState(null);
  const actifRef = useRef(null);
  actifRef.current = actif;
  useEffect(() => {
    const k = (e) => { if (e.key !== "Escape") return; if (actifRef.current != null) setActif(null); else onFermer(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onFermer]);
  const r = data?.rendez_vous;
  // Les moments forts : lus par Haiku à la première ouverture, une seule fois (server/visio/moments-forts.js).
  const [lecture, setLecture] = useState(false);
  const demande = useRef(false);
  useEffect(() => {
    if (!r || demande.current || Array.isArray(r.moments) || (r.repliques || []).length < 6) return;
    demande.current = true;
    setLecture(true);
    base44.request("POST", `/api/rendez-vous/${id}/moments`)
      .then((x) => {
        if (!Array.isArray(x?.moments)) return;
        qc.setQueryData([...CLE, id], (d) => (d ? { ...d, rendez_vous: { ...d.rendez_vous, moments: x.moments } } : d));
        qc.invalidateQueries({ queryKey: CLE, exact: true }); // les points de couleur des Présentations récentes
      })
      .catch(() => {})
      .finally(() => setLecture(false));
  }, [r, id, qc]);
  const moments = Array.isArray(r?.moments) ? r.moments : [];
  useFlechesMoments(moments.length, setActif);
  // On arrive sur le premier moment fort (18 déc. 2026, Jules : « on doit arriver directement sur le moment fort, le
  // premier ») ; « ← Résumé » ou Échap ramène au résumé. Une fois par ouverture, dès que les moments sont là.
  const arrive = useRef(false);
  useEffect(() => {
    if (arrive.current || !moments.length) return;
    arrive.current = true;
    setActif(0);
  }, [moments.length]);
  const place = new Map((r?.repliques || []).map((x, k) => [x.n, k]));
  const bornes = moments.map((m) => [place.get(m.de) ?? -1, place.get(m.a) ?? place.get(m.de) ?? -1]);
  const secondesDe = (m) => r?.repliques?.[place.get(m.de)]?.s;
  const boite = useRef(null);
  const blocRefs = useRef({});
  useEffect(() => {
    if (actif == null || !boite.current) return;
    const el = blocRefs.current[actif];
    if (el) boite.current.scrollTo({ top: el.offsetTop - boite.current.clientHeight / 3, behavior: "smooth" });
  }, [actif]);
  const cle = r?.client_twenty_id ? `twenty:clients:${r.client_twenty_id}` : r?.client_id ? `client:${r.client_id}` : null;
  const motCherche = sansAccents(cherche.trim());
  const repliques = (r?.repliques || []).filter((x) => !motCherche || sansAccents(x.texte).includes(motCherche));
  // Ouverte depuis une case de la fiche (« Voir dans la transcription ») : la réplique du moment, au milieu, surlignée.
  const vise = Number.isFinite(moment) && r ? (r.repliques || []).reduce((m, x) => (Number.isFinite(x.s) && x.s <= moment + 2 ? x.n : m), r.repliques?.[0]?.n ?? null) : null;
  const viseRef = useRef(null);
  useEffect(() => { if (vise != null) viseRef.current?.scrollIntoView({ block: "center" }); }, [vise]);

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-6 max-md:p-2" style={fond.voile} onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div role="dialog" aria-modal="true" aria-label={r?.titre || "Rendez-vous"} className="relative flex h-full max-h-[880px] w-full max-w-[1240px] flex-col overflow-hidden max-md:!rounded-[18px]" style={fond.panneau}>
        {fond.halo && <div aria-hidden className="pointer-events-none absolute" style={fond.halo} />}
        <div className="relative flex items-start justify-between gap-4 border-b border-trait px-6 pb-4 pt-5">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[13px] text-ardoise">{r ? [jourLong(r.le), r.sorte, r.duree_min ? `${r.duree_min} min` : null].filter(Boolean).join(" · ") : ""}</span>
            <h2 className="k-section-titre m-0 truncate">{r?.titre || "Rendez-vous"}</h2>
          </div>
          <div className="flex flex-none items-center gap-2">
            {projet?.id && <button type="button" onClick={() => window.open(`/AdminProjets?id=${projet.id}`, "_blank")} className="inline-flex h-9 items-center gap-1 rounded-full border border-trait px-4 text-[13.5px] text-encre hover:border-bord-vif" style={{ background: "transparent" }}>Le projet<ChevronRight className="h-3.5 w-3.5" /></button>}
            {cle && !projet && <button type="button" onClick={() => { ouvrirFiche(cle, { nom: r.client, onglet: "resume" }); onFermer(); }} className="inline-flex h-9 items-center gap-1 rounded-full border border-trait px-4 text-[13.5px] text-encre hover:border-bord-vif" style={{ background: "transparent" }}>Sa fiche<ChevronRight className="h-3.5 w-3.5" /></button>}
            <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
          </div>
        </div>
        {r && !r.pas_un_client && !r.client_twenty_id && !r.client_id && <RelierClient r={r} />}
        {isLoading ? <p className="m-0 flex items-center gap-2 p-6 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Lecture…</p>
          : error || !r ? <p className="m-0 p-6 text-[14px] text-alerte">{error?.message || "Rendez-vous introuvable."}</p>
          : (
            <div className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-lg:grid-cols-1 max-lg:overflow-y-auto">
              {/* Les notes. */}
              <div className="flex min-h-0 flex-col gap-7 overflow-y-auto border-r border-trait px-6 py-5 max-lg:overflow-visible max-lg:border-r-0">
                <BarreMoments nb={moments.length} i={actif} setI={setActif} lecture={lecture} />
                {actif != null && moments[actif] ? <Explication m={moments[actif]} qui={r.client ? r.client.split(" ")[0] : null} debut={secondesDe(moments[actif])} onResume={() => setActif(null)} /> : <>
                {r.extrait && <Retenu x={r.extrait} />}
                <Partie titre="Résumé">
                  {r.accroche && <p className="m-0 text-[15px] leading-[1.55] text-encre">{r.accroche}</p>}
                  {r.resume_parties.map((p, i) => (
                    <div key={i} className="flex flex-col gap-1">
                      {p.titre && <span className="text-[14px] text-encre">{p.titre}</span>}
                      {p.texte && <p className="m-0 text-[14px] leading-[1.6] text-craie">{p.texte}</p>}
                    </div>
                  ))}
                  {!r.accroche && !r.resume_parties.length && <p className="m-0 text-[14px] text-brume">Pas de résumé pour ce rendez-vous.</p>}
                </Partie>
                {moments.length > 0 && <ListeMoments moments={moments} i={actif} setI={setActif} secondes={secondesDe} />}
                {r.decisions.length > 0 && (
                  <Partie titre="Décisions">
                    <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-[1.6] text-craie">{r.decisions.map((d, i) => <li key={i}>{d}</li>)}</ul>
                  </Partie>
                )}
                {r.etapes.length > 0 && (
                  <Partie titre="Étapes suivantes">
                    <ul className="m-0 flex flex-col gap-2 p-0 text-[14px] leading-[1.6] text-craie">
                      {r.etapes.map((e, i) => <li key={i} className="list-none">{e.qui && <span className="text-encre">{e.qui} · </span>}{e.texte}</li>)}
                    </ul>
                  </Partie>
                )}
                {r.details.length > 0 && (
                  <Partie titre="Détails">
                    {r.details.map((d, i) => (
                      <p key={i} className="m-0 text-[14px] leading-[1.6] text-craie">{d.titre && <span className="text-encre">{d.titre} : </span>}{d.texte}</p>
                    ))}
                  </Partie>
                )}
                {r.ressenti && <Partie titre="Ressenti"><p className="m-0 text-[14px] leading-[1.6] text-craie">{r.ressenti}</p></Partie>}
                </>}
              </div>
              {/* La transcription. */}
              <div className="flex min-h-0 flex-col max-lg:border-t max-lg:border-trait">
                <div className="flex items-center justify-between gap-3 px-6 pb-2 pt-5">
                  <span className="inline-flex items-center gap-2 text-[15px] font-medium text-encre"><FileText className="h-4 w-4 text-ardoise" />Transcription <span className="font-normal text-ardoise">· {r.repliques.length} répliques</span></span>
                  {r.repliques.length > 0 && (
                    <label className="flex h-8 w-[200px] items-center gap-2 rounded-full border border-trait px-3 focus-within:border-bord-doux">
                      <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
                      <input value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Chercher un mot" aria-label="Chercher dans la transcription"
                        className="w-full border-none bg-transparent text-[13px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
                    </label>
                  )}
                </div>
                <div ref={boite} className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-6 pt-2 max-lg:overflow-visible">
                  {!r.repliques.length && <p className="m-0 text-[14px] text-brume">Pas de transcription gardée pour ce rendez-vous.</p>}
                  {blocsDe(repliques, motCherche ? [] : bornes).map((b) => {
                    const m = b.k >= 0 ? moments[b.k] : null;
                    const so = m && (SORTES[m.sorte] || SORTES.question);
                    const lignes = b.lignes.map((x, j) => (
                      <div key={x.n} ref={x.n === vise ? viseRef : undefined} className={`flex flex-col gap-0.5 ${x.n === vise && !m ? "-mx-3 rounded-[12px] bg-carte px-3 py-2" : ""}`}>
                        <span className="flex items-baseline gap-2 text-[12.5px]">
                          <span className={x.qui === "client" ? "text-encre" : "text-ardoise"}>{x.nom}</span>
                          {Number.isFinite(x.s) && <span className="tabular-nums text-brume">{heure(x.s)}</span>}
                          {m && j === 0 && <span className="ml-auto"><Pastille sorte={m.sorte} petite /></span>}
                        </span>
                        <p className="m-0 text-[14px] leading-[1.55] text-craie">{x.texte}</p>
                      </div>
                    ));
                    if (!m) return <React.Fragment key={`r${b.lignes[0].n}`}>{lignes}</React.Fragment>;
                    return (
                      <div key={`m${b.k}`} ref={(el) => { blocRefs.current[b.k] = el; }} onClick={() => setActif(b.k)}
                        className={`-mx-3 flex cursor-pointer flex-col gap-3 rounded-[12px] px-3 py-2 transition-colors ${b.k === actif ? `${so.fond} ring-2 ${so.anneau}` : "ring-1 ring-trait hover:bg-carte"}`}>
                        {lignes}
                      </div>
                    );
                  })}
                  {r.repliques.length > 0 && !repliques.length && <p className="m-0 text-[14px] text-brume">Ce mot n'apparaît pas.</p>}
                </div>
              </div>
            </div>
          )}
      </div>
    </div>,
    document.body,
  );
}
