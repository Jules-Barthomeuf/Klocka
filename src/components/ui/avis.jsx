import React from "react";
import { toast as sonner, Toaster as SonnerToaster } from "sonner";
import { Check, CircleAlert, TriangleAlert, Info, LoaderCircle, X } from "lucide-react";
import { J } from "@/design/jetons";

// Les avis de l'application : depuis le 6 déc. 2026, une pilule en bas au centre (voir Avis) ; avant, la pilule en haut au
// centre, quand quelque chose s'est passé (un dossier transféré, un message
// reçu, une notification). Depuis le 9 oct. 2026, exactement la pilule des
// « boîtes connectées » du Dashboard : même hauteur, même texte, le petit
// point à gauche (vert, ambre ou rouge selon le ton), la phrase à droite,
// et une petite croix en haut à gauche pour la fermer. Depuis le 10 oct.,
// toutes de la même largeur, sur une ligne : un texte trop long finit par
// « … » et se lit sur deux lignes au survol.
//
// Tout passe par sonner pour l'empilement et les minuteurs ; le dessin est à
// nous. Les pages importent `toast` depuis ce fichier, pas depuis sonner :
// l'API est la même (`toast.success(titre, { description })`), le dessin est
// celui de Klocka.

const TONS = {
  succes: { teinte: J["vert"], Icone: Check, mot: "Succès" },
  erreur: { teinte: J["alerte"], Icone: CircleAlert, mot: "Erreur" },
  avertissement: { teinte: J["ambre"], Icone: TriangleAlert, mot: "Avertissement" },
  information: { teinte: J["vert"], Icone: Info, mot: "Information" },
  en_cours: { teinte: J["ardoise"], Icone: LoaderCircle, mot: "En cours" },
};

const DUREES = { erreur: 7000, avertissement: 6000, en_cours: Infinity };
const dureeDe = (ton, d) => (d != null ? d : DUREES[ton] != null ? DUREES[ton] : 4500);

/**
 * Un avis : la pilule des « boîtes connectées » (BoiteMail), à l'identique :
 * le point de 7 px, la phrase en 13,5 px, une précision éventuelle à la
 * suite, plus pâle, sur la même ligne, et « Voir » en lien quand il y a
 * quelque chose à ouvrir. La croix en haut à gauche, ou un clic sur la
 * pilule (hors du lien), la referme.
 *
 * @param {{ton?:string, titre:React.ReactNode, description?:React.ReactNode,
 *   action?:{mot:string, faire:Function}, duree?:number, progression?:number,
 *   onFermer?:Function}} p
 * `poser` accepte aussi `surFermeture` : appelé quand la personne ferme
 * l'avis, pour qu'un suivi en cours ne le repose pas aussitôt.
 */
// Le texte d'un avis : une ligne, puis au survol sa vraie hauteur, mesurée, animée comme une case du tableau du Bail
// (6 déc. 2026, Jules : « que ça s'ouvre comme une ligne de plus de deux lignes dans le Bail ; le même effet ») :
// max-height de la hauteur mesurée, 650 ms, la courbe lente au départ et à l'arrivée (DeuxLignes, AnalysePieces.jsx).
const HAUT_UNE_LIGNE = 20;
function TexteQuiSOuvre({ ouvert, children }) {
  const ref = React.useRef(null);
  const [plein, setPlein] = React.useState(null);
  React.useLayoutEffect(() => {
    const h = ref.current?.scrollHeight || null;
    if (h !== plein) setPlein(h);
  });
  return (
    <span ref={ref} className="block min-w-0 flex-1 overflow-hidden"
      style={{ maxHeight: ouvert ? (plein || 200) : HAUT_UNE_LIGNE, transition: "max-height 650ms cubic-bezier(0.45, 0, 0.25, 1)" }}>
      {children}
    </span>
  );
}

