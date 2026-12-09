import React, { useState } from "react";
import { Area, AreaChart, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bulle, useCouleurs } from "@/components/monitoring/GraphesAppels";
import { FiltresSuivi } from "@/components/monitoring/DessinSuivi";
import { Majuscule, Somme, TitreSection, dollars, jourCourt, jourMois, moisEn, nombreFr } from "@/components/monitoring/DessinCouts";
import { JOURS_PAR_MOIS, moisDeReference, paliersDuMois } from "@/lib/projection-couts";
import { useCouleurAccent } from "@/lib/couleur-accent";

// Le grand graphique de la page Coûts IA, sur toute la largeur (8 déc. 2026, Jules : « mets ce graphique en full width, et un
// truc pour voir Décembre face à novembre » ; « des lignes horizontales qui correspondent à ce que ça représente par mois »).
// Deux vues : la dépense jour par jour avec ses paliers par mois, et les deux mois en dépense cumulée.

const HAUTEUR = 380;
const HAUT = 12;
const AXE = 30;
const LARGEUR_PALIER = 92;

// Une fonction, pas un composant : recharts ne garde dans son dessin que les balises SVG et ses propres composants.
function degrade(id, couleur) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" style={{ stopColor: couleur, stopOpacity: 0.22 }} />
        <stop offset="100%" style={{ stopColor: couleur, stopOpacity: 0 }} />
      </linearGradient>
    </defs>
  );
}

/** Le nom d'un palier, dans la marge de droite ; trop près de celui du dessus, il descend un peu. */
function NomPalier({ viewBox, mot, decale, couleur }) {
  if (!viewBox) return null;
  return <text x={viewBox.x + viewBox.width + 10} y={viewBox.y + decale} dy="0.35em" fill={couleur} fontSize={12.5} style={{ fontVariantNumeric: "tabular-nums" }}>{mot}</text>;
}

