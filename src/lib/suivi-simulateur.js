import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { abonner, instantane } from "@/lib/enregistreur";

// Le suivi d'un client sur le simulateur, côté page (10 déc. 2026, Jules : « la notification reste tant qu'il reste sur
// la page et est actif » ; « observer son écran live »). Rien ne tourne pour l'équipe (le serveur l'ignore aussi).
//
// - Le pouls : toutes les 5 secondes tant que la page est visible, avec « actif » si le client a bougé la souris, tapé,
//   touché ou fait défiler dans les 2 dernières minutes. Il rend les consignes de l'écran en direct.
// - Les réglages changés : regroupés après 2 secondes de calme, avec l'avant et l'après (le serveur les nomme).
// - Le départ : la page fermée ou quittée, le client n'est plus là tout de suite (sendBeacon).
// - L'écran : décrit par rrweb seulement pendant qu'un admin regarde, envoyé chaque seconde (server/ecran-direct.js).
//
// Le même suivi sert la page d'un projet (le temps par onglet) et la comparaison de projets (10 déc. 2026) : `lieu`
// simulateur | projet | comparaison ; `vue` est l'onglet ouvert.

const POULS_MS = 5000;
const ACTIF_MS = 2 * 60 * 1000;
const ENVOI_MS = 1000;
const CALME_MS = 2000;

const primitives = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => typeof v === "number" || typeof v === "boolean"));

function partir(session) {
  try {
    const corps = new Blob([JSON.stringify({ type: "depart", session })], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/simulateur/activite", corps)) return;
  } catch { /* on passe au fetch */ }
  fetch("/api/simulateur/activite", { method: "POST", credentials: "include", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "depart", session }) }).catch(() => {});
}

/** La diffusion de l'écran : démarrée et arrêtée par les consignes du serveur. Elle s'abonne à l'enregistreur partagé
 * de l'onglet (src/lib/enregistreur.js), que la visite du client utilise aussi. */
function creerDiffusion(session, surConsignes) {
  let desabonner = null;
  let file = [];
  let minuterie = null;
  let enCours = false;
  const envoyer = async () => {
    if (!desabonner) return;
    const lot = file;
    file = [];
    try {
      const r = await base44.request("POST", `/api/simulateur/ecran/${encodeURIComponent(session)}`, { body: { evenements: lot } });
      surConsignes(r);
    } catch { /* hors ligne : la prochaine consigne dira s'il faut reprendre */ }
  };
  return {
    actif: () => !!desabonner || enCours,
    async demarrer() {
      if (desabonner || enCours) return;
      enCours = true;
      try {
        desabonner = await abonner((e) => { file.push(e); });
        // L'enregistreur tournait peut-être déjà (la visite) : une image complète pour que le lecteur parte de quelque chose.
        await instantane();
        minuterie = setInterval(envoyer, ENVOI_MS);
      } catch { desabonner = null; } finally { enCours = false; }
    },
    async instantane() { await instantane(); },
    arreter() {
      clearInterval(minuterie);
      try { desabonner?.(); } catch { /* déjà arrêté */ }
      desabonner = null;
      file = [];
    },
  };
}

/**
 * Le suivi d'une ouverture du simulateur. Rend les prénoms des admins qui regardent et ont choisi de prévenir (vide
 * sinon) : la page les affiche.
 */
