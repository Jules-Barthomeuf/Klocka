import React from "react";

// Les aperçus des exercices de Se former (5 déc. 2026, Jules : « designe mieux les previews, ça ne donne pas assez envie ;
// et plus petit »). Chaque carte montre en miniature ce qu'on va faire : une rue et son loyer, une jauge de rendement,
// deux biens face à face, une page de bail avec la clause qui coûte. Que des rôles du thème (encre, ctl, couleur système),
// pour suivre la teinte choisie et le thème clair ; au survol, les éléments bougent un peu.

const COULEUR = "rgb(var(--k-couleur-rgb))";
const pale = (a) => `rgb(var(--k-couleur-rgb) / ${a})`;
const encre = (a) => `rgb(var(--k-encre-rgb) / ${a})`;

/** Une rue : quatre façades, des vitrines, et l'étiquette du loyer qui flotte. */
function ApercuRue() {
  const immeubles = [
    { x: 14, l: 50, h: 92 }, { x: 68, l: 58, h: 112 }, { x: 130, l: 46, h: 84 }, { x: 180, l: 52, h: 102 },
  ];
  return (
    <>
      <svg viewBox="0 0 246 150" className="absolute inset-x-0 bottom-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" aria-hidden="true">
        {immeubles.map((b, k) => (
          <g key={k}>
            <rect x={b.x} y={132 - b.h} width={b.l} height={b.h} rx="3" fill={encre(0.06)} stroke={encre(0.14)} />
            {Array.from({ length: Math.floor((b.h - 36) / 18) }, (_, r) => [0, 1, 2].map((c) => (
              <rect key={`${r}-${c}`} x={b.x + 7 + c * ((b.l - 14) / 3)} y={132 - b.h + 9 + r * 18} width={(b.l - 14) / 3 - 4} height="8" rx="1.5" fill={encre(0.1)} />
            )))}
            <rect x={b.x + 5} y="110" width={b.l - 10} height="22" rx="2" fill={k === 1 ? pale(0.35) : encre(0.09)} />
            <path d={`M${b.x + 3} 110 h${b.l - 6} l-3 -6 h-${b.l - 12} z`} fill={k === 1 ? COULEUR : encre(0.18)} />
          </g>
        ))}
        <rect x="0" y="132" width="246" height="18" fill={encre(0.05)} />
      </svg>
      <span className="absolute left-[34%] top-5 rounded-full px-3 py-1.5 font-titre text-[14px] tabular-nums shadow-[0_8px_24px_rgb(0_0_0/0.3)] transition-transform duration-500 group-hover:-translate-y-1"
        style={{ background: COULEUR, color: "rgb(var(--k-fond-rgb))" }}>
        420 €<span className="text-[11px] opacity-70"> / m² / an</span>
      </span>
    </>
  );
}

/** Une jauge : le rendement en grand, l'aiguille entre 3 et 15 %. */
function ApercuRendement() {
  const r = 62; const cx = 123; const cy = 116;
  const arc = (t) => { const a = Math.PI * (1 - t); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const [x0, y0] = arc(0); const [x1, y1] = arc(1); const [xv, yv] = arc(0.27);
  return (
    <>
      <svg viewBox="0 0 246 150" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d={`M${x0} ${y0} A${r} ${r} 0 0 1 ${x1} ${y1}`} fill="none" stroke={encre(0.1)} strokeWidth="10" strokeLinecap="round" />
        <path d={`M${x0} ${y0} A${r} ${r} 0 0 1 ${xv} ${yv}`} fill="none" stroke={COULEUR} strokeWidth="10" strokeLinecap="round"
          className="transition-all duration-700" style={{ filter: `drop-shadow(0 0 8px ${pale(0.5)})` }} />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => { const [a, b] = arc(t); const [c, d] = [cx + (r + 12) * Math.cos(Math.PI * (1 - t)), cy - (r + 12) * Math.sin(Math.PI * (1 - t))]; return <line key={t} x1={a + (c - a) * 0.55} y1={b + (d - b) * 0.55} x2={c} y2={d} stroke={encre(0.2)} strokeWidth="1.5" />; })}
        <text x={x0 - 4} y={cy + 20} fontSize="10" fill={encre(0.4)} textAnchor="middle">3 %</text>
        <text x={x1 + 4} y={cy + 20} fontSize="10" fill={encre(0.4)} textAnchor="middle">15 %</text>
        {/* Le chiffre dans le dessin, sous l'arc : il garde sa place quelle que soit la largeur de la carte. */}
        <text x={cx} y={cy - 4} textAnchor="middle" className="font-titre" fontSize="30" fill={encre(0.95)}>
          6,2<tspan fontSize="14" fill={encre(0.55)} dx="3">%</tspan>
        </text>
      </svg>
    </>
  );
}

