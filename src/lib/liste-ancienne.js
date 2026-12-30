import { useRef } from "react";

const ANCIENNE_MS = 5 * 60_000;

/**
 * La liste montrée datait-elle déjà de plus de cinq minutes à l'ouverture de la page ? Vrai jusqu'à sa relecture : ses
 * montants et ses étapes restent cachés (`data-ancien`), et on ne modifie rien à partir d'elle (29 déc. 2026).
 */
export function useAncienne(luLe) {
  const ouverte = useRef(Date.now());
  return !!luLe && luLe < ouverte.current - ANCIENNE_MS;
}
