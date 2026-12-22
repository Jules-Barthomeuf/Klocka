import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, MonitorPlay, Play, RefreshCw } from "lucide-react";
import LecteurEcran from "@/components/monitoring/LecteurEcran";
import { pageDeChemin } from "@/lib/adresses";
import { ENTREES_CLIENT } from "@/lib/menu";
import OngletsSuivi from "@/components/OngletsSuivi";
import { base44 } from "@/api/base44Client";
import { TitrePage } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";
import EcranDirect, { VUES_SIMULATEUR_MOTS } from "@/components/suivi/EcranDirect";
import { PAGE_SUIVI, TITRE_SECTION } from "@/components/monitoring/DessinSuivi";

// Suivi > Simulateur (5 déc. 2026, Jules : « le simulateur, c'est une mine d'or : ce que le client cherche à voir, ses
// doutes, ses craintes ; on s'en sert pour notre communication »).
//
// Une ligne par client depuis le 10 déc. 2026 (Jules : « on voit qu'il revient » ; « voir sur quel onglet il a passé le
// plus de temps ») : ses visites, son temps actif, les onglets où il reste le plus, ses réglages changés (avant → après)
// et ses questions à l'IA, visite par visite. Celui qui est là en ce moment passe en tête, avec « Voir son écran ».
//
// Toute la plateforme depuis le 10 déc. 2026 (Jules : « voir le détail des pages consultées, presque voir son écran » ;
// « les requêtes de chaque client avec l'IA » ; « un résumé IA de sa session ») : l'onglet devient Clients. Un client
// ouvert montre le résumé de l'IA (server/resume-client.js, fait à l'ouverture s'il a bougé depuis, 2 centimes au plus),
// ses questions aux IA, ses visites page par page avec « Revoir » (l'écran rejoué), puis le détail du simulateur.
//
// Les durées d'avant le 10 déc. : la page ne mesurait que l'écart entre deux gestes (ouverture, onglet, réglage,
// question) ; un client qui lisait sans toucher restait à « moins d'une minute ». Elles se disent « non mesurée ».

const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const jour = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

