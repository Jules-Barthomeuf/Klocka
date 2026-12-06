import React, { useMemo, useState } from "react";
import { milliers, decimal } from "@/lib/chiffres";
import { useCouleurAccent } from "@/lib/couleur-accent";
import ChiffreDoux from "@/components/ui/ChiffreDoux";

// Le Budget total à la maquette du simulateur (4 déc. 2026, Jules, Klocka-page-simulateur.html) : le titre hors de la
// carte, un anneau fin de 210 px avec le prix de revient au centre, puis la liste en grille (pastille, libellé, part du
// prix du bien, montant). Le prix du bien en encre ; les frais d'acquisition en gris dégradés de l'encre ; l'emprunt sous
// une pastille creuse. Rien que des jetons : le mode clair suit.

const GRILLE = { gridTemplateColumns: "10px minmax(0,1fr) 64px 118px" };
const ENCRE = (a) => `rgb(var(--k-encre-rgb) / ${a})`;

function Euros({ n, taille = 14 }) {
  return (
    <span className="whitespace-nowrap text-right font-titre text-encre" style={{ fontSize: taille, fontVariantNumeric: "tabular-nums" }}>
      {milliers(n)}<span className="text-[12px] text-ardoise"> €</span>
    </span>
  );
}

const pct = (v, base) => (base > 0 ? `${decimal((v / base) * 100, 1).replace(/^(\d+)$/, "$1,0")} %` : "");

