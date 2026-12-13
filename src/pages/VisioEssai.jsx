import React, { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Filtres, TitrePage } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";

// Le mode essai de la visio (30 nov. 2026, Jules : « il faut qu'on travaille vraiment sur la visio de Paul ; mets un mode
// essai qui me permet de faire comme si je faisais un vrai call, avec soit un prospect, soit un client, et qu'on fait la
// présentation »). Cette page joue l'appel : en face, un prospect ou un client simulé (server/visio/essai.js) qui répond
// à voix haute. Le panneau du mode visio de l'extension s'y pose comme sur Meet (Cmd + K) : le micro, la transcription,
// le questionnaire, la fiche et les actions suivent le vrai chemin ; au OK, rien ne part (un client de test, ni Twenty,
// ni mail, ni relance). La page et le panneau se parlent par window.postMessage (extensions/klocka/visio.js).

const TYPES = [["decouverte", "Appel de stratégie · un client signé"], ["presentation", "Présentation · un client"]];
// L'essai joué (12 déc. 2026, Jules : « je ne veux pas tester comme si j'avais vraiment un appel ; je tape sur le mode
// appel, ça met la transcription, ça remplit le questionnaire, et je teste le post-call ») : /VisioEssai?joue=strategie.
// Le panneau de l'extension joue tout l'appel, Paul et le client, sans micro ni voix ; la page lui laisse la place.
const JOUE = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("joue") : null;

function EssaiJoue() {
  return (
    <div className="rounded-[20px] bg-relief px-6 py-5 text-[15px] leading-[1.6] text-craie">
      <p className="m-0">{JOUE === "presentation" ? "Une présentation de projets" : "Un appel de stratégie"} entre Paul et un client inventé se joue dans le panneau à droite, tout seul, sans micro.</p>
      <ol className="m-0 mt-3 list-decimal pl-5 text-[14px] text-ardoise">
        <li>La transcription défile et les questions se cochent au fil de l'appel.</li>
        <li>À la fin, « Terminer » : tu dictes ou tapes ton ressenti, la fiche, le mail et la relance se préparent.</li>
        <li>Tu corriges, coches ou décoches, puis tu valides. Rien ne part : la fiche va sur un client de test.</li>
      </ol>
      <p className="m-0 mt-4 text-[13px] text-brume">Le panneau ne s'ouvre pas ? L'extension Klocka doit être installée ; ⌘ K l'ouvre aussi.</p>
    </div>
  );
}
const CARACTERES = [["ouvert", "Ouvert"], ["mefiant", "Méfiant"], ["presse", "Pressé"], ["bavard", "Bavard"]];
const MOT_CARACTERE = Object.fromEntries(CARACTERES);
const etiquette = "m-0 mb-2 text-[11px] uppercase tracking-[.14em] text-brume";
const champ = "h-10 w-full rounded-champ border border-bord-doux bg-transparent px-3 text-[14px] text-encre outline-none focus:border-menthe max-md:text-[16px]";
const bouton = "inline-flex h-9 items-center rounded-full px-4 text-[13.5px] transition-colors disabled:opacity-50";
const secondaire = `${bouton} border border-bord-doux text-craie hover:bg-relief hover:text-encre`;
const principal = `${bouton} bg-menthe text-sur-menthe hover:bg-menthe-survol`;
// Le temps qu'on lui laisse pour finir sa phrase avant que le client réponde.
const ATTENTE_MS = 1800;

const initiales = (nom) => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const auPanneau = (m) => window.postMessage({ klocka: "visio-essai", ...m }, window.location.origin);

/** Une voix française du navigateur, de femme ou d'homme selon le personnage. */
function voixPour(genre) {
  const toutes = window.speechSynthesis?.getVoices?.() || [];
  const fr = toutes.filter((v) => /^fr/i.test(v.lang));
  const femmes = /am[ée]lie|audrey|aur[ée]lie|marie|virginie|julie|hortense|c[ée]line|l[ée]a|denise|elsa/i;
  const hommes = /thomas|daniel|nicolas|paul|henri|claude|jacques|antoine|remy|rémy|guillaume/i;
  const voulu = genre === "f" ? femmes : genre === "m" ? hommes : null;
  return (voulu && fr.find((v) => voulu.test(v.name))) || fr.find((v) => /fr-FR/i.test(v.lang)) || fr[0] || null;
}

