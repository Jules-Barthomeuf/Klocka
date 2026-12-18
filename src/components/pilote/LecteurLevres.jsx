import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ScanFace } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { EN_APERCU } from "@/lib/apercu";
import { pageDeChemin } from "@/lib/adresses";
import { creerExecuteur } from "@/lib/actions-vocales";
import { cliquerTexte, direALaVoix, faireGeste, halo, rectsCliquables } from "@/lib/actions-camera";
import { RACCOURCIS_DEFAUT, catalogueCamera, contextesIci, motsIci, raccourciDe } from "@/lib/commandes-camera";
import { MAX_EXEMPLES, MIN_EXEMPLES, boucheABouge, exempleAGarder, reconnaitre } from "@/lib/lecture-levres";
import { FIN_MS, estUneLettre, normaliserTrace, reconnaitreLettre } from "@/lib/lettres-air";
import { REGARD_VERSION, cibleProche, creerFiltreRegard, regardAvecClics, estimerRegard, mesuresRecentes, pointMedian, regardRegle, rayonDuRegard, pointAvecTete, teteDe, etiquettesAutour } from "@/lib/regard-ecran";
import { creerCapteur, ecrireLevres, lireLevres, useCtrlTenue } from "@/lib/levres-camera";
import { createPageUrl } from "@/utils";

// La caméra dans toute l'app (18 déc. 2026, Jules : « naviguer, faire des tâches, en silence, à la vitesse de nos
// pensées »). Allumée depuis la page Lèvres. Tout passe par Ctrl :
// - Le regard (Jules, même jour : « le plus utile : on appuie sur Ctrl pour cliquer sur ce qu'on regarde ») : à l'appui,
//   ce qu'on regarde s'entoure (et suit le regard) ; au lâcher, c'est cliqué. La caméra reste allumée pour connaître le
//   regard à l'instant de l'appui, et chaque clic de souris affine le réglage (on regarde ce qu'on clique).
// - Les lèvres : Ctrl tenue, on dit sans le son ; si la bouche a bougé, le mot lu (parmi ceux qui ont du sens ici) est
//   fait. Un mot bien lu devient un exemple de plus ; « Pas ça » le retire.
// - Les lettres dans l'air : Ctrl tenue, on trace lentement avec l'index, on lâche ; « M » puis « N » ouvre MyNotary.
// Au lâcher : un tracé de la main est une lettre, une bouche qui a bougé est un mot, sinon c'est le clic au regard.
// Dans le doute, rien n'est fait. Option reste à la voix.

const REPOS_MS = 2 * 60 * 1000; // sans le regard, la caméra s'éteint après deux minutes sans Ctrl
const MAX_TRACES = 8;
const BULLE_APRES_MS = 300; // la bulle « Je vous lis » n'apparaît que si Ctrl est tenue (pas pour un clic au regard)
const REFAIRE_TOUS = 5;
const ETIQUETTES_APRES_MS = 250; // un appui bref clique sans montrer de lettres // le réglage du regard est refait tous les 5 clics de souris

export default function LecteurLevres() {
  const user = useUser();
  const lire = () => { const d = lireLevres(); return { levres: d.actif, lettres: d.lettresActif, regard: d.regardActif }; };
  const [modes, setModes] = useState(lire);
  useEffect(() => {
    const relire = () => setModes((m) => { const n = lire(); return n.levres === m.levres && n.lettres === m.lettres && n.regard === m.regard ? m : n; });
    window.addEventListener("klocka-levres", relire);
    window.addEventListener("storage", relire);
    return () => { window.removeEventListener("klocka-levres", relire); window.removeEventListener("storage", relire); };
  }, []);
  if (EN_APERCU || user?.role !== "admin" || (!modes.levres && !modes.lettres && !modes.regard)) return null;
  // La caméra change de réglage quand les lettres ou le regard s'allument : un nouveau lecteur.
  return <Lecture key={`${modes.lettres}-${modes.regard}`} levres={modes.levres} lettres={modes.lettres} regard={modes.regard} />;
}

