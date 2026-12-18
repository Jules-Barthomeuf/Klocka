import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ScanFace } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { EN_APERCU } from "@/lib/apercu";
import { pageDeChemin } from "@/lib/adresses";
import { creerExecuteur } from "@/lib/actions-vocales";
import { cliquerTexte, direALaVoix, faireGeste } from "@/lib/actions-camera";
import { RACCOURCIS_DEFAUT, catalogueCamera, contextesIci, motsIci, raccourciDe } from "@/lib/commandes-camera";
import { MAX_EXEMPLES, MIN_EXEMPLES, exempleAGarder, reconnaitre } from "@/lib/lecture-levres";
import { FIN_MS, creerSuiviLettres, normaliserTrace, reconnaitreLettre } from "@/lib/lettres-air";
import { estimerRegard, pointMedian } from "@/lib/regard-ecran";
import { creerCapteur, ecrireLevres, lireLevres, useCtrlTenue } from "@/lib/levres-camera";
import { createPageUrl } from "@/utils";

// La caméra dans toute l'app (18 déc. 2026, Jules : « naviguer, faire des tâches, en silence, à la vitesse de nos
// pensées »). Allumée depuis la page Lèvres.
// - Les lèvres : Ctrl tenue seule, on dit sans le son ; Ctrl lâchée, le mot lu (parmi ceux qui ont du sens ici) est
//   fait. « Ouvre » ouvre ce qu'on regarde. Un mot bien lu devient un exemple de plus ; « Pas ça » le retire.
// - Les lettres dans l'air : l'index levé seul dessine ; « M » puis « N » ouvre MyNotary, « G » puis « M » Gmail.
// Dans le doute, rien n'est fait. Option reste à la voix.

const REPOS_MS = 2 * 60 * 1000; // sans les lettres, la caméra s'éteint après deux minutes sans Ctrl
const MAX_TRACES = 8;

export default function LecteurLevres() {
  const user = useUser();
  const [modes, setModes] = useState(() => { const d = lireLevres(); return { levres: d.actif, lettres: d.lettresActif }; });
  useEffect(() => {
    const relire = () => { const d = lireLevres(); setModes({ levres: d.actif, lettres: d.lettresActif }); };
    window.addEventListener("klocka-levres", relire);
    window.addEventListener("storage", relire);
    return () => { window.removeEventListener("klocka-levres", relire); window.removeEventListener("storage", relire); };
  }, []);
  if (EN_APERCU || user?.role !== "admin" || (!modes.levres && !modes.lettres)) return null;
  // La caméra change de réglage quand les lettres s'allument ou s'éteignent : un nouveau lecteur.
  return <Lecture key={modes.lettres ? "lettres" : "levres"} levres={modes.levres} lettres={modes.lettres} />;
}

