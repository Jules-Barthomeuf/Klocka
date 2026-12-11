import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "@/components/ui/avis";
import Chargement from "@/components/ui/Chargement";
import { Fenetre, req } from "@/components/emailing/commun";
import { boutonCrm, champCrm, etiquetteCrm, heure, outilCrm, Page, Statut, Tableau, zoneCrm } from "./briques";

// Les programmes d'emailing (11 déc. 2026, spec de Jules) : trois écrans. « À envoyer » : les lots du jour par
// programme, trois aperçus réels, retirer ou modifier, puis Envoyer ; rien ne part sans. « Programmes » : une carte par
// programme, cinq réglages, envoyés, réponses, résultat ; un clic l'ouvre, édition à gauche, aperçu à droite.
// « Réponses » : le secours « A répondu » et les signaux chauds du webinaire, pour Paul.

const s = (n, mot, pluriel = `${mot}s`) => `${n} ${n > 1 ? pluriel : mot}`;
const prenomDe = (email) => String(email || "").split("@")[0].split(".")[0].replace(/^./, (c) => c.toUpperCase());

/** Les cinq réglages d'un programme, en mots. */
function reglages(p) {
  if (p.audience === "agents") {
    return [
      ["À qui", p.regle === "reactivation" ? `Les agents sans contact depuis plus de ${p.inactif_jours || 60} jours, hors « ne plus appeler » et résidentiel` : "Les agents B et C ; les A sont appelés chaque semaine"],
      ["Quoi", "Texte brut de cinq lignes : les recherches clients de sa ville, sinon nos critères"],
      ["Rythme", p.ponctuel ? "Une seule fois" : `B toutes les ${p.rythme?.B || 14} jours, C tous les ${p.rythme?.C || 30} jours`],
      ["Qui envoie", `L'analyste qui suit l'agent, depuis sa boîte, ${p.plafond_jour || 40} par jour au plus`],
      ["Arrêt", "Réponse, fiche reçue, désinscription"],
    ];
  }
  return [
    ["À qui", "Les inscrits du webinaire, sans call pris"],
    ["Quoi", "Modèle Klocka : replay ou simulateur, puis un exemple de dossier, puis un appel"],
    ["Rythme", `Toutes les ${p.rythme_jours || 14} jours, ${s((p.messages || []).length, "mail")}`],
    ["Qui envoie", p.expediteur_nom || "Klocka"],
    ["Arrêt", "Call pris, désinscription"],
  ];
}

function Mail({ objet, texte, a, de, onModifier = null }) {
  return (
    <div className="flex min-w-0 flex-col rounded-[12px] border border-trait bg-crm-tableau p-3.5">
      <div className="mb-2 flex items-start justify-between gap-2 text-[12.5px] text-ardoise">
        <span className="min-w-0 truncate">À {a}{de ? ` · de ${de}` : ""}</span>
        {onModifier && <button type="button" className="flex-none text-craie underline-offset-2 hover:text-encre hover:underline" style={{ background: "transparent" }} onClick={onModifier}>Modifier</button>}
      </div>
      <p className="m-0 text-[13.5px] font-medium text-encre">{objet}</p>
      <p className="m-0 mt-2 line-clamp-[16] whitespace-pre-wrap text-[13px] leading-[1.55] text-craie">{texte}</p>
    </div>
  );
}

// --- À envoyer ---------------------------------------------------------------------------------

