import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCw } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BlocLocataire, Entete, EtoilesSur5, Mesure, Source, sourceDe, useIndicateurs } from "@/components/outils/MarcheAffine";
import { Frise, JaugeFine, noteFourchettes } from "@/components/outils/visuels";
import { REPERES_VACANCE, SOURCE_REPERES, phraseVacance } from "@/lib/vacance-reperes";
import { cleOutilsDossier, marquerVu, useOutilsDossier } from "@/components/analyse/ControlesHorsDocuments";
import { montants } from "@/lib/marche-texte";
import CarteEmplacement from "@/components/marche/CarteEmplacement";

// Le Marché de l'Analyse (7 déc. 2026, Jules : « redesigne la partie marché dans l'analyse ») : plus de grosses cartes à
// cases. En tête, l'essentiel : quatre chiffres et leur verdict (le loyer, le prix, le rendement, la vacance), un clic mène
// à la partie. Puis chaque partie dit sa conclusion en une phrase et la montre : le Loyer en tableau, au dessin du Bail, une
// barre par repère ; le Prix en deux cartes, les ventes sur leur échelle et le rendement face au taux ; l'Emplacement, la
// carte puis une idée par carte ; la Ville en trois chiffres. Le blanc est au bien, le gris au marché ; le rouge ne dit
// qu'une alerte. Les chiffres, les sources et les gestes (Relancer, Vérifier) sont ceux d'avant.

const entier = (n) => Math.round(Number(n)).toLocaleString("fr-FR");
const virgule = (n, d = 2) => Number(n).toLocaleString("fr-FR", { maximumFractionDigits: d });
const euros = (n) => montants(`${entier(n)} €`);
const signe = (n) => (n === 0 ? "0 %" : `${n > 0 ? "+" : "−"}${Math.abs(n)} %`);
const majuscule = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const adresse = (t) => String(t || "").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(Rue|Avenue|Boulevard|Place|Quai|Cours|De|Du|Des|La|Le|Les|Et)\b/g, (m) => m.toLowerCase());
const ton = (statut) => (statut === "alerte" ? "text-alerte" : "text-encre");
const LUEUR = { boxShadow: "0 0 14px rgb(var(--k-encre-rgb) / .35)" };

/** Pure : l'écart du loyer du bien au marché, en points de pourcentage entiers ; null sans l'un des deux. */
export const ecartLoyer = (d) => (d?.loyer_m2 > 0 && d?.marche_m2 > 0 ? Math.round((d.loyer_m2 / d.marche_m2 - 1) * 100) : null);

/** Pure : le rendement du bien et le taux du marché, lus dans le point `rendement`. */
export function rendementEtTaux(r) {
  const cap = r?.detail?.capitalisation || null;
  const lu = String(r?.resultat || "").match(/^(\d+(?:,\d+)?) %/)?.[1];
  const rendement = cap?.rendement_affiche ?? (lu != null ? Number(lu.replace(",", ".")) : null);
  return { cap, rendement: Number.isFinite(rendement) ? rendement : null, taux: Number.isFinite(cap?.taux) ? cap.taux : null };
}

/** Pure : les quatre chiffres de l'essentiel, ceux qu'on a lus. `pts` : les points par outil. */
export function essentiel(pts) {
  const out = [];
  const loyer = pts.loyer?.loyer_marche;
  const e = ecartLoyer(loyer?.detail);
  if (e != null) out.push({ cle: "loyer", mot: "Loyer face à la rue", valeur: signe(e), statut: loyer.statut, sous: `${entier(loyer.detail.loyer_m2)} contre ${entier(loyer.detail.marche_m2)} €/m²/an` });
  const c = pts.prix?.verdict_prix?.detail?.comparaison;
  if (c?.bien_m2 > 0 && c.ecart != null) out.push({ cle: "prix", mot: "Prix face aux ventes", valeur: signe(c.ecart), statut: pts.prix.verdict_prix.statut, sous: `${entier(c.bien_m2)} contre ${entier(c.prix_m2?.median)} €/m²` });
  const { rendement, taux } = rendementEtTaux(pts.prix?.rendement);
  if (rendement != null) out.push({ cle: "prix", mot: "Rendement brut", valeur: `${virgule(rendement)} %`, statut: pts.prix.rendement.statut, sous: taux != null ? `taux de la ville ${virgule(taux)} %` : "pas encore de taux pour la ville" });
  const t = pts.emplacement?.vacance?.detail?.taux;
  if (t?.taux != null) out.push({ cle: "emplacement", mot: "Vacance de la rue", valeur: `${virgule(t.taux, 1)} %`, statut: pts.emplacement.vacance.statut, sous: `${t.vacants} ${t.vacants > 1 ? "locaux vides" : "local vide"} sur ${t.locaux}` });
  return out;
}

