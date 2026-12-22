import { useAuthPeutEtre } from "@/lib/AuthContext";
import { vueDe } from "@/lib/vue";

// Un moteur, deux noms à l'écran (10 nov. 2026, Jules : « je ne veux pas que l'on voie Assistant KPartners en
// admin et Assistant Klocka en partie mandataires ») : l'équipe Klocka voit l'Assistant Klocka, les mandataires
// du réseau (et l'admin en Vue Mandataire) l'Assistant KPartners. Jamais Haka ni AK côté mandataire.

// Klock côté équipe (21 déc. 2026, demande de Nora, oui de Jules) : le nom et la tête du personnage du Feedback. Les clients
// gardent « Assistant Klocka », les mandataires « Assistant KPartners ».
export const NOM_EQUIPE = "Klock";
export const NOM_KLOCKA = "Assistant Klocka";
export const NOM_KPARTNERS = "Assistant KPartners";

/** Pure : le nom de l'assistant dans une vue ("admin" | "client" | "mandataire"). */
export function nomAssistant(vue) {
  if (vue === "mandataire") return NOM_KPARTNERS;
  return vue === "admin" ? NOM_EQUIPE : NOM_KLOCKA;
}

/** Pure : le nom avec son article en tête de phrase (« Klock », « L'Assistant KPartners »). */
export const avecArticle = (nom) => (nom === NOM_EQUIPE ? nom : `L'${nom}`);

/** Le nom de l'assistant pour la vue de la personne connectée (sans erreur hors du fournisseur d'authentification). */
export function useNomAssistant() {
  const auth = useAuthPeutEtre();
  return nomAssistant(vueDe(auth?.user));
}

/** Pure : « l'IA » devient « Klock » pour l'équipe (22 déc. 2026, Jules : « je veux qu'il devienne notre Assistant IA ») ;
 *  les mandataires et les clients gardent « l'IA », qui ne leur nomme personne. */
export function direIA(texte, vue) {
  if (vue !== "admin" || typeof texte !== "string") return texte;
  return texte.replace(/\bl['’]IA\b/g, NOM_EQUIPE).replace(/\bL['’]IA\b/g, NOM_EQUIPE).replace(/\bRésumé IA\b/g, `Résumé de ${NOM_EQUIPE}`);
}

/** La même chose pour la personne connectée. */
export function useDireIA() {
  const auth = useAuthPeutEtre();
  const vue = vueDe(auth?.user);
  return (texte) => direIA(texte, vue);
}