export function AEnvoyer({ aller }) {
  const qc = useQueryClient();
  const { data, isLoading, isFetching } = useQuery({ queryKey: ["em-a-envoyer"], queryFn: () => req("GET", "/m/a-envoyer") });
  const [ouvert, setOuvert] = useState(null);
  const relire = () => { qc.invalidateQueries({ queryKey: ["em-a-envoyer"] }); qc.invalidateQueries({ queryKey: ["em-compteurs"] }); qc.invalidateQueries({ queryKey: ["em-programmes"] }); };
  const envoyer = useMutation({ mutationFn: (ids) => req("POST", "/m/a-valider/valider", { ids }), onSuccess: (r) => { toast(`${s(r.valides, "mail")} en route : un par minute et par boîte, de 9 h à 18 h en semaine.`); relire(); }, onError: (e) => toast(e.message) });
  const retirer = useMutation({ mutationFn: (ids) => req("POST", "/m/a-valider/ecarter", { ids }), onSuccess: () => { setOuvert(null); relire(); } });
  const modifier = useMutation({ mutationFn: ({ id, ...p }) => req("PATCH", `/m/a-valider/${id}`, p), onSuccess: () => { toast("Mail modifié."); setOuvert(null); relire(); }, onError: (e) => toast(e.message) });

  const lots = [...(data?.lots || []), ...(data?.autres?.length ? [{ programme: { id: "autres", nom: "Autres séquences" }, lignes: data.autres }] : [])];
  const total = lots.reduce((n, l) => n + l.lignes.length, 0);
  return (
    <Page titre="À envoyer" compte={isLoading ? null : total} role="Les lots du jour, par programme. Rien ne part sans « Envoyer » : retirez un contact ou modifiez un mail avant.">
      {isLoading ? <Chargement /> : !lots.length ? (
        <div className="rounded-[12px] border border-trait bg-crm-tableau px-5 py-10 text-center">
          <p className="m-0 text-[15px] text-encre">Rien à envoyer aujourd'hui.</p>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">Les programmes préparent les mails dus chaque jour. <button type="button" className="text-craie underline" style={{ background: "transparent" }} onClick={() => aller("programmes")}>Voir les programmes</button></p>
        </div>
      ) : lots.map(({ programme: p, lignes }) => {
        const boites = Object.entries(lignes.reduce((m, l) => ({ ...m, [l.boite || "Klocka"]: (m[l.boite || "Klocka"] || 0) + 1 }), {}));
        return (
          <section key={p.id} className="mb-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="m-0 text-[16px] font-medium text-encre">{p.nom} <span className="ml-1 text-[14px] font-normal text-ardoise">{s(lignes.length, "destinataire")}</span></h2>
                <p className="m-0 mt-0.5 text-[12.5px] text-ardoise">{boites.map(([b, n]) => `${n} de ${b.includes("@") ? prenomDe(b) : b}`).join(" · ")}</p>
              </div>
              <button type="button" className={boutonCrm} disabled={envoyer.isPending || isFetching} onClick={() => envoyer.mutate(lignes.map((l) => l.id))}>Envoyer ({lignes.length})</button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 max-lg:grid-cols-1">
              {lignes.slice(0, 3).map((l) => <Mail key={l.id} a={l.nom} de={l.boite ? prenomDe(l.boite) : null} objet={l.objet} texte={l.texte} onModifier={l.canal === "gmail" ? () => setOuvert(l) : null} />)}
            </div>
            {lignes.length > 3 && (
              <details className="mt-2.5">
                <summary className="cursor-pointer text-[13px] text-craie hover:text-encre">Les {lignes.length} destinataires</summary>
                <div className="mt-2 max-h-[420px] overflow-y-auto overscroll-contain">
                  <Tableau colonnes={["Contact", "Objet", "De", ""]} lignes={lignes} onLigne={(l) => l.canal === "gmail" && setOuvert(l)}
                    rendu={(l) => [
                      <span key="n">{l.nom}<span className="block text-[12px] text-ardoise">{l.email}</span></span>, l.objet, l.boite ? prenomDe(l.boite) : "Klocka",
                      <button key="r" type="button" className={outilCrm} onClick={(e) => { e.stopPropagation(); retirer.mutate([l.id]); }}>Retirer</button>,
                    ]} />
                </div>
              </details>
            )}
            {lignes.length <= 3 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {lignes.map((l) => <button key={l.id} type="button" className={outilCrm} onClick={() => retirer.mutate([l.id])}>Retirer {l.nom}</button>)}
              </div>
            )}
          </section>
        );
      })}
      {ouvert && (
        <Fenetre titre={`À ${ouvert.nom}`} onFermer={() => setOuvert(null)} large pied={<>
          <button type="button" className={outilCrm} onClick={() => retirer.mutate([ouvert.id])}>Retirer du lot</button>
          <button type="button" className={boutonCrm} onClick={() => modifier.mutate({ id: ouvert.id, objet: ouvert.objet, texte: ouvert.texte })}>Enregistrer</button>
        </>}>
          <label className="block"><span className={etiquetteCrm}>Objet</span><input className={champCrm} value={ouvert.objet} onChange={(e) => setOuvert({ ...ouvert, objet: e.target.value })} /></label>
          <label className="mt-3 block"><span className={etiquetteCrm}>Texte</span><textarea rows={16} className={zoneCrm} value={ouvert.texte} onChange={(e) => setOuvert({ ...ouvert, texte: e.target.value })} /></label>
        </Fenetre>
      )}
    </Page>
  );
}

// --- Programmes --------------------------------------------------------------------------------