function ParJour({ jours, moyenne, c, couleur }) {
  // Un jour hors norme (942 $ le 18 novembre) écraserait tous les autres : il sort par le haut, et la note le dit.
  const hors = jours.length > 2 ? moisDeReference(jours).exclus : [];
  const max = Math.max(...jours.filter((j) => !hors.includes(j)).map((j) => j.total), 0);
  const { haut, paliers } = paliersDuMois(max, { hauteur: HAUTEUR - HAUT - AXE });
  return (
    <>
      <div style={{ height: HAUTEUR }}>
        <ResponsiveContainer>
          <AreaChart data={jours} margin={{ top: HAUT, right: LARGEUR_PALIER, left: 4, bottom: 0 }}>
            {degrade("k-couts-degrade", couleur)}
            <XAxis dataKey="jour" tickFormatter={jourMois} tick={{ fill: c.ardoise, fontSize: 12.5 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} dy={8} height={AXE} />
            <YAxis hide domain={[0, haut]} allowDataOverflow />
            {paliers.map((p) => <ReferenceLine key={p.mois} y={p.jour} stroke={c.ardoise} strokeOpacity={0.28} label={<NomPalier mot={`${nombreFr(p.mois, 0)} $/mois`} decale={p.decale} couleur={c.ardoise} />} />)}
            <Tooltip cursor={{ stroke: c.ardoise, strokeWidth: 1 }} content={({ active, payload }) => {
              const j = active && payload?.length ? payload[0].payload : null;
              return j ? <Bulle titre={jourCourt(j.jour)} lignes={[{ nom: "Dépense", valeur: dollars(j.total), couleur }, { nom: "À ce rythme", valeur: `${nombreFr(j.total * JOURS_PAR_MOIS, 0)} $/mois`, couleur: c.ardoise }]} /> : null;
            }} />
            {moyenne != null && <ReferenceLine y={moyenne} stroke={c.encre} strokeOpacity={0.6} strokeDasharray="4 4" />}
            <Area dataKey="total" type="monotone" stroke={couleur} strokeWidth={2} fill="url(#k-couts-degrade)" dot={jours.length === 1 ? { r: 4, fill: couleur } : false} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="m-0 mt-3 px-1 text-[12.5px] leading-[18px] text-ardoise">
        En pointillé, la moyenne par jour ({dollars(moyenne)}, soit {nombreFr((moyenne || 0) * JOURS_PAR_MOIS, 0)} $ par mois). Les lignes : ce qu'une dépense tenue chaque jour ferait sur un mois.
        {hors.map((j) => ` Le ${jourMois(j.jour)} (${dollars(j.total)}) sort du graphique.`).join("")}
      </p>
    </>
  );
}

function DeuxMois({ p, c, couleur }) {
  const ce = Majuscule(moisEn(p.mois.de));
  const avant = Majuscule(moisEn(p.moisAvant.de));
  const exclu = p.moisAvant.exclus[0] || null;
  return (
    <>
      <div style={{ height: HAUTEUR }}>
        <ResponsiveContainer>
          <ComposedChart data={p.courbe} margin={{ top: HAUT, right: 4, left: 4, bottom: 0 }}>
            {degrade("k-mois-degrade", couleur)}
            <XAxis dataKey="n" ticks={[1, 8, 15, 22, p.courbe.length]} tick={{ fill: c.ardoise, fontSize: 12.5 }} tickLine={false} axisLine={false} dy={8} height={AXE} />
            <YAxis hide domain={[0, "auto"]} />
            <Tooltip cursor={{ stroke: c.ardoise, strokeWidth: 1 }} content={({ active, payload }) => {
              const x = active && payload?.length ? payload[0].payload : null;
              if (!x) return null;
              const ici = x.reel ?? x.prevu;
              return <Bulle titre={`Au ${x.n}${x.n === 1 ? "er" : ""} du mois`} lignes={[
                ...(ici != null ? [{ nom: `${ce}${x.reel == null ? ", prévu" : ""}`, valeur: dollars(ici), couleur }] : []),
                ...(x.avant != null ? [{ nom: avant, valeur: dollars(x.avant), couleur: c.ardoise }] : []),
              ]} />;
            }} />
            <Line dataKey="avant" type="monotone" stroke={c.ardoise} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Area dataKey="reel" type="monotone" stroke={couleur} strokeWidth={2} fill="url(#k-mois-degrade)" isAnimationActive={false} />
            <Line dataKey="prevu" type="monotone" stroke={couleur} strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[12.5px] leading-[18px] text-ardoise">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: couleur }} />{ce}, la suite prévue en pointillé</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded-full bg-ardoise" />{avant}</span>
        <span>Dépense cumulée depuis le 1er du mois.{exclu ? ` Le ${jourMois(exclu.jour)} (${dollars(exclu.total)}) est compté comme un jour moyen.` : ""}</span>
      </div>
    </>
  );
}

/** `calc` : les jours complets de la période, leur total et leur moyenne ; `p` : la projection (lib/projection-couts.js). */
export default function GrapheDepense({ calc, p }) {
  const [vue, setVue] = useState("jour");
  const c = useCouleurs();
  const couleur = useCouleurAccent();
  const face = p?.moisAvant ? `${Majuscule(moisEn(p.mois.de))} face à ${moisEn(p.moisAvant.de)}` : null;
  const mois = vue === "mois" && !!face;
  const n = calc.courant.length;
  return (
    <section aria-label="Dépense">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <TitreSection titre="Dépense" />
          <div className="flex flex-wrap items-baseline gap-x-3 px-1">
            <span className="font-titre text-[24px] leading-8 tracking-[-0.02em] text-encre"><Somme valeur={mois ? p.mois.total : calc.total} petite="text-[14px]" /></span>
            <span className="text-[13px] text-ardoise">{mois ? `prévus en ${moisEn(p.mois.de)}, contre ${nombreFr(p.moisAvant.total, 0)} $ en ${moisEn(p.moisAvant.de)}` : `sur ${n} jour${n > 1 ? "s complets" : " complet"}`}</span>
          </div>
        </div>
        {face && <FiltresSuivi label="Vue du graphique" options={[["jour", "Par jour"], ["mois", face]]} valeur={vue} onChange={setVue} />}
      </div>
      <div className="mt-4">{mois ? <DeuxMois p={p} c={c} couleur={couleur} /> : <ParJour jours={calc.courant} moyenne={calc.moyenne} c={c} couleur={couleur} />}</div>
    </section>
  );
}