export function Avis({ ton = "information", titre, description = null, action = null, progression = null, onFermer = null, ouvert = false, onSurvol = null }) {
  const { mot } = TONS[ton] || TONS.information;
  // La pilule en bas au centre (6 déc. 2026, Jules, planche « La notification », variante B ; « pas le petit point vert ;
  // Voir du même style que Rejouer ») : `surface-pleine`, liseré `bord-doux`, toute ronde, 46 px ; le titre en `encre`, la
  // précision à la suite en `ardoise`, sur une ligne, entière au survol ; l'action en pastille `ctl` pleine (13 px, 28 px de haut) ; la croix sans fond à
  // droite. Pas de point de couleur : seul un avis en cours garde sa roue qui tourne, une erreur son icône rouge.
  return (
    <div className="relative flex w-full justify-center">
      <div
        role="status"
        aria-label={typeof titre === "string" ? `${mot} : ${titre}` : mot}
        onMouseEnter={() => onSurvol?.(true)}
        onMouseLeave={() => onSurvol?.(false)}
        className="relative flex min-h-[46px] max-w-[min(560px,calc(100vw-24px))] cursor-default items-center gap-2.5 rounded-[23px] border border-bord-doux bg-surface-pleine py-[11px] pl-4 pr-2 text-[14px] leading-[20px] text-encre shadow-[0_18px_40px_rgb(0_0_0/0.35)]"
      >
        {ton === "en_cours" && <LoaderCircle className="h-3.5 w-3.5 flex-none animate-spin text-ardoise" />}
        {ton === "erreur" && <CircleAlert className="h-4 w-4 flex-none text-alerte" />}
        <TexteQuiSOuvre ouvert={ouvert}>
          {titre}
          {description && <span className="text-ardoise"> · {description}</span>}
        </TexteQuiSOuvre>
        {action && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); action.faire?.(); onFermer?.(); }}
            className="inline-flex h-7 flex-none items-center rounded-full bg-ctl px-3 text-[13px] text-encre transition-colors hover:bg-seg-on"
          >
            {action.mot}
          </button>
        )}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onFermer?.(); }}
          aria-label="Fermer la notification"
          className="grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise transition-colors hover:text-encre"
          style={{ background: "transparent" }}
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
        {progression != null && (
          <span className="absolute inset-x-4 bottom-0 h-px origin-left bg-encre/60" style={{ transform: `scaleX(${Math.max(0, Math.min(1, progression))})` }} />
        )}
      </div>
    </div>
  );
}

// Le bouton s'écrit `{ mot, faire }` chez nous, `{ label, onClick }` chez
// sonner : les pages déjà écrites utilisent la seconde forme, on accepte les
// deux.
const boutonDe = (a) => (a ? { mot: a.mot || a.label, faire: a.faire || a.onClick } : null);

let compteur = 0;

/**
 * Pose un avis. Rend l'identifiant sonner, pour le remplacer ou le fermer.
 * Au survol, l'avis est reposé ouvert (deux lignes) sous le même identifiant :
 * sonner ne remesure une hauteur que quand le contenu change, et la pile fait
 * ainsi place à la seconde ligne au lieu de la chevaucher.
 */
export function poser(ton, titre, o = {}) {
  const duree = dureeDe(ton, o.duration);
  const cle = o.id ?? `avis-${(compteur += 1)}`;
  // Un avis qui se referme (croix, clic, minuteur) ne revient pas parce que la souris le quitte.
  let ferme = false;
  const clore = () => { ferme = true; };
  const rendre = (ouvert) => (ferme ? cle : sonner.custom(
    (id) => (
      <Avis
        ton={ton}
        titre={titre}
        description={o.description}
        action={boutonDe(o.action)}
        duree={duree}
        progression={o.progression}
        ouvert={ouvert}
        onSurvol={(v) => { if (v !== ouvert) rendre(v); }}
        onFermer={() => { clore(); o.surFermeture?.(); sonner.dismiss(id); }}
      />
    ),
    // `surFin` (23 nov. 2026) : l'avis parti de lui-même, sans geste (le compte rendu d'un transfert va alors dans « À faire »).
    { id: cle, duration: duree, className: o.className, position: o.position, onDismiss: clore, onAutoClose: () => { clore(); o.surFin?.(); } },
  ));
  return rendre(false);
}

/** Les cinq tons, nommés en français. */
export const avis = {
  succes: (titre, o) => poser("succes", titre, o),
  erreur: (titre, o) => poser("erreur", titre, o),
  avertissement: (titre, o) => poser("avertissement", titre, o),
  information: (titre, o) => poser("information", titre, o),
  enCours: (titre, o) => poser("en_cours", titre, o),
  fermer: (id) => sonner.dismiss(id),
};

/** La même chose sous les noms de sonner, pour les pages déjà écrites. */
export const toast = Object.assign((titre, o) => poser("information", titre, o), {
  success: avis.succes,
  error: avis.erreur,
  warning: avis.avertissement,
  info: avis.information,
  message: avis.information,
  loading: avis.enCours,
  custom: sonner.custom,
  dismiss: sonner.dismiss,
});

/**
 * Le calque qui empile les avis : en bas au centre depuis le 6 déc. 2026 (Jules, variante B), à 20 px du bas ; les
 * cartes du simulateur restent en bas à droite. Au téléphone, au-dessus de la barre du bas.
 * `?essai-notification` dans l'adresse pose un avis d'essai qui reste jusqu'à ce qu'on le ferme.
 */
export function Toaster(props) {
  React.useEffect(() => {
    if (typeof window === "undefined" || !new URLSearchParams(window.location.search).has("essai-notification")) return;
    const t = setTimeout(() => poser("succes", "Dossier transféré à Maxime", { description: "KFC · Lyon 2e, avec ses 14 pièces de la Data Room.", action: { mot: "Voir le dossier", faire: () => {} }, duration: Infinity }), 600);
    return () => clearTimeout(t);
  }, []);
  return <SonnerToaster position="bottom-center" gap={10} offset={20} style={{ "--width": "min(560px, calc(100vw - 24px))" }} mobileOffset={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))", left: 12, right: 12 }} toastOptions={{ unstyled: true }} {...props} />;
}