function Carte({ p, onOuvrir }) {
  const st = p.stats || {};
  return (
    <button type="button" onClick={onOuvrir} className="flex min-w-0 flex-col gap-3 rounded-[12px] border border-trait bg-crm-tableau p-4 text-left transition-colors hover:border-bord-vif">
      <div className="flex w-full items-center justify-between gap-2">
        <span className="text-[15px] font-medium text-encre">{p.nom}</span>
        <Statut couleur={p.statut === "active" ? "menthe" : "gris"}>{p.statut === "active" ? "En marche" : "En pause"}</Statut>
      </div>
      <dl className="m-0 grid w-full grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
        {reglages(p).map(([k, v]) => <React.Fragment key={k}><dt className="text-ardoise">{k}</dt><dd className="m-0 text-craie">{v}</dd></React.Fragment>)}
      </dl>
      <div className="grid w-full grid-cols-3 gap-2 border-t border-trait pt-3">
        {[[st.envoyes || 0, "envoyés"], [st.reponses || 0, "réponses"], [st.resultat || 0, p.audience === "agents" ? "fiches sous 30 j" : "calls pris"]].map(([v, mot]) => (
          <div key={mot}><div className="text-[20px] font-medium text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>{v}</div><div className="text-[12px] text-ardoise">{mot}</div></div>
        ))}
      </div>
      {p.a_completer?.length > 0 && <p className="m-0 text-[12.5px] text-corail">{p.audience === "agents" ? "Le texte a un passage entre crochets à compléter : rien ne se prépare." : `Mail ${p.a_completer.join(", ")} à compléter (passages entre crochets) : il ne part pas.`}</p>}
      {(st.a_envoyer > 0 || p.chauds?.length > 0) && (
        <p className="m-0 text-[12.5px] text-ardoise">{[st.a_envoyer ? `${st.a_envoyer} à envoyer` : null, p.chauds?.length ? `${s(p.chauds.length, "signal chaud", "signaux chauds")} pour Paul` : null].filter(Boolean).join(" · ")}</p>
      )}
    </button>
  );
}