// Le Budget total, mise en page d'avant gardée (5 déc. 2026, Jules : « garde le même layout ; les parties ne doivent pas
// se chevaucher ; quand on passe dessus, ça s'illumine ») : l'anneau à gauche, le prix de revient au centre, la liste à
// droite. Chaque part luit un peu, bouts droits et un écart entre deux parts ; au survol d'une part ou de sa ligne, elle
// s'allume, les autres s'effacent, et le centre donne son nom, son montant et sa part du total.
export default function SimBudgetDonut({ calculs, prixBienNegocie, fin = false }) {
  const prix = Math.round(prixBienNegocie || 0);
  // Les honoraires Klocka (pastille et part de l'anneau) dans la « Couleur » choisie dans Personnalisation (5 déc. 2026, Jules).
  const accent = useCouleurAccent(ENCRE(0.66));
  const frais = useMemo(() => [
    { cle: "klocka", nom: "Honoraires Klocka TTC", valeur: Math.round(calculs.feesKlocka || 0), couleur: accent, lueur: "rgb(var(--k-couleur-rgb) / .5)" },
    { cle: "incentive", nom: "Incentive Klocka", valeur: Math.round(calculs.incentiveKlocka || 0), couleur: ENCRE(0.5) },
    // Les frais de notaire dans une variante de la Couleur, à 45 % (5 déc. 2026, Jules : « le gris, c'est pas fou ; une variante
    // de la couleur système, autre que celle des honoraires Klocka »).
    { cle: "notaire", nom: "Frais de notaire estimés", valeur: Math.round(calculs.droitsEnregistrement || 0), couleur: "rgb(var(--k-couleur-rgb) / 0.45)", lueur: "rgb(var(--k-couleur-rgb) / .3)", aide: "Droits de mutation et émoluments du notaire" },
    { cle: "divers", nom: "Frais divers", valeur: Math.round(calculs.fraisDivers || 0), couleur: "var(--k-secondary)", aide: "Frais de dossier bancaire, création de société, courtage" },
  ].filter((d) => d.valeur > 0), [calculs, accent]);
  const totalFrais = frais.reduce((t, d) => t + d.valeur, 0);
  const total = calculs.prixRevient || prix + totalFrais;
  const emprunt = Math.round(calculs.montantEmprunt || 0);
  const [ici, setIci] = useState(null);

  // L'anneau : chaque part en longueur d'arc sur 100, un petit blanc entre deux parts, départ décalé comme la maquette.
  const parts = [{ cle: "bien", nom: "Prix du bien négocié FAI", valeur: prix, couleur: "var(--k-ink)", lueur: "rgb(var(--k-encre-rgb) / .45)" }, ...frais].filter((d) => d.valeur > 0);
  const ECART = 2;
  let curseur = 0;
  const arcs = parts.map((d) => {
    const long = total > 0 ? (d.valeur / total) * 100 : 0;
    const arc = { ...d, debut: curseur, long: Math.max(0, long - (parts.length > 1 ? ECART : 0)) };
    curseur += long;
    return arc;
  });
  const choisie = parts.find((p) => p.cle === ici) || null;
  const DOUX = "opacity .35s cubic-bezier(.22,1,.36,1), filter .35s, stroke-width .35s cubic-bezier(.22,1,.36,1)";
  const ligne = (cle) => ({ onMouseEnter: () => setIci(cle), style: { transition: "opacity .35s cubic-bezier(.22,1,.36,1)", opacity: ici && ici !== cle ? 0.4 : 1 } });
  if (fin) return <BudgetFin parts={parts} total={total} />;

  return (
    <div className="flex flex-col gap-3">
      <h2 className="k-sim-budget-titre m-0 px-1 font-titre text-[17px] font-medium leading-6 text-encre">Budget total</h2>
      <section aria-label="Budget total" className="overflow-hidden rounded-[24px] px-6 py-5 max-md:px-4" style={{ background: "var(--k-panel)", border: "var(--k-card-border)" }}
        onMouseLeave={() => setIci(null)}>
        <div className="flex flex-wrap items-center gap-8 max-md:justify-center max-md:gap-6">
          <div className="relative h-[228px] w-[228px] flex-none">
            <svg viewBox="0 0 120 120" width="228" height="228" aria-hidden="true" className="block overflow-visible">
              <circle cx="60" cy="60" r="48" fill="none" stroke="var(--k-ctl)" strokeWidth="8" />
              {arcs.map((a) => {
                const allumee = ici === a.cle;
                const eteinte = ici && !allumee;
                return (
                  <circle key={a.cle} cx="60" cy="60" r="48" fill="none" stroke={a.couleur} strokeWidth={allumee ? 11 : 8} strokeLinecap="butt" pathLength="100"
                    strokeDasharray={`${a.long} ${100 - a.long}`} strokeDashoffset={-a.debut} transform="rotate(-90 60 60)"
                    onMouseEnter={() => setIci(a.cle)} className="cursor-default"
                    style={{ transition: `stroke-dasharray .8s cubic-bezier(.22,1,.36,1), stroke-dashoffset .8s cubic-bezier(.22,1,.36,1), stroke 450ms ease, ${DOUX}`, opacity: eteinte ? 0.3 : 1, filter: !eteinte && a.lueur ? `drop-shadow(0 0 ${allumee ? 7 : 4}px ${a.lueur})` : "none", pointerEvents: "stroke" }} />
                );
              })}
            </svg>
            {/* Le centre : le prix de revient, ou la part survolée. */}
            <div key={choisie?.cle || "total"} className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-7 text-center duration-300 animate-in fade-in">
              {choisie && <span className="max-w-[150px] text-[12.5px] leading-[16px] text-ardoise">{choisie.nom}</span>}
              <span className={`whitespace-nowrap font-titre tracking-[-0.02em] text-encre ${choisie ? "text-[22px]" : "text-[24px]"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
                {milliers(choisie ? choisie.valeur : total)}<span className="text-[14px] text-ardoise"> €</span>
              </span>
              <span className="text-[12px] text-ardoise">{choisie ? `${pct(choisie.valeur, total)} du total` : "Prix de revient"}</span>
            </div>
          </div>

          <div className="min-w-0 flex-[1_1_300px]">
            <div className="px-3.5" {...ligne("bien")}>
              <div className="grid items-center gap-3 py-3 text-[14px]" style={GRILLE}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--k-ink)", boxShadow: "0 0 8px rgb(var(--k-encre-rgb) / .4)" }} />
                <span className="min-w-0 truncate text-encre">Prix du bien négocié FAI</span>
                <span />
                <Euros n={prix} />
              </div>
            </div>
            {frais.length > 0 && (
              // Les frais d'acquisition dans une sous-carte (5 déc. 2026, Jules) : fond `encre` à 5,5 %, liseré à 6 %, rayon 18 ;
              // leur total en tête, sans filet dessous (5 déc. 2026, Jules : « cette ligne, tu l'enlèves »).
              <div className="mt-1.5 rounded-[18px] bg-encre/[0.055] px-3.5 pb-2 pt-3.5 shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06)]">
                <div className="grid items-baseline gap-3 pb-1 text-[13px] text-ardoise" style={GRILLE}>
                  <span className="col-span-2 text-[14px] text-encre">Frais d&apos;acquisition</span>
                  <span className="text-right" title="En % du prix du bien">{pct(totalFrais, prix)}</span>
                  <Euros n={totalFrais} />
                </div>
                {frais.map((d) => (
                  <div key={d.nom} className="grid items-center gap-3 py-2 text-[13px]" style={{ ...GRILLE, ...ligne(d.cle).style }} onMouseEnter={ligne(d.cle).onMouseEnter}>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.couleur, boxShadow: d.lueur ? `0 0 8px ${d.lueur}` : "none" }} />
                    <span className="min-w-0 truncate" style={{ color: "var(--k-label)" }} title={d.aide}>{d.nom}</span>
                    <span className="text-right text-[13px] text-ardoise" title="En % du prix du bien">{pct(d.valeur, prix)}</span>
                    <Euros n={d.valeur} />
                  </div>
                ))}
              </div>
            )}
            {emprunt > 0 && (
              <div className="mt-1.5 px-3.5">
                <div className="grid items-center gap-3 py-3 text-[14px]" style={GRILLE}>
                  <span className="box-border h-2.5 w-2.5 rounded-full border-[1.5px] border-ardoise" />
                  <span className="text-encre">Emprunt</span>
                  <span />
                  <Euros n={emprunt} />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * Le Budget total de la planche, piste D (5 déc. 2026, Jules : « D est parfaite ») : un anneau fin de 6 px et 240 px, aux
 * bouts arrondis, le prix de revient au centre ; à côté, la liste au dessin des tableaux de l'Analyse, sans sous-carte : une
 * pastille carrée, le nom, la part du prix de revient, le montant ; un filet `divider` par ligne ; le prix du bien et
 * l'emprunt en `encre`, les frais en `ardoise`. Survoler une part de l'anneau ou sa ligne allume les deux, les autres
 * s'effacent. Le prix du bien en `encre`, les frais dans la couleur système, de plus en plus pâle.
 */
// Le prix du bien en `encre` 85 %, illuminé dans l'anneau dès l'arrivée (5 déc. 2026, Jules : « dans l'anneau, Prix du bien
// doit être illuminé ») ; le halo ne vient qu'au survol. (Un essai du même jour l'avait passé en gris discret.)
const TEINTE_BIEN_ALLUMEE = "rgb(var(--k-encre-rgb) / .85)";
const TEINTES_FIN = [TEINTE_BIEN_ALLUMEE, "rgb(var(--k-couleur-rgb))", "rgb(var(--k-couleur-rgb) / .7)", "rgb(var(--k-couleur-rgb) / .45)", "rgb(var(--k-couleur-rgb) / .25)"];
const GRILLE_FIN = { gridTemplateColumns: "14px minmax(0,1fr) 64px 120px" };

function BudgetFin({ parts, total }) {
  const [ici, setIci] = useState(null);
  const R = 48;
  const TOUR = 2 * Math.PI * R;
  let depuis = 0;
  // Une part sous 1 % du prix de revient (les frais divers) n'a pas de place dans l'anneau (5 déc. 2026, Jules) : l'anneau se
  // partage entre les autres ; elle reste dans la liste.
  const dansAnneau = (p) => total > 0 && p.valeur / total >= 0.01;
  const totalAnneau = parts.filter(dansAnneau).reduce((t, p) => t + p.valeur, 0) || total;
  const arcs = parts.map((p, i) => {
    const long = dansAnneau(p) ? (p.valeur / totalAnneau) * TOUR : 0;
    // Des parts bien séparées (5 déc. 2026, Jules) : 6 unités retirées à chaque part, les bouts arrondis en mangent 3, il
    // reste un vrai blanc entre deux parts.
    const a = { ...p, teinte: TEINTES_FIN[i] || TEINTES_FIN.at(-1), halo: i === 0 ? "rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1)))" : "rgb(var(--k-couleur-rgb) / calc(.4 * var(--k-halo, 1)))", long: Math.max(long - 6, 0.01), depuis: depuis + 3 };
    depuis += long;
    return a;
  });
  // La lueur réglée par Jules sur sa planche (5 déc. 2026) : halo de 2 et 5,5 px à 40 %, éclat × 1,25, les autres parts à
  // 35 %, 450 ms.
  const DOUX = "opacity 450ms cubic-bezier(.22,1,.36,1), filter 450ms ease, color .25s, background-color .25s";
  const ligneFin = (cle, nom, valeur, teinte) => {
    // La ligne du prix du bien allumée dès l'arrivée, comme sa part dans l'anneau (6 déc. 2026, Jules : « la ligne Prix du
    // bien négocié FAI doit aussi être illuminée quand on arrive, puisque la part de l'anneau l'est ») ; une autre
    // ligne ou part survolée la lui prend.
    const allumee = ici === cle || (!ici && cle === "bien");
    return (
      <div key={cle} onMouseEnter={cle ? () => setIci(cle) : undefined}
        className={`grid items-center gap-3 border-t border-divider px-3.5 py-[11px] text-[15px] first:border-t-0 ${allumee ? "bg-encre/[0.03] text-encre" : "text-ardoise"}`}
        style={{ ...GRILLE_FIN, transition: DOUX }}>
        <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: allumee && cle === "bien" ? TEINTE_BIEN_ALLUMEE : teinte || "transparent", transition: "background-color 450ms ease" }} />
        <span className="min-w-0 truncate">{nom}</span>
        {/* Les montants glissent vers leur nouvelle valeur (6 déc. 2026, Jules : « plus soft »). */}
        <span className="text-right text-[13px]">{total > 0 ? <ChiffreDoux valeur={(valeur / total) * 100} format={(n) => pct(n, 100)} /> : ""}</span>
        <span className="whitespace-nowrap text-right font-titre tabular-nums"><ChiffreDoux valeur={valeur} format={milliers} /><span className="text-[12px] text-ardoise"> €</span></span>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <h2 className="k-sim-budget-titre m-0 px-1 font-titre text-[17px] font-medium leading-6 text-encre">Budget total</h2>
      <section aria-label="Budget total" className="py-2" onMouseLeave={() => setIci(null)}>
        <div className="grid items-center gap-8 md:grid-cols-[240px_minmax(0,1fr)]">
          <div className="relative mx-auto h-[240px] w-[240px]">
            <svg viewBox="0 0 120 120" width="240" height="240" aria-hidden="true" className="block">
              {arcs.filter((a) => dansAnneau(a)).map((a) => {
                // Au repos, le prix du bien porte déjà son halo (5 déc. 2026, Jules : « le halo apparaît direct ») et les autres parts
                // sont éteintes comme au survol (6 déc. 2026, Jules : « quand j'enlève ma souris, tout est allumé ; juste le prix ») ;
                // une autre part survolée lui prend le halo.
                const allumee = ici === a.cle || (!ici && a.cle === "bien");
                return (
                  // Au survol, la part s'illumine (un halo de sa couleur) sans s'épaissir (5 déc. 2026, Jules).
                  <circle key={a.cle} cx="60" cy="60" r={R} fill="none" stroke={allumee && a.cle === "bien" ? TEINTE_BIEN_ALLUMEE : a.teinte} strokeWidth={3} strokeLinecap="round"
                    strokeDasharray={`${a.long} ${TOUR}`} strokeDashoffset={-a.depuis} transform="rotate(-90 60 60)"
                    onMouseEnter={() => setIci(a.cle)} className="cursor-default"
                    style={{ transition: `stroke-dasharray .8s cubic-bezier(.22,1,.36,1), stroke-dashoffset .8s cubic-bezier(.22,1,.36,1), ${DOUX}`, opacity: allumee ? 1 : 0.35, filter: allumee ? `drop-shadow(0 0 2px ${a.halo}) drop-shadow(0 0 5.5px ${a.halo}) brightness(var(--k-halo-eclat, 1.25))` : "none", pointerEvents: "stroke" }} />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="whitespace-nowrap font-titre text-[24px] tracking-[-0.02em] text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>
                <ChiffreDoux valeur={total} format={milliers} /><span className="text-[14px] text-ardoise"> €</span>
              </span>
              <span className="text-[12px] text-ardoise">Prix de revient</span>
            </div>
          </div>
          <div className="min-w-0">
            {/* Au repos, la seule ligne du prix du bien allumée, avec sa part (6 déc. 2026 ; le 5, rien n'était allumé) ; la
                survolée passe en `encre` ; plus de ligne Emprunt (5 déc., Jules). */}
            {arcs.map((a) => ligneFin(a.cle, a.nom, a.valeur, a.teinte))}
          </div>
        </div>
      </section>
    </div>
  );
}
