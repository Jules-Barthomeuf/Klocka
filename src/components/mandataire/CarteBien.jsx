import React from "react";
import { Trash2 } from "lucide-react";
import { Statut, TRANSPARENT } from "@/components/mandataire/elements";
import { PastilleExemple, PastilleTest, euros } from "@/components/mandataire/kit";
import { PointNouveau } from "@/components/conversations/DossiersMandataire";
import { PageDessinee, initialesDe, nomEtSous, trait } from "@/components/preanalyse/CarteDossier";
import { NB_ETAPES_VISIBLES, etapeFaite, etapesVisibles, rangVisible } from "@/lib/biens-mandataire";
import { estLocation } from "@/lib/location";

// La carte d'un bien dans Mes biens (3 déc. 2026, Jules : « redesigne Mes biens dans K Partners, c'est juste des cartes
// sans rien ; prends le style des cartes de Dossiers côté admin, avec les trucs animés, et ça change selon les étapes »).
// Le dessin de la carte d'un dossier (components/preanalyse/CarteDossier.jsx) : le nom en gras à gauche, une page
// penchée à droite qui sort de la carte au survol. La page dit l'étape du bien, et au survol son geste se joue : la
// visite se coche, le prix se place dans la fourchette, le mandat se signe, les pièces arrivent, la meilleure offre
// ressort, le tampon Vendu se pose. L'accent est celui de l'espace (pervenche côté K Partners, jamais le vert Klocka).

// Les mouvements au survol : lents et doux, comme la page ; rien ne bouge pour qui a demandé moins d'animations.
const DOUX = "transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";
const delai = (i) => ({ transitionDelay: `${120 + i * 110}ms` });

/** Pure : la première photo du bien prise à la visite (pas un document photographié). */
export function photoDuBien(b) {
  const photos = b?.proprietaire?.biens?.visite?.photos || [];
  return photos.find((p) => p?.url && ["photo", "visite", "facade", "façade"].includes(String(p.quoi || "photo").toLowerCase()))?.url || null;
}

function Photo({ src, hauteur = "h-[60px]" }) {
  return src
    ? <img src={src} alt="" loading="lazy" draggable={false} className={`block ${hauteur} w-full flex-none rounded-[5px] object-cover`} onError={(e) => { e.currentTarget.style.display = "none"; }} />
    : (
      // Sans photo : une devanture dessinée, son store rayé et sa porte.
      <span className={`relative block ${hauteur} w-full flex-none overflow-hidden rounded-[5px] bg-menthe/20`}>
        <span className="absolute inset-x-0 top-0 flex h-[14px]">{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`flex-1 ${i % 2 ? "bg-menthe/30" : "bg-menthe"}`} />)}</span>
        <span className="absolute bottom-0 left-[14%] h-[55%] w-[46%] rounded-t-[3px] bg-[rgb(var(--p)/0.10)]" />
        <span className="absolute bottom-0 right-[14%] h-[60%] w-[18%] rounded-t-[3px] bg-[rgb(var(--p)/0.22)]" />
      </span>
    );
}

/**
 * La page dessinée d'une étape du bien. Visite : la photo et la liste qu'on coche ; Avis de valeur : le prix dans sa
 * fourchette ; Mandat : les clauses et la signature ; Mise en vente : les pièces de la Data room ; Offres : les offres
 * reçues, la meilleure devant ; Vente : le tampon.
 */