/** Deux fiches de biens, penchées l'une vers l'autre, « ou » entre elles. */
function ApercuActifs() {
  const Fiche = ({ lettre, taux, classe, accent }) => (
    <span className={`absolute top-6 w-[92px] rounded-[14px] border p-3 shadow-[0_12px_28px_rgb(0_0_0/0.3)] transition-transform duration-500 ${classe}`}
      style={{ background: "var(--k-ctl)", borderColor: accent ? pale(0.6) : encre(0.12) }}>
      <span className="grid h-6 w-6 place-items-center rounded-full font-titre text-[12px]" style={{ background: accent ? COULEUR : encre(0.12), color: accent ? "rgb(var(--k-fond-rgb))" : undefined }}>{lettre}</span>
      <span className="mt-3 block font-titre text-[18px] leading-none tabular-nums text-encre">{taux}</span>
      <span className="mt-2.5 block h-1.5 w-[80%] rounded-full" style={{ background: encre(0.14) }} />
      <span className="mt-1.5 block h-1.5 w-[60%] rounded-full" style={{ background: encre(0.1) }} />
      <span className="mt-1.5 block h-1.5 w-[70%] rounded-full" style={{ background: encre(0.1) }} />
    </span>
  );
  return (
    <>
      <Fiche lettre="A" taux="9 %" classe="left-[14%] -rotate-[8deg] group-hover:-rotate-[12deg] group-hover:-translate-x-1" />
      <Fiche lettre="B" taux="6 %" accent classe="right-[14%] rotate-[8deg] group-hover:rotate-[4deg] group-hover:-translate-y-1.5" />
      <span className="absolute left-1/2 top-[62px] grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full font-titre text-[13px] text-encre shadow-[0_6px_16px_rgb(0_0_0/0.35)]"
        style={{ background: "rgb(var(--k-surface-pleine-rgb))", border: `1px solid ${encre(0.16)}` }}>ou</span>
    </>
  );
}

/** Une page de bail penchée qui se redresse au survol ; une ligne surlignée, la clause qui coûte. */
function ApercuBail() {
  const lignes = [86, 72, 90, 64, 0, 82, 70];
  return (
    <span className="absolute left-1/2 top-5 h-[150px] w-[128px] -translate-x-1/2 rotate-[6deg] rounded-[10px] border px-3.5 pt-4 shadow-[0_14px_30px_rgb(0_0_0/0.35)] transition-transform duration-500 group-hover:rotate-0 group-hover:-translate-y-1"
      style={{ background: "var(--k-ctl)", borderColor: encre(0.12) }}>
      <span className="block h-2 w-[55%] rounded-full" style={{ background: encre(0.3) }} />
      <span className="mt-3 grid gap-1.5">
        {lignes.map((l, k) => (l === 0 ? (
          <span key={k} className="relative -mx-1.5 block rounded-[5px] px-1.5 py-1" style={{ background: pale(0.22), boxShadow: `inset 0 0 0 1px ${pale(0.55)}` }}>
            <span className="block h-1.5 w-[92%] rounded-full" style={{ background: COULEUR }} />
            <span className="mt-1 block h-1.5 w-[60%] rounded-full" style={{ background: pale(0.7) }} />
            <span className="absolute -right-3 -top-2.5 grid h-5 w-5 place-items-center rounded-full font-titre text-[11px]" style={{ background: COULEUR, color: "rgb(var(--k-fond-rgb))" }}>!</span>
          </span>
        ) : <span key={k} className="block h-1.5 rounded-full" style={{ width: `${l}%`, background: encre(0.12) }} />))}
      </span>
    </span>
  );
}

export const APERCUS = { rue: ApercuRue, rendement: ApercuRendement, actifs: ApercuActifs, bail: ApercuBail };

/** Le cadre d'un aperçu : un fond teinté de la couleur système, une lueur douce, l'illustration dedans. */
export function Apercu({ cle }) {
  const Dessin = APERCUS[cle];
  return (
    <span className="relative block h-[168px] overflow-hidden rounded-[20px]"
      style={{ background: `radial-gradient(120% 90% at 50% 0%, ${pale(0.18)}, transparent 65%), linear-gradient(160deg, ${encre(0.04)}, rgb(var(--k-surface-pleine-rgb)) 80%)` }}>
      {Dessin && <Dessin />}
    </span>
  );
}
