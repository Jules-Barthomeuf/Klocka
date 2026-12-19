import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import "rrweb/dist/style.css";
import { base44 } from "@/api/base44Client";
import Chargement from "@/components/ui/Chargement";

// L'écran d'un client en direct (10 déc. 2026, Jules : « je voudrais qu'on puisse observer son écran live »). Ouvert par
// « Voir son écran » (la notification du simulateur, Suivi > Simulateur). Le serveur relaie la description rrweb de sa
// page (server/ecran-direct.js), relue chaque seconde ; le lecteur la rejoue avec 2 secondes de retard, pour que les
// gestes arrivés par paquets se déroulent à leur rythme. Rien n'est enregistré : la fenêtre fermée, il ne reste rien.

const LIRE_MS = 1000;
const RETARD_MS = 2000;
const PARTI_S = 25;

export const VUES_SIMULATEUR_MOTS = {
  ia: "IA", graphiques: "Graphiques", revente: "Revente", scenarios: "Négociation", avance: "Paramètres avancés",
  // Les onglets d'un projet et la comparaison (10 déc. 2026).
  marche: "Marché", bien: "Bien", locataire: "Locataire", bail: "Analyse du bail", copropriete: "Copropriété", documents_projet: "Documents",
  projet: "Projet", comparaison: "Comparaison",
};

/** Ce que fait le client, selon le lieu : « est sur le simulateur », « regarde un projet », « compare ses projets ». */
export const LIEU_MOTS = { simulateur: "est sur le simulateur", projet: "regarde un projet", comparaison: "compare ses projets" };

