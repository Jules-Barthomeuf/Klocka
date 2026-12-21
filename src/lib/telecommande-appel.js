// L'ordinateur écoute le portable (20 déc. 2026, Jules : « une notification latente pendant leurs heures de bureau ;
// quelqu'un les appelle, ils disent Enregistrer, ça enregistre, ils mettent Terminer, et ça envoie direct »).
//
// Chaque onglet de Klocka ouvert par l'équipe sur un ordinateur attend un ordre (une requête qui patiente 25 s, puis
// repart : un onglet caché n'est pas ralenti comme avec un minuteur). « demarrer » ouvre l'écran d'appel au micro
// (AppelMicro) ; « terminer » le raccroche. L'onglet dit au serveur où il en est, et le portable l'affiche
// (server/enregistrer-appel.js). Rien ne coûte : la transcription est celle du mode appel, au moment de l'appel.

import { useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { EVT_APPEL_MICRO_FINI, appelMicro, terminerAppelMicro } from "@/lib/appel-micro";

const ONGLET = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `o-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const rapport = (etat, message = null) => base44.request("POST", "/api/appel-distant/rapport", { body: { onglet: ONGLET, etat, message } }).catch(() => {});

export function useTelecommandeAppel(actif) {
  useEffect(() => {
    if (!actif) return undefined;
    let fini = false;
    let pilote = false; // un enregistrement lancé depuis le portable est en cours dans cet onglet
    const surFini = (e) => {
      if (!pilote) return;
      pilote = false;
      const echec = e?.detail?.echec || null;
      rapport(echec ? "echec" : "fini", echec);
    };
    window.addEventListener(EVT_APPEL_MICRO_FINI, surFini);
    (async () => {
      while (!fini) {
        try {
          const r = await base44.request("GET", `/api/appel-distant/ordre?onglet=${encodeURIComponent(ONGLET)}`);
          const o = r?.ordre;
          if (fini || !o) continue;
          if (o.type === "demarrer") { pilote = true; appelMicro({ sens: "entrant" }); rapport("en_cours"); }
          else if (o.type === "terminer") terminerAppelMicro();
        } catch {
          // Serveur qui redémarre, réseau coupé : on réessaie un peu plus tard.
          await new Promise((ok) => setTimeout(ok, 5000));
        }
      }
    })();
    return () => { fini = true; window.removeEventListener(EVT_APPEL_MICRO_FINI, surFini); };
  }, [actif]);
}
