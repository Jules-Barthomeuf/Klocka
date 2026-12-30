// Les réponses demandées par index.html avant le code de l'application (29 déc. 2026, Jules : « réduis les temps de
// chargement au maximum ») : le compte (/api/auth/me, lu au démarrage par AuthContext et par useCurrentUser) et les
// réglages publics. Chacune sert le nombre de fois prévu, dans les premières secondes, et jamais après une écriture :
// une connexion, un compte modifié se relisent toujours au serveur.

const VALABLE_MS = 10_000;

/** La réponse déjà demandée pour cette lecture (une copie), ou null : à l'appelant de faire la requête. */
export async function reponsePrete(methode, url) {
  if (typeof window === "undefined" || !window.__klockaDepart) return null;
  if (String(methode).toUpperCase() !== "GET") { oublierDepart(); return null; }
  const d = window.__klockaDepart[url];
  if (!d || d.reste <= 0 || performance.now() > VALABLE_MS) return null;
  d.reste -= 1;
  try {
    const rep = await d.p;
    // Un serveur qui redémarre : la requête ordinaire, et ses reprises, prennent la suite.
    return rep.status >= 500 ? null : rep.clone();
  } catch {
    return null;
  }
}

/** Jette ce qui reste : après une écriture, plus rien d'avance n'est sûr. */
export function oublierDepart() { if (typeof window !== "undefined") window.__klockaDepart = null; }