function Editeur({ p, onRetour }) {
  const qc = useQueryClient();
  const [f, setF] = useState(p);
  const [apercus, setApercus] = useState(null);
  const charger = useMutation({ mutationFn: (corps) => req("POST", `/m/programmes/${p.id}/apercus`, corps), onSuccess: (r) => setApercus(r.apercus || []), onError: (e) => toast(e.message) });
  const corps = (x) => (x.audience === "agents" ? { objet: x.objet, texte: x.texte } : { messages: x.messages });
  useEffect(() => { charger.mutate(corps(p)); }, [p.id]);
  const enregistrer = useMutation({
    mutationFn: () => req("PATCH", `/m/programmes/${p.id}`, { nom: f.nom, statut: f.statut, objet: f.objet, texte: f.texte, messages: f.messages, plafond_jour: f.plafond_jour, inactif_jours: Number(f.inactif_jours) || undefined, rythme: f.rythme, rythme_jours: Number(f.rythme_jours) || undefined }),
    onSuccess: () => { toast("Programme enregistré."); qc.invalidateQueries({ queryKey: ["em-programmes"] }); qc.invalidateQueries({ queryKey: ["em-a-envoyer"] }); charger.mutate(corps(f)); },
    onError: (e) => toast(e.message),
  });
  const msg = (i, cle, champ, v) => setF({ ...f, messages: f.messages.map((m, j) => (j !== i ? m : cle ? { ...m, [cle]: { ...m[cle], [champ]: v } } : { ...m, [champ]: v })) });
  const nombre = (label, valeur, onChange) => <label className="block"><span className={etiquetteCrm}>{label}</span><input type="number" min={1} className={champCrm} value={valeur ?? ""} onChange={(e) => onChange(e.target.value)} /></label>;

  return (
    <div className="min-w-0 px-10 pb-10 pt-6 max-md:px-4 max-md:pt-4">
      <button type="button" onClick={onRetour} className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}><ArrowLeft className="h-4 w-4" />Programmes</button>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-2">
            <input className={`${champCrm} h-9 text-[16px] font-medium`} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} aria-label="Nom du programme" />
            <button type="button" className={`${outilCrm} h-9 flex-none whitespace-nowrap`} onClick={() => setF({ ...f, statut: f.statut === "active" ? "pause" : "active" })}>{f.statut === "active" ? "Mettre en pause" : "Remettre en marche"}</button>
          </div>
          <div className="grid grid-cols-3 gap-2.5 max-md:grid-cols-1">
            {f.audience === "agents" && nombre("Par jour et par analyste", f.plafond_jour, (v) => setF({ ...f, plafond_jour: v }))}
            {f.regle === "reactivation" && nombre("Sans contact depuis (jours)", f.inactif_jours, (v) => setF({ ...f, inactif_jours: v }))}
            {f.regle === "recherches" && <>
              {nombre("Agents B : tous les (jours)", f.rythme?.B, (v) => setF({ ...f, rythme: { ...f.rythme, B: Number(v) || 14 } }))}
              {nombre("Agents C : tous les (jours)", f.rythme?.C, (v) => setF({ ...f, rythme: { ...f.rythme, C: Number(v) || 30 } }))}
            </>}
            {f.audience === "webinaire" && nombre("Un mail tous les (jours)", f.rythme_jours, (v) => setF({ ...f, rythme_jours: v }))}
          </div>
          {f.audience === "agents" ? (
            <>
              <label className="block"><span className={etiquetteCrm}>Objet</span><input className={champCrm} value={f.objet} onChange={(e) => setF({ ...f, objet: e.target.value })} /></label>
              <label className="block"><span className={etiquetteCrm}>Texte</span><textarea rows={14} className={zoneCrm} value={f.texte} onChange={(e) => setF({ ...f, texte: e.target.value })} /></label>
              <p className="m-0 text-[12.5px] leading-[1.5] text-ardoise">Se remplit pour chaque agent : <code className="text-craie">{"{{prenom}}"}</code>, <code className="text-craie">{"{{ville}}"}</code>, <code className="text-craie">{"{{a_ville}}"}</code> (à Cannes), <code className="text-craie">{"{{mois_echange}}"}</code>, <code className="text-craie">{"{{n_investisseurs}}"}</code>, <code className="text-craie">{"{{recherches}}"}</code> (trois au plus, sinon nos critères), <code className="text-craie">{"{{analyste}}"}</code>, <code className="text-craie">{"{{telephone}}"}</code>.</p>
            </>
          ) : (f.messages || []).map((m, i) => (
            <div key={i} className="rounded-[12px] border border-trait p-3">
              <p className="m-0 mb-2 text-[12.5px] text-ardoise">Mail {i + 1} · {i === 0 ? "le lendemain du webinaire" : `${i * (Number(f.rythme_jours) || 14)} jours après`}</p>
              {(m.presents ? [["presents", "Aux présents"], ["absents", "Aux absents"]] : [[null, null]]).map(([cle, mot]) => (
                <div key={cle || "u"} className="mb-2 last:mb-0">
                  {mot && <p className="m-0 mb-1 text-[12.5px] text-craie">{mot}</p>}
                  <input className={champCrm} value={(cle ? m[cle] : m).objet} onChange={(e) => msg(i, cle, "objet", e.target.value)} aria-label="Objet" />
                  <textarea rows={6} className={`${zoneCrm} mt-1.5`} value={(cle ? m[cle] : m).texte} onChange={(e) => msg(i, cle, "texte", e.target.value)} aria-label="Texte" />
                </div>
              ))}
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <button type="button" className={outilCrm} onClick={() => charger.mutate(corps(f))} disabled={charger.isPending}>Rafraîchir l'aperçu</button>
            <button type="button" className={boutonCrm} onClick={() => enregistrer.mutate()} disabled={enregistrer.isPending}>Enregistrer</button>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2.5">
          <p className="m-0 text-[13px] text-ardoise">Aperçu sur de vrais contacts dus aujourd'hui</p>
          {charger.isPending && !apercus ? <Chargement /> : !apercus?.length ? <p className="m-0 rounded-[12px] border border-trait bg-crm-tableau p-4 text-[13.5px] text-ardoise">Personne n'est dû aujourd'hui pour ce programme.</p>
            : apercus.map((a, i) => <Mail key={i} a={a.nom} de={a.de?.includes?.("@") ? prenomDe(a.de) : a.de} objet={a.objet} texte={a.texte} />)}
        </div>
      </div>
    </div>
  );
}

export function Programmes() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["em-programmes"], queryFn: () => req("GET", "/m/programmes") });
  const [ouvert, setOuvert] = useState(null);
  const [sig, setSig] = useState(null);
  const creer = useMutation({ mutationFn: (id) => req("POST", "/m/programmes/webinaire", { webinaire_id: id }), onSuccess: () => qc.invalidateQueries({ queryKey: ["em-programmes"] }), onError: (e) => toast(e.message) });
  const signer = useMutation({ mutationFn: (x) => req("PUT", "/m/programmes/signatures", x), onSuccess: () => { toast("Signature enregistrée."); setSig(null); qc.invalidateQueries({ queryKey: ["em-programmes"] }); }, onError: (e) => toast(e.message) });
  const p = ouvert && data?.programmes?.find((x) => x.id === ouvert);
  if (p) return <Editeur key={p.id} p={p} onRetour={() => setOuvert(null)} />;
  const libres = (data?.webinaires || []).filter((w) => !w.programme);
  return (
    <Page titre="Programmes" compte={data?.programmes?.length} role="Un programme : à qui, quoi, à quel rythme, qui envoie, quand ça s'arrête. Chaque jour il prépare ses mails dans « À envoyer ».">
      {isLoading ? <Chargement /> : (
        <>
          <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
            {data.programmes.map((x) => <Carte key={x.id} p={x} onOuvrir={() => setOuvert(x.id)} />)}
          </div>
          {libres.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-ardoise">Un programme pour un webinaire :</span>
              {libres.map((w) => <button key={w.id} type="button" className={outilCrm} disabled={creer.isPending} onClick={() => creer.mutate(w.id)}>{w.nom}{w.date ? ` · ${heure(w.date)}` : ""}</button>)}
            </div>
          )}
          <h2 className="m-0 mb-2 mt-8 text-[16px] font-medium text-encre">Signatures</h2>
          <p className="m-0 mb-3 text-[13px] text-ardoise">Le nom et le téléphone en bas des mails aux agents, pour chaque analyste.</p>
          <Tableau colonnes={["Analyste", "Signature", "Téléphone"]} lignes={data.equipe} cle={(x) => x.email} onLigne={(x) => setSig({ email: x.email, nom: x.analyste, telephone: x.telephone })}
            rendu={(x) => [x.prenom, `${x.analyste}, Klocka`, x.telephone || <span key="t" className="text-ardoise">À renseigner</span>]} />
        </>
      )}
      {sig && (
        <Fenetre titre="Signature" onFermer={() => setSig(null)} pied={<button type="button" className={boutonCrm} onClick={() => signer.mutate(sig)}>Enregistrer</button>}>
          <label className="block"><span className={etiquetteCrm}>Nom</span><input className={champCrm} value={sig.nom} onChange={(e) => setSig({ ...sig, nom: e.target.value })} /></label>
          <label className="mt-3 block"><span className={etiquetteCrm}>Téléphone</span><input className={champCrm} value={sig.telephone} onChange={(e) => setSig({ ...sig, telephone: e.target.value })} /></label>
        </Fenetre>
      )}
    </Page>
  );
}

