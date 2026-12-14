import { useEffect, useRef, useState } from "react";

// L'apport suit le prix de revient (3 déc. 2026, Jules : « que le montant de l'apport dans le simulateur se calcule
// automatiquement sur le prix de revient ; quand on baisse le prix FAI négocié, ça fait baisser le prix de revient et
// le montant de l'apport s'ajuste pas »). L'apport se lit comme une part du prix de revient : bouger le prix (ou un
// frais) garde la part et recalcule les euros ; toucher l'apport fixe une nouvelle part.
//
// `memo` : { part, prixRevient, apport } tel qu'au dernier passage. `prixRevient: null` veut dire « part imposée » :
// l'apport en euros n'a pas encore été posé, on le tire de la part.
export const PART_APPORT_PAR_DEFAUT = 0.15;

// Les derniers montants posés par le suivi (`nos`) ne comptent pas comme une saisie (14 déc. 2026, Jules : « quand on
// change le prix négocié FAI, ça ne change pas le montant de l'apport ») : un curseur tiré vite rend parfois l'écran
// avec le nouveau prix et un apport d'un cran plus tôt ; pris pour une retouche, il refixait la part à chaque cran et
// l'apport ne bougeait presque plus (63 € pour 10 000 € de prix). Tant que le curseur bouge, l'écran peut garder
// l'apport de départ : il reste donc connu (le premier de `nos`) jusqu'à la prochaine vraie retouche.
const NOS_MAX = 200;

export function apportSuivant(memo, prixRevient, apport) {
  if (!(prixRevient > 0)) return { memo, apport, suit: false };
  if (memo && memo.prixRevient === prixRevient && memo.apport === apport) return { memo, apport, suit: false };
  const nos = memo?.nos || [];
  const garder = (euros) => (nos.includes(euros) ? nos : [nos[0], ...nos.slice(1).slice(-(NOS_MAX - 2)), euros].filter((x) => x != null));
  // Part imposée : l'apport en euros en découle, ce n'est pas un suivi (rien à enregistrer).
  if (memo && memo.prixRevient == null) {
    const euros = Math.round(memo.part * prixRevient);
    return { memo: { part: memo.part, prixRevient, apport: euros, nos: garder(euros) }, apport: euros, suit: false };
  }
  // Premier passage, ou l'apport a été changé (à la main, ou par un chargement) : il donne la nouvelle part.
  if (!memo || (memo.apport !== apport && !nos.includes(apport))) {
    return { memo: { part: apport / prixRevient, prixRevient, apport, nos: [apport] }, apport, suit: false };
  }
  // Le prix de revient a bougé (ou l'apport affiché est un des nôtres, en retard) : l'apport garde sa part.
  const euros = Math.round(memo.part * prixRevient);
  return { memo: { part: memo.part, prixRevient, apport: euros, nos: garder(euros) }, apport: euros, suit: euros !== apport };
}

/**
 * Fait suivre l'apport au prix de revient. `onSuit` est appelé quand l'apport a bougé de lui-même (pour l'enregistrer).
 * Rend `imposerPart(part)` : repartir d'une part (15 % pour un bien sans apport posé), et `reprendre()` : l'apport en
 * euros qui vient d'être chargé donne la part, même s'il n'a pas changé.
 */
export function useApportSuitPrixRevient(prixRevient, apport, setApport, { partInitiale = null, onSuit = null } = {}) {
  const memo = useRef(partInitiale != null ? { part: partInitiale, prixRevient: null, apport: null } : null);
  // Force un passage après un chargement qui n'aurait rien changé à l'écran.
  const [tour, setTour] = useState(0);
  useEffect(() => {
    const r = apportSuivant(memo.current, prixRevient, apport);
    memo.current = r.memo;
    if (r.apport !== apport) setApport(r.apport);
    if (r.suit) onSuit?.(r.apport);
  }, [prixRevient, apport, tour]);
  return {
    imposerPart: (part) => { memo.current = { part, prixRevient: null, apport: null }; setTour((t) => t + 1); },
    reprendre: () => { memo.current = null; setTour((t) => t + 1); },
  };
}