function PageBien({ etape, photo, location }) {
  switch (etape) {
    case "estimation":
      return (
        <>
          <span className="block h-[6px] w-[56%] rounded-full bg-[rgb(var(--p))]" />
          <span className="mt-1 block h-[11px] w-[62%] rounded-full bg-[rgb(var(--p)/0.55)]" />
          {/* La fourchette, et le prix qui s'y place. */}
          <span className="relative mt-2 block h-[8px] w-full rounded-full bg-[rgb(var(--p)/0.10)]">
            <span className="absolute inset-y-0 left-[22%] right-[26%] rounded-full bg-menthe/45" />
            <span className={`absolute top-1/2 h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[rgb(var(--k-surface-pleine-rgb))] bg-menthe left-[30%] group-hover:left-[58%] ${DOUX}`} style={delai(0)} />
          </span>
          <span className="flex justify-between">{trait("18%")}{trait("18%")}</span>
          {trait("78%")}
          {trait("60%")}
        </>
      );
    case "mandat":
      return (
        <>
          <span className="block h-[6px] w-[48%] rounded-full bg-[rgb(var(--p))]" />
          {[86, 74, 80].map((l, i) => (
            <span key={i} className="flex items-center gap-1.5">
              <span className="block h-[7px] w-[7px] flex-none rounded-[2px] bg-[rgb(var(--p)/0.30)]" />
              {trait(`${l}%`)}
            </span>
          ))}
          {trait("64%")}
          {/* La signature se trace au survol. */}
          <svg viewBox="0 0 80 22" className="ml-auto mt-1 h-5 w-[52%] text-menthe" fill="none" aria-hidden="true">
            <path d="M2 16c6-10 10-12 12-6s-3 9 2 6 7-12 11-10-2 10 3 9 6-8 10-7 1 6 5 5 8-4 12-4 8 2 11 1" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
              pathLength="100" strokeDasharray="100" className="[stroke-dashoffset:45] group-hover:[stroke-dashoffset:0] transition-[stroke-dashoffset] duration-[900ms] ease-out motion-reduce:transition-none" style={{ transitionDelay: "150ms" }} />
          </svg>
        </>
      );
    case "dataroom":
      return (
        <>
          <span className="block h-[6px] w-[52%] rounded-full bg-[rgb(var(--p))]" />
          {/* Les pièces : deux déjà là, les autres arrivent au survol. */}
          <span className="grid grid-cols-3 gap-1.5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className="relative flex h-[30px] flex-col justify-end gap-[3px] rounded-[4px] bg-[rgb(var(--p)/0.06)] p-1">
                <span className="block h-[3px] w-[80%] rounded-full bg-[rgb(var(--p)/0.18)]" />
                <span className="block h-[3px] w-[55%] rounded-full bg-[rgb(var(--p)/0.12)]" />
                <span className={`absolute right-1 top-1 h-[8px] w-[8px] rounded-full ${i < 2 ? "bg-menthe" : `bg-[rgb(var(--p)/0.14)] group-hover:bg-menthe ${DOUX}`}`} style={i < 2 ? undefined : delai(i - 2)} />
              </span>
            ))}
          </span>
          {trait("74%")}
          {trait("58%")}
        </>
      );
    case "offre":
      return (
        <>
          <span className="block h-[6px] w-[44%] rounded-full bg-[rgb(var(--p))]" />
          {/* Les offres reçues ; la meilleure ressort au survol. */}
          {[{ l: "62%", m: true }, { l: "48%" }, { l: "40%" }].map((o, i) => (
            <span key={i} className={`flex items-center gap-1.5 rounded-[5px] px-1.5 py-1 ${o.m ? `bg-[rgb(var(--p)/0.05)] group-hover:translate-x-1 group-hover:bg-menthe/25 ${DOUX}` : `group-hover:opacity-50 ${DOUX}`}`} style={delai(0)}>
              <span className={`block h-[10px] w-[10px] flex-none rounded-full ${o.m ? "bg-menthe" : "bg-[rgb(var(--p)/0.20)]"}`} />
              <span className="block h-[5px] flex-1 rounded-full bg-[rgb(var(--p)/0.14)]" style={{ maxWidth: o.l }} />
              <span className={`ml-auto block h-[7px] w-[26%] flex-none rounded-full ${o.m ? "bg-[rgb(var(--p)/0.60)]" : "bg-[rgb(var(--p)/0.25)]"}`} />
            </span>
          ))}
          {trait("66%")}
        </>
      );
    case "vente":
      return (
        <>
          <span className="relative block">
            <Photo src={photo} hauteur="h-[70px]" />
            <span className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-[-12deg] rounded-[5px] border-2 border-menthe bg-[rgb(var(--k-surface-pleine-rgb)/0.85)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-menthe scale-[0.92] group-hover:scale-110 group-hover:rotate-[-6deg] ${DOUX}`} style={delai(0)}>
              {location ? "Loué" : "Vendu"}
            </span>
          </span>
          <span className="block h-[6px] w-[60%] rounded-full bg-[rgb(var(--p))]" />
          {trait("78%")}
          {trait("54%")}
        </>
      );
    default:
      return (
        <>
          <Photo src={photo} />
          <span className="block h-[6px] w-[58%] rounded-full bg-[rgb(var(--p))]" />
          {/* La visite : ce qu'on regarde sur place, coché au survol. */}
          {[70, 56, 64].map((l, i) => (
            <span key={i} className="flex items-center gap-1.5">
              <span className="relative block h-[9px] w-[9px] flex-none rounded-[2px] border border-[rgb(var(--p)/0.30)]">
                <span className={`absolute inset-[-1px] rounded-[2px] bg-menthe ${i === 0 ? "" : `scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100 ${DOUX}`}`} style={i === 0 ? undefined : delai(i - 1)} />
              </span>
              {trait(`${l}%`)}
            </span>
          ))}
        </>
      );
  }
}

export default function CarteBien({ b, rang = 0, onOuvrir, onSupprimer = null }) {
  // Six étapes à l'écran (7 nov. 2026) : la Data room et la Commercialisation font la Mise en vente.
  const lesEtapes = etapesVisibles(b);
  const e = lesEtapes[rangVisible(b.etape) - 1] || lesEtapes[0];
  const nonLus = b.dossier?.transfere ? b.dossier.fil_non_lus || 0 : 0;
  const perdu = String(b.statut || "").startsWith("Perdu") || (b.dossier?.statut === "no_go" && !b.marche);
  const prix = b.mandat?.prix || b.dossier?.carte?.prix || b.dossier?.prix || null;
  const fourchette = b.estimation?.rapport?.prix_bas ? `${euros(b.estimation.rapport.prix_bas)} – ${euros(b.estimation.rapport.prix_haut)}` : null;
  const { nom, sous } = nomEtSous(b.titre);
  const lieu = sous || b.dossier?.carte?.ville || b.adresse || "Adresse à compléter";
  const chiffres = [b.type?.mot, b.dossier?.carte?.surface_m2 ? `${b.dossier.carte.surface_m2} m²` : null, prix ? euros(prix) : fourchette].filter(Boolean).join(" · ");
  const proprietaire = b.proprietaire?.nom || null;
  const court = nom.length <= 9;
  const statut = b.statut && b.statut !== e.label ? b.statut : null;

  return (
    <article onClick={onOuvrir} tabIndex={0} role="button" aria-label={`${b.titre}, étape ${e.n} sur ${NB_ETAPES_VISIBLES} : ${e.label}`}
      onKeyDown={(ev) => { if (ev.key === "Enter" && ev.target === ev.currentTarget) onOuvrir(); }}
      className={`k-verre group relative cursor-pointer overflow-visible transition-colors hover:z-30 hover:border-bord-vif ${perdu ? "opacity-60" : ""}`}>
      <div className={`relative h-[168px] rounded-t-[16px] border-b border-trait ${perdu ? "grayscale" : ""}`}>
        <div className="absolute left-5 top-1/2 z-10 max-w-[calc(100%-max(128px,min(44%,190px))-48px)] -translate-y-1/2 text-encre">
          <p className={`m-0 font-bold tracking-[-0.02em] ${court ? "truncate text-[26px] leading-[1.05]" : "line-clamp-3 text-[18px] leading-[1.15]"}`} title={b.titre}>{nom}</p>
          <p className="m-0 mt-1.5 line-clamp-2 text-[13px] font-medium leading-[1.3] text-ardoise">{lieu}</p>
          {chiffres && <p className="m-0 mt-1 truncate text-[12px] tabular-nums text-brume">{chiffres}</p>}
          {(b.exemple || b.test) && <span className="mt-1.5 flex [&>*]:ml-0"><PastilleExemple x={b} /><PastilleTest x={b} /></span>}
        </div>
        <PageDessinee rang={rang}>
          <PageBien etape={e.id} photo={photoDuBien(b)} location={estLocation(b)} />
        </PageDessinee>
      </div>

      <div className="px-4 pb-3 pt-3">
        <div className="flex min-h-[20px] items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ardoise">
            <span aria-hidden="true" className={`h-1.5 w-1.5 flex-none rounded-full ${perdu ? "bg-alerte" : "bg-menthe"}`} />
            <span className="truncate">{e.label}</span>
            <PointNouveau n={nonLus} />
          </span>
          {statut && <Statut couleur={perdu ? "corail" : null} className="flex-none !px-[7px] !text-[10.5px]">{statut}</Statut>}
        </div>
        {/* Les étapes en segments : faites, en cours, à venir. */}
        <div className="mt-2.5 flex items-center gap-2.5" aria-hidden="true">
          <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${NB_ETAPES_VISIBLES}, minmax(0, 1fr))` }}>
            {lesEtapes.map((x) => <span key={x.id} className={`h-1 rounded-full ${etapeFaite(b.faites, x) ? "bg-menthe" : x.n === e.n ? "bg-menthe/45" : "bg-encre/[0.12]"}`} />)}
          </div>
          <span className="text-[11.5px] tabular-nums text-ardoise">{e.n} / {NB_ETAPES_VISIBLES}</span>
        </div>
        <div className="mt-2.5 flex min-w-0 items-center gap-2 border-t border-trait pt-2.5">
          <span aria-hidden="true" className="grid h-6 w-6 flex-none place-items-center rounded-full bg-encre/[0.07] text-[10px] font-semibold text-craie">{proprietaire ? initialesDe(proprietaire) : "?"}</span>
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-ardoise" title={proprietaire || undefined}>{proprietaire || "Propriétaire à nommer"}</span>
          {b.dossier?.transfere && <Statut couleur="lavande" className="flex-none !px-[7px] !text-[10.5px]">Chez {b.dossier.analyste_nom || "Klocka"}</Statut>}
          <span className="flex-none text-[11.5px] tabular-nums text-brume">{b.modifie ? new Date(b.modifie).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : ""}</span>
          {/* Supprimer : la corbeille au survol (toujours visible au téléphone). Les exemples ne se suppriment pas. */}
          {onSupprimer && !b.exemple && (
            <button type="button" onClick={(ev) => { ev.stopPropagation(); onSupprimer(); }} aria-label={`Supprimer ${b.titre}`} title="Supprimer ce bien"
              className="grid h-6 w-6 flex-none place-items-center rounded-full text-ardoise opacity-0 transition-opacity hover:text-alerte focus:opacity-100 group-hover:opacity-100 max-md:h-9 max-md:w-9 max-md:opacity-100" style={TRANSPARENT}>
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
