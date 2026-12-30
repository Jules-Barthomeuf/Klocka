import { QueryClient } from '@tanstack/react-query';
import { changeDeCompte, lireAppareil, suivreLectures, viderAppareil } from './garde-appareil.js';

// Revenir sur une page déjà vue ne relit plus tout (18 déc. 2026, Jules : « tout en dessous d'une seconde ») : une donnée
// lue il y a moins de 30 s est montrée telle quelle, sans requête. Avant, chaque page ouverte relisait tout, même ce
// qu'elle venait d'afficher.
// - Pas de staleTime global avant ce jour (21 oct. 2026) : trente requêtes partent d'un initialData ([]), qu'un staleTime
//   rendait « frais » ; elles ne chargeaient plus (l'éditeur de projet ne s'ouvrait plus par ?id=). initialDataUpdatedAt : 0
//   date ces valeurs de départ de 1970 : toujours périmées, elles se chargent comme avant.
// - Une écriture (POST, PUT, PATCH, DELETE vers l'API) périme tout ce qui est gardé : la page suivante relit, comme avant.
//   Les pages déjà à l'écran ne relisent pas d'elles-mêmes pour autant (elles invalident ce qu'elles modifient).
export const FRAIS_MS = 30_000;

/**
 * Pure : une lecture ratée se retente une fois, sauf refus du serveur (4xx : il répondrait pareil). La page attendait une
 * seconde de plus pour rien (29 déc. 2026, Jules : « réduis les temps de chargement au maximum »).
 */
export const reessayer = (echecs, erreur) => {
	const s = Number(erreur?.status) || 0;
	return echecs < 1 && !(s >= 400 && s < 500 && s !== 408 && s !== 429);
};

export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: reessayer,
			staleTime: FRAIS_MS,
			initialDataUpdatedAt: 0,
		},
	},
});

// Les listes gardées sur l'appareil se lisent dès maintenant ; AuthContext les rend une fois la session vérifiée.
lireAppareil();
suivreLectures(queryClientInstance);

// Ce qui part en POST sans rien changer de ce qu'on lit : mesures, pouls, journaux, lectures par filtre.
const SANS_EFFET = [/^\/api\/journal\//, /^\/api\/plateau\/pouls/, /^\/api\/voix\/journal/, /^\/api\/entities\/[^/]+\/filter$/, /\/vu$/, /\/pouls$/, /^\/api\/simulateur\/(activite|ecran\/)/, /^\/api\/visites\//, /^\/api\/ecrans-tombes/,
	// La Prospection prépare et réserve son prochain appel à chaque ouverture : rien de ce que lisent les autres pages.
	/^\/api\/prospection\/mode-appel\/(preparer|reserver|sessions)$/,
	// Un dossier ouvert (29 déc. 2026) : seule sa place dans la liste bouge, et la page Dossiers relit la liste elle-même.
	/^\/api\/preanalyse\/dossiers\/[^/]+\/ouvert$/];

/** Pure : une requête qui change des données lues ailleurs (méthode d'écriture vers l'API, hors mesures). */
export function estEcriture(methode, url) {
	const m = String(methode || 'GET').toUpperCase();
	if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
	let chemin = String(url || '');
	try { chemin = new URL(chemin, 'http://x').pathname; } catch { /* chemin tel quel */ }
	if (!chemin.startsWith('/api/')) return false;
	return !SANS_EFFET.some((r) => r.test(chemin));
}

if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !window.fetch.__klocka) {
	const original = window.fetch.bind(window);
	const enveloppe = async (entree, init) => {
		try {
			const url = typeof entree === 'string' ? entree : entree?.url;
			// Vidé avant la requête : la déconnexion quitte la page dès sa réponse.
			if (changeDeCompte(init?.method || entree?.method || 'GET', new URL(url, window.location.origin).pathname)) await viderAppareil();
		} catch { /* la garde ne casse jamais la requête */ }
		const rep = await original(entree, init);
		try {
			const methode = init?.method || (typeof entree === 'object' && entree?.method) || 'GET';
			const url = typeof entree === 'string' ? entree : entree?.url;
			if (rep.ok && estEcriture(methode, url)) queryClientInstance.invalidateQueries({ refetchType: 'none' });
		} catch { /* la mesure ne casse jamais la requête */ }
		return rep;
	};
	enveloppe.__klocka = true;
	window.fetch = enveloppe;
}
