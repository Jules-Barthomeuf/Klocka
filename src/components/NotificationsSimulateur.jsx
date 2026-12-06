import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { base44 } from "@/api/base44Client";

// La notification de l'équipe quand un client est sur le simulateur (5 déc. 2026, Jules : « une notification en direct
// quand un client va sur le simulateur, et s'il ouvre l'IA et qu'il parle, voir ses messages ; une notification en bas de
// l'écran, qu'on peut fermer facilement »). Toute l'équipe la reçoit (choix de Jules). Le serveur est relu toutes les
// 15 secondes (server/simulateur-suivi.js, aucun appel au modèle) ; trois cartes au plus, en bas à droite, chacune se ferme
// d'une croix et part seule au bout de 45 secondes ; un clic ouvre Suivi > Simulateur.

const RELIRE_MS = 15000;
const DUREE_MS = 45000;

function Carte({ ev, onFermer, onOuvrir }) {
  useEffect(() => { const t = setTimeout(onFermer, DUREE_MS); return () => clearTimeout(t); }, []);
  const initiale = String(ev.nom || "?").trim()[0]?.toUpperCase() || "?";
  return (
    <motion.div layout initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-auto flex w-[340px] items-start gap-3 rounded-[20px] border border-bord-doux bg-surface-pleine p-3.5 shadow-[0_18px_40px_rgb(0_0_0/0.28)]">
      <button type="button" onClick={onOuvrir} className="flex min-w-0 flex-1 items-start gap-3 text-left" style={{ background: "transparent" }}>
        <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-ctl text-[14px] font-medium text-encre">{initiale}</span>
        <span className="min-w-0">
          <span className="block text-[14px] leading-[1.4] text-encre">
            <span className="font-medium">{ev.nom}</span>{ev.type === "ouverture" ? " est sur le simulateur" : " demande à l'IA"}
          </span>
          {ev.type === "message"
            ? <span className="mt-0.5 line-clamp-2 block text-[13.5px] leading-[1.45] text-craie">« {ev.question} »</span>
            : ev.projet && <span className="mt-0.5 block truncate text-[13px] text-ardoise">{ev.projet}</span>}
        </span>
      </button>
      <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
        <X className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}

export default function NotificationsSimulateur() {
  const [cartes, setCartes] = useState([]);
  const depuis = useRef(new Date().toISOString());
  const navigate = useNavigate();
  useEffect(() => {
    let arret = false;
    const lire = async () => {
      if (document.hidden) return;
      try {
        const r = await base44.request("GET", `/api/simulateur/direct?depuis=${encodeURIComponent(depuis.current)}`);
        if (arret) return;
        depuis.current = r.maintenant || new Date().toISOString();
        if (r.evenements?.length) setCartes((c) => [...c, ...r.evenements.map((e) => ({ ...e, cle: `${e.session}-${e.le}-${e.type}` }))].slice(-3));
      } catch { /* hors ligne : on relira */ }
    };
    const t = setInterval(lire, RELIRE_MS);
    return () => { arret = true; clearInterval(t); };
  }, []);
  const fermer = (cle) => setCartes((c) => c.filter((x) => x.cle !== cle));
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-2 max-md:bottom-24 max-md:right-3">
      <AnimatePresence initial={false}>
        {cartes.map((ev) => (
          <Carte key={ev.cle} ev={ev} onFermer={() => fermer(ev.cle)} onOuvrir={() => { fermer(ev.cle); navigate("/SuiviSimulateur"); }} />
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
