import React from "react";
import Chiffre from "@/components/socle/Chiffre";
import { PointNouveau } from "@/components/conversations/DossiersMandataire";
import { estEcarte } from "@/lib/dossiers-architecture";
import { nomEtSous } from "@/components/preanalyse/CarteDossier";
import { euros, ilYa, montant, pourcent, decimal } from "@/lib/chiffres";
import { GROUPES, adresseDe, groupeDe, loyerDe, prixDe, rendementDe, responsablesDe, villeDe } from "@/lib/liste-dossiers";

// La carte d'un dossier de la refonte « tableau de bord » (4 déc. 2026, Jules, maquette Klocka-page-dossiers.html) : une
// carte du design system (rayon 28, blanc à 7 %, liseré), le nom en DM Sans 22, la ville et la dernière activité en gris,
// un trait, puis le prix demandé (26, en euros complets) à gauche et le loyer par an (17) à droite. Le rendement brut en
// filigrane de 118 px, en haut à droite, dans un dégradé qui s'efface vers le bas. L'étape se lit dans le segmented.

const nomDe = (d) => nomEtSous(d.titre || d.nom_fichier || d.deal_id).nom;
const villeOuSous = (d) => villeDe(d) || nomEtSous(d.titre || "").sous || null;
/** « À traiter » : un message de mandataire non lu, ou une relance due. */
const aTraiterDe = (d) => (d.fil_non_lus || 0) > 0 || !!d.a_relancer;