// --- Réponses : le secours et les signaux chauds ---------------------------------------------------

export function SecoursReponses() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const { data } = useQuery({ queryKey: ["em-programmes"], queryFn: () => req("GET", "/m/programmes") });
  const repondu = useMutation({
    mutationFn: () => req("POST", "/m/programmes/a-repondu", { email }),
    onSuccess: (r) => { toast(r.agent ? "Noté : ses programmes s'arrêtent, et son analyste le rappelle sous 24 h." : "Noté : ses programmes s'arrêtent."); setEmail(""); qc.invalidateQueries({ queryKey: ["em-programmes"] }); },
    onError: (e) => toast(e.message),
  });
  const chauds = (data?.programmes || []).flatMap((p) => (p.chauds || []).map((c) => ({ ...c, programme: p.nom })));
  return (
    <div className="min-w-0 px-10 pb-10 max-md:px-4">
      <h2 className="m-0 mb-1 text-[16px] font-medium text-encre">Une réponse que la plateforme n'a pas vue</h2>
      <p className="m-0 mb-3 text-[13px] text-ardoise">Ses programmes s'arrêtent ; un agent passe dans les relances de son analyste, à rappeler sous 24 h.</p>
      <div className="flex max-w-[520px] gap-2">
        <input className={champCrm} placeholder="Son adresse mail" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Adresse de la personne qui a répondu" />
        <button type="button" className={`${boutonCrm} flex-none whitespace-nowrap`} disabled={!email.includes("@") || repondu.isPending} onClick={() => repondu.mutate()}>A répondu</button>
      </div>
      <h2 className="m-0 mb-1 mt-8 text-[16px] font-medium text-encre">Pour Paul <span className="ml-1 text-[14px] font-normal text-ardoise">{chauds.length || ""}</span></h2>
      <p className="m-0 mb-3 text-[13px] text-ardoise">Les inscrits d'un webinaire qui ont cliqué dans nos mails, sans call pris.</p>
      <Tableau colonnes={["Contact", "Programme", "Clic"]} lignes={chauds} cle={(c) => `${c.programme}-${c.email}`} vide="Aucun signal chaud pour l'instant."
        rendu={(c) => [<span key="n">{c.nom}<span className="block text-[12px] text-ardoise">{c.email}</span></span>, c.programme, heure(c.le)]} />
    </div>
  );
}