function duree(s) {
  if (s === null || s === undefined) return "durée non mesurée";
  const n = Math.round(Number(s) || 0);
  if (n < 60) return n > 0 ? `${n} s` : "moins d'une minute";
  const min = Math.round(n / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** Le temps actif d'une session : mesuré depuis le 10 déc. 2026 ; avant, l'écart entre l'ouverture et le dernier signe. */
const tempsDe = (s) => (s.actif_s === undefined || s.actif_s === null ? null : Number(s.actif_s) || 0);

/** Les sessions rangées par client, celui qui est là d'abord, puis le plus récent. */
function parClient(sessions) {
  const m = new Map();
  for (const s of sessions) {
    const k = s.par || s.nom || s.session;
    if (!m.has(k)) m.set(k, { cle: k, nom: s.nom, par: s.par, sessions: [] });
    m.get(k).sessions.push(s);
  }
  return [...m.values()].map((c) => {
    const tv = {};
    for (const s of c.sessions) for (const [v, t] of Object.entries(s.temps_vues || {})) tv[v] = (tv[v] || 0) + Number(t || 0);
    return {
      ...c,
      sessions: c.sessions.sort((a, b) => String(b.ouverte_le).localeCompare(String(a.ouverte_le))),
      dernier: c.sessions.reduce((d, s) => (String(s.vu_le) > d ? String(s.vu_le) : d), ""),
      temps: c.sessions.some((s) => tempsDe(s) !== null) ? c.sessions.reduce((n, s) => n + (tempsDe(s) || 0), 0) : null,
      questions: c.sessions.reduce((n, s) => n + (s.messages?.length || 0), 0),
      reglages: c.sessions.reduce((n, s) => n + (s.reglages?.length || 0), 0),
      onglets: Object.entries(tv).filter(([, t]) => t >= 5).sort((a, b) => b[1] - a[1]),
      la: c.sessions.find((s) => s.en_ce_moment) || null,
      // Le projet qu'il préfère dans la comparaison (10 déc. 2026) : sa dernière préférence dite, null s'il l'a retirée.
      prefere: c.sessions.flatMap((s) => s.comparaisons || []).filter((e) => e.prefere !== undefined).sort((a, b) => String(b.le).localeCompare(String(a.le)))[0]?.prefere || null,
    };
  }).sort((a, b) => (!!b.la - !!a.la) || b.dernier.localeCompare(a.dernier));
}

const Onglets = ({ onglets }) => (onglets.length ? `${onglets.slice(0, 3).map(([v, t]) => `${VUES_SIMULATEUR_MOTS[v] || v} ${duree(t)}`).join(", ")}` : null);

const LIEUX = { simulateur: "Simulateur", projet: "Projet", comparaison: "Comparaison" };

function Visite({ s }) {
  const fil = [
    ...(s.comparaisons || []).map((c) => ({ le: c.le, type: "comparaison", texte: c.texte })),
    ...(s.reglages || []).map((r) => ({ le: r.le, type: "reglage", texte: r.texte })),
    ...(s.messages || []).map((m) => ({ le: m.le, type: "message", texte: m.question, reponse: m.reponse })),
  ].sort((a, b) => String(a.le).localeCompare(String(b.le)));
  const onglets = Object.entries(s.temps_vues || {}).filter(([, t]) => t >= 5).sort((a, b) => b[1] - a[1]);
  const vues = [...new Set((s.vues || []).map((v) => VUES_SIMULATEUR_MOTS[v.vue] || v.vue))];
  return (
    <div className="border-t border-divider py-3 first:border-t-0">
      <p className="m-0 text-[13.5px] text-encre">
        {jour(s.ouverte_le)} à {heure(s.ouverte_le)}
        <span className="text-ardoise">{[LIEUX[s.lieu] || LIEUX.simulateur, s.projet, duree(tempsDe(s)), onglets.length ? `surtout ${Onglets({ onglets })}` : vues.length ? `vu : ${vues.join(", ")}` : null].filter(Boolean).map((x) => ` · ${x}`).join("")}</span>
      </p>
      {fil.length > 0 && (
        <div className="mt-2 space-y-2">
          {fil.map((f, i) => (
            <div key={i} className="text-[14px] leading-[1.55]">
              <p className="m-0 text-encre">
                <span className="mr-2 text-[12px] text-ardoise">{heure(f.le)}</span>
                {f.type === "message" ? `« ${f.texte} »` : <span className="text-craie">{f.texte}</span>}
              </p>
              {f.reponse && <p className="m-0 mt-1 text-[14px] text-craie">{f.reponse}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const NOMS_PAGES = Object.fromEntries(ENTREES_CLIENT.map((e) => [e.cle, e.label]));
// Le nom interne noté d'abord (« Dashboard », l'accueil d'un client) : depuis le 13 déc. 2026, l'adresse /Dashboard est
// celle du Dashboard de l'équipe, et la relire comme une adresse donnait « DashboardEquipe ».
const nomPage = (p) => { if (NOMS_PAGES[p]) return NOMS_PAGES[p]; const cle = pageDeChemin(`/${p}`); return NOMS_PAGES[cle] || cle || p; };
const INTERET = { chaud: "text-pos", "tiède": "text-ambre", froid: "text-ardoise" };
const SOUS_TITRE = "m-0 mb-2 mt-6 text-[13px] font-medium uppercase tracking-[0.06em] text-ardoise first:mt-0";

/** Le résumé de l'IA : fait à l'ouverture s'il manque ou si le client a bougé depuis. */
// `exemple` : un client inventé (la Ruche en local) ; rien ne part à l'IA, ni d'office ni par « Refaire ».
function Resume({ email, resume, exemple = false }) {
  const qc = useQueryClient();
  const faire = useMutation({
    mutationFn: (forcer = false) => base44.request("POST", `/api/suivi/clients/${encodeURIComponent(email)}/resume`, { body: { forcer } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["suivi-client", email] }),
  });
  const aFaire = !resume || !resume.a_jour;
  useEffect(() => { if (!exemple && aFaire && !faire.isPending && !faire.isError && !faire.isSuccess) faire.mutate(false); }, [aFaire]);
  if (faire.isPending && !resume) return <p className="m-0 flex items-center gap-2 text-[14px] text-ardoise"><RefreshCw className="h-3.5 w-3.5 animate-spin" />L'IA lit ses visites et ses questions…</p>;
  if (faire.isError && !resume) return <p className="m-0 text-[14px] text-alerte">{faire.error?.message || "Résumé impossible."}</p>;
  if (!resume) return null;
  return (
    <div className="space-y-2.5">
      <p className="m-0 text-[15px] leading-[1.6] text-encre">{resume.resume}</p>
      {(resume.inquietudes?.length > 0 || resume.interet) && (
        <table className="w-full border-collapse text-left text-[13.5px]">
          <thead>
            <tr className="border-b border-divider">
              <th className="w-1/2 py-2 pr-4 align-bottom text-[13px] font-normal text-ardoise">Inquiétudes probables</th>
              <th className="w-1/2 py-2 align-bottom text-[13px] font-normal text-ardoise">Intérêt</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="py-2.5 pr-4 align-top leading-[1.55] text-craie">
                {resume.inquietudes?.length > 0
                  ? <ul className="m-0 list-none space-y-1 p-0">{resume.inquietudes.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  : <span className="text-brume">·</span>}
              </td>
              <td className="py-2.5 align-top leading-[1.55] text-craie">
                {resume.interet
                  ? <><span className={`font-medium ${INTERET[resume.interet] || ""}`}>{resume.interet}</span>{resume.pourquoi_interet && <p className="m-0 mt-1">{resume.pourquoi_interet}</p>}</>
                  : <span className="text-brume">·</span>}
              </td>
            </tr>
          </tbody>
        </table>
      )}
      {/* La phrase pour ouvrir l'appel, remise sous le tableau (13 déc. 2026, Jules, sur sa capture du Suivi : « voici le
          contenu que je veux »). */}
      {resume.accroche && (
        <div className="border-l-2 border-menthe pl-3"><p className="m-0 text-[12.5px] text-ardoise">Pour ouvrir l'appel</p><p className="m-0 text-[15px] leading-[1.55] text-encre">« {resume.accroche} »</p></div>
      )}
      <p className="m-0 flex items-center gap-3 text-[12.5px] text-brume">
        {faire.isPending ? "Mise à jour…" : `Analyse du ${jour(resume.le)} à ${heure(resume.le)}`}
        {!exemple && <button type="button" disabled={faire.isPending} onClick={() => faire.mutate(true)} className="inline-flex items-center gap-1 text-ardoise hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}><RefreshCw className="h-3 w-3" />Refaire</button>}
      </p>
    </div>
  );
}

function VisitePlateforme({ v, onRevoir }) {
  // Deux adresses de la même page (« / » et « /Dashboard ») ne font qu'une étape, leurs temps additionnés.
  const pages = (v.pages || []).reduce((l, p) => {
    const nom = nomPage(p.page);
    if (l.length && l[l.length - 1].nom === nom) { l[l.length - 1].actif_s += Number(p.actif_s) || 0; return l; }
    return [...l, { nom, actif_s: Number(p.actif_s) || 0 }];
  }, []);
  return (
    <div className="flex items-start gap-4 border-t border-divider py-3 first:border-t-0">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[13.5px] text-encre">
          {jour(v.debut)} à {heure(v.debut)}<span className="text-ardoise"> · {duree(v.actif_s)} actif{v.en_ce_moment ? " · en ce moment" : ""}</span>
        </p>
        <p className="m-0 mt-1 text-[13.5px] leading-[1.6] text-craie">
          {pages.length ? pages.map((p, i) => <span key={i}>{i > 0 && <span className="text-brume"> → </span>}{p.nom}{Number(p.actif_s) >= 5 && <span className="text-ardoise"> {duree(p.actif_s)}</span>}</span>) : "Aucune page notée"}
        </p>
      </div>
      {v.ecran && <button type="button" onClick={() => onRevoir(v)} className="k-btn k-btn--secondaire flex-none"><Play className="h-3.5 w-3.5" />Revoir</button>}
    </div>
  );
}

// Exporté (13 déc. 2026) : le plateau du Dashboard montre un client à la fois, exactement comme ici.
// `exemple` : la fiche d'un client inventé, toute faite (la Ruche en local, 13 déc. 2026), sans rien lire ni demander à l'IA.
export function DetailClient({ email, sessions, exemple = null }) {
  const [revoir, setRevoir] = useState(null);
  const lue = useQuery({
    queryKey: ["suivi-client", email],
    queryFn: () => base44.request("GET", `/api/suivi/clients/${encodeURIComponent(email)}`),
    enabled: !!email && !exemple,
    refetchInterval: 30000,
  });
  const data = exemple || lue.data;
  const isLoading = !exemple && lue.isLoading;
  if (!email) return <div className="py-3">{sessions.map((s) => <Visite key={s.id} s={s} />)}</div>;
  if (isLoading) return <div className="py-4"><Chargement taille="moyen" titre="Sa fiche" /></div>;
  const echanges = [...(data?.echanges || [])].reverse();
  const visites = data?.visites || [];
  return (
    <div className="py-3">
      <h3 className={SOUS_TITRE}>Résumé de Klock</h3>
      <Resume email={email} resume={data?.resume} exemple={!!exemple} />
      <h3 className={SOUS_TITRE}>Ses questions à l'IA{echanges.length ? ` · ${echanges.length}` : ""}</h3>
      {echanges.length ? (
        <div className="space-y-3">
          {echanges.map((e, i) => (
            <div key={i} className="text-[14px] leading-[1.55]">
              <p className="m-0 text-encre"><span className="mr-2 text-[12px] text-ardoise">{e.le ? `${jour(e.le)} ${heure(e.le)}` : ""} · {e.ou}</span>« {e.question} »</p>
              {e.reponse && <p className="m-0 mt-1 text-craie">{e.reponse}</p>}
            </div>
          ))}
        </div>
      ) : <p className="m-0 text-[14px] text-ardoise">Aucune question pour l'instant.</p>}
      <h3 className={SOUS_TITRE}>Ses visites{visites.length ? ` · ${visites.length}` : ""}</h3>
      {visites.length ? visites.map((v) => <VisitePlateforme key={v.id} v={v} onRevoir={setRevoir} />)
        : <p className="m-0 text-[14px] text-ardoise">Ses visites se notent depuis le 10 déc. 2026, page par page, avec son écran.</p>}
      {sessions.length > 0 && (
        <>
          <h3 className={SOUS_TITRE}>Simulateur, projets et comparaison</h3>
          {sessions.map((s) => <Visite key={s.id} s={s} />)}
        </>
      )}
      {revoir && <LecteurEcran titre={`${data?.nom || email} · ${jour(revoir.debut)} à ${heure(revoir.debut)}`} url={`/api/suivi/visites/${revoir.id}/ecran`} onFermer={() => setRevoir(null)} />}
    </div>
  );
}

function Client({ c, onVoir }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <li className="border-t border-divider first:border-t-0">
      <div className={`flex w-full items-center gap-4 px-2 py-3.5 transition-colors hover:bg-encre/[0.05] ${ouvert ? "bg-encre/[0.03]" : ""}`}>
        <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} className="flex min-w-0 flex-1 items-center gap-4 rounded-none border-0 text-left" style={{ background: "transparent" }}>
          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-ctl text-[14px] font-medium text-encre">{String(c.nom || "?")[0].toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-[15px] text-encre">
              <span className="truncate">{c.nom}</span>
              {c.ici && <span className="inline-flex flex-none items-center gap-1.5 text-[12px] text-pos"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pos" />en ce moment</span>}
            </span>
            <span className="block truncate text-[13px] text-ardoise">
              {[`${c.nbVisites} visite${c.nbVisites > 1 ? "s" : ""}`, c.dernier && `dernière le ${jour(c.dernier)} à ${heure(c.dernier)}`, c.temps !== null ? `${duree(c.temps)} en tout` : null, c.onglets?.length ? `surtout ${Onglets({ onglets: c.onglets })}` : null].filter(Boolean).join(" · ")}
            </span>
          </span>
          {c.prefere && <span className="flex-none truncate text-[13.5px] text-pos max-md:hidden" title="Son préféré dans la comparaison">préfère {c.prefere}</span>}
          <span className="flex-none text-right text-[13.5px] text-ardoise max-md:hidden">
            {[c.questions && `${c.questions} question${c.questions > 1 ? "s" : ""}`, c.reglages && `${c.reglages} réglage${c.reglages > 1 ? "s" : ""}`].filter(Boolean).join(" · ") || "sans question"}
          </span>
          <ChevronDown className={`h-4 w-4 flex-none text-ardoise transition-transform duration-300 ${ouvert ? "rotate-180" : ""}`} />
        </button>
        {c.la && (
          <button type="button" onClick={() => onVoir(c.la)} className="k-btn k-btn--secondaire flex-none">
            <MonitorPlay className="h-4 w-4" />Voir son écran
          </button>
        )}
      </div>
      {ouvert && (
        <div className="bg-encre/[0.03] px-2 pb-3 pl-[60px] duration-300 animate-in fade-in max-md:pl-3">
          <DetailClient email={c.par} sessions={c.sessions} />
        </div>
      )}
    </li>
  );
}

/** Les clients du simulateur et ceux de la plateforme, réunis par adresse. */
function reunir(simulateur, plateforme) {
  const m = new Map();
  for (const c of simulateur) m.set(String(c.par || c.cle).toLowerCase(), { ...c, nbVisites: c.sessions.length, ici: !!c.la });
  for (const p of plateforme) {
    const k = String(p.par).toLowerCase();
    const c = m.get(k);
    if (!c) { m.set(k, { cle: k, par: p.par, nom: p.nom, sessions: [], nbVisites: p.visites, dernier: p.dernier, temps: p.actif_s || null, questions: p.questions, reglages: 0, onglets: [], la: null, ici: p.en_ce_moment }); continue; }
    c.nbVisites = Math.max(c.nbVisites, p.visites);
    c.questions = Math.max(c.questions || 0, p.questions || 0);
    if (p.dernier > (c.dernier || "")) c.dernier = p.dernier;
    if (p.actif_s) c.temps = Math.max(c.temps || 0, p.actif_s);
    c.ici = c.ici || p.en_ce_moment;
    if (p.nom && p.nom !== p.par) c.nom = p.nom;
  }
  return [...m.values()].sort((a, b) => (!!b.ici - !!a.ici) || String(b.dernier || "").localeCompare(String(a.dernier || "")));
}

// `integre` : le contenu seul, dans le Dashboard (13 déc. 2026, Jules : « un menu sous Dashboard : Statistiques, Clients
// comme dans la partie Suivi, Appels »).
/** Les clients venus sur la plateforme et le simulateur, les plus récents d'abord (`dernier` : leur dernière visite). Aussi
 *  pour la case « Connectés cette semaine » de la vue Clients du Dashboard (16 déc. 2026). */
export function useActiviteClients({ enabled = true } = {}) {
  const { data, isLoading } = useQuery({
    queryKey: ["sessions-simulateur"],
    queryFn: () => base44.request("GET", "/api/simulateur/sessions"),
    refetchInterval: 15000, enabled,
  });
  const { data: plateforme } = useQuery({
    queryKey: ["suivi-clients"],
    queryFn: () => base44.request("GET", "/api/suivi/clients"),
    refetchInterval: 15000, enabled,
  });
  const sessions = useMemo(() => data?.sessions || [], [data]);
  const clients = useMemo(() => reunir(parClient(sessions), plateforme?.clients || []), [sessions, plateforme]);
  return { clients, isLoading, pret: !!data || !!plateforme };
}

export default function SuiviSimulateur({ integre = false, sansTitre = false }) {
  const [ecran, setEcran] = useState(null);
  const { clients, isLoading } = useActiviteClients();
  const questions = clients.reduce((n, c) => n + (c.questions || 0), 0);
  const nbVisites = clients.reduce((n, c) => n + (c.nbVisites || 0), 0);
  return (
    // La même mise en page que les autres onglets du Suivi (6 déc. 2026) : le titre et les pastilles au même endroit ; la
    // liste sans carte, au dessin des tableaux de l'Analyse (un filet `divider` par ligne, le survol en voile).
    <div className={`${integre ? "" : "min-h-screen"} text-encre ${PAGE_SUIVI}`}>
    <div className={integre ? "" : "mx-auto max-w-[1100px] px-5 pb-16 pt-[22px] md:px-8"}>
      {!integre && <TitrePage titre="Suivi" className="mb-3" />}
      {!integre && <OngletsSuivi className="mb-4" />}
      <div className={`${integre ? "" : "mt-8"} flex flex-col gap-3`}>
        <div className="flex items-baseline justify-between gap-3">
          {sansTitre ? <span /> : <h2 className={TITRE_SECTION}>Les clients</h2>}
          <span className="text-[13px] text-ardoise">{clients.length} client{clients.length > 1 ? "s" : ""} · {nbVisites} visite{nbVisites > 1 ? "s" : ""} · {questions} question{questions > 1 ? "s" : ""} à l'IA</span>
        </div>
        {isLoading ? <Chargement titre="Les visites" /> : clients.length ? (
          <ul className="m-0 list-none border-t border-divider p-0">{clients.map((c) => <Client key={c.cle} c={c} onVoir={(s) => setEcran(s)} />)}</ul>
        ) : (
          <p className="m-0 border-t border-divider px-2 py-5 text-[14px] text-ardoise">Aucun client n'est encore venu. Ses visites apparaîtront ici en direct, page par page, avec ses questions à l'IA.</p>
        )}
      </div>
    </div>
    {ecran && <EcranDirect session={ecran.session} nom={ecran.nom} onFermer={() => setEcran(null)} />}
    </div>
  );
}