function Filigrane({ rendement }) {
  if (rendement == null) return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute right-[-4px] top-[-22px] z-0 select-none whitespace-nowrap font-titre text-[118px] font-medium leading-none tracking-[-0.06em]"
      style={{ backgroundImage: "var(--k-ghost-grad)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
      {decimal(rendement, 1)}%
    </span>
  );
}

export default function CarteChiffresDossier({ d, menu = null, onOuvrir, onSurvol }) {
  const ecarte = estEcarte(d);
  return (
    <article data-deal={d.deal_id} onClick={onOuvrir} onMouseEnter={onSurvol} onFocus={onSurvol} tabIndex={0} title="Ouvrir le dossier"
      onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOuvrir(); }}
      className={`k-entree group relative cursor-pointer overflow-hidden rounded-carte border border-card-border bg-panel pb-5 outline-none transition-[translate,box-shadow,border-color] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:[translate:0_-6px] hover:shadow-[0_22px_48px_-18px_rgb(0_0_0/0.75)] focus-visible:border-bord-vif motion-reduce:transition-none motion-reduce:hover:[translate:none] ${ecarte ? "opacity-55" : ""}`}>
      {/* Le survol A de la planche « Cartes » (6 déc. 2026) : la carte monte de 6 px, une ombre douce dessous, le fond
          s'éclaircit d'un cran. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 bg-encre/[0.03] opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
      <Filigrane rendement={rendementDe(d)} />
      <div className="relative z-[1] pl-[22px] pr-5 pt-[62px]">
        <h3 className="m-0 flex min-w-0 items-center gap-2 font-titre text-[22px] font-medium leading-[26px] tracking-[-0.015em] text-encre">
          <span className="truncate" title={d.titre}>{nomDe(d)}</span>
          {(d.fil_non_lus || 0) > 0 && <PointNouveau n={d.fil_non_lus} />}
        </h3>
        <p className="m-0 mt-1 truncate text-[14px] leading-[20px] text-ardoise">
          {[villeOuSous(d), ilYa(d.maj_le)].filter(Boolean).join(" · ")}
          {d.origine === "mandataire" && <span className="ml-2 inline-flex h-5 items-center rounded-full bg-ctl px-2 align-[1px] text-[11px] text-craie">K Partners</span>}
          {ecarte && <span data-frais="" className="ml-2 inline-flex h-5 items-center rounded-full bg-neg/[0.14] px-2 align-[1px] text-[11px] text-neg">{d.statut === "abandonne" ? "Abandonné" : "Écarté"}</span>}
        </p>
      </div>
      <div className="relative z-[1] mx-[22px] mt-[22px] flex items-end justify-between gap-3 border-t border-divider pt-4">
        <div className="min-w-0">
          <Chiffre valeur={euros(prixDe(d))} taille={26} unite={15} interligne={30} espacement="-0.03em" />
          <div className="mt-0.5 text-[13px] text-ardoise">Prix demandé</div>
        </div>
        <div className="min-w-0 text-right">
          <Chiffre valeur={euros(loyerDe(d))} taille={17} unite={13} interligne={22} espacement="0" />
          <div className="mt-0.5 text-[13px] text-ardoise">Loyer / an</div>
        </div>
      </div>
      {menu && <span onClick={(e) => e.stopPropagation()} className="absolute right-3 top-3 z-[2] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-md:opacity-100">{menu}</span>}
    </article>
  );
}

const ETAPE = Object.fromEntries(GROUPES.map((g) => [g.id, g.label]));
const POINT = { preanalyse: "var(--k-dot-pre)", analyse: "var(--k-dot-ana)", propose: "var(--k-dot-pro)" };
// Les teintes des responsables de la maquette : Maxime pervenche, Coralie ambre, Jules vert, les autres en gris.
const TEINTE = { maxime: "lavande", coralie: "ambre", jules: "vert" };
const COLONNES = "grid-cols-[minmax(240px,2.2fr)_140px_130px_110px_100px_170px_120px_32px]";

function Responsable({ noms }) {
  const premier = noms[0];
  const t = premier ? TEINTE[premier.toLowerCase()] : null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full text-[10px] font-semibold"
        style={{ background: t ? `var(--k-perso-${t}-fond)` : "var(--k-soft)", color: t ? `var(--k-perso-${t})` : premier ? "var(--k-ink)" : "var(--k-secondary)" }}>
        {premier ? premier.slice(0, 2).toUpperCase() : "?"}
      </span>
      <span className={`truncate ${premier ? "text-encre" : "text-ardoise"}`}>{noms.length ? noms.join(", ") : "Non attribué"}</span>
    </span>
  );
}

/** La vue en liste de la maquette : une carte, une ligne par dossier, l'étape en pastille, le responsable, l'activité. */
export function ListeDossiers({ dossiers, onOuvrir, onSurvol, menu = null }) {
  return (
    <div className="overflow-x-auto rounded-carte border border-card-border bg-panel py-2">
      <div className="min-w-[1024px]">
        <div className={`grid ${COLONNES} items-center gap-3 px-6 py-2.5 text-[12px] leading-4 text-ardoise`}>
          <span>Dossier</span><span>Étape</span><span>Prix</span><span>Loyer / an</span><span>Rendement</span><span>Responsable</span><span>Activité</span><span aria-hidden />
        </div>
        {dossiers.map((d) => {
          const g = groupeDe(d);
          return (
            <div key={d.deal_id} data-deal={d.deal_id} role="button" tabIndex={0} title="Ouvrir le dossier" onClick={() => onOuvrir(d)} onMouseEnter={() => onSurvol(d)}
              onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOuvrir(d); }}
              className={`grid ${COLONNES} cursor-pointer items-center gap-3 border-t border-divider px-6 py-3 text-[14px] outline-none transition-colors hover:bg-ctl focus-visible:bg-ctl ${estEcarte(d) ? "opacity-55" : ""}`}>
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2 font-medium text-encre">
                  <span className="truncate">{nomDe(d)}</span>
                  {aTraiterDe(d) && <span className="h-2 w-2 flex-none rounded-full bg-badge" title="À traiter" />}
                </div>
                <div className="mt-0.5 truncate text-[13px] text-ardoise">{[villeOuSous(d), adresseDe(d)].filter(Boolean).join(" · ") || "—"}</div>
              </div>
              <span data-frais="" className="inline-flex h-[26px] items-center gap-1.5 justify-self-start rounded-full bg-[var(--k-soft)] px-2.5 text-[13px] text-encre">
                <i className="h-[7px] w-[7px] rounded-full" style={{ background: POINT[g] }} />{ETAPE[g]}
              </span>
              <Chiffre valeur={montant(prixDe(d))} taille={14} unite={14} interligne={20} espacement="0" />
              <Chiffre valeur={montant(loyerDe(d))} taille={14} unite={14} interligne={20} espacement="0" />
              <Chiffre valeur={pourcent(rendementDe(d))} taille={14} unite={14} interligne={20} espacement="0" />
              <Responsable noms={responsablesDe(d)} />
              <span className="text-ardoise">{ilYa(d.maj_le)}</span>
              <span onClick={(e) => e.stopPropagation()}>{menu?.(d)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
