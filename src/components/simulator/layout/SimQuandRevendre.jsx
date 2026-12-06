import React, { useMemo } from "react";
import { milliers, decimal } from "@/lib/chiffres";
import { courbeRevente, meilleureAnnee } from "@/lib/simulateur-analyses";
import { useCouleurAccent } from "@/lib/couleur-accent";

// L'onglet Revente refait le 5 déc. 2026 (Jules : « synthèse à la revente, c'est trop moche » ; il répond à « quand
// revendre ») : le TRI brut sur l'apport pour chaque année de revente, en barres qu'on clique pour choisir l'année ; la
// meilleure année dans la couleur choisie (Personnalisation), l'année choisie à l'encre ; dessous, ce que donne l'année
// choisie. Même moteur que le reste du simulateur (src/lib/simulateur-analyses.js).

const pc = (n, d = 1) => `${decimal(n, d).replace(/^(-?\d+)$/, `$1,${"0".repeat(d)}`)}`;
const euros = (n) => `${n < 0 ? "−" : ""}${milliers(n)}`;

function Valeur({ label, valeur, unite, couleur = null }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="truncate text-[13px] text-ardoise">{label}</div>
      <div className="mt-1 whitespace-nowrap font-titre text-[18px] leading-[22px] tracking-[-0.02em]" style={{ color: couleur || "var(--k-ink)", fontVariantNumeric: "tabular-nums" }}>
        {valeur}<span className="text-[12px] text-ardoise">{unite}</span>
      </div>
    </div>
  );
}

export default function SimQuandRevendre({ parametres, anneeRevente, onAnnee = null }) {
  const accent = useCouleurAccent("rgb(var(--k-encre-rgb) / 0.42)");
  const signature = JSON.stringify(parametres);
  const courbe = useMemo(() => courbeRevente(parametres), [signature]);
  const meilleure = meilleureAnnee(courbe);
  const choisie = courbe[Math.min(Math.max(1, anneeRevente), courbe.length) - 1];
  // L'échelle bornée à trois fois le TRI médian : un apport presque nul fait exploser le TRI des premières années, qui
  // écraserait toutes les autres barres ; celles qui dépassent touchent le haut.
  const positifs = courbe.map((l) => l.tri).filter((t) => t > 0).sort((x, y) => x - y);
  const median = positifs.length ? positifs[Math.floor(positifs.length / 2)] : 1;
  const maxTri = Math.max(1, Math.min(Math.max(...positifs, 1), median * 3));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">Quand revendre</h2>
        <span className="text-[13px] text-ardoise">TRI brut sur l'apport, selon l'année de revente</span>
      </div>
      <section aria-label="Quand revendre" className="rounded-[24px] px-[22px] pb-5 pt-[18px] max-md:px-4" style={{ background: "var(--k-panel)", border: "var(--k-card-border)" }}>
        <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
          <div>
            <div className="text-[13px] text-ardoise">Meilleure année</div>
            <div className="mt-1 font-titre text-[30px] leading-[34px] tracking-[-0.02em] text-encre">
              {meilleure ? <>An {meilleure.annee}<span className="ml-2 text-[15px] text-ardoise">TRI {pc(meilleure.tri)} %</span></> : <span className="text-ardoise">—</span>}
            </div>
          </div>
          <div>
            <div className="text-[13px] text-ardoise">Année choisie</div>
            <div className="mt-1 font-titre text-[30px] leading-[34px] tracking-[-0.02em] text-encre">
              An {choisie?.annee}<span className="ml-2 text-[15px] text-ardoise">TRI {pc(choisie?.tri || 0)} %</span>
            </div>
          </div>
          {meilleure && onAnnee && meilleure.annee !== choisie?.annee && (
            <button type="button" onClick={() => onAnnee(meilleure.annee)} className="k-btn k-btn--secondaire ml-auto">
              Revendre l'an {meilleure.annee}
            </button>
          )}
        </div>

        {/* Une barre par année, cliquable : elle devient l'année de revente du simulateur. */}
        <div className="relative mt-6 flex h-[180px] items-end gap-[3px]" role="group" aria-label="TRI par année de revente">
          {courbe.map((l) => {
            const ici = l.annee === choisie?.annee;
            const top = meilleure && l.annee === meilleure.annee;
            const h = Math.max(2, Math.min(100, (Math.max(0, l.tri) / maxTri) * 100));
            return (
              <button key={l.annee} type="button" disabled={!onAnnee} onClick={() => onAnnee?.(l.annee)}
                title={`Revendre l'an ${l.annee} : TRI ${pc(l.tri)} %, ${euros(l.richesse)} € de richesse créée`}
                aria-label={`An ${l.annee}, TRI ${pc(l.tri)} %`} aria-pressed={ici}
                className="group relative flex h-full flex-1 items-end disabled:cursor-default" style={{ background: "transparent" }}>
                <span className="block w-full rounded-t-[5px] transition-[height,background-color,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-80"
                  style={{ height: `${h}%`, background: top ? accent : ici ? "var(--k-ink)" : "rgb(var(--k-encre-rgb) / 0.16)" }} />
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex gap-[3px] text-[12px] tabular-nums text-ardoise">
          {courbe.map((l) => <span key={l.annee} className="flex-1 text-center">{[1, 5, 10, 15, 20, 25].includes(l.annee) ? l.annee : ""}</span>)}
        </div>

        {choisie && (
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-4 border-t border-trait pt-5">
            <Valeur label={`Richesse créée à l'an ${choisie.annee}`} valeur={euros(choisie.richesse)} unite=" €" couleur={choisie.richesse < 0 ? "var(--k-neg)" : null} />
            <Valeur label="Multiple sur l'apport" valeur={decimal(choisie.multiple, 2)} unite="×" />
            <Valeur label="Prix de vente net" valeur={euros(choisie.prixVenteNet)} unite=" €" />
            <Valeur label="Cash-flow cumulé" valeur={euros(choisie.cashFlowCumule)} unite=" €" couleur={choisie.cashFlowCumule < 0 ? "var(--k-neg)" : null} />
          </div>
        )}
      </section>
    </div>
  );
}
