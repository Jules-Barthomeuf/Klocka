import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, MonitorPlay } from "lucide-react";
import { base44 } from "@/api/base44Client";
import EcranDirect, { LIEU_MOTS, VUES_SIMULATEUR_MOTS } from "@/components/suivi/EcranDirect";

// La notification de l'équipe quand un client est sur le simulateur (5 déc. 2026, Jules : « une notification en direct
// quand un client va sur le simulateur, et s'il ouvre l'IA et qu'il parle, voir ses messages »). Toute l'équipe la
// reçoit (choix de Jules).
//
// Refaite le 10 déc. 2026 (Jules : « la notification reste tant qu'il reste sur la page et est actif ; on peut réduire
// la notification ; dans la notification on peut juste cliquer sur voir son écran ») : une carte par client là en ce
// moment (server/simulateur-suivi.js, relu toutes les 5 secondes, aucun appel au modèle), avec son projet, depuis quand,
// sa visite, l'onglet ouvert et son dernier geste (une question à l'IA, un réglage changé). Elle part seule quand il
// quitte la page ou ne bouge plus depuis 2 minutes. Le tiret la réduit en pastille ; un clic sur la pastille la rouvre.

const RELIRE_MS = 5000;
const CLE_REDUITES = "simulateur.notifications.reduites";

const lireReduites = () => { try { return new Set(JSON.parse(sessionStorage.getItem(CLE_REDUITES) || "[]")); } catch { return new Set(); } };
const ecrireReduites = (s) => { try { sessionStorage.setItem(CLE_REDUITES, JSON.stringify([...s].slice(-30))); } catch { /* navigation privée */ } };

const initiale = (nom) => String(nom || "?").trim()[0]?.toUpperCase() || "?";
const ordinal = (n) => (n === 1 ? "1re visite" : `${n}e visite`);
function depuis(iso) {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return "à l'instant";
  return min < 60 ? `depuis ${min} min` : `depuis ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

function Pastille({ p, onOuvrir }) {
  return (
    <motion.button type="button" layout onClick={onOuvrir} title={`${p.nom} ${LIEU_MOTS[p.lieu] || LIEU_MOTS.simulateur}`}
      initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full border border-bord-doux bg-surface-pleine py-1 pl-1 pr-3.5 text-[13.5px] text-encre shadow-[0_10px_30px_rgb(0_0_0/0.22)]">
      <span className="relative grid h-8 w-8 place-items-center rounded-full bg-ctl text-[13px] font-medium">
        {initiale(p.nom)}
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-surface-pleine bg-pos" />
      </span>
      <span className="max-w-[160px] truncate">{p.nom}</span>
    </motion.button>
  );
}

function Carte({ p, onReduire, onVoir }) {
  const vue = p.vue ? VUES_SIMULATEUR_MOTS[p.vue] || p.vue : null;
  return (
    <motion.div layout initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-auto w-[350px] rounded-[20px] border border-bord-doux bg-surface-pleine p-3.5 shadow-[0_18px_40px_rgb(0_0_0/0.28)]">
      <div className="flex items-start gap-3">
        <span className="relative grid h-9 w-9 flex-none place-items-center rounded-full bg-ctl text-[14px] font-medium text-encre">
          {initiale(p.nom)}
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-surface-pleine bg-pos" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[14px] leading-[1.4] text-encre"><span className="font-medium">{p.nom}</span> {LIEU_MOTS[p.lieu] || LIEU_MOTS.simulateur}</p>
          <p className="m-0 mt-0.5 truncate text-[13px] text-ardoise">
            {[p.projet, depuis(p.ouverte_le), p.visites > 1 ? ordinal(p.visites) : null].filter(Boolean).join(" · ")}
          </p>
          {(p.dernier || (vue && p.lieu !== "comparaison")) && (
            <p className="m-0 mt-1.5 line-clamp-2 text-[13.5px] leading-[1.45] text-craie">
              {p.dernier ? (p.dernier.type === "message" ? `« ${p.dernier.texte} »` : p.dernier.texte) : p.lieu === "comparaison" ? null : `Sur ${vue}`}
            </p>
          )}
        </div>
        <button type="button" onClick={onReduire} aria-label="Réduire" title="Réduire" className="grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
          <Minus className="h-3.5 w-3.5" />
        </button>
      </div>
      <button type="button" onClick={onVoir}
        className="k-btn k-btn--principal mt-3 !h-9 w-full !text-[14px]">
        <MonitorPlay className="h-4 w-4" />Voir son écran
      </button>
    </motion.div>
  );
}

export default function NotificationsSimulateur() {
  const [presents, setPresents] = useState([]);
  const [reduites, setReduites] = useState(lireReduites);
  const [ecran, setEcran] = useState(null);
  useEffect(() => {
    let arret = false;
    const lire = async () => {
      if (document.hidden) return;
      try {
        const r = await base44.request("GET", "/api/simulateur/direct");
        if (!arret) setPresents(Array.isArray(r.presents) ? r.presents : []);
      } catch { /* hors ligne : on relira */ }
    };
    lire();
    const t = setInterval(lire, RELIRE_MS);
    const revenir = () => { if (!document.hidden) lire(); };
    document.addEventListener("visibilitychange", revenir);
    return () => { arret = true; clearInterval(t); document.removeEventListener("visibilitychange", revenir); };
  }, []);
  const reduire = (session, oui) => setReduites((avant) => {
    const s = new Set(avant);
    if (oui) s.add(session); else s.delete(session);
    ecrireReduites(s);
    return s;
  });
  if (typeof document === "undefined") return null;
  const ouvertes = presents.filter((p) => !reduites.has(p.session)).slice(-3);
  const pastilles = presents.filter((p) => reduites.has(p.session) || !ouvertes.includes(p));
  return (
    <>
      {createPortal(
        <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-2 max-md:bottom-24 max-md:right-3">
          <AnimatePresence initial={false}>
            {ouvertes.map((p) => (
              <Carte key={p.session} p={p} onReduire={() => reduire(p.session, true)} onVoir={() => setEcran(p)} />
            ))}
          </AnimatePresence>
          {pastilles.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              <AnimatePresence initial={false}>
                {pastilles.map((p) => <Pastille key={p.session} p={p} onOuvrir={() => reduire(p.session, false)} />)}
              </AnimatePresence>
            </div>
          )}
        </div>,
        document.body,
      )}
      {ecran && <EcranDirect session={ecran.session} nom={ecran.nom} onFermer={() => setEcran(null)} />}
    </>
  );
}