export default function EcranDirect({ session, nom = "Le client", onFermer }) {
  const boite = useRef(null);
  const scene = useRef(null);
  const lecteur = useRef(null);
  const dims = useRef(null);
  const curseur = useRef({ segment: 0, apres: 0 });
  const [statut, setStatut] = useState("attente"); // attente | direct | parti
  const [present, setPresent] = useState(null);

  // L'écran du client tient dans la fenêtre : mis à l'échelle, jamais agrandi.
  // Le 14 déc. 2026 (Jules : « en live, ça marche moyen », capture : la page décalée en bas à droite) : la feuille du
  // lecteur « Revoir » (rrweb-player), chargée pour toute l'app dès qu'on a revu une visite, pousse `.replayer-wrapper`
  // à left 50 % / top 50 % (son lecteur le recentre par sa propre transformation). Ici on le remet au coin, en dur, et
  // la taille se relit aussi sur l'iframe quand l'événement de taille est passé avant nous.
  const ajuster = () => {
    const b = boite.current;
    const enveloppe = scene.current?.querySelector(".replayer-wrapper");
    if (!b || !enveloppe) return;
    const cadre = enveloppe.querySelector("iframe");
    if (!dims.current && cadre && Number(cadre.getAttribute("width")) > 0) dims.current = { width: Number(cadre.getAttribute("width")), height: Number(cadre.getAttribute("height")) };
    const d = dims.current;
    if (!d) return;
    Object.assign(enveloppe.style, { position: "absolute", left: "0", top: "0", float: "none", margin: "0" });
    const k = Math.min(b.clientWidth / d.width, b.clientHeight / d.height, 1);
    enveloppe.style.transform = `scale(${k})`;
    enveloppe.style.transformOrigin = "top left";
    scene.current.style.width = `${Math.round(d.width * k)}px`;
    scene.current.style.height = `${Math.round(d.height * k)}px`;
  };

  useEffect(() => {
    let vivant = true;
    let absentDepuis = null;
    const detruire = () => { try { lecteur.current?.destroy(); } catch { /* déjà détruit */ } lecteur.current = null; if (scene.current) scene.current.innerHTML = ""; };
    const lire = async () => {
      try {
        const r = await base44.request("GET", `/api/simulateur/ecran/${encodeURIComponent(session)}?apres=${curseur.current.apres}&segment=${curseur.current.segment}`);
        if (!vivant) return;
        setPresent(r.present || null);
        if (r.present) absentDepuis = null; else absentDepuis = absentDepuis || Date.now();
        if (absentDepuis && Date.now() - absentDepuis > PARTI_S * 1000) setStatut("parti");
        if (r.nouveau && r.evenements?.length) {
          detruire();
          const { Replayer } = await import("rrweb");
          if (!vivant || !scene.current) return;
          // Les animations d'entrée de la page (k-entree, animate-in) restent figées à leur début dans le lecteur, donc à
          // opacité 0 : on les coupe dans la page rejouée, qui montre l'état final.
          const p = new Replayer([], { root: scene.current, liveMode: true, mouseTail: false, showWarning: false, UNSAFE_replayCanvas: false, insertStyleRules: ["*, *::before, *::after { animation: none !important; transition: none !important; }"] });
          p.on("resize", (d) => { dims.current = d; requestAnimationFrame(ajuster); });
          p.startLive(r.evenements[r.evenements.length - 1].timestamp - RETARD_MS);
          lecteur.current = p;
          curseur.current.segment = r.segment;
          setStatut("direct");
        }
        if (lecteur.current && r.segment === curseur.current.segment) {
          for (const e of r.evenements || []) {
            if (e.type === 4 && e.data?.width) dims.current = { width: e.data.width, height: e.data.height };
            lecteur.current.addEvent(e);
          }
          curseur.current.apres = r.dernier || curseur.current.apres;
          requestAnimationFrame(ajuster);
        }
      } catch { /* le serveur redémarre : on relira */ }
    };
    lire();
    const t = setInterval(lire, LIRE_MS);
    const surTaille = () => ajuster();
    window.addEventListener("resize", surTaille);
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => {
      vivant = false;
      clearInterval(t);
      window.removeEventListener("resize", surTaille);
      window.removeEventListener("keydown", echap);
      detruire();
      base44.request("POST", `/api/simulateur/ecran/${encodeURIComponent(session)}/relacher`).catch(() => {});
    };
  }, [session]);

  const vue = present?.vue ? VUES_SIMULATEUR_MOTS[present.vue] || present.vue : null;
  return createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-center bg-fond/80 p-4 backdrop-blur-sm" onMouseDown={onFermer}>
      <div className="flex h-[94vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-[14px] border border-bord-vif bg-surface-pleine shadow-[0_18px_40px_rgb(0_0_0/0.18)]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-trait px-5 py-3.5">
          <div className="min-w-0">
            <p className="m-0 flex items-center gap-2 text-[15px] text-encre">
              <span className="truncate">Écran de {nom}</span>
              {statut === "direct" && <span className="inline-flex flex-none items-center gap-1.5 text-[12px] text-pos"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pos" />en direct</span>}
              {statut === "parti" && <span className="flex-none text-[12px] text-ardoise">a quitté la page</span>}
            </p>
            <p className="m-0 truncate text-[13px] text-ardoise">
              {[present?.projet, vue && `sur ${vue}`, present?.dernier?.texte && `dernier geste : ${present.dernier.type === "message" ? `« ${present.dernier.texte} »` : present.dernier.texte}`].filter(Boolean).join(" · ") || " "}
            </p>
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" title="Fermer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
        </div>
        <div ref={boite} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden bg-encre/[0.03] p-3">
          {statut === "attente" && (
            <div className="absolute inset-0 grid place-items-center">
              <div className="text-center">
                <Chargement taille="moyen" titre={`On rejoint l'écran de ${nom}`} />
                <p className="m-0 text-[13px] text-ardoise">Quelques secondes, le temps que sa page réponde.</p>
              </div>
            </div>
          )}
          <div ref={scene} className="k-ecran-direct relative overflow-hidden rounded-[8px] shadow-[0_0_0_1px_rgb(var(--k-encre-rgb)/0.08)]" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