function Lecture({ levres, lettres, regard }) {
  const user = useUser();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const ici = useRef({ pathname, search });
  ici.current = { pathname, search };
  const [bulle, setBulle] = useState(null); // { texte, lit, pasCa }
  const [lettresDites, setLettresDites] = useState("");
  const [etiquettes, setEtiquettes] = useState([]); // regard + lettres : [{ lettre, x, y }] autour du regard
  const capteur = useRef(null);
  const repos = useRef(null);
  const effacer = useRef(null);
  const tenue = useRef(false);
  const rond = useRef(null); // le rond du regard pendant que Ctrl est tenue
  const cadreCible = useRef(null); // le contour de ce qui sera cliqué
  const trace = useRef(null); // le tracé du doigt
  const ecrit = useRef({ lettres: "", attente: null });
  // Le regard : le modèle (relu quand il change, pas à chaque image), les mesures et les points récents, les cibles.
  const g = useRef({ modele: null, filtre: creerFiltreRegard(), mesures: [], rects: [], cible: null, nouveaux: [], bulle: null });

  useEffect(() => {
    const relire = () => {
      const r = lireLevres().regard;
      const modele = regardRegle(r) ? r.modele : null;
      if (modele === g.current.modele) return;
      g.current.modele = modele;
      g.current.filtre = creerFiltreRegard({ rayon: rayonDuRegard(r) });
    };
    relire();
    window.addEventListener("klocka-levres", relire);
    return () => window.removeEventListener("klocka-levres", relire);
  }, []);

  const executeur = useRef(null);
  executeur.current ??= creerExecuteur({
    ouvrir: (aller) => {
      if (aller.genre === "site") { window.location.assign(aller.url); return; }
      const qs = new URLSearchParams(aller.params || {}).toString();
      navigate(qs ? `${createPageUrl(aller.page)}?${qs}` : createPageUrl(aller.page));
    },
    cibles: () => [], compte: () => ({ email: user?.email || null }), champs: () => [],
    ecrire: async () => {}, confier: async () => ({ ok: false }),
  });

  const montrer = (texte, { duree = 2500, pasCa = null } = {}) => {
    if (!texte) { setBulle(null); return; }
    setBulle({ texte, lit: false, pasCa });
    clearTimeout(effacer.current);
    effacer.current = setTimeout(() => setBulle(null), pasCa ? 5000 : duree);
  };

  // Le point regardé maintenant (lissé), en pixels, ou null.
  const regardIci = () => {
    const p = g.current.filtre.point();
    return p && { x: p.x * window.innerWidth, y: p.y * window.innerHeight };
  };
  // Pendant que Ctrl est tenue (méthode de Talon) : les yeux posent l'ancre à l'appui, puis la tête ajuste. Si le
  // regard se pose franchement ailleurs (plus de 200 px), l'ancre y saute et la tête repart de là.
  const suivreCible = () => {
    const s = g.current;
    const oeil = regardIci();
    const el = rond.current, c = cadreCible.current;
    if (!el || !c) return;
    if (!oeil) { el.style.opacity = "0"; c.style.opacity = "0"; s.cible = null; return; }
    if (!s.ancre || Math.hypot(oeil.x - s.ancre.x, oeil.y - s.ancre.y) > 200) { s.ancre = oeil; s.tete0 = s.tete; }
    // Après un quart de seconde tenue : une lettre sur chaque élément autour du regard (refaites quand l'ancre saute).
    if (performance.now() - s.depuis >= ETIQUETTES_APRES_MS && s.etiquetteDe !== s.ancre) {
      s.etiquetteDe = s.ancre;
      const e = etiquettesAutour(s.ancre, s.rects, { lies: (a, b) => a.el.contains(b.el) || b.el.contains(a.el) });
      s.etiquettes = e.length >= 2 ? e.map((x) => ({ lettre: x.lettre, el: x.r.el })) : [];
      setEtiquettes(e.length >= 2 ? e.map((x) => ({ lettre: x.lettre, x: Math.max(2, x.r.x - 6), y: Math.max(2, x.r.y - 8) })) : []);
    }
    const p = pointAvecTete(s.ancre, s.tete0, s.tete);
    el.style.opacity = "1";
    el.style.transform = `translate(${p.x - 10}px, ${p.y - 10}px)`;
    const cible = cibleProche(p, g.current.rects, 140);
    g.current.cible = cible?.el || null;
    if (!cible) { c.style.opacity = "0"; return; }
    Object.assign(c.style, { opacity: "1", left: `${cible.x - 4}px`, top: `${cible.y - 4}px`, width: `${cible.w + 8}px`, height: `${cible.h + 8}px` });
  };
  const cacherRegard = () => {
    const s = g.current;
    s.etiquettes = []; s.etiquetteDe = null;
    setEtiquettes((e) => (e.length ? [] : e));
    if (rond.current) rond.current.style.opacity = "0";
    if (cadreCible.current) cadreCible.current.style.opacity = "0";
  };

  // Chaque image du visage : les mesures (gardées une seconde), le point estimé.
  const surRegard = (f) => {
    if (!f) return;
    const t = performance.now();
    const s = g.current;
    s.mesures.push({ t, f });
    // La tête, un peu lissée : elle ajuste le point pendant que Ctrl est tenue.
    const tete = teteDe(f);
    if (tete) s.tete = s.tete ? [s.tete[0] * 0.7 + tete[0] * 0.3, s.tete[1] * 0.7 + tete[1] * 0.3] : tete;
    while (s.mesures.length && t - s.mesures[0].t > 1000) s.mesures.shift();
    if (s.modele) {
      s.filtre.pousser(estimerRegard(s.modele, f), t, window.innerWidth, window.innerHeight);
    }
    if (tenue.current && regard) suivreCible();
  };

  // Une commande du catalogue, faite : la page ou le site par l'exécuteur de la voix, le reste ici.
  const faire = async (commande, { regards = [] } = {}) => {
    const a = commande.action;
    if (a.type === "page") return (await executeur.current.executer({ type: "ouvrir_page", page: a.page, params: a.params })).texte;
    if (a.type === "site") return (await executeur.current.executer({ type: "rechercher", site: a.site, requete: "" })).texte;
    if (a.type === "cliquer") return cliquerTexte(a.texte) ? null : `Je ne vois pas « ${a.texte} » ici.`;
    if (a.type === "dire") { direALaVoix(a.texte); return null; }
    if (a.type === "geste") {
      const modele = g.current.modele;
      const p = modele ? pointMedian(regards.map((f) => estimerRegard(modele, f))) : null;
      return faireGeste(a.geste, { point: p && { x: p.x * window.innerWidth, y: p.y * window.innerHeight } });
    }
    return null;
  };

  const ouverture = useRef(null); // l'ouverture en cours (l'onglet et Ctrl peuvent la demander en même temps)
  const ouvrirCamera = () => {
    if (capteur.current) return Promise.resolve(true);
    ouverture.current ??= (async () => {
      const c = creerCapteur({ toujours: regard, cadence: 40, mains: lettres, surRegard, surMain: (tr) => dessinerTrace(tr) });
      try {
        await c.ouvrir();
        if (ouverture.current === null) { c.fermer(); return false; } // fermée entre-temps
        capteur.current = c;
        return true;
      } catch {
        c.fermer();
        montrer("La caméra ne s'ouvre pas : autorisez-la pour ce site.", { duree: 5000 });
        return false;
      } finally {
        ouverture.current = null;
      }
    })();
    return ouverture.current;
  };
  const fermerCamera = () => { ouverture.current = null; capteur.current?.fermer(); capteur.current = null; };
  const endormir = () => {
    clearTimeout(repos.current);
    if (!regard) repos.current = setTimeout(fermerCamera, REPOS_MS);
  };

  // Le regard : la caméra reste ouverte tant que l'onglet est visible (le regard doit être connu à l'appui). Pas sur la
  // page Lèvres, qui a sa caméra.
  const surLaPage = pathname === createPageUrl("Levres");
  useEffect(() => {
    if (!regard || surLaPage) return undefined;
    const voir = () => { if (document.visibilityState === "visible") ouvrirCamera(); else fermerCamera(); };
    voir();
    document.addEventListener("visibilitychange", voir);
    return () => { document.removeEventListener("visibilitychange", voir); fermerCamera(); };
  }, [regard, surLaPage]);

  // Chaque clic de souris est un point de réglage : on regardait ce qu'on a cliqué. Le réglage est refait tous les 5.
  useEffect(() => {
    if (!regard) return undefined;
    const clic = (e) => {
      if (!e.isTrusted || e.pointerType !== "mouse" || e.button !== 0 || e.target?.closest?.("[data-camera],[data-voix]")) return;
      const f = mesuresRecentes(g.current.mesures, performance.now(), 200);
      if (!f) return;
      const s = g.current;
      s.nouveaux.push({ f, x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight });
      if (s.nouveaux.length < REFAIRE_TOUS) return;
      const d = lireLevres();
      const nouveaux = s.nouveaux;
      s.nouveaux = [];
      ecrireLevres({ regard: regardAvecClics(d.regard?.version === REGARD_VERSION ? d.regard : null, nouveaux) });
    };
    window.addEventListener("pointerdown", clic, true);
    return () => window.removeEventListener("pointerdown", clic, true);
  }, [regard]);

  useEffect(() => () => { clearTimeout(repos.current); clearTimeout(effacer.current); clearTimeout(ecrit.current.attente); clearTimeout(g.current.bulle); fermerCamera(); }, []);

  // --- Les lettres dans l'air ---------------------------------------------------------------------------------------
  const finirMot = async (force = false) => {
    const e = ecrit.current;
    clearTimeout(e.attente);
    const d = lireLevres();
    const r = raccourciDe(e.lettres, d.raccourcis || RACCOURCIS_DEFAUT);
    const lu = e.lettres;
    e.lettres = "";
    setLettresDites("");
    const cle = r.etat === "exact" || (force && r.cle) ? r.cle : null;
    const commande = cle && catalogueCamera(d.phrases).find((c) => c.cle === cle);
    if (!commande) { if (lu) montrer(`${lu.split("").join(" ")} : aucun raccourci.`); return; }
    montrer((await faire(commande)) || `${lu.split("").join(" ")} : ${commande.mot}`);
  };
  // Une lettre tracée, Ctrl lâchée : ajoutée au mot ; le raccourci complet est fait aussitôt, sinon on attend l'appui
  // suivant (FIN_MS), puis on fait ce qu'on a.
  const lireLettre = (tr) => {
    const e = ecrit.current;
    clearTimeout(e.attente);
    const d = lireLevres();
    const l = reconnaitreLettre(tr, d.lettres);
    if (!l.lettre) {
      e.lettres = "";
      setLettresDites("");
      montrer(l.raison === "aucune lettre apprise" ? "Apprenez d'abord vos lettres, sur la page Lèvres." : "Lettre pas comprise : tracez lentement, en grand.");
      return;
    }
    if (l.net) ecrireLevres({ lettres: { ...d.lettres, [l.lettre]: [...(d.lettres[l.lettre] || []), normaliserTrace(tr)].slice(-MAX_TRACES) } });
    e.lettres += l.lettre;
    setLettresDites(e.lettres);
    const r = raccourciDe(e.lettres, d.raccourcis || RACCOURCIS_DEFAUT);
    if (r.etat !== "attendre") { finirMot(); return; }
    montrer(`${e.lettres.split("").join(" ")}… Ctrl pour la lettre suivante.`, { duree: FIN_MS });
    e.attente = setTimeout(() => finirMot(true), FIN_MS);
  };
  function dessinerTrace(points) {
    const el = trace.current;
    if (!el) return;
    if (!points.length) { el.setAttribute("points", ""); return; }
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const t = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 0.05);
    el.setAttribute("points", points.map((p) => `${8 + ((p.x - minX) / t) * 84},${8 + ((p.y - minY) / t) * 84}`).join(" "));
  }

  // --- Les lèvres -----------------------------------------------------------------------------------------------------
  const lireMot = async (images, regards) => {
    if (!images.length) { montrer("Pas de visage vu : mettez-vous face à la caméra."); return; }
    const d = lireLevres();
    const catalogue = catalogueCamera(d.phrases);
    const params = Object.fromEntries(new URLSearchParams(ici.current.search));
    const candidats = motsIci(catalogue, contextesIci(pageDeChemin(ici.current.pathname), params), d.exemples, MIN_EXEMPLES);
    const r = reconnaitre(images, d.exemples, undefined, candidats);
    const commande = catalogue.find((c) => c.cle === r.cle);
    const historique = [...d.historique, { reconnu: r.cle, meilleur: r.meilleur || null, raison: r.raison || null, distance: r.distance ?? null, ou: ici.current.pathname, t: Date.now() }].slice(-100);
    if (!commande) {
      ecrireLevres({ historique });
      montrer(r.raison === "trop court" ? "Trop court : tenez Ctrl pendant tout le mot." : r.raison === "aucun mot appris" ? "Aucun mot appris pour cet endroit." : "Pas compris.");
      return;
    }
    // Lu sans hésiter : un exemple de plus pour ce mot ; « Pas ça » le retire.
    let pasCa = null;
    if (r.net) {
      const liste = [...(d.exemples[r.cle] || []), exempleAGarder(images)].slice(-MAX_EXEMPLES);
      ecrireLevres({ historique, exemples: { ...d.exemples, [r.cle]: liste } });
      pasCa = r.cle;
    } else ecrireLevres({ historique });
    const texte = await faire(commande, { regards });
    montrer(texte || commande.mot, { pasCa });
  };

  // --- Le clic au regard ----------------------------------------------------------------------------------------------
  const cliquerRegarde = () => {
    if (!g.current.modele) {
      const r = lireLevres().regard;
      const n = (r?.version === REGARD_VERSION ? r.clics?.length || 0 : 0) + g.current.nouveaux.length;
      montrer(n ? "Le regard apprend encore de vos clics : réglez-le sur la page Lèvres pour aller plus vite." : "Réglez d'abord le regard, sur la page Lèvres.", { duree: 4000 });
      return;
    }
    const el = g.current.cible;
    if (!el || !el.isConnected) { montrer("Rien à cliquer là où vous regardez."); return; }
    halo(el.getBoundingClientRect());
    el.click();
  };

  useCtrlTenue({
    actif: !surLaPage,
    debut: async () => {
      tenue.current = true;
      clearTimeout(effacer.current);
      endormir();
      if (regard) {
        Object.assign(g.current, { rects: rectsCliquables(), ancre: null, depuis: performance.now(), etiquettes: [], etiquetteDe: null });
        suivreCible();
        setTimeout(() => { if (tenue.current) suivreCible(); }, ETIQUETTES_APRES_MS + 20);
      }
      if (!capteur.current) {
        setBulle({ texte: "La caméra s'ouvre…", lit: false });
        if (!(await ouvrirCamera())) return;
        if (!tenue.current) { montrer(regard ? "Caméra prête : appuyez de nouveau." : "Caméra prête : redites le mot."); return; }
        setBulle(null);
      }
      if (levres || lettres) {
        capteur.current.commencer();
        dessinerTrace([]);
        clearTimeout(g.current.bulle);
        // Un clic au regard est bref : la bulle n'apparaît que si Ctrl reste tenue.
        g.current.bulle = setTimeout(() => {
          if (tenue.current) setBulle({ texte: levres && lettres ? "Je vous lis…" : lettres ? "Tracez la lettre…" : "Je lis vos lèvres…", lit: true });
        }, regard ? BULLE_APRES_MS : 0);
      }
    },
    // Une lettre tapée, Ctrl tenue : l'élément qui la porte est cliqué.
    touche: (ev) => {
      if (!regard || !tenue.current) return false;
      const e = g.current.etiquettes.find((x) => x.lettre === (ev.key || "").toUpperCase());
      if (!e || !e.el.isConnected) return false;
      tenue.current = false;
      clearTimeout(g.current.bulle);
      cacherRegard();
      capteur.current?.annuler();
      setBulle(null);
      halo(e.el.getBoundingClientRect());
      e.el.click();
      return true;
    },
    annule: () => { tenue.current = false; clearTimeout(g.current.bulle); cacherRegard(); capteur.current?.annuler(); setBulle(null); },
    fin: async () => {
      tenue.current = false;
      clearTimeout(g.current.bulle);
      cacherRegard();
      setBulle((b) => (b?.lit ? null : b));
      if (!capteur.current) return;
      const { images, regards, trace: tr } = (levres || lettres) ? capteur.current.finir() : { images: [], regards: [], trace: [] };
      if (lettres && estUneLettre(tr)) { lireLettre(tr); return; }
      if (levres && (!regard || boucheABouge(images))) { await lireMot(images, regards); return; }
      if (regard) { cliquerRegarde(); return; }
      montrer("Pas de lettre vue : tracez lentement, en grand, l'index face à la caméra.");
    },
  });

  const retirer = (cle) => {
    const d = lireLevres();
    const liste = [...(d.exemples[cle] || [])];
    liste.pop();
    const h = [...d.historique];
    if (h.length) h[h.length - 1] = { ...h[h.length - 1], pasCa: true };
    ecrireLevres({ exemples: { ...d.exemples, [cle]: liste }, historique: h });
    montrer("C'est noté : cet exemple est retiré.");
  };

  return createPortal(
    <>
      <div ref={rond} data-camera aria-hidden className="pointer-events-none fixed left-0 top-0 z-[94] h-5 w-5 rounded-full border-2 border-menthe bg-menthe/20 opacity-0 transition-transform duration-150 ease-out" />
      <div ref={cadreCible} data-camera aria-hidden className="pointer-events-none fixed z-[94] rounded-[12px] opacity-0 transition-[left,top,width,height] duration-150 ease-out" style={{ boxShadow: "0 0 0 2px rgb(var(--k-menthe-rgb))", left: 0, top: 0, width: 0, height: 0 }} />
      {etiquettes.map((e) => (
        <span key={e.lettre} data-camera aria-hidden className="pointer-events-none fixed z-[95] grid h-5 min-w-5 place-items-center rounded-[6px] bg-menthe px-1 text-[12px] font-semibold leading-none text-sur-menthe shadow-lg" style={{ left: e.x, top: e.y }}>
          {e.lettre}
        </span>
      ))}
      {lettres && (bulle?.lit || lettresDites) && (
        <div data-camera aria-hidden className="pointer-events-none fixed bottom-4 right-4 z-[90] flex items-center gap-2">
          {lettresDites && <span className="k-verre rounded-full border border-bord-doux bg-panel px-3 py-1.5 text-[14px] tracking-[.3em] text-encre shadow-lg">{lettresDites}</span>}
          <svg viewBox="0 0 100 100" className="h-14 w-14">
            <polyline ref={trace} fill="none" stroke="rgb(var(--k-menthe-rgb))" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" points="" />
          </svg>
        </div>
      )}
      {bulle && (
        <div data-camera role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex justify-center px-4">
          <div className="k-verre flex max-w-[640px] items-center gap-3 rounded-full border border-bord-doux bg-panel px-4 py-2.5 text-[14px] text-encre shadow-lg duration-300 animate-in fade-in slide-in-from-top-2">
            <span className={`grid h-7 w-7 flex-none place-items-center rounded-full ${bulle.lit ? "animate-pulse bg-menthe text-fond" : "bg-ctl text-ardoise"}`}>
              <ScanFace className="h-3.5 w-3.5" strokeWidth={2.4} />
            </span>
            <span className="min-w-0 truncate">{bulle.texte}</span>
            {bulle.pasCa && (
              <button type="button" onClick={() => retirer(bulle.pasCa)} className="pointer-events-auto flex-none text-[13px] font-medium text-encre underline decoration-bord-vif underline-offset-2 hover:decoration-encre">
                Pas ça
              </button>
            )}
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
