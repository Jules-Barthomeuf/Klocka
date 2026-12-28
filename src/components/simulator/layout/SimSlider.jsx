import React, { useRef, useState } from "react";

// Les curseurs de la maquette du simulateur (4 déc. 2026, Jules) : une piste de 2 px, vide en `--k-border`, remplie
// à l'encre, et un pouce rond de 14 px à l'encre, sans liseré. Avant, à l'accent du compte (10 nov. 2026). Depuis le
// 18 déc. 2026 (Jules), la partie remplie et le pouce portent le halo de l'anneau du Budget total.
const sliderStyle = `
.sim-slider-input{
  -webkit-appearance:none; appearance:none;
  height:2px; border-radius:9999px; outline:none; cursor:pointer;
}
.sim-slider-input::-webkit-slider-thumb{
  -webkit-appearance:none; appearance:none;
  width:14px; height:14px; border-radius:50%;
  background:var(--k-ink); border:0; box-shadow:0 0 2px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1))), 0 0 5.5px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1)));
  cursor:grab; margin-top:0;
}
.sim-slider-input::-moz-range-thumb{
  width:14px; height:14px; border-radius:50%;
  background:var(--k-ink); border:0; cursor:grab; box-shadow:0 0 2px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1))), 0 0 5.5px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1)));
}
.sim-slider-input:disabled{ opacity:0.4; cursor:not-allowed; }
@media (max-width: 767px){
  .sim-slider-input::-webkit-slider-thumb{ width:22px; height:22px; }
  .sim-slider-input::-moz-range-thumb{ width:22px; height:22px; }
}
.sim-num-input::-webkit-outer-spin-button,
.sim-num-input::-webkit-inner-spin-button{ -webkit-appearance:none; margin:0; }
.sim-num-input{ -moz-appearance:textfield; appearance:textfield; }
`;

// `alerte` : un mot d'explication, et tout passe en corail — la valeur manque.
export default function SimSlider({ label, value, onChange, min: minDonne, max: maxDonne, step = 1, unit = "", disabled = undefined, muted = undefined, alerte = null }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  // Un chiffre au-delà du plafond (22 déc. 2026, Coralie : « un loyer très élevé, la jauge dépasse et bug ») : la jauge
  // s'agrandit d'elle-même, une fois, à une fois et demie le chiffre ; le curseur reste dans son rail et glisse encore.
  // Le plafond agrandi ne bouge plus pendant qu'on glisse (sinon il fuirait sous la souris).
  const plafond = useRef(maxDonne);
  const v = Number(value) || 0;
  if (plafond.current < maxDonne) plafond.current = maxDonne;
  if (v > plafond.current) plafond.current = Math.ceil((v * 1.5) / (step || 1)) * (step || 1);
  const max = plafond.current;
  const min = Math.min(minDonne, v);
  const pct = max > min ? Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100)) : 0;
  // Le même format qu'à droite (5 déc. 2026) : « 295 000 » à espaces simples, puis l'unité en 12 px `ardoise`, détachée
  // (« 3,9 % », « 20 ans ») ; avant, « 295000 € » et « 3,9% », l'unité à la taille du chiffre.
  const display = typeof value === "number" ? new Intl.NumberFormat("fr-FR").format(value).replace(/[\u202f\u00a0]/g, " ") : value;
  const u = String(unit || "").trim();

  const beginEdit = () => {
    if (disabled) return;
    setDraft(String(value));
    setEditing(true);
  };
  const commit = () => {
    const n = Number(draft);
    if (!isNaN(n)) onChange(n);
    setEditing(false);
  };

  return (
    // Une ligne de la maquette (4 déc. 2026) : libellé 14 px gris à gauche, valeur en DM Sans 15 px à droite, la piste
    // 10 px dessous.
    <div className="pb-[11px] pt-[9px]">
      <div className="flex items-baseline justify-between gap-2.5 text-[13px] leading-tight">
        <span className={`truncate ${alerte ? "text-alerte" : "text-ardoise"}`}>{label}</span>
        {editing ? (
          <input
            autoFocus
            type="number"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
            className="sim-num-input w-28 rounded border border-trait bg-transparent px-1.5 py-0.5 text-right font-titre text-[14px] leading-5 text-encre outline-none tabular-nums transition-all duration-300 ease-out animate-in fade-in zoom-in-95 max-md:text-[16px]"
          />
        ) : (
          <button
            onClick={beginEdit}
            className={`whitespace-nowrap font-titre text-[14px] font-normal leading-5 tabular-nums transition-colors max-md:py-1 ${alerte ? "text-alerte" : muted ? "text-craie" : "text-encre"} ${disabled ? "cursor-not-allowed opacity-60" : "cursor-text hover:underline"}`}
            style={{ background: "transparent" }}
            aria-label={alerte || "Cliquer pour modifier"} title={alerte || "Cliquer pour modifier"}
          >
            {display}{u && <span className="ml-[0.25em] text-[12px] text-ardoise">{u}</span>}
          </button>
        )}
      </div>
      {/* La partie remplie au trait de l'anneau du Budget total et de la ligne de Création de richesse (18 déc. 2026, Jules :
          « le même trait que le blanc dans Budget total ») : l'encre à 85 % et son halo de 2 et 5,5 px, posée sous la piste. */}
      <div className="relative mt-[16px] max-md:mt-4">
        {!alerte && (
          <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-[2px] rounded-full"
            style={{ width: `${pct}%`, background: "rgb(var(--k-encre-rgb) / .85)", boxShadow: "0 0 2px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1))), 0 0 5.5px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1)))", opacity: disabled ? 0.4 : 1 }} />
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="sim-slider-input relative block w-full"
          style={{ background: alerte ? `linear-gradient(to right, rgb(var(--k-alerte-rgb)) ${pct}%, rgb(var(--k-alerte-rgb) / 0.18) ${pct}%)` : `linear-gradient(to right, transparent ${pct}%, var(--k-border) ${pct}%)` }}
        />
      </div>
      {alerte && <p className="m-0 mt-1 text-[11px] text-alerte">{alerte}</p>}
      <style>{sliderStyle}</style>
    </div>
  );
}