function Essentiel({ pts }) {
  const chiffres = essentiel(pts);
  if (!chiffres.length) return null;
  return (
    <section aria-label="L'essentiel" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2">
      {chiffres.map((x) => (
        <button key={x.mot} type="button" onClick={() => document.getElementById(`outil-${x.cle}`)?.scrollIntoView({ behavior: "smooth", block: "start" })} className="k-kpi-carte min-w-0 rounded-[14px] px-4 pb-3.5 pt-3 text-left">
          <span className="block truncate text-[14px] leading-5 text-ardoise">{x.mot}</span>
          <span className={`mt-1 block whitespace-nowrap font-titre text-[30px] leading-[36px] tracking-[-0.025em] tabular-nums ${ton(x.statut)}`}>{x.valeur}</span>
          <span className="mt-1 block truncate text-[13px] leading-[18px] text-ardoise">{x.sous}</span>
        </button>
      ))}
    </section>
  );
}

/** La conclusion d'une partie : la phrase en `encre`, son détail en gris dessous (l'écriture du Résumé IA). */
const Conclusion = ({ children, detail = null }) => (
  <div className="min-w-0 [text-wrap:pretty]">
    <p className="m-0 text-[17px] leading-6 text-encre">{children}</p>
    {detail && <p className="m-0 mt-[3px] text-[15px] leading-[22px] text-ardoise">{detail}</p>}
  </div>
);

/** Une carte du Marché : son nom en gris et sa source en tête, une seule idée dedans. */
function Carte({ titre, source = null, lien = null, className = "", children }) {
  return (
    <section aria-label={titre} className={`k-card k-carte-voile !rounded-[22px] flex min-w-0 flex-col gap-4 px-[22px] pb-5 pt-4 max-md:px-4 ${className}`}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h3 className="m-0 text-[15px] font-normal leading-6 text-ardoise">{titre}</h3>
        <Source texte={source} lien={lien} enBas={false} />
      </div>
      {children}
    </section>
  );
}