function Choix({ onCommencer }) {
  const [type, setType] = useState("decouverte");
  const [caractere, setCaractere] = useState("ouvert");
  const [q, setQ] = useState("");
  const [trouves, setTrouves] = useState({ clients: [], projets: [] });
  const [client, setClient] = useState(null);
  const [projets, setProjets] = useState([]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(null);
  useEffect(() => {
    if (type !== "presentation") return undefined;
    const t = setTimeout(() => {
      base44.request("GET", `/api/visio/essai/choix?q=${encodeURIComponent(q)}`).then(setTrouves).catch(() => setTrouves({ clients: [], projets: [] }));
    }, 200);
    return () => clearTimeout(t);
  }, [q, type]);
  const basculerProjet = (p) => setProjets((l) => (l.some((x) => x.id === p.id) ? l.filter((x) => x.id !== p.id) : l.length >= 4 ? l : [...l, p]));
  const commencer = async () => {
    setOccupe(true); setErreur(null);
    try {
      const r = await base44.request("POST", "/api/visio/essai", { body: { type, caractere, client_id: type === "presentation" ? client?.id || null : null, projets: type === "presentation" ? projets.map((p) => p.id) : [] } });
      onCommencer(r.essai);
    } catch (e) { setErreur(e?.message || "L'essai n'a pas pu commencer."); } finally { setOccupe(false); }
  };
  const ligne = (actif) => `flex w-full items-center justify-between gap-3 border-t border-trait py-2.5 text-left first:border-t-0 ${actif ? "text-encre" : "text-craie hover:text-encre"}`;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className={etiquette}>L'appel</p>
        <Filtres label="Sorte d'appel" valeur={type} onChange={setType} options={TYPES} />
      </div>
      <div>
        <p className={etiquette}>En face</p>
        <Filtres label="Caractère" valeur={caractere} onChange={setCaractere} options={CARACTERES} />
      </div>
      {type === "presentation" && (
        <div className="flex flex-col gap-4">
          <input className={champ} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un client ou un projet" aria-label="Chercher un client ou un projet" />
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className={etiquette}>Le client</p>
              <button type="button" className={ligne(!client)} onClick={() => setClient(null)} aria-pressed={!client}>
                <span className="text-[15px]">Un client inventé</span>{!client && <span className="text-[12.5px] text-menthe">Choisi</span>}
              </button>
              {client && !trouves.clients.some((c) => c.id === client.id) && (
                <button type="button" className={ligne(true)} onClick={() => setClient(null)} aria-pressed="true"><span className="text-[15px]">{client.nom}</span><span className="text-[12.5px] text-menthe">Choisi</span></button>
              )}
              {trouves.clients.map((c) => (
                <button key={c.id} type="button" className={ligne(client?.id === c.id)} onClick={() => setClient(c)} aria-pressed={client?.id === c.id}>
                  <span className="text-[15px]">{c.nom}</span>{client?.id === c.id && <span className="text-[12.5px] text-menthe">Choisi</span>}
                </button>
              ))}
              {q.trim().length < 2 && <p className="m-0 mt-2 text-[12.5px] text-brume">Tape un nom pour jouer un vrai client, avec sa recherche. Sa fiche n'est pas touchée.</p>}
            </div>
            <div>
              <p className={etiquette}>Les projets présentés{projets.length ? ` · ${projets.length}` : ""}</p>
              {projets.filter((p) => !trouves.projets.some((x) => x.id === p.id)).map((p) => (
                <button key={p.id} type="button" className={ligne(true)} onClick={() => basculerProjet(p)} aria-pressed="true"><span className="text-[15px]">{p.titre}</span><span className="text-[12.5px] text-menthe">Choisi</span></button>
              ))}
              {trouves.projets.map((p) => {
                const pris = projets.some((x) => x.id === p.id);
                return (
                  <button key={p.id} type="button" className={ligne(pris)} onClick={() => basculerProjet(p)} aria-pressed={pris}>
                    <span className="min-w-0"><span className="block truncate text-[15px]">{p.titre}</span>{p.ville && <span className="block text-[12.5px] text-ardoise">{p.ville}</span>}</span>
                    {pris && <span className="text-[12.5px] text-menthe">Choisi</span>}
                  </button>
                );
              })}
              {!trouves.projets.length && !projets.length && <p className="m-0 mt-2 text-[12.5px] text-brume">Aucun projet : le client découvrira ceux que tu lui montres.</p>}
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={principal} onClick={commencer} disabled={occupe}>{occupe ? "Je prépare l'appel…" : "Commencer l'essai"}</button>
        {erreur && <span className="text-[13.5px] text-alerte">{erreur}</span>}
      </div>
    </div>
  );
}

function Appel({ essai, onRecommencer }) {
  const [phase, setPhase] = useState(null); // la phase du panneau, null tant qu'il ne s'est pas annoncé
  const [parle, setParle] = useState(false);
  const [reflechit, setReflechit] = useState(false);
  const [derniere, setDerniere] = useState("");
  const [voix, setVoix] = useState(true);
  const [voirQui, setVoirQui] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [sansPanneau, setSansPanneau] = useState(false);
  const historique = useRef([]);
  const enAttente = useRef("");
  const minuterie = useRef(null);
  const occupe = useRef(false);
  const voixRef = useRef(voix);
  voixRef.current = voix;

  // Le panneau se pose quand la page est chargée : on lui redit l'appel tant qu'il n'a pas répondu.
  useEffect(() => {
    const dire = () => auPanneau({ quoi: "appel", id: essai.id, type: essai.type, client_nom: essai.nom });
    dire();
    const t = setInterval(() => { if (phase == null) dire(); }, 2000);
    const s = setTimeout(() => setSansPanneau(true), 6000);
    return () => { clearInterval(t); clearTimeout(s); };
  }, [essai, phase]);

  const parler = useCallback((texte) => new Promise((fini) => {
    const mots = texte.split(/\s+/).length;
    const estime = Math.round(mots * 380 + 600);
    auPanneau({ quoi: "parle", ms: voixRef.current ? estime : 0 });
    auPanneau({ quoi: "client", texte });
    if (!voixRef.current || !window.speechSynthesis) { fini(); return; }
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = "fr-FR";
    const v = voixPour(essai.genre);
    if (v) u.voice = v;
    u.rate = 1.04;
    setParle(true);
    const finir = () => { setParle(false); auPanneau({ quoi: "parle", ms: 0 }); fini(); };
    u.onend = finir;
    u.onerror = finir;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }), [essai.genre]);

  const repondre = useCallback(async () => {
    clearTimeout(minuterie.current);
    if (occupe.current) return;
    const dit = enAttente.current.trim();
    if (!dit && !historique.current.length) return;
    if (dit) historique.current.push({ qui: "moi", texte: dit });
    enAttente.current = "";
    occupe.current = true; setReflechit(true); setErreur(null);
    try {
      const r = await base44.request("POST", `/api/visio/essai/${essai.id}/replique`, { body: { historique: historique.current } });
      historique.current.push({ qui: "client", texte: r.texte });
      setDerniere(r.texte);
      setReflechit(false);
      await parler(r.texte);
    } catch (e) { setErreur(e?.message || "Le client n'a pas répondu."); } finally {
      occupe.current = false; setReflechit(false);
      // Ce qui a été dit pendant qu'il répondait attend son tour.
      if (enAttente.current.trim()) minuterie.current = setTimeout(repondre, ATTENTE_MS);
    }
  }, [essai.id, parler]);

  useEffect(() => {
    const surMessage = (e) => {
      if (e.source !== window || e.data?.klocka !== "visio-essai-panneau") return;
      const m = e.data;
      if (m.quoi === "phase") { setPhase(m.phase); setSansPanneau(false); }
      if (m.quoi === "replique" && m.texte) {
        enAttente.current = `${enAttente.current} ${m.texte}`.trim();
        clearTimeout(minuterie.current);
        minuterie.current = setTimeout(repondre, ATTENTE_MS);
      }
    };
    window.addEventListener("message", surMessage);
    return () => { window.removeEventListener("message", surMessage); clearTimeout(minuterie.current); window.speechSynthesis?.cancel(); };
  }, [repondre]);

  const statut = phase == null
    ? (sansPanneau ? "Le panneau ne s'est pas posé : recharge l'extension Klocka (version 1.6.25 ou plus), puis cette page." : "J'attends le panneau de l'extension…")
    : phase === "pret" ? "Démarre l'enregistrement dans le panneau, puis lance l'appel comme d'habitude."
      : phase === "enregistre" ? (reflechit ? `${essai.nom.split(" ")[0]} réfléchit…` : parle ? `${essai.nom.split(" ")[0]} parle : laisse-${essai.genre === "f" ? "la" : "le"} finir.` : "À toi. Quand tu te tais, on te répond.")
        : phase === "pause" ? "En pause." : "Appel terminé : la suite se passe dans le panneau. Au OK, rien ne part.";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-[340px] flex-col items-center justify-center gap-4 rounded-bloc border border-trait bg-surface px-6 py-10 text-center">
        <div className={`flex h-24 w-24 items-center justify-center rounded-full bg-relief text-[30px] font-normal text-encre transition-shadow ${parle ? "ring-2 ring-menthe ring-offset-4 ring-offset-fond" : ""}`} aria-hidden="true">{initiales(essai.nom)}</div>
        <div>
          <p className="m-0 text-[20px] text-encre">{essai.nom}</p>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">{essai.type === "presentation" ? "Client" : "Prospect"} · {MOT_CARACTERE[essai.caractere] || "Ouvert"}{essai.client_reel ? " · joué d'après sa fiche" : ""}</p>
        </div>
        <p className="m-0 min-h-[48px] max-w-[560px] text-[15px] text-craie" aria-live="polite">{derniere ? `« ${derniere} »` : ""}</p>
        <p className="m-0 text-[12.5px] text-brume">{statut}</p>
        {erreur && <p className="m-0 text-[13.5px] text-alerte">{erreur}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={secondaire} onClick={repondre} disabled={reflechit || parle || phase !== "enregistre"}>Faire parler {essai.nom.split(" ")[0]}</button>
        <button type="button" className={secondaire} onClick={() => setVoix((v) => !v)} aria-pressed={voix}>{voix ? "Couper sa voix" : "Remettre sa voix"}</button>
        <button type="button" className={secondaire} onClick={() => setVoirQui((v) => !v)} aria-expanded={voirQui}>{voirQui ? "Cacher son profil" : "Voir son profil"}</button>
        <button type="button" className={secondaire} onClick={onRecommencer}>Autre essai</button>
      </div>
      {voirQui && (
        <div className="rounded-bloc border border-trait px-5 py-4 text-[13.5px] text-craie">
          <p className="m-0">{essai.profil}</p>
          {essai.projets?.length > 0 && <p className="m-0 mt-2 text-ardoise">Projets reçus avant l'appel : {essai.projets.join(" · ")}</p>}
        </div>
      )}
      <p className="m-0 text-[12.5px] text-brume">Ouvre le panneau avec Cmd + K (Ctrl + K) ou l'extension, mode Visio. Ta voix passe par ton micro comme dans un vrai appel ; la sienne arrive dans la transcription telle qu'il l'a dite.</p>
    </div>
  );
}

export default function VisioEssai() {
  const [essai, setEssai] = useState(null);
  const [pret, setPret] = useState(false);
  // Les voix du navigateur arrivent après le chargement.
  useEffect(() => {
    const s = window.speechSynthesis;
    if (!s) { setPret(true); return undefined; }
    const fin = () => setPret(true);
    s.getVoices(); s.addEventListener?.("voiceschanged", fin); const t = setTimeout(fin, 800);
    return () => { s.removeEventListener?.("voiceschanged", fin); clearTimeout(t); };
  }, []);
  return (
    <div className="min-h-screen text-encre">
      {/* Pendant l'appel, le panneau du mode visio occupe la droite (420 px) : la page lui laisse la place. */}
      <div className={`mx-auto max-w-[880px] px-5 py-[22px] md:px-8 ${essai || JOUE ? "lg:ml-auto lg:mr-[440px]" : ""}`}>
        <TitrePage titre="Essai de visio" className="mb-2" />
        <p className="m-0 mb-6 text-[13.5px] text-ardoise">
          {JOUE ? "L'appel se joue tout seul. Au OK, rien ne part." : "Un faux appel pour roder le mode visio : un client simulé te répond à voix haute. Au OK, rien ne part."}
          {!JOUE && !essai && <> <a href="/VisioEssai?joue=strategie" className="text-encre underline underline-offset-4">Sans micro : regarder un appel de stratégie joué</a></>}
        </p>
        {JOUE ? <EssaiJoue /> : !pret ? <Chargement /> : essai ? <Appel essai={essai} onRecommencer={() => { window.speechSynthesis?.cancel(); setEssai(null); }} /> : <Choix onCommencer={setEssai} />}
      </div>
    </div>
  );
}
