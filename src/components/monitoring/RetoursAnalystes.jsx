import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import Chargement from "@/components/ui/Chargement";
import LecteurEcran from "@/components/monitoring/LecteurEcran";
import { ChiffreCle, FiltresSuivi, TITRE_SECTION } from "@/components/monitoring/DessinSuivi";

// Suivi > Appels > Retours (16 oct. 2026, Jules) : ce que les analystes
// répondent aux questions d'AK. AK surveille le journal des appels : un appel
// corrigé, pas validé, validé sans appel ou validé trop lentement (au-delà de
// 2 minutes) donne une question, posée dans le Dashboard de l'analyste avec son
// écran rejoué. Ici, Jules lit les réponses, voit ce qui revient, et fait
// la synthèse de ce qu'il faut améliorer dans le module. Réservé à Jules.

// Au dessin du simulateur (6 déc. 2026) : titres en DM Sans 17 px, filtres en pastilles rondes, chiffres en petites cartes.
const etiq = `${TITRE_SECTION} mb-3`;
const prenom = (email) => { const p = String(email || "").split("@")[0].split(".")[0]; return p ? p.charAt(0).toUpperCase() + p.slice(1) : "?"; };
const quand = (iso) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const ETATS = { ouverte: ["Sans réponse", "text-ambre"], repondue: ["Répondue", "text-pos"], obsolete: ["Plus d'actualité", "text-ardoise"] };

