import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, UserRound } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { versWav } from "@/lib/dictee";
import { ouvrirTranscriptionDirecte } from "@/lib/transcription-directe";
import { niveauEntre, phrasesEtTours, seuilDeuxVoix, texteNormal, voixDe } from "@/lib/qui-parle";
import { useAuth } from "@/lib/AuthContext";
import { createPageUrl } from "@/utils";
import FondHalo from "@/components/projet/FondHalo";
import CarteEnLigne, { ZoneNotes } from "@/components/prospection/CarteEnLigne";
import TranscriptionParVoix from "@/components/prospection/TranscriptionParVoix";
import { CalculatriceEnLigne, presentation } from "@/components/prospection/EcranEnLigne";
import LieuEnLigne from "@/components/prospection/LieuEnLigne";
import EcranApresAppel from "@/components/prospection/EcranApresAppel";
import SequenceActions from "@/components/prospection/SequenceActions";
import ToutPrepare, { lignesDuRecu } from "@/components/prospection/ToutPrepare";
import { ChaineEtapes, ChaineRepliee, useEtapesVives } from "@/components/prospection/ChaineEtapes";
import { EVT_APPEL_MICRO, EVT_APPEL_MICRO_ECOUTE, EVT_APPEL_MICRO_FIN, EVT_APPEL_MICRO_FINI, appelMicroEnAttente } from "@/lib/appel-micro";
import { SCENARIOS_RAPPEL } from "@/components/prospection/scenarios-rappel";

// L'appel enregistré depuis le micro de l'assistant (2 déc. 2026, Jules : « je veux que ça fonctionne exactement comme le
// mode appel, avec la carte et la suite de l'appel ») et depuis le micro de l'extension (« une grande pop-up, comme un
// appel en gros », page /AppelFenetre). Le chemin est celui d'un appel du mode appel :
// - pendant l'appel, la carte en ligne du mode appel (CarteEnLigne) : le nom, la durée au milieu, Raccrocher ; la
//   transcription par voix, les notes et la calculatrice ; on peut dire qui est au bout du fil sans attendre ;
// - au raccrochage, l'écran d'après l'appel (EcranApresAppel) : la lecture de l'assistant, « Voici ce que je propose »,
//   les étapes (Twenty CRM, mail « Suite à notre échange », relance), une précision dite au chat, Valider ;
// - puis le reçu relu et « Tout préparé ».
// Le serveur est celui des rappels (/api/prospection/rappels) : il retrouve l'agent dans l'appel, sinon on le choisit ou
// on le crée ; l'analyse et la validation sont celles du mode appel. Un appel qui n'était pas avec un agent part dans
// l'assistant, comme une note à ranger.

const API = "/api/prospection/rappels";
const MA = "/api/prospection/mode-appel";
const MODIFIABLES = [["interlocuteur", "Interlocuteur"], ["telephone", "Téléphone"], ["email", "Email"]];
const nouvelleCle = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(36).slice(2)}`);
const jourLong = (j) => (j ? new Date(`${String(j).slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "");
const haloVisible = () => typeof document !== "undefined" && document.documentElement.dataset.theme !== "clair" && document.documentElement.dataset.halo !== "0";
const champ = "w-full rounded-champ border border-bord-doux bg-transparent px-3 py-2.5 text-[15px] text-encre outline-none placeholder:text-brume focus:border-bord-vif max-md:text-[16px]";
const lien = "p-0 text-[13px] text-ardoise underline-offset-4 hover:text-encre hover:underline disabled:opacity-50";

/** Une personne du carnet : nom, agence, ville, et le geste qui la choisit. */
function Personne({ c, onChoisir, occupe, libelle = "C'est lui", premier = false }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-trait py-3 first:border-t-0">
      <span className="min-w-0">
        <span className="block break-words text-[15px] text-encre">{[c.nom, c.agence].filter(Boolean).join(" · ")}</span>
        <span className="block text-[13px] text-ardoise">{[c.ville, c.raison].filter(Boolean).join(" · ")}</span>
      </span>
      <button type="button" onClick={() => onChoisir(c)} disabled={occupe}
        className={`inline-flex h-9 flex-none items-center rounded-full px-4 text-[13.5px] transition-colors disabled:opacity-50 ${premier ? "bg-menthe text-sur-menthe hover:bg-menthe-survol" : "border border-bord-doux text-encre hover:border-bord-vif"}`}
        style={premier ? undefined : { background: "transparent" }}>{libelle}</button>
    </div>
  );
}

/** Chercher dans le carnet (nom, agence, quatre derniers chiffres). */
function ChercherCarnet({ rappelId, onChoisir, occupe, placeholder = "Nom, agence ou 4 derniers chiffres", autoFocus = false, max = 6 }) {
  const [q, setQ] = useState("");
  const trouves = useQuery({ queryKey: ["appel-micro-chercher", q], queryFn: () => base44.request("GET", `${API}/chercher?q=${encodeURIComponent(q)}${rappelId ? `&rappel=${rappelId}` : ""}`), enabled: q.trim().length >= 2 });
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-2 rounded-full border border-bord-doux px-3.5 py-2 focus-within:border-bord-vif">
        <Search className="h-4 w-4 flex-none text-ardoise" />
        <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Chercher la personne"
          className="w-full border-0 bg-transparent text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
      </span>
      {(trouves.data?.resultats || []).slice(0, max).map((c) => <Personne key={c.cle} c={c} onChoisir={onChoisir} occupe={occupe} />)}
      {q.trim().length >= 2 && trouves.data && !trouves.data.resultats.length && <span className="px-1 pt-1 text-[13px] text-brume">Personne à ce nom ou ce numéro.</span>}
    </div>
  );
}

/**
 * `fenetre` : la page /AppelFenetre, ouverte par l'extension dans une grande fenêtre à part : l'appel démarre à
 * l'arrivée, prend tout l'écran, et la fenêtre se ferme à la fin.
 */
