import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import OngletsSuivi from "@/components/OngletsSuivi";
import { BarresHorizontales, Cadre, Chiffre, useCouleurs } from "@/components/monitoring/GraphesAppels";
import { Filtres, TitrePage } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";

// Le Suivi de l'extension (29 nov. 2026, Jules : « mesurer pour moi le taux d'adoption » ; « des petits pouces pour
// savoir le ratio entre bon et mauvais »). Trois parties, dans l'ordre de la grille de Jules : Adoption (est-ce qu'ils
// l'utilisent), Qualité (est-ce que ça marche), Impact (ce que ça rapporte). Le calcul est dans
// server/extension-adoption.js ; ce qui n'est pas encore mesuré le dit, sans chiffre inventé.

const PERIODES = [[7, "7 jours"], [30, "30 jours"], [90, "90 jours"]];
const MODES = { assistant: "Assistant", message: "Message", visio: "Visio" };
const pct = (v) => (v == null ? "—" : `${v} %`);
const prenom = (email) => String(email || "").split("@")[0].split(".")[0].replace(/^./, (c) => c.toUpperCase());
const semaineCourte = (lundi) => new Date(`${lundi}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const quand = (iso) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const titrePartie = "m-0 mb-3 mt-8 text-[11px] uppercase tracking-[.14em] text-brume first:mt-2";

function Retention({ lignes }) {
  const cellule = (v) => <td className="px-3 py-2 text-right tabular-nums">{v == null ? <span className="text-brume">·</span> : <span className={v >= 50 ? "text-encre" : "text-ardoise"}>{v} %</span>}</td>;
  return (
    <Cadre titre="Rétention" aide="Ceux qui ont commencé une semaine, encore là une, deux, trois semaines après. C'est ce qui sépare la curiosité de l'habitude.">
      {lignes.length ? (
        <table className="w-full border-collapse text-[13.5px]">
          <thead><tr className="text-[12.5px] text-ardoise"><th className="px-3 py-1.5 text-left font-normal">Première semaine</th><th className="px-3 py-1.5 text-right font-normal">Personnes</th><th className="px-3 py-1.5 text-right font-normal">S + 1</th><th className="px-3 py-1.5 text-right font-normal">S + 2</th><th className="px-3 py-1.5 text-right font-normal">S + 3</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.semaine} className="border-t border-trait text-craie">
                <td className="px-3 py-2">Semaine du {semaineCourte(l.semaine)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{l.personnes}</td>
                {cellule(l.s1)}{cellule(l.s2)}{cellule(l.s3)}
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="m-0 text-[13.5px] text-brume">Personne ne s'en est encore servi.</p>}
    </Cadre>
  );
}

function Temps({ temps }) {
  const qc = useQueryClient();
  const [sans, setSans] = useState("");
  const [avec, setAvec] = useState("");
  useEffect(() => { setSans(temps?.sans_min ?? ""); setAvec(temps?.avec_min ?? ""); }, [temps?.sans_min, temps?.avec_min]);
  const garder = useMutation({
    mutationFn: () => base44.request("PUT", "/api/suivi/extension/temps", { body: { sans_min: sans, avec_min: avec } }),
    onSuccess: () => { toast.success("Temps enregistrés"); qc.invalidateQueries({ queryKey: ["suivi-extension"] }); },
    onError: (e) => toast.error(e?.message || "Les temps n'ont pas été enregistrés."),
  });
  const champ = "h-9 w-20 rounded-[10px] border border-bord-doux bg-transparent px-2.5 text-right text-[14px] tabular-nums text-encre outline-none focus:border-menthe";
  return (
    <Cadre titre="Le temps d'un mail" aide="Chronométré à la main : d'abord sans l'extension, sur une dizaine de mails clients, puis avec. C'est la base des heures gagnées.">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-[12.5px] text-ardoise">Sans l'extension<span className="flex items-center gap-2"><input className={champ} inputMode="decimal" value={sans} onChange={(e) => setSans(e.target.value)} placeholder="6" /> <span className="text-[13.5px] text-craie">min</span></span></label>
        <label className="flex flex-col gap-1 text-[12.5px] text-ardoise">Avec l'extension<span className="flex items-center gap-2"><input className={champ} inputMode="decimal" value={avec} onChange={(e) => setAvec(e.target.value)} placeholder="2" /> <span className="text-[13.5px] text-craie">min</span></span></label>
        <button type="button" onClick={() => garder.mutate()} disabled={garder.isPending} className="inline-flex h-9 items-center rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">Enregistrer</button>
      </div>
      {temps?.le && <p className="m-0 mt-3 text-[12.5px] text-brume">Saisi le {quand(temps.le)}{temps.par ? ` par ${prenom(temps.par)}` : ""}.</p>}
    </Cadre>
  );
}

export default function SuiviExtension() {
  const c = useCouleurs();
  const [jours, setJours] = useState(30);
  const { data, isLoading, error } = useQuery({ queryKey: ["suivi-extension", jours], queryFn: () => base44.request("GET", `/api/suivi/extension?jours=${jours}`), staleTime: 30_000 });
  if (error) return <div className="p-8"><p className="text-[13.5px] text-ardoise">{error.message || "Accès réservé."}</p></div>;
  const a = data?.adoption;
  const q = data?.qualite;
  const im = data?.impact;
  return (
    <div className="min-h-screen text-encre">
      <div className="mx-auto max-w-[1200px] px-5 py-[22px] md:px-8">
        <TitrePage titre="Extension" className="mb-3" />
        <OngletsSuivi className="mb-4" />
        <div className="flex justify-end"><Filtres label="Période" valeur={jours} onChange={setJours} options={PERIODES.map(([j, mot]) => [j, mot])} /></div>
        {isLoading || !data ? <Chargement taille="grand" /> : (
          <>
            <h2 className={titrePartie}>Adoption · est-ce qu'ils l'utilisent ?</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Chiffre valeur={`${a.actifs_semaine}${data.equipe ? ` / ${data.equipe}` : ""}`} libelle="Actifs cette semaine" note={a.taux_semaine != null ? `${a.taux_semaine} % de l'équipe` : null} />
              <Chiffre valeur={a.penetration.avec_extension} libelle="Mails clients écrits avec l'extension" note={`sur ${jours} jours`} />
              <Chiffre valeur={pct(a.penetration.taux)} libelle="Part des mails clients" note="À brancher : le total des mails envoyés" />
              <Chiffre valeur={a.retention.at(-2)?.s1 != null ? `${a.retention.at(-2).s1} %` : "—"} libelle="Revenus la semaine d'après" note="La dernière semaine complète" />
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <BarresHorizontales titre="Utilisateurs actifs par semaine" c={c} aide={data.equipe ? `Rapportés à l'équipe (${data.equipe} personnes).` : null}
                lignes={a.semaines.map((s) => ({ nom: `Semaine du ${semaineCourte(s.semaine)}${s.taux != null ? ` · ${s.taux} %` : ""}`, valeur: s.actifs }))} />
              <Retention lignes={a.retention} />
            </div>
            <p className="m-0 mt-2 text-[12.5px] text-brume">{a.penetration.a_brancher}</p>

            <h2 className={titrePartie}>Qualité · est-ce que ça marche ?</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Chiffre valeur={pct(q.acceptation.taux)} libelle="Brouillons envoyés presque tels quels" note={q.acceptation.envoyes ? `${q.acceptation.acceptes} sur ${q.acceptation.envoyes} ; ${q.acceptation.reecrit_moyen} % réécrit en moyenne` : "Aucun brouillon envoyé"} />
              <Chiffre valeur={q.regeneration.par_brouillon ?? "—"} libelle="Régénérations par brouillon" note={q.regeneration.brouillons ? `${q.regeneration.regenerations} pour ${q.regeneration.brouillons} brouillons` : "Aucun brouillon"} />
              <Chiffre valeur={pct(q.avis.ratio)} libelle="Bonnes réponses (pouces)" note={q.avis.total ? `${q.avis.bons} bonnes, ${q.avis.mauvais} mauvaises` : "Aucun pouce"} />
              <Chiffre valeur={q.avis.mauvais} libelle="Erreurs signalées" note="L'objectif : zéro sur les faits et les chiffres" />
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <BarresHorizontales titre="Bonnes réponses par mode" c={c} vide="Aucun pouce sur la période."
                lignes={q.avis.par_mode.map((m) => ({ nom: `${MODES[m.mode] || m.mode} · ${m.total} avis`, valeur: m.ratio ?? 0 }))} aide="La part de pouces en haut, par mode." />
              <BarresHorizontales titre="Bonnes réponses par personne" c={c} vide="Aucun pouce sur la période."
                lignes={q.avis.par_personne.map((p) => ({ nom: `${prenom(p.par)} · ${p.total} avis`, valeur: p.ratio ?? 0 }))} />
            </div>
            <Cadre className="mt-3" titre="Les dernières mauvaises réponses" aide="Ce qui a été demandé, ce que l'extension a répondu : de quoi corriger.">
              {q.avis.derniers_mauvais.length ? (
                <div className="flex flex-col">
                  {q.avis.derniers_mauvais.map((m) => (
                    <div key={`${m.le}${m.par}`} className="flex flex-col gap-1 border-t border-trait py-3 first:border-t-0 first:pt-0">
                      <span className="text-[12.5px] text-brume">{quand(m.le)} · {prenom(m.par)} · {MODES[m.mode] || m.mode}{m.canal && m.canal !== m.mode ? ` · ${m.canal}` : ""}</span>
                      {m.demande && <span className="text-[13.5px] text-craie">« {m.demande} »</span>}
                      {m.reponse && <span className="line-clamp-3 whitespace-pre-line text-[13.5px] text-ardoise">{m.reponse}</span>}
                    </div>
                  ))}
                </div>
              ) : <p className="m-0 text-[13.5px] text-brume">Aucune mauvaise réponse signalée sur la période.</p>}
            </Cadre>

            <h2 className={titrePartie}>Impact · ce que ça rapporte</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Chiffre valeur={im.heures_semaine != null ? `${String(im.heures_semaine).replace(".", ",")} h` : "—"} libelle="Gagnées par semaine" note={im.minutes_semaine != null ? `${im.minutes_semaine} min` : "Saisis les deux temps ci-dessous"} />
              <Chiffre valeur={String(im.mails_par_semaine).replace(".", ",")} libelle="Mails par semaine avec l'extension" note={`moyenne sur ${jours} jours`} />
              <Chiffre valeur={im.mails_semaine} libelle="Mails cette semaine" />
            </div>
            <p className="m-0 mt-2 text-[12.5px] text-brume">Heures gagnées = mails par semaine × (temps sans l'extension − temps avec).</p>
            <div className="mt-3"><Temps temps={im.temps} /></div>
          </>
        )}
      </div>
    </div>
  );
}
