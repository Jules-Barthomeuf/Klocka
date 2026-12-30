// Les pages se chargent avant qu'on clique (21 oct. 2026, Jules : « sur la version live, naviguer entre les pages est
// super lent »). Chaque page est un morceau à part (React.lazy) : le premier passage le téléchargeait au clic, derrière
// un écran d'attente. On les charge en fond après l'ouverture (celles du menu), et une page au survol de son lien.
// Rien sur une connexion lente ou en mode économie de données : la page se chargera au clic, comme avant.

import { base44 } from "@/api/base44Client";
import { queryClientInstance } from "@/lib/query-client";

const chargeurs = import.meta.glob("../pages/*.jsx");
const faits = new Set();
// Les entrées du menu dont la clé n'est pas le nom de la page (15 nov. 2026) : sans elles, le CRM et les Outils ne se
// téléchargeaient ni en fond ni au survol, et le premier clic attendait leur morceau.
// Et les pages dont le fichier porte un autre nom que la page (src/pages.config.js, 29 déc. 2026).
const PAGE_DE = { CRM: "CrmTwenty", KData: "Outils", ALX: "ALXDemarchage", ALXAtelier: "ALX", Cerveau: "Intelligence" };
const nomDePage = (cle) => PAGE_DE[cle] || cle;
// Au survol, ce que la page lira d'abord part aussi : la barre du CRM (src/lib/crm-barre.js), les chiffres du Suivi des
// appels (src/lib/suivi-appels-requete.js) et de l'Usage (src/lib/suivi-usage-requete.js).
const DONNEES = {
  CrmTwenty: () => Promise.all([import("@/lib/crm-barre"), import("@/lib/query-client")]).then(([b, q]) => b.prechargerBarreCrm(q.queryClientInstance)),
  SuiviAppels: () => Promise.all([import("@/lib/suivi-appels-requete"), import("@/lib/query-client")]).then(([s, q]) => s.prechargerSuiviAppels(q.queryClientInstance)),
  // La facture de la page Coûts IA, telle qu'elle la demande à l'ouverture (sept jours et les sept d'avant).
  CoutsIA: () => queryClientInstance.prefetchQuery({ queryKey: ["couts-anthropic", 14], queryFn: () => base44.request("GET", "/api/monitoring/couts-anthropic?jours=14"), staleTime: 5 * 60_000 }),
  Prospection: () => queryClientInstance.prefetchQuery({ queryKey: ["agent-ia-listes"], queryFn: () => base44.request("GET", "/api/prospection/agent-ia/listes"), staleTime: 30_000 }),
  Monitoring: () => Promise.all([import("@/lib/suivi-usage-requete"), import("@/lib/query-client")]).then(([s, q]) => s.prechargerUsage(q.queryClientInstance)),
};
const donneesLues = new Map();

const connexionLente = () => {
  const c = typeof navigator !== "undefined" ? navigator.connection : null;
  return !!c && (c.saveData || /(^|-)2g|3g/.test(String(c.effectiveType || "")));
};

/** Télécharge le morceau d'une page (une fois), sans l'afficher. */
export function precharger(cle) {
  const page = nomDePage(cle);
  const f = chargeurs[`../pages/${page}.jsx`];
  if (!f) return;
  if (!faits.has(page)) {
    faits.add(page);
    f().catch(() => faits.delete(page));
  }
}

/** Au survol d'un lien : le morceau de la page, et ses premières données (au plus une fois toutes les 30 s). */
export function prechargerAuSurvol(cle) {
  precharger(cle);
  const page = nomDePage(cle);
  if (!DONNEES[page] || Date.now() - (donneesLues.get(page) || 0) < 30_000) return;
  donneesLues.set(page, Date.now());
  DONNEES[page]().catch(() => {});
}

/**
 * `faire` une fois que la page ouverte a fini de lire ses données depuis `calme` ms, au plus tard à `max` (29 déc. 2026,
 * Jules : « réduis les temps de chargement au maximum »). Rend de quoi l'annuler. Rien sur une connexion lente.
 */
export function auCalme(faire, { calme = 1000, max = 15_000 } = {}) {
  if (connexionLente()) return () => {};
  const debut = Date.now();
  let calmeDepuis = null;
  const t = setInterval(() => {
    const m = Date.now();
    calmeDepuis = queryClientInstance.isFetching() > 0 ? null : calmeDepuis ?? m;
    if ((calmeDepuis == null || m - calmeDepuis < calme) && m - debut < max) return;
    clearInterval(t);
    faire();
  }, 200);
  return () => clearInterval(t);
}

/**
 * Les pages données, une à une quand le navigateur est libre, une fois au calme : à heure fixe, 2,5 s après l'ouverture,
 * elles se téléchargeaient et s'exécutaient au milieu du chargement de la page demandée.
 */
export function prechargerEnFond(pages) {
  const file = [...new Set(pages.map(nomDePage))].filter((p) => chargeurs[`../pages/${p}.jsx`]);
  let arrete = false;
  const libre = (cb) => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(cb, { timeout: 2000 }) : setTimeout(cb, 200));
  const suivant = () => { if (arrete || !file.length) return; precharger(file.shift()); libre(suivant); };
  const annuler = auCalme(suivant, { calme: 1500 });
  return () => { arrete = true; annuler(); };
}