/** Une barre couchée : le bien en blanc avec sa lueur, le marché en gris. */
const Barre = ({ part, bien = false, alerte = false }) => (
  <span className="relative block h-2 w-full">
    <span className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${alerte ? "bg-alerte" : bien ? "bg-encre" : "bg-encre/30"}`} style={{ width: `${Math.max(1.5, Math.min(100, part))}%`, ...(bien && !alerte ? LUEUR : {}) }} />
  </span>
);

// --- Loyer ------------------------------------------------------------------------------------------------------------

const ECHELLE = { rue: "La rue", quartier: "Le quartier", ville: "La ville" };
const COLONNES_LOYER = "grid grid-cols-[minmax(0,26fr)_minmax(0,44fr)_minmax(0,15fr)_minmax(0,15fr)] items-center gap-5 max-md:grid-cols-[minmax(0,1fr)_auto_56px] max-md:gap-3";

function Loyer({ pts }) {
  const p = pts.loyer_marche;
  const d = p?.detail || {};
  const niveaux = Object.entries(d.niveaux || {}).filter(([, n]) => n && Number.isFinite(n.moyenne));
  if (!p || p.statut === "vide" || !(d.marche_m2 > 0)) return <Carte titre="Loyer face au marché"><Mesure p={p} sansLibelle /></Carte>;
  const e = ecartLoyer(d);
  const max = Math.max(d.loyer_m2 || 0, ...niveaux.map(([, n]) => n.moyenne)) || 1;
  const ancienne = String(p.resultat || "").match(/lecture Equimmox du .+$/)?.[0];
  const note = noteFourchettes(niveaux.map(([k, n]) => ({ nom: ECHELLE[k] || k, bas: n.basse, moyenne: n.moyenne, haut: n.haute })));
  const rayon = (m) => (m ? `à ${String(m).replace("1000m", "1 km").replace(/(\d)m$/, "$1 m")}` : null);
  const lignes = [
    d.loyer_m2 > 0 && { cle: "bien", nom: "Le bien", sous: "son loyer actuel", valeur: d.loyer_m2, bien: true },
    ...niveaux.map(([k, n]) => ({ cle: k, nom: ECHELLE[k] || k, sous: [rayon(n.rayon), n.basse > 0 && n.haute > 0 ? `le plus souvent ${entier(n.basse)} à ${entier(n.haute)}` : null].filter(Boolean).join(" · "), valeur: n.moyenne, ecart: d.loyer_m2 > 0 ? Math.round((d.loyer_m2 / n.moyenne - 1) * 100) : null })),
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      {e != null && (
        <div className="px-1"><Conclusion>{Math.abs(e) <= 15 ? "Le loyer est dans le marché." : e > 0 ? `Le loyer est ${e} % au-dessus de la rue : il risque de baisser au renouvellement.` : `Le loyer est ${Math.abs(e)} % sous celui de la rue : il peut monter au renouvellement.`}</Conclusion></div>
      )}
      <div role="table" aria-label="Le loyer du bien face au marché">
        <div role="row" className={`${COLONNES_LOYER} px-3 py-2.5 text-[13px] text-ardoise`}><span>Repère</span><span className="max-md:hidden" /><span className="text-right">€/m²/an</span><span className="text-right">Écart du bien</span></div>
        {lignes.map((l, k) => (
          <div key={l.cle} role="row" className={`${COLONNES_LOYER} border-t border-divider px-3 py-[13px] transition-colors ${k % 2 ? "hover:bg-encre/[0.03]" : "bg-encre/[0.03] hover:bg-encre/[0.05]"}`}>
            <span className="min-w-0"><span className="block truncate text-[15px] leading-[22px] text-encre">{l.nom}</span><span className="block truncate text-[13px] leading-[18px] text-ardoise">{l.sous}</span></span>
            <span className="max-md:hidden"><Barre part={(l.valeur / max) * 100} bien={l.bien} /></span>
            <span className={`text-right font-titre text-[17px] tabular-nums ${l.bien ? "text-encre" : "text-craie"}`}>{entier(l.valeur)}</span>
            <span className={`text-right font-titre text-[15px] tabular-nums ${l.ecart == null ? "text-brume" : l.ecart > 15 ? "text-alerte" : "text-encre"}`}>{l.ecart == null ? "" : signe(l.ecart)}</span>
          </div>
        ))}
      </div>
      <div className="flex items-end justify-between gap-6 px-3">
        <p className="m-0 min-w-0 max-w-[760px] flex-1 text-[13px] leading-[19px] text-ardoise">{note}</p>
        <Source enBas={false} lien={p.lien} texte={`Source : ${p.source || "Equimmox"}, baux de commerce existants${ancienne ? ` · ${ancienne}` : ""}`} />
      </div>
    </div>
  );
}

// --- Prix -------------------------------------------------------------------------------------------------------------

/**
 * Les ventes comparées sur leur échelle de prix au m² : un point par vente, la bande où tombe la moitié d'entre elles, la
 * médiane, et le bien en blanc. Passer sur un point dit laquelle c'est.
 */
function Ventes({ c }) {
  const [vue, setVue] = useState(null);
  const ventes = (c.ventes || []).filter((v) => Number.isFinite(v.prix_m2));
  const tout = [...ventes.map((v) => v.prix_m2), c.bien_m2, c.prix_m2?.median].filter((v) => Number.isFinite(v) && v > 0);
  if (!tout.length) return null;
  const [lo, hi] = [Math.min(...tout), Math.max(...tout)];
  const marge = (hi - lo || hi) * 0.06;
  const pos = (v) => ((v - lo + marge) / (hi - lo + 2 * marge)) * 100;
  // Une étiquette près d'un bord se cale dessus au lieu d'en sortir.
  const calage = (x) => (x > 82 ? { right: `${100 - x}%`, transform: "translateX(8px)" } : x < 18 ? { left: `${x}%`, transform: "translateX(-8px)" } : { left: `${x}%`, transform: "translateX(-50%)" });
  const q = c.prix_m2 || {};
  const v = vue != null ? ventes[vue] : null;
  return (
    <div>
      <div className="relative h-[118px]" onMouseLeave={() => setVue(null)}>
        {q.bas > 0 && q.haut > 0 && <span aria-hidden className="absolute top-[42px] h-9 rounded-[10px] bg-encre/[0.08]" style={{ left: `${pos(q.bas)}%`, width: `${pos(q.haut) - pos(q.bas)}%` }} />}
        <span aria-hidden className="absolute inset-x-0 top-[60px] h-px bg-trait" />
        {q.median > 0 && <><span aria-hidden className="absolute top-[42px] h-9 w-[2px] -translate-x-1/2 rounded-full bg-encre/60" style={{ left: `${pos(q.median)}%` }} /><span className="absolute top-[88px] whitespace-nowrap text-[13px] leading-[18px] tabular-nums text-ardoise" style={calage(pos(q.median))}>médiane {entier(q.median)}</span></>}
        {ventes.map((x, i) => (
          <button key={i} type="button" onMouseEnter={() => setVue(i)} onFocus={() => setVue(i)} onBlur={() => setVue(null)} aria-label={`${adresse(x.adresse)}, ${entier(x.prix_m2)} €/m²`} className="absolute top-[48px] grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full outline-none" style={{ left: `${pos(x.prix_m2)}%`, background: "transparent" }}>
            <span className={`block rounded-full transition-all duration-200 ${vue === i ? "h-3.5 w-3.5 bg-encre" : "h-2.5 w-2.5 bg-brume ring-2 ring-fond/60"}`} />
          </button>
        ))}
        {c.bien_m2 > 0 && <><span className="absolute top-[8px] whitespace-nowrap text-[14px] leading-5 tabular-nums text-encre" style={calage(pos(c.bien_m2))}>Le bien {entier(c.bien_m2)}</span><span aria-hidden className="pointer-events-none absolute top-[52px] h-4 w-4 -translate-x-1/2 rounded-full bg-encre" style={{ left: `${pos(c.bien_m2)}%`, ...LUEUR }} /></>}
      </div>
      <p className="m-0 min-h-[19px] truncate text-[13px] leading-[19px] text-ardoise" aria-live="polite">
        {v ? <><span className="text-encre">{adresse(v.adresse)}</span> · {[v.surface ? `${entier(v.surface)} m²` : null, v.prix ? euros(v.prix) : null, `${entier(v.prix_m2)} €/m²`, v.date ? new Date(`${v.date}T12:00:00Z`).toLocaleDateString("fr-FR", { month: "short", year: "numeric" }) : null].filter(Boolean).join(" · ")}</>
          : `${c.n} vente${c.n > 1 ? "s" : ""} de locaux ${c.cercle === "même rue" ? "dans la même rue" : `à ${c.cercle}`}${c.annees ? `, sur ${c.annees} ans` : ""} · €/m²`}
      </p>
    </div>
  );
}

function Prix({ pts }) {
  const v = pts.verdict_prix;
  const r = pts.rendement;
  const c = v?.detail?.comparaison;
  const { cap, rendement, taux } = rendementEtTaux(r);
  const max = Math.max(rendement || 0, taux || 0) || 1;
  const delta = rendement != null && taux != null ? Math.round((rendement - taux) * 100) / 100 : null;
  const points = delta != null ? `${virgule(Math.abs(delta))} point${Math.abs(delta) >= 2 ? "s" : ""}` : null;
  const ligne = (nom, valeur, bien) => (
    <div className="grid grid-cols-[104px_minmax(0,1fr)_64px] items-center gap-4">
      <span className={`text-[14px] ${bien ? "text-encre" : "text-ardoise"}`}>{nom}</span><Barre part={(valeur / max) * 100} bien={bien} /><span className={`text-right font-titre text-[15px] tabular-nums ${bien ? "text-encre" : "text-craie"}`}>{virgule(valeur)} %</span>
    </div>
  );
  return (
    <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,58fr)_minmax(0,42fr)]">
      <Carte titre="Face aux ventes" lien={v?.lien} source={c ? `Source : DVF, actes des notaires (fichiers publiés par Etalab) · ${c.n} vente${c.n > 1 ? "s" : ""} de locaux commerciaux ${c.cercle === "même rue" ? "dans la même rue" : `à ${c.cercle}`}${c.annees ? `, sur ${c.annees} ans` : ""}` : sourceDe(v)}>
        {c?.bien_m2 > 0 && c.ecart != null ? (
          <>
            <Conclusion detail={majuscule(v.detail?.verdict?.mot) || null}>{c.ecart === 0 ? "Le prix est celui des ventes autour." : `Le prix au m² est ${Math.abs(c.ecart)} % ${c.ecart > 0 ? "au-dessus" : "en dessous"} des ventes autour.`}</Conclusion>
            <div className="mt-auto"><Ventes c={c} /></div>
          </>
        ) : <><Mesure p={v ? { ...v, lien: null, source: null } : v} sansLibelle />{c && <div className="mt-auto"><Ventes c={c} /></div>}</>}
      </Carte>
      <Carte titre="Rendement" lien={r?.lien} source={[sourceDe(r), cap?.lecture ? `${majuscule(cap.lecture)}.` : null].filter(Boolean).join(" · ") || null}>
        {rendement != null && taux != null ? (
          <>
            <Conclusion>{Math.abs(delta) < 0.25 ? "Le rendement est au taux de la ville." : `Le rendement est ${points} ${delta < 0 ? "sous" : "au-dessus du"} ${delta < 0 ? "le taux" : "taux"} de la ville.`}</Conclusion>
            <div className="flex flex-col gap-3.5 py-1">{ligne("Le bien", rendement, true)}{ligne("La ville", taux, false)}</div>
            {cap?.moyenne > 0 && (
              <div className="mt-auto border-t border-divider pt-4">
                <p className="m-0 text-[14px] leading-5 text-ardoise">À {virgule(taux)} %, les murs valent</p>
                <p className="m-0 mt-1 flex flex-wrap items-baseline gap-x-3"><span className="font-titre text-[26px] leading-8 tracking-[-0.02em] tabular-nums text-encre">{euros(cap.moyenne)}</span>{cap.basse > 0 && cap.haute > 0 && <span className="text-[13px] text-ardoise">de {euros(cap.basse)} à {euros(cap.haute)}</span>}</p>
              </div>
            )}
          </>
        ) : rendement != null ? (
          // Sans taux validé pour la ville (13 nov. 2026) : le rendement dans la fourchette usuelle, 4 à 10 %, sans jugement.
          <>
            <Conclusion detail="Pas encore de taux validé pour cette ville : voici la fourchette habituelle des murs de commerce.">{virgule(rendement)} % brut</Conclusion>
            <div className="mt-auto"><JaugeFine min={3} max={11} valeur={rendement} zones={[{ de: 4, a: 10, statut: "a_voir" }]} graduations={[4, 7, 10]} unite={(x) => `${x} %`} /></div>
          </>
        ) : <Mesure p={r ? { ...r, lien: null, source: null } : r} sansLibelle />}
      </Carte>
    </div>
  );
}

// --- Emplacement ------------------------------------------------------------------------------------------------------

function Attente({ q }) {
  if (q.isError) return <p className="m-0 text-[14px] text-ardoise">{q.error?.message || "Pas calculé."}</p>;
  if (q.data) return <p className="m-0 text-[14px] text-ardoise">Pas de donnée.</p>;
  return <p className="m-0 flex items-center gap-2 text-[14px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Je calcule (la première fois, quelques secondes)</p>;
}

const Note = ({ x }) => (x.note == null ? <span className="text-[14px] text-brume">Pas de note</span> : <EtoilesSur5 note={x.note} />);

function Emplacement({ pts, rue, transactions }) {
  const t = pts.vacance?.detail?.taux;
  const adresseLue = rue?.adresse?.label && transactions ? rue.adresse.label : null;
  const q = useIndicateurs(adresseLue, t);
  const liste = q.data?.indicateurs || [];
  const de = (cle) => liste.find((x) => x.cle === cle) || null;
  const [commercial, loyerRue, transports] = [de("commercialite"), de("loyer"), de("transports")];
  const part = rue?.rue?.part_enseignes_pct;
  const noms = rue?.rue?.noms_enseignes || [];
  const historique = [...(rue?.local?.historique || [])].sort((a, b) => String(b.ouvert || "").localeCompare(String(a.ouvert || ""))).slice(0, 6);
  const rotation = String(pts.rotation?.resultat || "").match(/^(\d+ exploitants?)\s+(.*)$/);
  const reserve = String(pts.vacance?.resultat || "").split(" : ").slice(1).join(" : ");
  const echelle = Math.max(20, Number(t?.taux) || 0);
  const phrase = t?.taux != null ? phraseVacance(t.taux) : null;
  const barre = (nom, taux, bien = false) => (
    <div key={nom} className="grid grid-cols-[170px_minmax(0,1fr)_56px] items-center gap-4 max-md:grid-cols-[120px_minmax(0,1fr)_52px]">
      <span className={`truncate text-[14px] ${bien ? "text-encre" : "text-ardoise"}`}>{nom}</span><Barre part={(taux / echelle) * 100} bien={bien} alerte={bien && pts.vacance?.statut === "alerte"} /><span className={`text-right font-titre text-[15px] tabular-nums ${bien ? "text-encre" : "text-craie"}`}>{virgule(taux, 1)} %</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      {rue?.adresse && <CarteEmplacement rue={rue} vides={pts.vacance?.detail ? pts.vacance.detail.vides || [] : null} transactions={transactions} />}
      <div className="grid items-stretch gap-4 lg:grid-cols-3">
        {adresseLue && (
          <Carte titre={commercial?.provisoire ? "Commercialité · provisoire" : "Commercialité"} source={[commercial?.source, loyerRue?.source].filter(Boolean).join(" · ") || null}>
            {commercial ? <><Note x={commercial} /><p className="m-0 text-[15px] leading-[22px] text-encre [text-wrap:pretty]">{commercial.texte}</p></> : <Attente q={q} />}
            {loyerRue && <div className="mt-auto flex flex-col gap-2.5 border-t border-divider pt-4"><div className="flex items-center justify-between gap-3"><span className="text-[14px] text-ardoise">Loyer de la rue</span><Note x={loyerRue} /></div><p className="m-0 text-[14px] leading-5 text-ardoise [text-wrap:pretty]">{loyerRue.texte}</p></div>}
          </Carte>
        )}
        {pts.enseignes && (
          <Carte titre="Enseignes nationales" source={sourceDe(pts.enseignes)} lien={pts.enseignes.lien}>
            {part != null ? (
              <>
                <div><p className="m-0 font-titre text-[34px] leading-[40px] tracking-[-0.025em] tabular-nums text-encre">{Math.round(part)}<span className="text-[0.6em] text-ardoise"> %</span></p><p className="m-0 mt-0.5 text-[14px] leading-5 text-ardoise">des commerces ouverts de la rue</p></div>
                <span className="block h-2 overflow-hidden rounded-full bg-encre/[0.08]"><Barre part={part} bien /></span>
                {noms.length > 0 && <p className="m-0 mt-auto text-[14px] leading-[22px] text-craie [text-wrap:pretty]">{noms.slice(0, 12).join(", ")}{noms.length > 12 && <span className="text-ardoise"> et {noms.length - 12} autre{noms.length - 12 > 1 ? "s" : ""}</span>}</p>}
              </>
            ) : <Mesure p={{ ...pts.enseignes, lien: null, source: null }} sansLibelle />}
          </Carte>
        )}
        {adresseLue && (
          <Carte titre="Transports à 300 m" source={transports?.source}>
            {transports?.lignes ? (
              <ul className="m-0 -mt-1 list-none p-0">
                {transports.lignes.map((l, k) => <li key={l.cle} className={`flex items-baseline justify-between gap-4 py-[11px] text-[15px] leading-[22px] ${k ? "border-t border-divider" : ""}`}><span className={l.nombre ? "text-encre" : "text-ardoise"}>{l.nom}</span><span className={`font-titre text-[17px] tabular-nums ${l.nombre ? "text-encre" : "text-brume"}`}>{l.nombre == null ? "pas lu" : l.nombre}</span></li>)}
              </ul>
            ) : transports ? <p className="m-0 text-[15px] leading-[22px] text-encre">{transports.texte}</p> : <Attente q={q} />}
            {transports?.lignes && transports.texte && <p className="m-0 text-[14px] leading-5 text-ardoise">{transports.texte}</p>}
          </Carte>
        )}
      </div>
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        {pts.vacance && (
          <Carte titre="Signal de vacance" lien={pts.vacance.lien} source={[sourceDe(pts.vacance), SOURCE_REPERES].filter(Boolean).join(" ")}>
            {t?.taux != null ? (
              <>
                <Conclusion detail={[phrase ? majuscule(phrase) : null, reserve ? majuscule(reserve) : null].filter(Boolean).join(" · ")}>{t.vacants === 0 ? `Aucun local vide sur ${t.locaux} dans la rue.` : `${t.vacants} ${t.vacants > 1 ? "locaux vides" : "local vide"} sur ${t.locaux} dans la rue.`}</Conclusion>
                {barre("La rue", Number(t.taux), true)}
                {/* Les moyennes françaises à part de la rue (25 nov. 2026, Jules : « sinon on croit que c'est dans la même zone »). */}
                <div className="mt-auto flex flex-col gap-3 border-t border-divider pt-4"><p className="m-0 text-[13px] text-ardoise">En France, en moyenne</p>{REPERES_VACANCE.map((x) => barre(x.nom, x.taux))}</div>
              </>
            ) : <Mesure p={{ ...pts.vacance, lien: null, source: null }} sansLibelle />}
          </Carte>
        )}
        {pts.rotation && (
          <Carte titre="Rotation du local" source={sourceDe(pts.rotation)} lien={pts.rotation.lien}>
            {rotation ? <Conclusion detail={majuscule(rotation[2].split(" : ")[1]) || null}>{rotation[1]} {rotation[2].split(" : ")[0]}.</Conclusion> : <Mesure p={{ ...pts.rotation, lien: null, source: null }} sansLibelle />}
            {historique.length > 0 && <div className="mt-auto"><Frise lignes={historique.map((h) => ({ nom: h.nom, de: h.ouvert, a: h.ferme || null, actif: !h.ferme }))} /></div>}
          </Carte>
        )}
      </div>
    </div>
  );
}

// --- Ville ------------------------------------------------------------------------------------------------------------

function Ville({ pts }) {
  const c = pts.population?.detail;
  const rev = Number(pts.revenu?.detail?.revenu?.valeur_euros_an) || null;
  const ch = pts.chomage?.detail?.chomage;
  const tx = ch ? Number(String(ch.taux_pct).replace(",", ".")) : null;
  const chiffre = (n, unite) => <p className="m-0 font-titre text-[30px] leading-[36px] tracking-[-0.025em] tabular-nums text-encre">{n}<span className="text-[0.55em] text-ardoise"> {unite}</span></p>;
  const sous = (t) => <p className="m-0 mt-1 text-[14px] leading-5 text-ardoise">{t}</p>;
  const lu = (p, ok, dedans) => (ok ? dedans : <Mesure p={p ? { ...p, lien: null, source: null } : p} sansLibelle />);
  return (
    <div className="grid items-stretch gap-4 lg:grid-cols-3">
      <Carte titre="Population" source={sourceDe(pts.population)} lien={pts.population?.lien}>
        {lu(pts.population, c?.population > 0, <div>{chiffre(entier(c?.population), "habitants")}{sous([c?.nom, c?.densite_km2 ? `${entier(c.densite_km2)} au km²` : null, c?.departement].filter(Boolean).join(" · "))}</div>)}
      </Carte>
      <Carte titre="Revenu médian" source={sourceDe(pts.revenu)} lien={pts.revenu?.lien}>
        {lu(pts.revenu, rev > 0, <><div>{chiffre(entier(rev), "€ par an")}{sous("par unité de consommation")}</div><div className="mt-auto"><JaugeFine min={10000} max={Math.max(40000, Math.ceil((rev || 0) / 5000) * 5000 + 5000)} valeur={rev} zones={[{ de: 10000, a: 21000, statut: "a_voir" }]} graduations={[10000, 21000, Math.max(40000, Math.ceil((rev || 0) / 5000) * 5000 + 5000)]} unite={(x) => `${Math.round(x / 1000)} k€`} /></div></>)}
      </Carte>
      <Carte titre="Chômage" source={sourceDe(pts.chomage)} lien={pts.chomage?.lien}>
        {lu(pts.chomage, Number.isFinite(tx), <><div>{chiffre(virgule(tx, 1), "%")}{sous(`dans la zone d'emploi ${ch?.zone_emploi ? `de ${ch.zone_emploi}` : ""}`)}</div><div className="mt-auto"><JaugeFine min={0} max={Math.max(15, Math.ceil(tx || 0) + 3)} valeur={tx} zones={[{ de: 8, a: 11, statut: "a_voir" }, { de: 11, a: 40, statut: "alerte" }]} graduations={[0, 8, 11, Math.max(15, Math.ceil(tx || 0) + 3)]} unite={(x) => `${x} %`} /></div></>)}
      </Carte>
    </div>
  );
}

