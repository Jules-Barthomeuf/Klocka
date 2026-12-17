import React from "react";

// La devanture de Klocka (17 déc. 2026, Jules : « design une page d'erreur 404, et une page quand ça déploie ») : une
// boutique de rue, le métier de Klocka. Rideau baissé et numéro 404 pour une page qui n'existe pas ; rideau qui remonte
// pendant un déploiement (public/attente.html en garde une copie en HTML seul, le serveur étant alors arrêté).
// `ouvert` : de 0 (rideau baissé) à 1 (boutique ouverte). Les couleurs sont des jetons : la devanture suit le thème.

const LARGEUR = 192;
const HAUTEUR = 132;
const X = 64;
const Y = 86;

export default function Devanture({ ouvert = 0, numero = null, affiche = null, className = "" }) {
  const monte = Math.max(0, Math.min(1, ouvert)) * (HAUTEUR - 6);
  return (
    <svg viewBox="0 0 320 236" className={className} role="img" aria-label={numero ? `Une boutique fermée, au numéro ${numero}` : "Une boutique qui ouvre"}>
      <defs>
        <clipPath id="devanture-baie"><rect x={X} y={Y} width={LARGEUR} height={HAUTEUR} /></clipPath>
        <radialGradient id="devanture-lumiere" cx="50%" cy="100%" r="80%">
          <stop offset="0%" className="[stop-color:rgb(var(--k-menthe-rgb))]" stopOpacity="0.35" />
          <stop offset="100%" className="[stop-color:rgb(var(--k-menthe-rgb))]" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* La façade et son enseigne. */}
      <rect x="36" y="22" width="248" height="196" rx="8" className="fill-relief" />
      <rect x="36" y="22" width="248" height="40" rx="8" className="fill-relief" />
      <text x="160" y="47" textAnchor="middle" className="fill-craie" style={{ fontSize: 11, letterSpacing: "0.42em", fontFamily: "var(--k-police)" }}>KLOCKA</text>
      {numero && (
        <g>
          <rect x="246" y="30" width="30" height="22" rx="5" className="fill-encre" />
          <text x="261" y="45" textAnchor="middle" className="fill-fond" style={{ fontSize: 10.5, fontFamily: "var(--k-police)", fontVariantNumeric: "tabular-nums" }}>{numero}</text>
        </g>
      )}
      {/* L'intérieur : sombre, une lumière qui monte quand on ouvre. */}
      <rect x={X} y={Y} width={LARGEUR} height={HAUTEUR} className="fill-fond" />
      <rect x={X} y={Y} width={LARGEUR} height={HAUTEUR} fill="url(#devanture-lumiere)" style={{ opacity: ouvert, transition: "opacity .6s ease-out" }} />
      <g style={{ opacity: ouvert, transition: "opacity .6s ease-out" }}>
        <rect x={X + 30} y={Y + 70} width="54" height="62" rx="3" className="fill-encre/[0.08]" />
        <rect x={X + 108} y={Y + 70} width="54" height="62" rx="3" className="fill-encre/[0.08]" />
        <circle cx={X + 96} cy={Y + 22} r="4" className="fill-menthe" />
      </g>
      {/* Le rideau de fer, ses lames, sa barre et sa poignée. */}
      <g clipPath="url(#devanture-baie)">
        <g style={{ transform: `translateY(${-monte}px)`, transition: "transform .9s cubic-bezier(.22,1,.36,1)" }}>
          <rect x={X} y={Y} width={LARGEUR} height={HAUTEUR} className="fill-surface-pleine" />
          {Array.from({ length: Math.floor(HAUTEUR / 8) }, (_, i) => (
            <line key={i} x1={X} x2={X + LARGEUR} y1={Y + 8 * (i + 1)} y2={Y + 8 * (i + 1)} className="stroke-encre/[0.09]" strokeWidth="1" />
          ))}
          <rect x={X} y={Y + HAUTEUR - 6} width={LARGEUR} height="6" className="fill-encre/[0.14]" />
          <rect x={X + LARGEUR / 2 - 12} y={Y + HAUTEUR - 12} width="24" height="4" rx="2" className="fill-encre/[0.22]" />
          {affiche && (
            <g transform={`rotate(-3 ${X + LARGEUR / 2} ${Y + 52})`}>
              <rect x={X + LARGEUR / 2 - 46} y={Y + 32} width="92" height="40" rx="3" className="fill-encre" />
              <text x={X + LARGEUR / 2} y={Y + 50} textAnchor="middle" className="fill-fond" style={{ fontSize: 9, letterSpacing: "0.22em", fontFamily: "var(--k-police)" }}>{affiche[0]}</text>
              <text x={X + LARGEUR / 2} y={Y + 63} textAnchor="middle" className="fill-fond" style={{ fontSize: 8, fontFamily: "var(--k-police)", opacity: 0.7 }}>{affiche[1]}</text>
            </g>
          )}
        </g>
      </g>
      {/* Le trottoir. */}
      <line x1="12" x2="308" y1="218.5" y2="218.5" className="stroke-bord-doux" strokeWidth="1" />
      <line x1="60" x2="260" y1="228.5" y2="228.5" className="stroke-trait" strokeWidth="1" strokeDasharray="10 8" />
    </svg>
  );
}