function Ligne({ q }) {
  const [ouvert, setOuvert] = useState(false);
  const [ecran, setEcran] = useState(false);
  const [mot, ton] = ETATS[q.etat] || [q.etat, "text-brume"];
  const reponses = q.questions.filter((x) => x.reponse).length;
  return (
    <div className="border-t border-divider">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} className={`grid w-full grid-cols-[110px_90px_minmax(0,1fr)_minmax(0,1.2fr)_110px_16px] items-center gap-3 rounded-none border-0 px-2 py-3 text-left text-[14px] transition-colors hover:!bg-encre/[0.05] max-md:grid-cols-[minmax(0,1fr)_16px] max-md:gap-y-1 ${ouvert ? "!bg-encre/[0.05]" : ""}`} style={{ background: "transparent" }}>
        <span className="tabular-nums text-ardoise max-md:order-2 max-md:col-span-2">{quand(q.le_appel)}</span>
        <span className="text-encre max-md:hidden">{prenom(q.par)}</span>
        <span className="truncate text-[15px] text-encre max-md:order-1"><span className="md:hidden">{prenom(q.par)} · </span>{q.agence || q.agent || "Appel"}</span>
        <span className="flex flex-wrap gap-1.5 max-md:order-3 max-md:col-span-2">{q.motifs_libelles.map((m) => <span key={m} className="rounded-full bg-ctl px-2.5 py-0.5 text-[12.5px] text-encre">{m}</span>)}</span>
        <span className={`${ton} max-md:order-4 max-md:col-span-2`}>{mot}{q.etat === "ouverte" && reponses ? ` · ${reponses}/${q.questions.length}` : ""}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-ardoise transition-transform max-md:order-1 ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-6 bg-encre/[0.03] px-2 pb-5 pt-2 max-md:grid-cols-1">
          <div>
            {q.resume && <p className="m-0 mb-3 text-[14px] leading-[1.55] text-encre">{q.resume}</p>}
            <p className="m-0 text-[13px] text-ardoise">Ce que l'analyste a fait</p>
            <ul className="m-0 mt-1.5 list-none p-0">
              {q.chronologie.map((e, k) => <li key={k} className="border-t border-divider py-2 text-[14px] leading-[1.45] first:border-t-0"><span className="text-encre">{e.quoi}</span>{e.detail ? <span className="text-ardoise"> · {e.detail}</span> : null}</li>)}
            </ul>
            {q.ecran?.present
              ? <button type="button" onClick={() => setEcran(true)} className="k-pastille-ronde k-pastille-ronde--texte mt-3">Voir son écran{q.ecran.duree_s ? ` (${Math.max(1, Math.round(q.ecran.duree_s / 60))} min)` : ""}</button>
              : <p className="m-0 mt-3 text-[12.5px] text-brume">{q.ecran ? "L'enregistrement de cet appel n'est plus sur le serveur." : "Pas d'enregistrement d'écran (il part avec la validation, et il s'efface après 30 jours)."}</p>}
            {ecran && <LecteurEcran url={`/api/questions-appels/${q.id}/ecran`} titre={`Écran de ${prenom(q.par)} · ${q.agence || q.agent || "appel"}`} onFermer={() => setEcran(false)} />}
          </div>
          <div>
            <p className="m-0 text-[13px] text-ardoise">Questions et réponses</p>
            {q.questions.map((x) => (
              <div key={x.id} className="mt-2.5">
                <p className="m-0 text-[13.5px] leading-[1.5] text-ardoise">{x.texte}</p>
                {x.reponse
                  ? <p className="m-0 mt-1 whitespace-pre-line text-[14px] leading-[1.55] text-encre"><span className="text-ardoise">{prenom(q.par)} · </span>{x.reponse}<span className="text-brume"> · {quand(x.repondue_le)}</span></p>
                  : <p className="m-0 mt-1 text-[13px] text-ambre">Pas encore de réponse.</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Synthese({ s, peut }) {
  const qc = useQueryClient();
  const faire = useMutation({
    mutationFn: () => base44.request("POST", "/api/monitoring/questions-appels/synthese", { body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["retours-analystes"] }),
    onError: (e) => toast.error(e?.message || "La synthèse n'a pas pris."),
  });
  return (
    <div className="mb-10">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <p className={`${etiq} !mb-0`}>Ce qui revient, et ce qu'il faut améliorer</p>
        <button type="button" onClick={() => faire.mutate()} disabled={!peut || faire.isPending} className="k-pastille-ronde disabled:opacity-50">
          {faire.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{s ? "Refaire la synthèse" : "Faire la synthèse"}
        </button>
      </div>
      {!s ? <p className="m-0 text-[13.5px] text-ardoise">{peut ? "L'Assistant Klocka lit toutes les réponses et en tire ce qui revient et ce qu'il faut changer dans le module d'appel." : "Aucune réponse à lire encore : la synthèse viendra avec les premières réponses."}</p> : (
        <>
          <p className="m-0 mb-3 text-[12.5px] text-ardoise">Faite le {quand(s.genere_le)} sur {s.n_reponses} réponse{s.n_reponses > 1 ? "s" : ""}{s.a_jour ? "" : " · de nouvelles réponses sont arrivées depuis"}.</p>
          <div className="grid grid-cols-2 gap-6 max-md:grid-cols-1">
            <div>
              <p className="m-0 text-[13px] text-ardoise">Ce qui revient</p>
              <ul className="m-0 mt-1.5 list-none p-0">
                {s.themes.map((t, k) => (
                  <li key={k} className="border-t border-divider py-2.5 first:border-t-0">
                    <div className="flex items-baseline justify-between gap-3"><span className="text-[15px] text-encre">{t.theme}</span><span className="flex-none rounded-full bg-ctl px-2.5 py-0.5 text-[12.5px] tabular-nums text-encre">{t.fois} fois</span></div>
                    {(t.exemples || []).map((e, i) => <p key={i} className="m-0 mt-0.5 text-[12.5px] text-ardoise">« {e} »</p>)}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="m-0 text-[13px] text-ardoise">À améliorer dans le module</p>
              <ol className="m-0 mt-1.5 list-none p-0">
                {s.ameliorations.map((a, k) => (
                  <li key={k} className="grid grid-cols-[22px_minmax(0,1fr)] gap-2 border-t border-divider py-2.5 first:border-t-0">
                    <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-ctl text-[11px] tabular-nums text-encre">{k + 1}</span>
                    <span><span className="block text-[15px] text-encre">{a.quoi}</span><span className="block text-[12.5px] text-ardoise">{a.pourquoi}</span></span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function RetoursAnalystes({ jours = 30 }) {
  const [motif, setMotif] = useState("tous");
  const [etat, setEtat] = useState("tous");
  const { data, isLoading, error } = useQuery({ queryKey: ["retours-analystes", jours], queryFn: () => base44.request("GET", `/api/monitoring/questions-appels?jours=${Math.min(jours, 90)}`), refetchOnWindowFocus: true });
  if (error) return <p className="m-0 text-[13.5px] text-ardoise">{error.message || "Réservé à Jules."}</p>;
  if (isLoading || !data) return <Chargement taille="grand" />;
  const taux = data.par_motif.reduce((t, m) => t + m.questions, 0);
  const faites = data.par_motif.reduce((t, m) => t + m.repondues, 0);
  const liste = data.questions.filter((q) => (motif === "tous" || q.motifs.includes(motif)) && (etat === "tous" || q.etat === etat));
  return (
    <div>
      <p className="m-0 mb-5 max-w-[760px] text-[13.5px] leading-[1.6] text-ardoise">
        AK surveille le journal des appels. Un appel corrigé, pas validé au bout d'une heure, validé sans appel (moins de 15 secondes, ni enregistrement ni notes) ou validé plus de {Math.round(data.seuil_validation_s / 60)} minutes après le raccrochage donne une question, posée à l'analyste sur sa page Assistant Klocka avec son écran rejoué. Ses réponses arrivent ici.
      </p>

      {/* Les motifs en petites cartes d'indicateur (6 déc. 2026) ; la choisie filtre la liste, sur un voile plus fort. */}
      <div className="mb-10 grid grid-cols-5 gap-2 max-md:grid-cols-2">
        {data.par_motif.map((m) => (
          <ChiffreCle key={m.motif} onClick={() => setMotif(motif === m.motif ? "tous" : m.motif)} actif={motif === m.motif} libelle={m.libelle}
            valeur={<>{m.appels}<span className="ml-1.5 font-sans text-[14px] text-ardoise">appel{m.appels > 1 ? "s" : ""}</span></>}
            note={`${m.repondues} réponse${m.repondues > 1 ? "s" : ""} sur ${m.questions}`} />
        ))}
        <ChiffreCle libelle="Réponses" valeur={taux ? `${Math.round((faites / taux) * 100)} %` : "—"} note={`${faites} sur ${taux} questions`} />
      </div>

      <Synthese s={data.synthese} peut={faites > 0} />

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <FiltresSuivi label="Les questions" valeur={etat} onChange={setEtat} options={[["tous", "Toutes"], ["ouverte", "Sans réponse"], ["repondue", "Répondues"]]} />
        {motif !== "tous" && <button type="button" onClick={() => setMotif("tous")} aria-pressed="true" className="k-pastille-ronde k-pastille-ronde--texte">{data.par_motif.find((m) => m.motif === motif)?.libelle} ×</button>}
        <span className="ml-auto text-[13px] text-ardoise">{liste.length} appel{liste.length > 1 ? "s" : ""}</span>
      </div>
      {/* La liste au dessin des tableaux de l'Analyse (6 déc. 2026) : sans contour, un filet `divider` par ligne. */}
      <div>
        {liste.map((q) => <Ligne key={q.id} q={q} />)}
        {!liste.length && <p className="m-0 py-8 text-center text-[13.5px] text-ardoise">{data.total ? "Aucune question ne correspond." : "Aucune question pour l'instant : AK n'a rien relevé dans le journal des appels."}</p>}
      </div>
    </div>
  );
}