const BLOCS = { loyer: Loyer, prix: Prix, emplacement: Emplacement, ville: Ville, locataire: ({ pts }) => <div className="k-card">{<BlocLocataire pts={pts} />}</div> };

export default function MarcheAnalyse({ dealId, index = 0, apercu = false }) {
  const queryClient = useQueryClient();
  const q = useOutilsDossier(dealId, index);
  const lancer = useMutation({
    mutationFn: (outils) => base44.request("POST", `/api/preanalyse/dossiers/${encodeURIComponent(dealId)}/lots/${index}/outils`, { body: outils ? { outils } : {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cleOutilsDossier(dealId, index) }),
    onError: (e) => toast.error(e?.data?.error || e?.message || "Les outils n'ont pas pu partir"),
  });
  const verifier = useMutation({
    mutationFn: ({ id, verifie }) => base44.request("POST", `/api/outils/lancements/${id}/verifier`, { body: { verifie } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: cleOutilsDossier(dealId, index) }),
  });
  // Un dossier créé avant les outils n'a jamais été lancé : la première ouverture le fait.
  const lanceUneFois = useRef(false);
  useEffect(() => {
    if (apercu || !q.data || lanceUneFois.current) return;
    if (q.data.outils.some((o) => o.lancement)) return;
    if (!q.data.entrees?.adresse && !q.data.entrees?.locataire) return;
    lanceUneFois.current = true;
    lancer.mutate(null);
  }, [q.data, apercu]);
  // L'onglet ouvert : ce qui est arrivé est vu, la pastille « nouveau » s'éteint.
  useEffect(() => { if (!apercu && q.data) marquerVu(dealId, q.data); }, [q.data, dealId, apercu]);

  if (q.isLoading) return <div className="flex items-center gap-2 py-8 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</div>;
  if (q.isError) return <p className="py-8 text-[14px] text-alerte">{q.error?.message || "Les outils ne se lisent pas."}</p>;
  const { outils = [], entrees = {} } = q.data || {};
  const parOutil = Object.fromEntries(outils.map((o) => [o.cle, Object.fromEntries((o.lancement?.resultat?.points || []).map((p) => [p.cle, p]))]));

  return (
    <TooltipProvider delayDuration={100}>
      <div className="flex flex-col gap-11">
        {!entrees.adresse && !entrees.locataire && <p className="m-0 text-[14px] text-ardoise">Ajoutez l'adresse ou le locataire dans la préanalyse : les outils partiront seuls.</p>}
        <Essentiel pts={parOutil} />
        {outils.map((o) => {
          const Bloc = BLOCS[o.cle];
          const l = o.lancement;
          const lu = (l?.resultat?.points || []).length > 0;
          if (!Bloc) return null;
          return (
            <section key={o.cle} id={`outil-${o.cle}`} className="flex scroll-mt-6 flex-col gap-3">
              <Entete o={o} apercu={apercu} onRelancer={(c) => lancer.mutate(c)} onVerifier={(id, v) => verifier.mutate({ id, verifie: v })} relance={lancer.isPending} />
              {lu ? <Bloc pts={parOutil[o.cle]} rue={l.resultat.rue} transactions={o.cle === "emplacement" && entrees.adresse && !apercu ? { adresse: entrees.adresse, avecMurs: true } : null} />
                : <p className="m-0 border-t border-divider px-1 py-4 text-[14px] text-ardoise">{l?.statut === "en_cours" ? "Lecture en cours ; les autres outils s'affichent déjà." : l?.statut === "echec" ? `Échec : ${l.erreur || "la lecture n'a pas abouti"}` : "Pas encore lancé."}</p>}
            </section>
          );
        })}
        {!apercu && (
          <button type="button" onClick={() => lancer.mutate(null)} disabled={lancer.isPending} className="k-btn k-btn--verre !h-9 self-start !px-4 !text-[14px] disabled:opacity-50">
            {lancer.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}Tout relancer
          </button>
        )}
      </div>
    </TooltipProvider>
  );
}
