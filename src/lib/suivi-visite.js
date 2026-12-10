import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { abonner } from "@/lib/enregistreur";

// La visite d'un client, sur toute la plateforme (10 déc. 2026, Jules : « voir le détail des pages consultées, ce qu'il
// a vu, presque voir son écran ; le client ne doit pas le savoir »). Rien ne s'affiche ; seuls les clients sont suivis
// (le serveur écarte l'équipe, les mandataires, « en tant que » et le mode présentation).
//
// - La visite : une par onglet, reprise si l'onglet revient dans les 30 minutes (sessionStorage).
// - Les pages : chaque changement d'adresse ; le pouls (15 s, page visible) compte le temps actif de la page ouverte.
// - L'écran : rrweb (la page décrite, pas filmée ; mots de passe masqués), compressé et envoyé toutes les 10 secondes ;
//   le dernier morceau part à la fermeture. Plafond : 90 minutes ou 60 000 événements par visite.

const CLE = "klocka_visite";
const REPRISE_MS = 30 * 60 * 1000;
const POULS_MS = 15000;
const ACTIF_MS = 2 * 60 * 1000;
const ENVOI_MS = 10000;
const MAX_MS = 90 * 60 * 1000;
const MAX_EVENEMENTS = 60000;

function visiteCourante() {
  try {
    const v = JSON.parse(sessionStorage.getItem(CLE) || "null");
    if (v?.id && Date.now() - Number(v.vu || 0) < REPRISE_MS) { sessionStorage.setItem(CLE, JSON.stringify({ ...v, vu: Date.now() })); return v.id; }
  } catch { /* stockage indisponible : une nouvelle visite */ }
  const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try { sessionStorage.setItem(CLE, JSON.stringify({ id, vu: Date.now() })); } catch { /* idem */ }
  return id;
}

const toucher = () => { try { const v = JSON.parse(sessionStorage.getItem(CLE) || "null"); if (v) sessionStorage.setItem(CLE, JSON.stringify({ ...v, vu: Date.now() })); } catch { /* idem */ } };

async function envoyerMorceau(visite, lot) {
  if (!lot.length) return;
  try {
    const brut = new Blob([JSON.stringify(lot)], { type: "application/json" });
    const gz = typeof CompressionStream !== "undefined" ? await new Response(brut.stream().pipeThrough(new CompressionStream("gzip"))).blob() : null;
    await fetch(`/api/visites/${encodeURIComponent(visite)}/ecran?evenements=${lot.length}`, { method: "POST", credentials: "include", headers: { "Content-Type": gz ? "application/octet-stream" : "text/plain" }, body: gz || JSON.stringify(lot) });
  } catch { /* hors ligne : ce morceau est perdu, la suite continue */ }
}

/** Le suivi de la visite, monté une fois dans le cadre de l'application. */
export function useSuiviVisite(actif) {
  const { pathname, search } = useLocation();
  const visite = useRef(null);
  if (actif && !visite.current) visite.current = visiteCourante();

  // Les pages.
  useEffect(() => {
    if (!actif || !visite.current) return;
    toucher();
    base44.request("POST", "/api/visites/activite", { body: { type: "page", visite: visite.current, page: `${pathname}${search}` } }).catch(() => {});
  }, [actif, pathname, search]);

  // Le pouls, l'écran et la fermeture.
  useEffect(() => {
    if (!actif || !visite.current) return undefined;
    const id = visite.current;
    let derniereAction = Date.now();
    const bouger = () => { derniereAction = Date.now(); };
    const evts = ["pointermove", "pointerdown", "keydown", "wheel", "scroll", "touchstart"];
    for (const e of evts) window.addEventListener(e, bouger, { passive: true, capture: true });
    const battre = () => {
      if (document.visibilityState !== "visible") return;
      toucher();
      base44.request("POST", "/api/visites/activite", { body: { type: "pouls", visite: id, actif: Date.now() - derniereAction < ACTIF_MS } }).catch(() => {});
    };
    const tPouls = setInterval(battre, POULS_MS);

    let file = [];
    let total = 0;
    let fini = false;
    let desabonner = null;
    const debut = Date.now();
    const vider = () => { const lot = file; file = []; return envoyerMorceau(id, lot); };
    abonner((e) => {
      if (fini) return;
      file.push(e);
      total += 1;
      if (total >= MAX_EVENEMENTS || Date.now() - debut > MAX_MS) { fini = true; vider(); desabonner?.(); }
    }).then((d) => { if (fini) d(); else desabonner = d; });
    const tEnvoi = setInterval(vider, ENVOI_MS);
    // À la fermeture : le dernier morceau en clair (pas le temps de compresser), s'il tient dans une requête « keepalive ».
    const quitter = () => {
      const lot = file;
      file = [];
      if (!lot.length) return;
      const corps = JSON.stringify(lot);
      if (corps.length > 60000) return;
      try { fetch(`/api/visites/${encodeURIComponent(id)}/ecran?evenements=${lot.length}`, { method: "POST", credentials: "include", keepalive: true, headers: { "Content-Type": "text/plain" }, body: corps }); } catch { /* perdu */ }
    };
    window.addEventListener("pagehide", quitter);
    return () => {
      clearInterval(tPouls);
      clearInterval(tEnvoi);
      for (const e of evts) window.removeEventListener(e, bouger, { capture: true });
      window.removeEventListener("pagehide", quitter);
      fini = true;
      vider();
      desabonner?.();
    };
  }, [actif]);
}