export function useSuiviSimulateur({ actif: suivi, session, vue, projet, parametres = null, lieu = "simulateur", projetId = null }) {
  const [observe, setObserve] = useState([]);
  const derniereAction = useRef(Date.now());
  // Le dernier vrai geste (clic, touche, molette, doigt) : un réglage qui bouge sans geste (l'apport recalculé au
  // chargement d'un projet) n'est pas un choix du client.
  const dernierGeste = useRef(0);
  const etat = useRef({ vue, projet, lieu, projetId });
  etat.current = { vue, projet, lieu, projetId };
  const diffusion = useRef(null);

  // Les consignes du serveur : diffuser ou non, reprendre une image complète, qui regarde.
  const consignes = useRef(() => {});
  consignes.current = (r) => {
    if (!r || !diffusion.current) return;
    setObserve((avant) => {
      const apres = Array.isArray(r.observe) ? r.observe : [];
      return avant.join("|") === apres.join("|") ? avant : apres;
    });
    if (r.diffuser && !diffusion.current.actif()) diffusion.current.demarrer();
    else if (r.diffuser && r.instantane) diffusion.current.instantane();
    else if (!r.diffuser && diffusion.current.actif()) diffusion.current.arreter();
  };

  // Le pouls, l'activité et le départ.
  useEffect(() => {
    if (!suivi || !session) return undefined;
    diffusion.current = creerDiffusion(session, (r) => consignes.current(r));
    const bouger = (e) => { derniereAction.current = Date.now(); if (e.type !== "pointermove" && e.type !== "scroll") dernierGeste.current = Date.now(); };
    const evts = ["pointermove", "pointerdown", "keydown", "wheel", "scroll", "touchstart"];
    for (const e of evts) window.addEventListener(e, bouger, { passive: true, capture: true });
    const battre = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await base44.request("POST", "/api/simulateur/activite", { body: { type: "pouls", session, actif: Date.now() - derniereAction.current < ACTIF_MS, vue: etat.current.vue, projet: etat.current.projet, projet_id: etat.current.projetId, lieu: etat.current.lieu } });
        consignes.current(r);
      } catch { /* hors ligne */ }
    };
    const t = setInterval(battre, POULS_MS);
    const premier = setTimeout(battre, 800);
    const quitter = () => partir(session);
    window.addEventListener("pagehide", quitter);
    return () => {
      clearInterval(t);
      clearTimeout(premier);
      for (const e of evts) window.removeEventListener(e, bouger, { capture: true });
      window.removeEventListener("pagehide", quitter);
      diffusion.current?.arreter();
      diffusion.current = null;
      partir(session);
    };
  }, [suivi, session]);

  // L'ouverture et chaque onglet ouvert (l'historique des vues ; le temps par onglet vient du pouls).
  useEffect(() => {
    if (!suivi || !session) return;
    base44.request("POST", "/api/simulateur/activite", { body: { type: "vue", session, vue, projet, projet_id: projetId, lieu } }).catch(() => {});
  }, [suivi, session, vue]);

  // Les réglages changés : la base se pose au premier rendu et à chaque changement de projet (un projet chargé n'est pas
  // un réglage du client) ; ensuite, après 2 secondes de calme, ce qui a bougé part avec l'avant et l'après.
  const base = useRef(null);
  const projetBase = useRef(projet);
  const cle = JSON.stringify(primitives(parametres));
  useEffect(() => {
    if (!suivi || !session || !parametres) return undefined;
    const valeurs = JSON.parse(cle);
    if (!base.current || projetBase.current !== projet) {
      base.current = valeurs;
      projetBase.current = projet;
      return undefined;
    }
    const t = setTimeout(() => {
      const avant = base.current || {};
      const changements = Object.keys(valeurs).filter((k) => valeurs[k] !== avant[k]).map((k) => ({ cle: k, avant: avant[k] ?? null, apres: valeurs[k] }));
      base.current = valeurs;
      if (Date.now() - dernierGeste.current > CALME_MS + 4000) return;
      if (changements.length) base44.request("POST", "/api/simulateur/activite", { body: { type: "reglages", session, changements } }).catch(() => {});
    }, CALME_MS);
    return () => clearTimeout(t);
  }, [suivi, session, cle, projet]);

  return observe;
}

/** La comparaison : les projets mis côte à côte, la préférence, le rendez-vous demandé (server/simulateur-suivi.js). */
export function noterComparaison(session, donnees) {
  return base44.request("POST", "/api/simulateur/activite", { body: { type: "comparaison", session, ...donnees } }).catch(() => {});
}

/** Un identifiant de session de suivi, tiré une fois par page ouverte. */
export function nouvelleSession() {
  return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
