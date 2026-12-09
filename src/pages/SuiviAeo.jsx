import React, { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import OngletsSuivi from "@/components/OngletsSuivi";
import { axe, Bulle, Cadre, Legende, useCouleurs } from "@/components/monitoring/GraphesAppels";
import { ChiffreCle, PAGE_SUIVI } from "@/components/monitoring/DessinSuivi";
import { TitrePage } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";

// Suivi > AEO (8 déc. 2026, Jules : « comme HubSpot : poser des questions à une IA et voir en pourcentage combien de fois on
// apparaît », puis « aussi Gemini, ChatGPT et Grok, des courbes de différentes couleurs selon l'IA »). Un score par IA, les
// courbes, qui est cité, les sites trouvés, puis chaque question et ses réponses. Choisir une carte montre le détail de
// cette IA seule. La mesure se paie : elle part au clic, son prix sur le bouton. Le calcul est dans server/visibilite-ia.js.

const CLE = ["suivi-aeo"];
const virgule = (n) => String(n).replace(".", ",");
const prix = (n) => `${n.toFixed(2).replace(".", ",")} €`;
const jour = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const quand = (iso) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const BOUTON = "inline-flex h-9 flex-none items-center rounded-full bg-menthe px-4 text-[14px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50 max-md:h-10";

// Une couleur par IA, toujours la même, dans la palette des graphiques (clair et sombre).
const TEINTES = { gemini: 0, claude: 1, chatgpt: 2, grok: 3 };
const teinte = (c, cle) => c.series[TEINTES[cle] ?? 4];
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const ecart = (v, vide) => (v == null ? vide : v === 0 ? "comme la fois d'avant" : `${v > 0 ? "+" : "−"}${pluriel(Math.abs(v), "point")}`);

function Courbes({ historique, ias, vue, c }) {
  const tracees = ias.filter((x) => historique.some((h) => h[x.cle] != null));
  return (
    <Cadre titre="Le score de chaque IA, mesure après mesure" aide="La part des réponses qui citent Klocka, en %."
      droite={<Legende items={tracees.map((x) => ({ nom: x.nom, couleur: teinte(c, x.cle) }))} />}>
      <div className="h-[240px]">
        <ResponsiveContainer>
          <LineChart data={historique} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.trait} />
            <XAxis dataKey="le" tickFormatter={jour} minTickGap={18} {...axe(c)} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} {...axe(c)} />
            <Tooltip cursor={{ stroke: c.ardoise, strokeWidth: 1 }} content={({ active, payload }) => (active && payload?.length ? (
              <Bulle titre={quand(payload[0].payload.le)} lignes={tracees.filter((x) => payload[0].payload[x.cle] != null).map((x) => ({ nom: x.nom, valeur: `${payload[0].payload[x.cle]} %`, couleur: teinte(c, x.cle) }))} />
            ) : null)} />
            {tracees.map((x) => (
              <Line key={x.cle} dataKey={x.cle} name={x.nom} connectNulls stroke={teinte(c, x.cle)} strokeWidth={2} strokeOpacity={vue && vue !== x.cle ? 0.25 : 1}
                dot={{ r: 4, fill: teinte(c, x.cle), stroke: c["surface-pleine"], strokeWidth: 2, fillOpacity: vue && vue !== x.cle ? 0.25 : 1 }} activeDot={{ r: 5 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Cadre>
  );
}

/** La carte d'une IA : sa pastille de couleur, son score, son écart ; sans score, ce qui manque. */
function CarteIa({ ia, actif, onClick, c }) {
  const libelle = <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2 w-2 flex-none rounded-full" style={{ background: teinte(c, ia.cle) }} />{ia.nom}</span>;
  if (ia.bilan) return <ChiffreCle libelle={libelle} valeur={`${ia.bilan.score} %`} note={ecart(ia.bilan.variation, `${ia.bilan.citees} sur ${pluriel(ia.bilan.lues, "réponse")}`)} onClick={onClick} actif={actif} />;
  const note = !ia.branchee ? "clé à ajouter" : ia.panne || "pas encore mesuré";
  return <ChiffreCle libelle={libelle} valeur="—" note={note} title={ia.branchee ? note : `Ajoutez ${ia.variable} dans les réglages du serveur.`} />;
}

/** Une part des réponses par ligne, la barre pleine à 100 % : Klocka en couleur, les autres en gris. */
function Parts({ titre, aide, lignes, total, c, vide }) {
  return (
    <Cadre titre={titre} aide={aide}>
      {lignes.length ? (
        <div className="flex flex-col gap-2.5">
          {lignes.map((l) => {
            const part = total ? Math.round((l.reponses / total) * 100) : 0;
            return (
              <div key={l.nom} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-[14px] leading-5" title={`${l.nom} : ${l.reponses} réponse${l.reponses > 1 ? "s" : ""} sur ${total}`}>
                <span className={`truncate text-encre ${l.nous ? "font-medium" : ""}`}>{l.nom}</span>
                <span className="tabular-nums text-encre">{part} %</span>
                <span className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: c.trait }}>
                  <span className="block h-full rounded-full" style={{ width: `${part}%`, background: l.nous ? c.menthe : c.brume }} />
                </span>
              </div>
            );
          })}
        </div>
      ) : <p className="m-0 text-[14px] text-ardoise">{vide}</p>}
    </Cadre>
  );
}

const verdict = (r) => (r.erreur ? "sans réponse" : r.citee ? (r.rang ? `citée, n° ${r.rang}` : "citée") : "absente");

function Question({ question, reponses, ias, c }) {
  const [ouverte, setOuverte] = useState(false);
  const seule = reponses.length === 1 ? reponses[0] : null;
  const citees = reponses.filter((r) => r.citee).length;
  return (
    <li className="border-t border-divider first:border-t-0">
      <button type="button" onClick={() => setOuverte((o) => !o)} aria-expanded={ouverte}
        className="flex w-full items-center gap-4 rounded-none border-0 px-2 py-3 text-left transition-colors hover:!bg-encre/[0.05]" style={{ background: "transparent" }}>
        <span className="min-w-0 flex-1 text-[15px] leading-[22px] text-encre">{question}</span>
        <span className={`flex-none text-[13px] ${citees ? "text-pos" : "text-ardoise"}`}>{seule ? verdict(seule) : citees ? `${citees} IA sur ${reponses.length}` : "absente"}</span>
        <ChevronDown aria-hidden className={`h-4 w-4 flex-none text-ardoise transition-transform duration-300 ${ouverte ? "rotate-180" : ""}`} />
      </button>
      {ouverte && (
        <div className="flex flex-col gap-5 px-2 pb-5 pt-1">
          {reponses.map((r) => (
            <div key={r.ia}>
              <p className="m-0 mb-1 flex items-center gap-2 text-[13px] text-ardoise">
                <span aria-hidden className="h-2 w-2 flex-none rounded-full" style={{ background: teinte(c, r.ia) }} />
                <span className="text-encre">{ias.find((x) => x.cle === r.ia)?.nom || r.ia}</span>
                <span className={r.citee ? "text-pos" : ""}>{verdict(r)}</span>
              </p>
              {r.texte && <p className="m-0 whitespace-pre-line break-words text-[14px] leading-[1.55] text-craie">{r.texte.replace(/\*\*/g, "")}</p>}
              {r.sites.length > 0 && <p className="m-0 mt-2 break-words text-[12.5px] leading-[18px] text-ardoise">Sites trouvés : {r.sites.join(", ")}</p>}
            </div>
          ))}
        </div>
      )}
    </li>
  );
}

function EditeurQuestions({ data, onFermer }) {
  const qc = useQueryClient();
  const [texte, setTexte] = useState(data.questions.join("\n"));
  const garder = useMutation({
    mutationFn: () => base44.request("PUT", "/api/monitoring/aeo/questions", { body: { questions: texte.split("\n") } }),
    onSuccess: (d) => { qc.setQueryData(CLE, d); toast.success("Questions enregistrées"); onFermer(); },
    onError: (e) => toast.error(e?.message || "Les questions n'ont pas été enregistrées."),
  });
  return (
    <div>
      <textarea aria-label="Les questions, une par ligne" value={texte} onChange={(e) => setTexte(e.target.value)} rows={Math.max(8, data.questions.length + 2)}
        className="block w-full resize-y rounded-[14px] border-0 bg-ctl px-3.5 py-3 text-[14px] leading-[1.7] text-encre outline-none focus:ring-1 focus:ring-encre/30 max-md:text-[16px]" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => garder.mutate()} disabled={garder.isPending} className={BOUTON}>Enregistrer</button>
        <button type="button" onClick={onFermer} className="k-pastille-ronde k-pastille-ronde--texte max-md:h-10">Annuler</button>
        <span className="text-[12.5px] text-ardoise">Une par ligne, {data.max_questions} au plus, sans nommer Klocka.</span>
      </div>
    </div>
  );
}

export default function SuiviAeo() {
  const c = useCouleurs();
  const qc = useQueryClient();
  const [edition, setEdition] = useState(false);
  const [choisie, setChoisie] = useState(null);
  const { data, isLoading, error } = useQuery({
    queryKey: CLE,
    queryFn: () => base44.request("GET", "/api/monitoring/aeo"),
    refetchInterval: (q) => (q.state.data?.en_cours ? 2000 : false),
  });
  const mesurer = useMutation({
    mutationFn: () => base44.request("POST", "/api/monitoring/aeo/mesurer"),
    onSuccess: (d) => qc.setQueryData(CLE, d),
    onError: (e) => toast.error(e?.message || "La mesure n'est pas partie."),
  });
  const d = data?.derniere;
  const cours = data?.en_cours;
  const changees = !!d && JSON.stringify(d.questions) !== JSON.stringify(data.questions);
  const ias = data?.ias || [];
  // Le détail suit la carte choisie ; sans choix (ou une IA absente de la dernière mesure), toutes les IA ensemble.
  const vue = ias.find((x) => x.cle === choisie && x.bilan) || null;
  const b = vue ? vue.bilan : d?.ensemble;
  const reponses = d ? d.reponses.filter((r) => !vue || r.ia === vue.cle) : [];
  const branchees = ias.filter((x) => x.branchee).map((x) => x.nom);
  return (
    <div className={`min-h-screen text-encre ${PAGE_SUIVI}`}>
      <div className="mx-auto max-w-[1100px] px-5 pb-16 pt-[22px] md:px-8">
        <TitrePage titre="Suivi" className="mb-3" />
        <OngletsSuivi className="mb-4" />
        {error && !data ? <p className="mt-8 text-[14px] text-ardoise">{error.message || "La page n'a pas pu se charger."}</p> : isLoading ? <Chargement taille="grand" /> : (
          <>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <h2 className="m-0 font-titre text-[24px] font-medium leading-8 tracking-[-0.01em] text-encre">Klocka dans les réponses des IA</h2>
                <p className="m-0 mt-1 text-[13px] leading-5 text-ardoise" role="status">
                  {cours ? `Mesure en cours : ${cours.faites} réponse${cours.faites > 1 ? "s" : ""} sur ${cours.total}`
                    : d ? `Mesuré le ${quand(d.le)}, avec recherche web · ${prix(d.cout_eur)}`
                      : "Des questions de clients posées aux IA, avec recherche web, sans nommer Klocka."}
                </p>
                {data.interrompue && <p className="m-0 mt-1 text-[13px] leading-5 text-ambre">La mesure du {quand(data.interrompue.le)} n'est pas allée au bout{data.interrompue.pannes.length ? ` (${data.interrompue.pannes.map((p) => `${p.nom} : ${p.raison}`).join(", ")})` : ""}. Elle ne compte pas.</p>}
              </div>
              <button type="button" onClick={() => mesurer.mutate()} disabled={!!cours || mesurer.isPending || edition || !branchees.length} title={branchees.length ? `Interroge ${branchees.join(", ")}` : "Aucune IA n'a de clé."} className={BOUTON}>
                {cours ? "Mesure en cours" : `Mesurer · environ ${prix(data.cout_estime_eur)}`}
              </button>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2 md:grid-cols-5">
              <ChiffreCle className="max-md:col-span-2" libelle="Toutes les IA" valeur={d?.ensemble.score == null ? "—" : `${d.ensemble.score} %`}
                note={d ? ecart(d.ensemble.variation, "des réponses citent Klocka") : "pas encore mesuré"} onClick={d ? () => setChoisie(null) : null} actif={!!d && !vue} />
              {ias.map((x) => <CarteIa key={x.cle} ia={x} c={c} actif={vue?.cle === x.cle} onClick={() => setChoisie(vue?.cle === x.cle ? null : x.cle)} />)}
            </div>

            {d && (
              <>
                <div className="mt-10"><Courbes historique={data.historique} ias={ias} vue={vue?.cle} c={c} /></div>
                <p className="m-0 mt-10 text-[15px] leading-6 text-encre">
                  {vue ? vue.nom : "Toutes les IA"}<span className="text-ardoise"> : Klocka citée dans {b.citees} réponse{b.citees > 1 ? "s" : ""} sur {b.lues}{b.rang_moyen != null ? `, à la place ${virgule(b.rang_moyen)} en moyenne` : ""} ; klocka.immo trouvé {b.site_lu} fois sur {b.lues}.</span>
                </p>
                <div className="mt-6 grid gap-x-12 gap-y-10 md:grid-cols-2">
                  <Parts titre="Qui est cité" aide="La part des réponses où chaque société apparaît." c={c} total={b.lues} vide="Aucune société citée."
                    lignes={[{ nom: "Klocka", reponses: b.citees, nous: true }, ...b.concurrents].sort((x, y) => y.reponses - x.reponses)} />
                  <Parts titre="Les sites trouvés" aide="Être présent sur ces sites aide à être cité." c={c} total={b.lues} vide="Aucune recherche web faite."
                    lignes={b.sites.map((s) => ({ ...s, nous: s.nom === "klocka.immo" }))} />
                </div>
              </>
            )}

            <Cadre className="mt-10" titre="Les questions"
              aide={!d || edition ? null : changees ? "Vos nouvelles questions serviront à la prochaine mesure. Voici celles de la dernière." : "Celles de la dernière mesure. Un clic montre les réponses."}
              droite={!edition && <button type="button" onClick={() => setEdition(true)} disabled={!!cours} className="k-pastille-ronde k-pastille-ronde--texte max-md:h-10">Modifier</button>}>
              {edition ? <EditeurQuestions data={data} onFermer={() => setEdition(false)} /> : (
                <ul className="m-0 list-none border-t border-divider p-0">
                  {d ? d.questions.map((q) => <Question key={`${d.le}${q}`} question={q} reponses={reponses.filter((r) => r.question === q)} ias={ias} c={c} />)
                    : data.questions.map((q) => <li key={q} className="border-t border-divider px-2 py-3 text-[15px] leading-[22px] text-encre first:border-t-0">{q}</li>)}
                </ul>
              )}
            </Cadre>
          </>
        )}
      </div>
    </div>
  );
}