export default function AppelMicro({ fenetre = false }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { user: moi } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  // appel | qui | analyse | actions | rien | recu
  const [ecran, setEcran] = useState(null);
  const ecranRef = useRef(null);
  ecranRef.current = ecran;
  const [rappel, setRappel] = useState(null);
  const idRef = useRef(null);
  const [secondes, setSecondes] = useState(0);
  const [notes, setNotes] = useState("");
  const [microKo, setMicroKo] = useState(false);
  // Le mode essai (2 déc. 2026, Jules : « mets un mode essai ») : la liste fictive du mode Essai, ni Twenty CRM, ni mail,
  // ni carnet réel ; l'appel est joué phrase par phrase (un scénario), ou dit soi-même au micro.
  const [essai, setEssai] = useState(false);
  const essaiRef = useRef(false);
  essaiRef.current = essai;
  const lecture = useRef(null);
  const [micEnPause, setMicEnPause] = useState(false);
  const [quiOuvert, setQuiOuvert] = useState(false);
  const [nouveau, setNouveau] = useState(null);
  const [transcriptionFinale, setTranscriptionFinale] = useState("");
  // L'après-appel : les mêmes réglages que le mode appel.
  const [appel, setAppel] = useState(null);
  const [issue, setIssue] = useState(null);
  const [coches, setCoches] = useState(() => new Set());
  const [mail, setMail] = useState(null);
  const [relanceLe, setRelanceLe] = useState(null);
  const [relance2Le, setRelance2Le] = useState(null);
  const [ligneMonday, setLigneMonday] = useState(null);
  const [edits, setEdits] = useState({});
  const [cle, setCle] = useState(null);
  const [recu, setRecu] = useState(null);
  const [annonce, setAnnonce] = useState(null);
  const [lancement, setLancement] = useState(0);
  const [voirTranscription, setVoirTranscription] = useState(false);
  const chaine = useEtapesVives();
  const [etapesFinies, setEtapesFinies] = useState([]);

  // --- L'écoute : la transcription en direct du mode appel, des morceaux de huit secondes en secours ----------------
  const flux = useRef(null);
  const ctx = useRef(null);
  const tempsReel = useRef(null);
  const directOk = useRef(false);
  const directServi = useRef(false);
  const [texteDirect, setTexteDirect] = useState("");
  const morceaux = useRef([]);
  const [direct, setDirect] = useState([]);
  const rec = useRef(null);
  const chrono = useRef(null);
  const debut = useRef(0);
  const voix = useRef({ niveau: 0, qui: null, historique: [], seuil: null, arrivees: [], derniere: null });
  const [voixIA, setVoixIA] = useState({});
  const [voixCorrigees, setVoixCorrigees] = useState({});
  const montrer = () => setDirect(morceaux.current.map((x) => ({ i: x.i, texte: x.texte, etat: x.etat, qui: x.qui || null })));

  const transcrireMorceau = async (x) => {
    try {
      const f = new FormData();
      f.append("i", String(x.i));
      f.append("audio", x.wav, `m${x.i}.wav`);
      const r = await base44.request("POST", `${MA}/morceau`, { body: f, isForm: true });
      x.texte = r.texte || ""; x.etat = "ok"; x.wav = null;
    } catch { x.etat = "echec"; }
    montrer();
  };

  // Chaque écoute a son numéro : un micro accordé après un raccrochage (ou un abandon) très rapide est rendu aussitôt.
  const seance = useRef(0);
  const ecouter = async () => {
    const n = seance.current;
    let f;
    try { f = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { if (n === seance.current) setMicroKo(true); return; }
    if (n !== seance.current) { f.getTracks().forEach((t) => t.stop()); return; }
    flux.current = f;
    window.dispatchEvent(new CustomEvent(EVT_APPEL_MICRO_ECOUTE));
    const Ctx = window.AudioContext || window.webkitAudioContext;
    try { ctx.current = Ctx ? new Ctx() : null; } catch { ctx.current = null; }
    // Une fenêtre ouverte par l'extension n'a pas encore été touchée : le navigateur peut tenir le son en pause jusqu'au
    // premier clic. La carte le dit, un clic le relance.
    ctx.current?.resume?.().catch?.(() => {});
    setTimeout(() => { if (ctx.current?.state === "suspended") setMicEnPause(true); }, 900);
    directOk.current = false; directServi.current = false; setTexteDirect(""); voix.current.arrivees = [];
    tempsReel.current = ouvrirTranscriptionDirecte(f, {
      ctx: ctx.current, garderCtx: true,
      onTexte: (t) => { const v = voix.current; v.arrivees.push({ fin: texteNormal(t).length, t: Date.now() }); v.derniere = Date.now(); setTexteDirect(t); },
      onEtat: (etat) => { if (etat === "pret") { directOk.current = true; directServi.current = true; } else directOk.current = false; },
    });
    // Le niveau du son, pour les rubans et pour deviner qui parle (comme au mode appel).
    if (ctx.current) {
      try {
        const an = ctx.current.createAnalyser(); an.fftSize = 1024;
        ctx.current.createMediaStreamSource(f).connect(an);
        const buf = new Float32Array(an.fftSize);
        let bruit = 0.01;
        const minuterie = setInterval(() => {
          an.getFloatTimeDomainData(buf);
          let somme = 0; for (const x of buf) somme += x * x;
          const n = Math.sqrt(somme / buf.length);
          bruit = n < bruit ? n : bruit + (n - bruit) * 0.001;
          const v = voix.current;
          const t = Date.now();
          v.niveau = n;
          if (n > Math.max(0.008, bruit * 3)) { v.historique.push({ t, n }); v.dernierSon = t; if (v.historique.length > 12000) v.historique.splice(0, 2000); }
          if (t - (v.calcule || 0) > 2000) { v.calcule = t; v.seuil = seuilDeuxVoix(v.historique.slice(-6000).map((x) => x.n)); }
          v.qui = t - (v.dernierSon || 0) < 400 ? voixDe(niveauEntre(v.historique, t - 500, t), v.seuil) : null;
        }, 50);
        rec.current = { ...(rec.current || {}), niveaux: minuterie };
      } catch { /* sans niveau : les rubans restent calmes */ }
    }
    // Les morceaux de secours : transcrits seulement quand le direct ne répond pas.
    const r0 = { actif: true, m: null, minuterie: null, niveaux: rec.current?.niveaux || null };
    rec.current = r0;
    const tour = () => {
      if (!r0.actif) return;
      const bouts = [];
      let m;
      try { m = new MediaRecorder(f); } catch { return; }
      r0.m = m;
      m.ondataavailable = (e) => { if (e.data?.size) bouts.push(e.data); };
      m.onstop = async () => {
        if (r0.actif) tour();
        // Le direct ne compte que si le son passe : un AudioContext tenu en pause par le navigateur (onglet jamais touché)
        // ne lui envoie rien, et le morceau enregistré est alors le seul son de l'appel.
        if (!bouts.length || (directOk.current && ctx.current?.state === "running")) return;
        const x = { i: morceaux.current.length, texte: null, wav: null, etat: "envoi" };
        morceaux.current.push(x); montrer();
        try { x.wav = await versWav(new Blob(bouts, { type: m.mimeType || "audio/webm" }), 16000); } catch { x.etat = "echec"; montrer(); return; }
        transcrireMorceau(x);
      };
      m.start();
      r0.minuterie = setTimeout(() => { if (m.state === "recording") m.stop(); }, 8000);
    };
    tour();
  };
  const reprendreSon = () => { ctx.current?.resume?.().then?.(() => setMicEnPause(false)).catch?.(() => {}); };
  // Coupe le micro ; rend la transcription finale (le direct s'il a servi, sinon les morceaux).
  const couper = async ({ garder = true } = {}) => {
    seance.current += 1;
    clearInterval(chrono.current);
    clearInterval(lecture.current);
    const r0 = rec.current;
    rec.current = null;
    if (r0) { r0.actif = false; clearTimeout(r0.minuterie); clearInterval(r0.niveaux); if (r0.m?.state === "recording") r0.m.stop(); }
    let fin = "";
    if (tempsReel.current) {
      const t = tempsReel.current;
      tempsReel.current = null;
      if (garder) { try { fin = (await t.arreter()) || ""; } catch { fin = t.texte?.() || ""; } }
      else t.fermer?.();
    }
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
    try { await ctx.current?.close?.(); } catch { /* déjà fermé */ }
    ctx.current = null;
    if (!garder) return "";
    const t0 = Date.now();
    while (morceaux.current.some((x) => x.etat === "envoi") && Date.now() - t0 < 20000) await new Promise((ok) => setTimeout(ok, 250));
    await Promise.all(morceaux.current.filter((x) => x.etat === "echec" && x.wav).map(transcrireMorceau));
    const desMorceaux = morceaux.current.filter((x) => x.texte).map((x) => x.texte).join("\n");
    return (directServi.current && fin.trim() ? [desMorceaux, fin.trim()].filter(Boolean).join("\n") : desMorceaux || fin).trim();
  };

  // La transcription par voix, comme au mode appel : les phrases du direct, ou les morceaux.
  const lignesVoix = useMemo(() => {
    if (directOk.current || (texteDirect && !direct.length)) {
      const { phrases, enCours } = phrasesEtTours(texteDirect, voix.current.arrivees);
      return {
        lignes: phrases.map((p) => ({ cle: p.cle, texte: p.texte, qui: voixCorrigees[p.cle] ?? voixIA[p.cle] ?? null, main: !!voixCorrigees[p.cle] })),
        enCours: enCours.texte ? { texte: enCours.texte, qui: null } : null,
      };
    }
    return { lignes: direct.filter((x) => x.texte).map((x) => ({ cle: `m${x.i}`, texte: x.texte, qui: voixCorrigees[`m${x.i}`] ?? x.qui ?? voixIA[`m${x.i}`] ?? null, main: !!voixCorrigees[`m${x.i}`] })), enCours: null };
  }, [texteDirect, direct, voixIA, voixCorrigees]);
  const lignesRef = useRef(lignesVoix);
  lignesRef.current = lignesVoix;
  const textes = [...lignesVoix.lignes.map((l) => l.texte), lignesVoix.enCours?.texte || ""];
  const dit = useMemo(() => presentation(textes.join(" ")), [textes.join(" ")]);
  const agent = rappel?.agent || null;
  const nomAutre = (agent?.nom || dit?.nom || "Interlocuteur").split(/\s+/)[0];
  // Toutes les trois secondes, les phrases sans nom partent à l'étiquetage (qui parle), comme au mode appel.
  const etiquetage = useRef(false);
  const dejaRelu = useRef("");
  useEffect(() => {
    if (ecran !== "appel" || microKo) return undefined;
    const id = setInterval(() => {
      const toutes = lignesRef.current.lignes;
      const sansNom = toutes.filter((l) => !l.qui).length;
      const der = voix.current.arrivees[voix.current.arrivees.length - 1];
      const pause = !directOk.current || !der || Date.now() - der.t > 1100;
      const signature = toutes.map((l) => `${l.cle}:${l.texte.length}`).join("|");
      if (etiquetage.current || !sansNom || signature === dejaRelu.current || (!pause && sansNom < 3)) return;
      dejaRelu.current = signature;
      etiquetage.current = true;
      base44.request("POST", `${MA}/etiqueter`, { body: { lignes: toutes.map((l) => (l.main ? l : { ...l, qui: null })), analyste: String(moi?.full_name || moi?.email || "").split(/[ .@]/)[0] || null, interlocuteur: nomAutre } })
        .then((r) => { if (r?.etiquettes) setVoixIA((v) => ({ ...v, ...r.etiquettes })); })
        .catch(() => {})
        .finally(() => { etiquetage.current = false; });
    }, 3000);
    return () => clearInterval(id);
  }, [ecran, microKo, nomAutre]);

  // --- Ouvrir, fermer --------------------------------------------------------------------------------------------
  const reinitialiser = () => {
    morceaux.current = []; setDirect([]); setTexteDirect(""); setVoixIA({}); setVoixCorrigees({});
    voix.current = { niveau: 0, qui: null, historique: [], seuil: null, arrivees: [], derniere: null };
    setNotes(""); setSecondes(0); setMicroKo(false); setMicEnPause(false); setQuiOuvert(false); setNouveau(null); setTranscriptionFinale("");
    setAppel(null); setIssue(null); setCoches(new Set()); setMail(null); setRelanceLe(null); setRelance2Le(null); setLigneMonday(null); setEdits({});
    setCle(null); setRecu(null); setAnnonce(null); setVoirTranscription(false); setEtapesFinies([]); chaine.reinitialiser();
    setRappel(null); idRef.current = null;
  };
  // L'agent choisi d'avance (9 déc. 2026, mode Prospection de l'extension : « Appeler » sur un agent vu sur un site) : la
  // fenêtre s'ouvre sur lui, l'appel suit le même chemin qu'un appel du mode appel.
  const prevu = fenetre ? new URLSearchParams(location.search) : null;
  // Ou l'agent seul (11 déc. 2026, « Appeler » sur un mail : l'agent du carnet trouvé par son mail ou son numéro).
  const agencePrevue = useRef(prevu?.get("agence") || prevu?.get("agent") ? { agence_id: prevu.get("agence") || null, agent_id: prevu.get("agent") || null } : null);
  // Le sens de l'appel : « sortant » depuis le micro, « entrant » depuis le portable (20 déc. 2026 : souvent quelqu'un qui
  // appelle ; les agents appelés sans réponse ces trois derniers jours passent alors en tête des candidats).
  const sensRef = useRef("sortant");
  const corpsRappel = () => (essaiRef.current ? { sens: "sortant", essai: true } : { sens: sensRef.current });
  const lancerAppel = ({ scenario = null } = {}) => {
    setEcran("appel");
    debut.current = Date.now();
    clearInterval(chrono.current);
    chrono.current = setInterval(() => setSecondes(Math.round((Date.now() - debut.current) / 1000)), 1000);
    if (scenario) jouer(scenario); else ecouter();
    if (!idRef.current) {
      base44.request("POST", API, { body: corpsRappel() })
        .then((r) => {
          if (!idRef.current) { idRef.current = r.rappel.id; setRappel(r.rappel); }
          const ag = agencePrevue.current;
          agencePrevue.current = null;
          if (ag) identifier.mutate(ag);
        })
        .catch(() => { /* créé au raccrochage */ });
    }
  };
  const demarrer = ({ sens = null } = {}) => {
    if (ouvert && ecranRef.current) { toast("Un appel est déjà ouvert."); return; }
    sensRef.current = sens || "sortant";
    reinitialiser();
    setEssai(false); essaiRef.current = false;
    setOuvert(true);
    lancerAppel();
  };
  // Un essai : l'appel en cours s'efface sans rien noter, puis le choix de l'essai.
  const passerEnEssai = async () => {
    const ancien = idRef.current;
    await couper({ garder: false });
    if (ancien) base44.request("POST", `${API}/${ancien}/abandonner`).catch(() => {});
    reinitialiser();
    setEssai(true); essaiRef.current = true;
    setOuvert(true); setEcran("essai");
  };
  // Un scénario d'essai : une phrase toutes les deux secondes, l'agent puis vous, comme une vraie transcription.
  const jouer = (sc) => {
    morceaux.current = []; montrer();
    voix.current.simule = true;
    let n = 0;
    clearInterval(lecture.current);
    lecture.current = setInterval(() => {
      if (n >= sc.phrases.length) { clearInterval(lecture.current); return; }
      const qui = n % 2 === 0 ? "autre" : "vous";
      morceaux.current.push({ i: n, texte: sc.phrases[n], etat: "ok", qui });
      voix.current.niveau = 0.12; voix.current.qui = qui;
      n += 1; montrer();
    }, 2000);
  };
  const choisirEssai = async (scenario) => {
    try {
      const r = await base44.request("POST", API, { body: { sens: "sortant", essai: true } });
      idRef.current = r.rappel.id; setRappel(r.rappel);
    } catch (e) { toast.error(e?.message || "L'essai n'a pas pu démarrer"); return; }
    lancerAppel({ scenario });
  };
  const fermer = () => {
    couper({ garder: false });
    setOuvert(false); setEcran(null); setRappel(null); idRef.current = null;
    queryClient.invalidateQueries({ queryKey: ["rappels-en-cours"] });
    if (fenetre) { try { window.close(); } catch { /* la fenêtre reste, avec son message */ } }
  };
  useEffect(() => {
    const f = (e) => demarrer(e?.detail || {});
    window.addEventListener(EVT_APPEL_MICRO, f);
    // « Terminer » sur le portable (20 déc. 2026) : comme Raccrocher ; sans appel en cours, on le dit tout de suite.
    const fin = () => {
      if (ecranRef.current === "appel") { if (!raccrocher.isPending) raccrocher.mutate(); }
      else window.dispatchEvent(new CustomEvent(EVT_APPEL_MICRO_FINI));
    };
    window.addEventListener(EVT_APPEL_MICRO_FIN, fin);
    return () => { window.removeEventListener(EVT_APPEL_MICRO, f); window.removeEventListener(EVT_APPEL_MICRO_FIN, fin); };
  });
  // L'enregistrement s'arrête (raccroché, annulé, fermé) : le portable qui le pilotait est prévenu.
  const ecranAvant = useRef(null);
  useEffect(() => {
    if (ecranAvant.current === "appel" && ecran !== "appel") window.dispatchEvent(new CustomEvent(EVT_APPEL_MICRO_FINI));
    ecranAvant.current = ecran;
  }, [ecran]);
  useEffect(() => {
    if (microKo) window.dispatchEvent(new CustomEvent(EVT_APPEL_MICRO_FINI, { detail: { echec: "Le micro de l'ordinateur n'a pas démarré : autorise-le dans le navigateur." } }));
  }, [microKo]);
  useEffect(() => {
    window.__klockaAppelMicroPret = true;
    const attente = appelMicroEnAttente();
    if (fenetre || attente) demarrer(attente || {});
    return () => { window.__klockaAppelMicroPret = false; couper({ garder: false }); };
  }, []);
  // L'ancienne adresse du micro (?appel=<heure du clic>) : un lien gardé, ou une page déjà ouverte.
  const lances = useRef(new Set());
  useEffect(() => {
    if (fenetre) return;
    const params = new URLSearchParams(location.search);
    const v = params.get("appel");
    if (!v || lances.current.has(v)) return;
    lances.current.add(v);
    params.delete("appel");
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : "", hash: location.hash }, { replace: true });
    if (Date.now() - Number(v) < 15_000) demarrer();
  }, [location.search]);
  // Une page qu'on quitte en plein appel : le navigateur demande confirmation.
  useEffect(() => {
    if (ecran !== "appel") return undefined;
    const avant = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avant);
    return () => window.removeEventListener("beforeunload", avant);
  }, [ecran]);

  const rappelPret = async () => {
    if (idRef.current) return idRef.current;
    const r = await base44.request("POST", API, { body: corpsRappel() });
    idRef.current = r.rappel.id; setRappel(r.rappel);
    return r.rappel.id;
  };

  // --- Qui est au bout du fil --------------------------------------------------------------------------------------
  const identifier = useMutation({
    mutationFn: async (corps) => base44.request("POST", `${API}/${await rappelPret()}/identifier`, { body: corps }),
    onSuccess: (r) => {
      setRappel(r.rappel); setNouveau(null); setQuiOuvert(false);
      // Choisi pendant l'appel : l'analyse attendra le raccrochage ; après, elle part tout de suite.
      if (ecranRef.current === "qui") analyser.mutate({});
    },
    onError: (e) => toast.error(e?.message || "Identification impossible"),
  });

  // --- Raccrocher : la transcription se termine, l'assistant lit l'appel ---------------------------------------------
  const analyserEnFlux = async (corps) => {
    chaine.reinitialiser();
    const r = await base44.flux(`${API}/${idRef.current}/analyser?flux=1`, { body: corps, surEtape: chaine.pousser });
    await chaine.vider();
    setEtapesFinies(chaine.lire());
    return r;
  };
  const ouvrirActions = (ap) => {
    const props = ap.propositions || [];
    setAppel(ap); setIssue(ap.issue_tapee || ap.issue); setCle(nouvelleCle());
    setCoches(new Set(props.filter((p) => p.coche !== false).map((p) => p.id)));
    const pm = props.find((p) => p.type === "mail");
    setMail(pm ? { a: pm.a || "", objet: pm.objet, corps: pm.corps, modele: pm.modele } : null);
    setRelanceLe(null); setRelance2Le(null); setLigneMonday(null); setEdits({});
    setEcran("actions");
  };
  const analyser = useMutation({
    mutationFn: (opts = {}) => analyserEnFlux(opts),
    onMutate: () => setEcran("analyse"),
    onSuccess: (r) => { setRappel(r.rappel); if (r.rien_de_nouveau) setEcran("rien"); else ouvrirActions(r.appel); },
    onError: (e) => { toast.error(e?.message || "La lecture de l'appel a échoué"); setEcran("qui"); },
  });
  const raccrocher = useMutation({
    mutationFn: async () => {
      setEcran("analyse");
      chaine.reinitialiser();
      chaine.pousser("Je finis la transcription");
      const texte = await couper();
      setTranscriptionFinale(texte);
      const id = await rappelPret();
      const f = new FormData();
      f.append("morceaux", JSON.stringify(texte ? [texte] : []));
      f.append("notes", notes);
      f.append("duree_s", String(Math.round((Date.now() - debut.current) / 1000)));
      return base44.request("POST", `${API}/${id}/fin`, { body: f, isForm: true });
    },
    onSuccess: (r) => {
      setRappel(r.rappel);
      if (r.rappel.etat === "identifie") { analyser.mutate({}); return; }
      if (r.rappel.nouveau_propose) setNouveau({ agence_id: null, agence: "", ville: "", telephone: "", email: "", ...r.rappel.nouveau_propose });
      setEcran("qui");
    },
    onError: (e) => { toast.error(e?.message || "L'appel n'a pas pu se fermer"); setEcran("qui"); },
  });
  const abandonner = useMutation({
    mutationFn: async () => { await couper({ garder: false }); return idRef.current ? base44.request("POST", `${API}/${idRef.current}/abandonner`) : { ok: true }; },
    onSuccess: () => { toast.success("Appel abandonné : rien n'a été noté"); fermer(); },
    onError: () => fermer(),
  });
  const annulerAppel = () => { if (window.confirm("Annuler l'appel ? Rien ne sera noté.")) abandonner.mutate(); };
  const reidentifier = useMutation({
    mutationFn: () => base44.request("POST", `${API}/${idRef.current}/reidentifier`),
    onSuccess: (r) => { setRappel(r.rappel); setAppel(null); setEcran("qui"); },
    onError: (e) => toast.error(e?.message || "Impossible"),
  });
  const reanalyser = useMutation({
    mutationFn: async (avec) => {
      await base44.request("POST", `${API}/${idRef.current}/notes`, { body: { notes: avec } });
      return analyserEnFlux({ remplace: appel?.id || null });
    },
    onMutate: () => setEcran("analyse"),
    onSuccess: (r) => { setRappel(r.rappel); if (r.rien_de_nouveau) setEcran("rien"); else ouvrirActions(r.appel); },
    onError: (e) => toast.error(e?.message || "La lecture de l'appel a échoué"),
  });
  // Pas avec un agent (un client, un notaire) : la transcription et les notes partent dans l'assistant, à ranger en note.
  const versAssistant = () => {
    const corps = [`Compte rendu d'appel${secondes ? ` (${Math.max(1, Math.round(secondes / 60))} min)` : ""} :`, transcriptionFinale, notes.trim() ? `Notes : ${notes.trim()}` : ""].filter(Boolean).join("\n\n");
    if (idRef.current) base44.request("POST", `${API}/${idRef.current}/abandonner`).catch(() => {});
    setOuvert(false); setEcran(null);
    navigate(createPageUrl("Dashboard"));
    // Le chat de l'assistant se charge : le texte lui est posé deux fois, au cas où il n'écoutait pas encore.
    for (const t of [500, 1500]) setTimeout(() => window.dispatchEvent(new CustomEvent("klocka:composer", { detail: { texte: corps.slice(0, 20000) } })), t);
  };

  // --- Valider, le reçu ----------------------------------------------------------------------------------------------
  const valider = useMutation({
    mutationFn: () => {
      const compris = appel.compris?.champs || {};
      const corrections = MODIFIABLES.filter(([k]) => edits[k] != null && String(edits[k]).trim() !== String(compris[k]?.valeur ?? "")).map(([k, libelle]) => ({ cle: k, libelle, valeur: String(edits[k]).trim() }));
      return base44.request("POST", `${MA}/appels/${appel.id}/valider`, { body: {
        choix: [...coches], mail: coches.has("mail") ? mail : null, relance_le: relanceLe, relance2_le: relance2Le, monday_ligne: ligneMonday,
        monday_cases: edits?.monday && Object.keys(edits.monday).length ? edits.monday : null, sans_twenty: !!edits?.sans_twenty, note: String(edits?.note || "").trim(),
        cle, session_id: null, issue, corrections,
      } });
    },
    onSuccess: (r) => {
      setRecu(r.recu); setEcran("recu");
      base44.request("POST", `${API}/${idRef.current}/terminer`).catch(() => {});
      ["relances", "relances-prises", "rappels-en-cours", "fiche-dossier-mes-actions"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast.error(e?.message || "Validation impossible"),
  });
  const recuFrais = useQuery({ queryKey: ["mode-appel-recu", appel?.id], queryFn: () => base44.request("GET", `${MA}/appels/${appel.id}/recu`), enabled: ecran === "recu" && !!appel?.id, refetchInterval: 2500 });
  const r = recuFrais.data?.recu || recu;
  const mailEnRoute = r?.mail?.etat === "attente" && /part dans/.test(r.mail.texte || "");
  // Dix secondes pour annuler, comme au mode appel ; puis « Tout préparé », une fois le mail parti.
  const [annulerDans, setAnnulerDans] = useState(0);
  useEffect(() => {
    if (ecran !== "recu" || !recu?.annulable_jusqu) { setAnnulerDans(0); return undefined; }
    const fin = Date.parse(recu.annulable_jusqu);
    const tic = () => setAnnulerDans(Math.max(0, Math.ceil((fin - Date.now()) / 1000)));
    tic();
    const t = setInterval(tic, 250);
    return () => clearInterval(t);
  }, [ecran, recu?.annulable_jusqu]);
  const annuler = useMutation({
    mutationFn: () => base44.request("POST", `${MA}/appels/${appel.id}/annuler`),
    onSuccess: () => { setRecu(null); setCle(nouvelleCle()); setEcran("actions"); toast.success("Annulé : rien n'est resté"); },
    onError: (e) => toast.error(e?.message || "Trop tard pour annuler"),
  });
  const pret = ecran === "recu" && r && annulerDans === 0 && !mailEnRoute;
  const rien = useMutation({
    mutationFn: () => base44.request("POST", `${API}/${idRef.current}/rien-de-nouveau`),
    onSuccess: (x) => { toast.success(x.texte || "Rien de nouveau"); fermer(); },
    onError: (e) => toast.error(e?.message || "Impossible"),
  });

  if (!ouvert) return fenetre ? (
    <div className="grid min-h-screen place-items-center bg-fond p-6 text-center">
      <div className="flex flex-col items-center gap-4">
        <p className="m-0 text-[24px] text-encre">L'appel est terminé.</p>
        <p className="m-0 text-[15px] text-ardoise">Vous pouvez fermer cette fenêtre.</p>
        <span className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={demarrer} className="inline-flex h-10 items-center rounded-full bg-menthe px-5 text-[14px] text-sur-menthe hover:bg-menthe-survol">Enregistrer un autre appel</button>
          <button type="button" onClick={passerEnEssai} className="inline-flex h-10 items-center rounded-full border border-bord-doux px-5 text-[14px] text-encre hover:border-bord-vif" style={{ background: "transparent" }}>Essai, sans appel</button>
        </span>
      </div>
    </div>
  ) : null;

  const dateProchain = relanceLe || (appel?.propositions || []).find((x) => x.type === "relance")?.prochaine?.le || null;
  const nomProchain = (edits?.interlocuteur || "").trim() || appel?.compris?.champs?.interlocuteur?.valeur || agent?.nom || "l'agent";
  const titreAgent = agent ? [agent.nom, agent.agence].filter(Boolean).join(" · ") : null;
  const motsTranscrits = textes.join(" ").split(/\s+/).filter(Boolean).length;
  const candidats = rappel?.candidats || [];
  const choisir = (c) => identifier.mutate({ agent_id: c.agent_id, agence_id: c.agence_id, monday_ligne_id: c.monday_ligne_id || null });
  const transcriptionLue = (
    <div className="flex flex-col gap-4">
      <ChaineRepliee etapes={etapesFinies} />
      {transcriptionFinale || rappel?.transcription
        ? <p className="m-0 whitespace-pre-line text-[15px] leading-[1.6] text-craie">{transcriptionFinale || rappel.transcription}</p>
        : <p className="m-0 text-[14px] text-brume">Rien n'a été transcrit.</p>}
      {notes.trim() && <p className="m-0 whitespace-pre-line text-[14px] leading-[1.55] text-ardoise">Notes : {notes.trim()}</p>}
    </div>
  );

  const contenu = (
    <div className={`relative z-[1] mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 pb-[calc(24px+env(safe-area-inset-bottom))] md:px-6 ${fenetre ? "pt-6" : "pt-[calc(16px+env(safe-area-inset-top))]"}`}>
      {/* Pendant l'appel : la carte du mode appel. */}
      {ecran === "appel" && (
        <div className="flex flex-col gap-3 duration-500 animate-in fade-in-0">
          <CarteEnLigne titre={agent?.nom || dit?.nom || "Appel"}
            personne={agent ? agent.agence || null : dit?.agence ? `${dit.agence} · à confirmer` : null}
            sur={essai ? "Essai · rien ne part, ni Twenty CRM, ni mail" : null}
            alertes={microKo ? ["Le micro n'a pas démarré : autorisez-le dans le navigateur, ou écrivez l'essentiel dans les notes."] : []}
            duree={secondes} onRaccrocher={() => raccrocher.mutate()} onAnnuler={annulerAppel} occupe={raccrocher.isPending || abandonner.isPending}
            raccrocher={microKo ? "Terminer" : "Raccrocher"}
            milieu={(
              <>
                {micEnPause && (
                  <button type="button" onClick={reprendreSon} className="self-start rounded-full border border-ambre/50 px-4 py-2 text-[13.5px] text-ambre" style={{ background: "transparent" }}>
                    Le navigateur attend un clic pour écouter : touchez ici
                  </button>
                )}
                <TranscriptionParVoix lignes={lignesVoix.lignes} enCours={lignesVoix.enCours} nomAutre={nomAutre} notes={!microKo}
                  onCorriger={(cles, qui) => setVoixCorrigees((c) => ({ ...c, ...Object.fromEntries(cles.map((k) => [k, qui])) }))}
                  rates={direct.filter((x) => x.etat === "echec").length} voix={voix} />
              </>
            )}
            droite={(
              <>
                <ZoneNotes valeur={notes} onChange={setNotes} nu rows={11} />
                <CalculatriceEnLigne textes={[...textes, notes]} avant={<LieuEnLigne textes={[...textes, notes]} />} />
              </>
            )}
            pied={(
              <>
                <span className="text-[13.5px] text-ardoise">{[essai ? "Essai" : microKo ? "Sans enregistrement" : "Appel enregistré", !microKo ? `${motsTranscrits} mot${motsTranscrits > 1 ? "s" : ""} transcrit${motsTranscrits > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}</span>
                {/* Qui est au bout du fil, dit sans attendre (25 nov. 2026, Jules : « ensuite on lie un agent ») ; sinon
                    l'assistant le retrouve dans l'appel au raccrochage. */}
                <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  {/* L'essai (2 déc. 2026, Jules) : l'appel en cours s'efface, rien n'est noté. */}
                  {!essai && <button type="button" onClick={passerEnEssai} className={lien} style={{ background: "transparent" }}>Essai, sans appel</button>}
                  {agent ? (
                    <button type="button" onClick={() => reidentifier.mutate()} disabled={reidentifier.isPending} className={lien} style={{ background: "transparent" }}>Pas la bonne personne</button>
                  ) : (
                    <button type="button" onClick={() => setQuiOuvert((o) => !o)} aria-expanded={quiOuvert}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-bord-doux px-3.5 text-[13.5px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
                      <UserRound className="h-3.5 w-3.5" strokeWidth={1.8} />Qui est-ce ?
                    </button>
                  )}
                </span>
              </>
            )} />
          {quiOuvert && !agent && (
            <div className="k-verre flex flex-col gap-2 px-4 py-3.5 duration-300 animate-in fade-in-0 slide-in-from-top-1">
              <span className="text-[12.5px] text-ardoise">Qui est au bout du fil ? Sinon, l'assistant le retrouve dans l'appel au raccrochage.</span>
              <ChercherCarnet rappelId={rappel?.id} onChoisir={choisir} occupe={identifier.isPending} autoFocus max={4} placeholder="Dès qu'il dit son nom ou son agence" />
            </div>
          )}
        </div>
      )}

      {/* Le choix de l'essai : un appel joué phrase par phrase, ou dit soi-même au micro. Tout reste dans la liste fictive. */}
      {ecran === "essai" && (
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 duration-500 animate-in fade-in-0 slide-in-from-bottom-2">
          <h2 className="m-0 text-center text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">Essai, sans appel</h2>
          <p className="m-0 text-center text-[15px] leading-[1.55] text-ardoise">L'assistant lit l'appel pour de vrai. Tout reste dans la liste fictive du mode Essai : ni Twenty CRM, ni mail, ni carnet réel.</p>
          <div className="k-verre flex flex-col px-4 py-1">
            {SCENARIOS_RAPPEL.map((sc) => (
              <button key={sc.cle} type="button" onClick={() => choisirEssai(sc)}
                className="flex flex-col gap-0.5 border-t border-trait py-3 text-left first:border-t-0 hover:opacity-80" style={{ background: "transparent" }}>
                <span className="text-[15px] text-encre">{sc.titre}</span>
                <span className="text-[13px] leading-[1.45] text-ardoise">{sc.aide}</span>
              </button>
            ))}
            <button type="button" onClick={() => choisirEssai(null)}
              className="flex flex-col gap-0.5 border-t border-trait py-3 text-left hover:opacity-80" style={{ background: "transparent" }}>
              <span className="text-[15px] text-encre">Je parle moi-même</span>
              <span className="text-[13px] leading-[1.45] text-ardoise">Le micro écoute comme pour un vrai appel ; citez une agence de la liste fictive (Agence Essai Commerces, Riviera Test Immobilier…) ou créez le contact à la fin.</span>
            </button>
          </div>
          <span className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <button type="button" onClick={fermer} className={lien} style={{ background: "transparent" }}>Fermer</button>
          </span>
        </div>
      )}

      {/* Personne de sûr dans l'appel : on choisit, on crée, ou ce n'était pas un agent. */}
      {ecran === "qui" && (
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 duration-500 animate-in fade-in-0 slide-in-from-bottom-2">
          <h2 className="m-0 text-center text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">Qui était au bout du fil ?</h2>
          {candidats.length > 0 && (
            <div className="k-verre flex flex-col px-4 py-2">
              {candidats.map((c, i) => <Personne key={c.cle} c={c} premier={i === 0} onChoisir={choisir} occupe={identifier.isPending} />)}
            </div>
          )}
          <div className="k-verre flex flex-col gap-2 px-4 py-3.5">
            <span className="text-[12.5px] text-ardoise">Chercher dans le carnet</span>
            <ChercherCarnet rappelId={rappel?.id} onChoisir={choisir} occupe={identifier.isPending} autoFocus={!candidats.length} />
          </div>
          <div className="k-verre flex flex-col gap-2 px-4 py-3.5">
            <span className="text-[12.5px] text-ardoise">Nouveau contact</span>
            <input value={nouveau?.nom || ""} onChange={(e) => setNouveau((x) => ({ agence_id: null, agence: "", ville: "", telephone: "", email: "", ...(x || {}), nom: e.target.value }))} placeholder="Nom de la personne" className={champ} />
            <input value={nouveau?.agence || ""} onChange={(e) => setNouveau((x) => ({ agence_id: null, ville: "", nom: "", telephone: "", email: "", ...(x || {}), agence: e.target.value }))} placeholder="Agence" className={champ} />
            <div className="grid grid-cols-2 gap-2">
              <input value={nouveau?.telephone || ""} onChange={(e) => setNouveau((x) => ({ agence_id: null, agence: "", ville: "", nom: "", email: "", ...(x || {}), telephone: e.target.value }))} placeholder="Téléphone" inputMode="tel" className={champ} />
              <input value={nouveau?.email || ""} onChange={(e) => setNouveau((x) => ({ agence_id: null, agence: "", ville: "", nom: "", telephone: "", ...(x || {}), email: e.target.value }))} placeholder="Email" inputMode="email" className={champ} />
            </div>
            <button type="button" onClick={() => identifier.mutate({ nouveau })} disabled={!nouveau?.nom?.trim() || identifier.isPending}
              className="mt-1 inline-flex h-9 items-center self-start rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">
              {identifier.isPending ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : null}Créer et continuer
            </button>
          </div>
          <span className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            {!essai && <button type="button" onClick={versAssistant} className={lien} style={{ background: "transparent" }}>Pas un agent : le ranger dans l'assistant</button>}
            <button type="button" onClick={() => abandonner.mutate()} disabled={abandonner.isPending} className={lien} style={{ background: "transparent" }}>Abandonner l'appel</button>
          </span>
        </div>
      )}

      {/* Après l'appel : l'écran du mode appel. */}
      {(ecran === "analyse" || ecran === "actions") && (
        <EcranApresAppel key={rappel?.id || "micro"} appel={appel} personneAppel={null} issue={issue} coches={coches} setCoches={setCoches} mail={mail} setMail={setMail}
          relanceLe={relanceLe} setRelanceLe={setRelanceLe} relance2Le={relance2Le} setRelance2Le={setRelance2Le} edits={edits} setEdits={setEdits}
          voirTranscription={voirTranscription} enRelecture={ecran === "analyse"} annonce={annonce} onLancer={() => setLancement((n) => n + 1)}
          titre={titreAgent || "Appel"} onTranscription={() => setVoirTranscription((x) => !x)} transcription={transcriptionLue}
          onRefaire={({ issue: k, precision }) => {
            if (precision) { const avec = [notes.trim(), `Précision après l'appel : ${precision}`].filter(Boolean).join("\n"); setNotes(avec); reanalyser.mutate(avec); return; }
            analyser.mutate({ issue: k, remplace: appel?.id || null });
          }}>
          {ecran === "analyse" || !appel ? <ChaineEtapes etapes={chaine.etapes} nu /> : (
            <>
              <SequenceActions appel={appel} agence={{ nom: agent?.agence || appel.agence }} issue={issue} coches={coches} setCoches={setCoches} mail={mail} setMail={setMail}
                relanceLe={relanceLe} setRelanceLe={setRelanceLe} relance2Le={relance2Le} setRelance2Le={setRelance2Le} ligneMonday={ligneMonday} setLigneMonday={setLigneMonday}
                edits={edits} setEdits={setEdits} lancement={lancement} onLancementRefuse={(t) => setAnnonce({ id: Date.now(), contenu: t })}
                onChangerIssue={(k) => analyser.mutate({ issue: k, remplace: appel.id })} changementEnCours={analyser.isPending}
                onLancer={() => valider.mutate()} envoi={valider.isPending} />
              <span className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                <button type="button" onClick={() => reidentifier.mutate()} disabled={reidentifier.isPending} className={lien} style={{ background: "transparent" }}>Pas la bonne personne</button>
                <button type="button" onClick={() => abandonner.mutate()} disabled={abandonner.isPending} className={lien} style={{ background: "transparent" }}>Abandonner l'appel</button>
              </span>
            </>
          )}
        </EcranApresAppel>
      )}

      {ecran === "rien" && (
        <div className="k-verre mx-auto flex w-full max-w-[620px] flex-col gap-4 p-6">
          <p className="m-0 text-[24px] font-normal leading-[1.2] text-encre">Rien de nouveau</p>
          <p className="m-0 text-[15px] leading-[1.55] text-craie">Appel très court, sans contenu utile. Valider met le dernier contact{agent?.nom ? ` de ${agent.nom}` : ""} à aujourd'hui, rien d'autre.</p>
          <div className="flex flex-wrap justify-end gap-2 border-t border-trait pt-4">
            <button type="button" onClick={() => abandonner.mutate()} className="h-9 rounded-full border border-bord-doux px-4 text-[13.5px] text-craie hover:border-bord-vif" style={{ background: "transparent" }}>Abandonner</button>
            <button type="button" onClick={() => rien.mutate()} disabled={rien.isPending} className="h-9 rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">Valider</button>
          </div>
        </div>
      )}

      {ecran === "recu" && !pret && (
        <div className="flex flex-col items-center gap-4 py-16">
          <p className="m-0 flex items-center gap-2 text-[15px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Je vérifie que tout est bien passé…</p>
          {annulerDans > 0 && (
            <button type="button" onClick={() => annuler.mutate()} disabled={annuler.isPending}
              className="h-9 rounded-full border border-bord-doux px-4 text-[13.5px] text-encre transition-colors hover:border-bord-vif disabled:opacity-50" style={{ background: "transparent" }}>
              {annuler.isPending ? "Annulation…" : `Annuler · ${annulerDans} s`}
            </button>
          )}
        </div>
      )}
      {pret && (
        <ToutPrepare libelle="Terminer →" onSuivant={fermer}
          phrase={issue === "pas_interesse" ? `${agent?.nom || "L'agent"} ne sera plus appelé.` : dateProchain ? `Prochain appel à ${nomProchain} le ${jourLong(dateProchain)}.` : null}
          lignes={lignesDuRecu(r, { issue, dateRelance: dateProchain, jourLong })} />
      )}
    </div>
  );

  if (fenetre) return (
    <div className="relative min-h-screen bg-fond" aria-label="Appel">
      {haloVisible() && <div className="pointer-events-none fixed inset-0 overflow-hidden"><FondHalo /></div>}
      {contenu}
    </div>
  );
  return createPortal(
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-fond md:left-[var(--k-barre-largeur,0px)]" role="dialog" aria-modal="true" aria-label="Appel">
      {haloVisible() && <div className="pointer-events-none absolute inset-0 overflow-hidden [transform:translateZ(0)]"><FondHalo /></div>}
      {contenu}
    </div>,
    document.body,
  );
}