function Lecture({ levres, lettres }) {
  const user = useUser();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const ici = useRef({ pathname, search });
  ici.current = { pathname, search };
  const [bulle, setBulle] = useState(null); // { texte, lit, pasCa }
  const capteur = useRef(null);
  const repos = useRef(null);
  const effacer = useRef(null);
  const tenue = useRef(false);
  const point = useRef(null); // le rond du regard pendant que Ctrl est tenue
  const trace = useRef(null); // le tracé du doigt
  const ecrit = useRef({ lettres: "", traits: 0, dernierA: 0, attente: null });
  const suivi = useRef(creerSuiviLettres());
  const [lettresDites, setLettresDites] = useState("");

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

  // Une commande du catalogue, faite : la page ou le site par l'exécuteur de la voix, le reste ici.
  const faire = async (commande, { regards = [] } = {}) => {
    const a = commande.action;
    if (a.type === "page") return (await executeur.current.executer({ type: "ouvrir_page", page: a.page, params: a.params })).texte;
    if (a.type === "site") return (await executeur.current.executer({ type: "rechercher", site: a.site, requete: "" })).texte;
    if (a.type === "cliquer") return cliquerTexte(a.texte) ? null : `Je ne vois pas « ${a.texte} » ici.`;
    if (a.type === "dire") { direALaVoix(a.texte); return null; }
    if (a.type === "geste") {
      const modele = lireLevres().regard?.modele;
      const p = modele ? pointMedian(regards.map((f) => estimerRegard(modele, f))) : null;
      return faireGeste(a.geste, { point: p && { x: p.x * window.innerWidth, y: p.y * window.innerHeight } });
    }
    return null;
  };

  const ouvrirCamera = async () => {
    if (capteur.current) return true;
    const c = creerCapteur({
      mains: lettres,
      surRegard: (f) => {
        const el = point.current;
        const modele = lireLevres().regard?.modele;
        if (!el || !tenue.current || !f || !modele) { if (el) el.style.opacity = "0"; return; }
        const p = estimerRegard(modele, f);
        el.style.opacity = "1";
        el.style.transform = `translate(${p.x * window.innerWidth - 14}px, ${p.y * window.innerHeight - 14}px)`;
      },
      surMain: (m) => surMain(m),
    });
    try {
      await c.ouvrir();
      capteur.current = c;
      return true;
    } catch {
      c.fermer();
      montrer("La caméra ne s'ouvre pas : autorisez-la pour ce site.", { duree: 5000 });
      return false;
    }
  };
  const fermerCamera = () => { capteur.current?.fermer(); capteur.current = null; };
  const endormir = () => {
    clearTimeout(repos.current);
    if (!lettres) repos.current = setTimeout(fermerCamera, REPOS_MS);
  };

  // Les lettres : la caméra reste ouverte tant que l'onglet est visible.
  useEffect(() => {
    if (!lettres) return undefined;
    const voir = () => { if (document.visibilityState === "visible") ouvrirCamera(); else fermerCamera(); };
    voir();
    document.addEventListener("visibilitychange", voir);
    return () => document.removeEventListener("visibilitychange", voir);
  }, [lettres]);
  useEffect(() => () => { clearTimeout(repos.current); clearTimeout(effacer.current); clearTimeout(ecrit.current.attente); fermerCamera(); }, []);

  // --- Les lettres dans l'air ---------------------------------------------------------------------------------------
  const finirMot = async (force = false) => {
    const e = ecrit.current;
    clearTimeout(e.attente);
    const d = lireLevres();
    const r = raccourciDe(e.lettres, d.raccourcis || RACCOURCIS_DEFAUT);
    const lu = e.lettres;
    e.lettres = "";
    setLettresDites("");
    suivi.current.vider();
    e.traits = 0;
    const cle = r.etat === "exact" || (force && r.cle) ? r.cle : null;
    const commande = cle && catalogueCamera(d.phrases).find((c) => c.cle === cle);
    if (!commande) { if (lu) montrer(`${lu.split("").join(" ")} : aucun raccourci.`); return; }
    montrer((await faire(commande)) || `${lu.split("").join(" ")} : ${commande.mot}`);
  };
  function surMain(m) {
    const s = suivi.current;
    const { traits } = s.pousser(m.vue ? m : { t: m.t, x: 0, y: 0, crayon: false });
    dessinerTrace(s.enCours);
    const e = ecrit.current;
    if (traits.length > e.traits) {
      const nouveau = traits[traits.length - 1];
      e.traits = traits.length;
      const d = lireLevres();
      const l = reconnaitreLettre(nouveau, d.lettres);
      if (!l.lettre) { montrer(l.raison === "aucune lettre apprise" ? "Apprenez d'abord vos lettres, sur la page Lèvres." : "Lettre pas comprise."); e.lettres = ""; setLettresDites(""); s.vider(); e.traits = 0; return; }
      // Bien lue sans hésiter : un tracé de plus pour cette lettre (apprentissage en route).
      if (l.net) ecrireLevres({ lettres: { ...d.lettres, [l.lettre]: [...(d.lettres[l.lettre] || []), normaliserTrace(nouveau)].slice(-MAX_TRACES) } });
      e.lettres += l.lettre;
      setLettresDites(e.lettres);
      const r = raccourciDe(e.lettres, d.raccourcis || RACCOURCIS_DEFAUT);
      if (r.etat === "exact") { finirMot(); return; }
      if (r.etat === "inconnu") { finirMot(); return; }
      // D'autres raccourcis commencent ainsi : on attend la lettre suivante, puis on fait ce qu'on a.
      clearTimeout(e.attente);
      e.attente = setTimeout(() => finirMot(true), FIN_MS);
    }
  }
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
  const surLaPage = pathname === createPageUrl("Levres");
  useCtrlTenue({
    actif: levres && !surLaPage,
    debut: async () => {
      tenue.current = true;
      clearTimeout(effacer.current);
      endormir();
      if (!capteur.current) {
        setBulle({ texte: "La caméra s'ouvre…", lit: false });
        if (!(await ouvrirCamera())) return;
        if (!tenue.current) { montrer("Caméra prête : redites le mot."); return; }
      }
      capteur.current.commencer();
      setBulle({ texte: "Je lis vos lèvres…", lit: true });
    },
    annule: () => { tenue.current = false; capteur.current?.annuler(); setBulle(null); },
    fin: async () => {
      tenue.current = false;
      if (point.current) point.current.style.opacity = "0";
      if (!capteur.current) return;
      const { images, regards } = capteur.current.finir();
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
      <div ref={point} data-camera aria-hidden className="pointer-events-none fixed left-0 top-0 z-[94] h-7 w-7 rounded-full border-2 border-menthe bg-menthe/20 opacity-0 transition-opacity" />
      {lettres && (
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
