import { queryClientInstance } from "@/lib/query-client";

// Ce que le navigateur garde de la dernière lecture (19 déc. 2026, Jules : « ça prend trop de temps pour charger la
// lecture dans Twenty, vue d'ensemble ») : à l'ouverture, la page montre tout de suite ce qu'elle a vu la dernière fois,
// puis la lecture du serveur le remplace sans message. Les réponses partent avec une douzaine d'autres au chargement et
// attendaient leur tour plus d'une seconde. Gardé par personne, dans ce navigateur seulement.
const qui = () => String(queryClientInstance.getQueryData(["current-user"])?.email || "").toLowerCase();
const cleDe = (nom) => `k-garde-${nom}-${qui()}`;

function lire(nom) {
  try { const v = JSON.parse(localStorage.getItem(cleDe(nom))); return v ?? undefined; } catch { return undefined; }
}
function ecrire(nom, v) {
  try { localStorage.setItem(cleDe(nom), JSON.stringify(v)); } catch { /* stockage plein : la page lira comme avant */ }
}

/** Les options d'un useQuery dont la dernière réponse est gardée : `queryFn` l'écrit, `initialData` la relit (périmée). */
export function avecGarde(nom, queryFn) {
  return {
    queryFn: async (...a) => { const v = await queryFn(...a); if (v && v.ok !== false) ecrire(nom, v); return v; },
    initialData: () => lire(nom),
    initialDataUpdatedAt: 0,
  };
}
