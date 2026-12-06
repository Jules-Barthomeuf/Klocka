import React, { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import OngletsSuivi from "@/components/OngletsSuivi";
import { axe, BarresHorizontales, Bulle, Cadre, Chiffre, useCouleurs } from "@/components/monitoring/GraphesAppels";
import { TitrePage } from "@/components/mandataire/elements";
import { FiltresSuivi, PAGE_SUIVI, TABLEAU } from "@/components/monitoring/DessinSuivi";
import Chargement from "@/components/ui/Chargement";

// Le Suivi de l'extension (29 nov. 2026, Jules : « mesurer pour moi le taux d'adoption » ; « des petits pouces pour
// savoir le ratio entre bon et mauvais », devenus cinq étoiles le 1er déc.). Trois parties, dans l'ordre de la grille de Jules : Adoption (est-ce qu'ils
// l'utilisent), Qualité (est-ce que ça marche), Impact (ce que ça rapporte). Le calcul est dans
// server/extension-adoption.js ; ce qui n'est pas encore mesuré le dit, sans chiffre inventé.

const PERIODES = [[7, "7 jours"], [30, "30 jours"], [90, "90 jours"]];
const MODES = { assistant: "Assistant", message: "Message", visio: "Visio" };
const pct = (v) => (v == null ? "—" : `${v} %`);
const prenom = (email) => String(email || "").split("@")[0].split(".")[0].replace(/^./, (c) => c.toUpperCase());
const semaineCourte = (lundi) => new Date(`${lundi}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const quand = (iso) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
// Les trois parties (Adoption, Qualité, Impact) en titres de section, au-dessus des titres de bloc (6 déc. 2026) :
// plus de petites capitales grises ; la question en `ardoise` à la suite.
const titrePartie = "m-0 mb-5 mt-16 font-titre text-[24px] font-medium leading-8 tracking-[-0.01em] text-encre";
const Partie = ({ titre, question }) => <h2 className={titrePartie}>{titre}<span className="ml-2.5 font-sans text-[15px] font-normal tracking-normal text-ardoise">{question}</span></h2>;
// Les rangées de blocs sans carte : plus d'air entre eux.
const RANGEE = "mt-10 grid gap-x-12 gap-y-10 md:grid-cols-2";

// Les notes en étoiles (1er déc. 2026, Jules : « cinq étoiles, des demies aussi ; le but, c'est qu'il ait de plus en
// plus de bonnes notes ») : une note sur 5, à la virgule.
const surCinq = (v) => (v == null ? "—" : `${String(v).replace(".", ",")} / 5`);
const etoilesTexte = (v) => `${String(v).replace(".", ",")} ★`;

function NoteParSemaine({ semaines, c }) {
  const data = semaines.map((s) => ({ semaine: s.semaine, moyenne: s.moyenne, total: s.total }));
  return (
    <Cadre titre="Note moyenne par semaine" aide="Le but : que la courbe monte. Chaque point, la moyenne des réponses notées cette semaine-là.">
      {data.length ? (
        <div className="h-[200px]">
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={c.trait} />
              <XAxis dataKey="semaine" tickFormatter={semaineCourte} minTickGap={18} {...axe(c)} />
              <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} {...axe(c)} />
              <Tooltip cursor={{ stroke: c.ardoise, strokeWidth: 1 }} content={({ active, payload }) => (active && payload?.length ? <Bulle titre={`Semaine du ${semaineCourte(payload[0].payload.semaine)}`} lignes={[{ nom: "Note moyenne", valeur: surCinq(payload[0].payload.moyenne), couleur: c.menthe }, { nom: "Réponses notées", valeur: payload[0].payload.total }]} /> : null)} />
              <Line dataKey="moyenne" stroke={c.menthe} strokeWidth={2} dot={{ r: 3, fill: c.menthe, stroke: c["surface-pleine"], strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="m-0 text-[13.5px] text-ardoise">Aucune note sur la période.</p>}
    </Cadre>
  );
}

/** La note moyenne par mode ou par personne : la barre se remplit jusqu'à 5. */
function Moyennes({ titre, lignes, c }) {
  return (
    <Cadre titre={titre}>
      {lignes.length ? (
        <div className="flex flex-col gap-2.5">
          {lignes.map((l) => (
            <div key={l.nom} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-[14px] leading-5" title={`${l.nom} : ${surCinq(l.moyenne)}`}>
              <span className="truncate text-encre">{l.nom}</span>
              <span className="tabular-nums text-encre">{surCinq(l.moyenne)}</span>
              <span className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: c.trait }}>
                <span className="block h-full rounded-full" style={{ width: `${((l.moyenne || 0) / 5) * 100}%`, background: c.menthe }} />
              </span>
            </div>
          ))}
        </div>
      ) : <p className="m-0 text-[13.5px] text-ardoise">Aucune note sur la période.</p>}
    </Cadre>
  );
}

function Retention({ lignes }) {
  const cellule = (v) => <td className={`${TABLEAU.td} text-right`}>{v == null ? <span className="text-ardoise">·</span> : <span className={v >= 50 ? "text-encre" : "text-ardoise"}>{v} %</span>}</td>;
  return (
    <Cadre titre="Rétention" aide="Ceux qui ont commencé une semaine, encore là une, deux, trois semaines après. C'est ce qui sépare la curiosité de l'habitude.">
      {lignes.length ? (
        // Au dessin des tableaux de l'Analyse (6 déc. 2026).
        <table className={TABLEAU.table}>
          <thead><tr><th className={`${TABLEAU.th} text-left`}>Première semaine</th><th className={`${TABLEAU.th} text-right`}>Personnes</th><th className={`${TABLEAU.th} text-right`}>S + 1</th><th className={`${TABLEAU.th} text-right`}>S + 2</th><th className={`${TABLEAU.th} text-right`}>S + 3</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.semaine} className={TABLEAU.ligne}>
                <td className={`${TABLEAU.td} text-left !text-[15px]`}>Semaine du {semaineCourte(l.semaine)}</td>
                <td className={`${TABLEAU.td} text-right`}>{l.personnes}</td>
                {cellule(l.s1)}{cellule(l.s2)}{cellule(l.s3)}
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="m-0 text-[13.5px] text-ardoise">Personne ne s'en est encore servi.</p>}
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
  // Les champs sur le fond des pastilles (`ctl`), sans liseré (6 déc. 2026).
  const champ = "h-9 w-20 rounded-[10px] border-0 bg-ctl px-2.5 text-right text-[14px] tabular-nums text-encre outline-none focus:ring-1 focus:ring-encre/30";
  return (
    <Cadre titre="Le temps d'un mail" aide="Chronométré à la main : d'abord sans l'extension, sur une dizaine de mails clients, puis avec. C'est la base des heures gagnées.">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-[13px] text-ardoise">Sans l'extension<span className="flex items-center gap-2"><input className={champ} inputMode="decimal" value={sans} onChange={(e) => setSans(e.target.value)} placeholder="6" /> <span className="text-[13.5px] text-craie">min</span></span></label>
        <label className="flex flex-col gap-1 text-[13px] text-ardoise">Avec l'extension<span className="flex items-center gap-2"><input className={champ} inputMode="decimal" value={avec} onChange={(e) => setAvec(e.target.value)} placeholder="2" /> <span className="text-[13.5px] text-craie">min</span></span></label>
        <button type="button" onClick={() => garder.mutate()} disabled={garder.isPending} className="inline-flex h-9 items-center rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">Enregistrer</button>
      </div>
      {temps?.le && <p className="m-0 mt-3 text-[12.5px] text-ardoise">Saisi le {quand(temps.le)}{temps.par ? ` par ${prenom(temps.par)}` : ""}.</p>}
    </Cadre>
  );
}

// Les discussions de l'extension (1er déc. 2026, Jules : « je veux voir les discussions, donc les messages qu'ils ont mis
// dans l'extension ») : chaque chat, la plus récente en haut, ouvert au clic, en lecture. Réservé à qui gère les accès :
// pour les autres, la route répond 403 et la partie n'apparaît pas.
const CANAUX = { gmail: "Gmail", whatsapp: "WhatsApp", gchat: "Google Chat" };
const PAR_PAGE = 30;

function Message({ m }) {
  if (m.de === "moi") {
    return <div className="flex justify-end"><div className="max-w-[80%] whitespace-pre-wrap rounded-[16px] rounded-br-[6px] bg-ctl px-4 py-2.5 text-[14px] leading-[1.55] text-encre">{m.texte}</div></div>;
  }
  const b = m.brouillon;
  return (
    <div className="flex max-w-[88%] flex-col gap-1.5">
      {m.fait && <span className="text-[12.5px] text-ardoise">{m.fait}</span>}
      {m.texte && <span className={`whitespace-pre-line text-[14px] leading-[1.55] ${m.erreur ? "text-neg" : "text-craie"}`}>{m.texte}</span>}
      {b && (
        <div className="k-voile-carte rounded-[14px] px-3.5 py-2.5">
          <span className="block text-[12.5px] text-ardoise">
            {b.pose ? `Écrit dans ${CANAUX[b.site] || "la case"}` : "À copier"}{b.a ? ` · À : ${b.a}` : ""}{b.objet ? ` · Objet : ${b.objet}` : ""}
          </span>
          <span className="mt-1 block whitespace-pre-line text-[14px] leading-[1.55] text-encre">{b.texte}</span>
        </div>
      )}
      {m.proposition && <span className="text-[12.5px] text-ardoise">Proposition de rangement · {m.proposition === "rangee" ? "rangée" : m.proposition === "laissee" ? "laissée" : "ouverte"}</span>}
      {typeof m.note === "number" && <span className="text-[12.5px] text-or">{etoilesTexte(m.note)}</span>}
    </div>
  );
}

function Discussion({ id }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["suivi-extension-discussion", id], queryFn: () => base44.request("GET", `/api/suivi/extension/discussions/${encodeURIComponent(id)}`), staleTime: 30_000 });
  if (isLoading) return <div className="py-3"><Chargement /></div>;
  if (error || !data) return <p className="m-0 py-3 text-[13.5px] text-ardoise">{error?.message || "Discussion introuvable."}</p>;
  return (
    <div className="flex flex-col gap-3 px-2 pb-4 pt-3">
      {data.messages.map((m) => <Message key={m.id} m={m} />)}
    </div>
  );
}

function Discussions({ jours }) {
  const [qui, setQui] = useState("tous");
  const [ouverte, setOuverte] = useState(null);
  const [n, setN] = useState(PAR_PAGE);
  const { data, error } = useQuery({ queryKey: ["suivi-extension-discussions", jours], queryFn: () => base44.request("GET", `/api/suivi/extension/discussions?jours=${jours}`), staleTime: 30_000, retry: false });
  if (error || !data) return null;
  const nom = (d) => d.par_nom || prenom(d.par);
  const personnes = [...new Map(data.discussions.map((d) => [d.par, nom(d)])).entries()];
  const liste = data.discussions.filter((d) => qui === "tous" || d.par === qui);
  return (
    <>
      <Partie titre="Discussions" question="ce qu'ils lui demandent" />
      <Cadre titre="Les discussions de l'extension" aide="Ce que chacun a écrit à l'extension et ce qu'elle a répondu, en lecture. Seul le chat est gardé, pas le mail ni la conversation lus à l'écran."
        droite={personnes.length > 1 ? <FiltresSuivi label="Personne" valeur={qui} onChange={(v) => { setQui(v); setN(PAR_PAGE); }} options={[["tous", "Tout le monde"], ...personnes]} /> : null}>
        {liste.length ? (
          <div className="flex flex-col">
            {liste.slice(0, n).map((d) => (
              <div key={d.id} className="border-t border-divider first:border-t-0">
                <button type="button" onClick={() => setOuverte(ouverte === d.id ? null : d.id)} aria-expanded={ouverte === d.id}
                  className={`flex w-full flex-col gap-1 rounded-none border-0 px-2 py-3 text-left transition-colors hover:!bg-encre/[0.05] ${ouverte === d.id ? "!bg-encre/[0.05]" : ""}`} style={{ background: "transparent" }}>
                  <span className="line-clamp-1 text-[15px] text-encre">{d.premiere || "Discussion"}</span>
                  <span className="text-[12.5px] text-ardoise">
                    {nom(d)} · {MODES[d.mode] || d.mode}{d.canal ? ` · ${CANAUX[d.canal] || d.canal}` : ""}{d.titre ? ` · ${d.titre}` : ""} · {d.nb} message{d.nb > 1 ? "s" : ""} · {quand(d.maj_le)}
                    {d.moyenne != null && <> · <span className="text-or">{etoilesTexte(d.moyenne)}</span></>}
                  </span>
                </button>
                {ouverte === d.id && <Discussion id={d.id} />}
              </div>
            ))}
            {liste.length > n && <button type="button" onClick={() => setN(n + PAR_PAGE)} className="k-pastille-ronde k-pastille-ronde--texte mt-3 self-start">Voir les {Math.min(PAR_PAGE, liste.length - n)} suivantes</button>}
          </div>
        ) : <p className="m-0 text-[13.5px] text-ardoise">Aucune discussion sur la période.</p>}
      </Cadre>
    </>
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
    <div className={`min-h-screen text-encre ${PAGE_SUIVI}`}>
      <div className="mx-auto max-w-[1200px] px-5 py-[22px] md:px-8">
        <TitrePage titre="Extension" className="mb-3" />
        <OngletsSuivi className="mb-4" />
        <div className="flex justify-end"><FiltresSuivi label="Période" valeur={jours} onChange={setJours} options={PERIODES.map(([j, mot]) => [j, mot])} /></div>
        {isLoading || !data ? <Chargement taille="grand" /> : (
          <>
            <Partie titre="Adoption" question="est-ce qu'ils l'utilisent ?" />
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Chiffre valeur={`${a.actifs_semaine}${data.equipe ? ` / ${data.equipe}` : ""}`} libelle="Actifs cette semaine" note={a.taux_semaine != null ? `${a.taux_semaine} % de l'équipe` : null} />
              <Chiffre valeur={a.penetration.avec_extension} libelle="Mails clients écrits avec l'extension" note={`sur ${jours} jours`} />
              <Chiffre valeur={pct(a.penetration.taux)} libelle="Part des mails clients" note="À brancher : le total des mails envoyés" />
              <Chiffre valeur={a.retention.at(-2)?.s1 != null ? `${a.retention.at(-2).s1} %` : "—"} libelle="Revenus la semaine d'après" note="La dernière semaine complète" />
            </div>
            <div className={RANGEE}>
              <BarresHorizontales titre="Utilisateurs actifs par semaine" c={c} aide={data.equipe ? `Rapportés à l'équipe (${data.equipe} personnes).` : null}
                lignes={a.semaines.map((s) => ({ nom: `Semaine du ${semaineCourte(s.semaine)}${s.taux != null ? ` · ${s.taux} %` : ""}`, valeur: s.actifs }))} />
              <Retention lignes={a.retention} />
            </div>
            <p className="m-0 mt-4 text-[12.5px] text-ardoise">{a.penetration.a_brancher}</p>

            <Partie titre="Qualité" question="est-ce que ça marche ?" />
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Chiffre valeur={pct(q.acceptation.taux)} libelle="Brouillons envoyés presque tels quels" note={q.acceptation.envoyes ? `${q.acceptation.acceptes} sur ${q.acceptation.envoyes} ; ${q.acceptation.reecrit_moyen} % réécrit en moyenne` : "Aucun brouillon envoyé"} />
              <Chiffre valeur={q.regeneration.par_brouillon ?? "—"} libelle="Régénérations par brouillon" note={q.regeneration.brouillons ? `${q.regeneration.regenerations} pour ${q.regeneration.brouillons} brouillons` : "Aucun brouillon"} />
              <Chiffre valeur={surCinq(q.avis.moyenne)} libelle="Note moyenne des réponses" note={q.avis.total ? `${q.avis.total} réponses notées ; ${q.avis.part_bonnes} % à 4 étoiles ou plus` : "Aucune note"} />
              <Chiffre valeur={q.avis.basses} libelle="Notes basses" note="2,5 étoiles ou moins : à lire pour corriger" />
            </div>
            <div className="mt-10"><NoteParSemaine semaines={q.avis.par_semaine} c={c} /></div>
            <div className={RANGEE}>
              <Moyennes titre="Note moyenne par mode" c={c} lignes={q.avis.par_mode.map((m) => ({ nom: `${MODES[m.mode] || m.mode} · ${m.total} notes`, moyenne: m.moyenne }))} />
              <Moyennes titre="Note moyenne par personne" c={c} lignes={q.avis.par_personne.map((p) => ({ nom: `${prenom(p.par)} · ${p.total} notes`, moyenne: p.moyenne }))} />
            </div>
            <Cadre className="mt-10" titre="Les dernières notes basses" aide="Ce qui a été demandé, ce que l'extension a répondu : de quoi corriger.">
              {q.avis.dernieres_basses.length ? (
                <div className="flex flex-col">
                  {q.avis.dernieres_basses.map((m) => (
                    <div key={`${m.le}${m.par}`} className="flex flex-col gap-1 border-t border-divider px-2 py-3 first:border-t-0 first:pt-0">
                      <span className="text-[12.5px] text-ardoise"><span className="text-or">{etoilesTexte(m.note)}</span> · {quand(m.le)} · {prenom(m.par)} · {MODES[m.mode] || m.mode}{m.canal && m.canal !== m.mode ? ` · ${m.canal}` : ""}</span>
                      {m.demande && <span className="text-[15px] text-encre">« {m.demande} »</span>}
                      {m.reponse && <span className="line-clamp-3 whitespace-pre-line text-[14px] text-craie">{m.reponse}</span>}
                    </div>
                  ))}
                </div>
              ) : <p className="m-0 text-[13.5px] text-ardoise">Aucune note basse sur la période.</p>}
            </Cadre>

            <Partie titre="Impact" question="ce que ça rapporte" />
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Chiffre valeur={im.heures_semaine != null ? `${String(im.heures_semaine).replace(".", ",")} h` : "—"} libelle="Gagnées par semaine" note={im.minutes_semaine != null ? `${im.minutes_semaine} min` : "Saisis les deux temps ci-dessous"} />
              <Chiffre valeur={String(im.mails_par_semaine).replace(".", ",")} libelle="Mails par semaine avec l'extension" note={`moyenne sur ${jours} jours`} />
              <Chiffre valeur={im.mails_semaine} libelle="Mails cette semaine" />
            </div>
            <p className="m-0 mt-4 text-[12.5px] text-ardoise">Heures gagnées = mails par semaine × (temps sans l'extension − temps avec).</p>
            <div className="mt-10"><Temps temps={im.temps} /></div>

            <Discussions jours={jours} />
          </>
        )}
      </div>
    </div>
  );
}
