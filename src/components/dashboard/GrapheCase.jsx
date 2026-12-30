import React from "react";
import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";

/**
 * Le graphique d'une case, sur sa moitié droite (17 déc. 2026, Jules : « le petit graphique des présentations, plus grand,
 * la moitié de la case, pour les trois ») : l'aire des graphiques du simulateur (courbe lissée à l'accent, dégradé de 22 % à
 * 0), sans axes ni bulle, qui se trace de gauche à droite à l'arrivée. Les jours à venir (null) restent vides.
 */
// Le trait à l'encre (17 déc. 2026, Jules : « en clair, les lignes blanches ne se voient pas, mets-les noires ») : blanc en
// sombre, noir en clair, quel que soit l'accent choisi (un accent pastel se perdait sur les cartes blanches).
export default function GrapheCase({ points, id }) {
  const data = points.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height="100%" className="pointer-events-none">
      <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 2 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(var(--k-encre-rgb))" stopOpacity={0.18} />
            <stop offset="100%" stopColor="rgb(var(--k-encre-rgb))" stopOpacity={0} />
          </linearGradient>
        </defs>
        <YAxis hide domain={[0, (max) => Math.max(1, max)]} />
        <Area type="monotone" dataKey="v" stroke="rgb(var(--k-encre-rgb))" strokeWidth={2} fill={`url(#${id})`} connectNulls={false} animationDuration={900} animationEasing="ease-out" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
