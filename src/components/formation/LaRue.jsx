import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, Check, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { kEuros } from "@/lib/clients-commerces";
import Chargement from "@/components/ui/Chargement";
import { EtatPartie, Etiquette, FinDePartie, nf, Segments, usePartieEnvoyee } from "./commun";

// Les exercices à curseur de Se former, sur de vraies adresses (5 déc. 2026, Jules : « fais-le en mode design system ;
// à la fin un classement ; à la fin de chaque manche, pourquoi c'est plus cher ou moins cher »), partagés avec la page
// Jeux de l'équipe :
// - La rue (`jeu="rue"`) : le loyer d'une boutique et le prix des murs au m², en alternance ;
// - Le rendement (`jeu="rendement"`) : une annonce de murs loués, on estime le rendement, le prix demandé répond.
// Les manches et leur explication viennent du serveur (server/formation.js), sans modèle.

const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";
const eur = (x) => `${nf.format(Math.round(x))}\u00a0€`;
const rayonLu = (r) => (r ? `${String(r).replace("m", "")} m` : "500 m");
const pourcent = (x) => `${nf.format(Math.round(x * 10) / 10)} %`;
const embed = (q) => `https://www.google.com/maps/embed/v1/streetview?key=${MAPS_KEY}&${q}&fov=90`;

/** Le panorama Google d'une adresse, tourné vers le local, ou d'un point connu. */
function VueRue({ adresse, point = null, pres = null }) {
  const { data, isFetched } = useQuery({
    queryKey: ["panorama-adresse", adresse, pres ? `${pres.lat},${pres.lon}` : ""],
    queryFn: () => base44.request("GET", `/api/streetview/panorama?adresse=${encodeURIComponent(adresse)}${pres ? `&lat=${pres.lat}&lon=${pres.lon}` : ""}`),
    enabled: !!adresse && !point,
    staleTime: Infinity,
    retry: 1,
  });
  const pano = data?.panorama;
  const p = point || data?.point;
  const src = !point && pano?.pano ? embed(`pano=${encodeURIComponent(pano.pano)}&heading=${pano.cap ?? 0}&pitch=0`) : p ? embed(`location=${p.lat},${p.lon}`) : null;
  return (
    <div className="relative h-full min-h-[300px] overflow-hidden rounded-[22px] bg-ctl">
      {!point && !isFetched ? <div className="absolute inset-0 grid place-items-center"><Chargement taille="petit" /></div>
        : src ? <iframe key={src} src={src} title={`Street View, ${adresse || "l'emplacement"}`} className="absolute inset-0 h-full w-full border-0" allowFullScreen referrerPolicy="no-referrer-when-downgrade" />
          : <p className="absolute inset-0 m-0 grid place-items-center px-6 text-center text-[14px] text-ardoise">Pas de vue de la rue pour cette adresse.</p>}
    </div>
  );
}

// Les points, sur 100 : 100 à 10 % près, 0 au-delà de 60 % d'écart (la règle de server/jeux-immo.js). Pour le rendement,
// l'écart se lit de la même façon : il est celui du prix qu'il donne.
const points = (estime, vrai) => {
  if (!(estime > 0) || !(vrai > 0)) return 0;
  const e = Math.abs(Math.log(estime / vrai));
  const e10 = Math.log(1.1);
  const e60 = Math.log(1.6);
  return e <= e10 ? 100 : e >= e60 ? 0 : Math.round(100 * (1 - (e - e10) / (e60 - e10)));
};
const logEchelle = (bas, haut, pas) => ({
  versValeur: (t) => Math.round((bas * (haut / bas) ** t) / pas) * pas,
  versCurseur: (v) => Math.log(v / bas) / Math.log(haut / bas),
});
const lieu = (m) => (m.adresse ? String(m.adresse).replace(/\s*\d{5}.*$/, "") : "Adresse non donnée");

const SORTES = {
  loyer: {
    nom: "Loyer",
    question: "Combien se loue une boutique ici ?",
    unite: "€ / m² / an",
    bornes: [60, 2000], depart: 300, ...logEchelle(60, 2000, 5),
    afficher: (v) => nf.format(v), borne: (v) => `${nf.format(v)} €`,
    aide: (v) => `Pour une boutique de 80 m², ${eur(v * 80)} de loyer par an.`,
    vrai: (m) => m.loyer.milieu,
    titre: (m) => m.rue || lieu(m),
    reponse: (m) => ({ etiquette: "Le loyer relevé", suite: "€ / m² / an",
      details: [["Fourchette des baux", `${nf.format(m.loyer.basse)} à ${nf.format(m.loyer.haute)} €`], ["Relevés", `Baux de commerces à ${rayonLu(m.rayon)}${m.surface?.min ? `, ${m.surface.min} à ${m.surface.max} m²` : ""}`]] }),
  },
  prix: {
    nom: "Prix des murs",
    question: "Combien valent les murs ici, au m² ?",
    unite: "€ / m²",
    bornes: [800, 20000], depart: 3000, ...logEchelle(800, 20000, 50),
    afficher: (v) => nf.format(v), borne: (v) => `${nf.format(v)} €`,
    aide: (v) => `Pour un local de 80 m², ${kEuros(v * 80)}.`,
    vrai: (m) => m.prix_m2,
    titre: (m) => lieu(m),
    reponse: (m) => ({ etiquette: "Le prix demandé", suite: "€ / m²",
      details: [["L'annonce", `${nf.format(m.surface)} m² à ${kEuros(m.prix)}`], ["Le local", m.loue ? "Vendu loué" : "Vendu libre"]] }),
  },
  rendement: {
    nom: "Rendement",
    question: "À quel rendement ces murs sont-ils mis en vente ?",
    unite: "%",
    bornes: [3, 15], depart: 6,
    versValeur: (t) => Math.round((3 + 12 * t) * 10) / 10,
    versCurseur: (v) => (v - 3) / 12,
    afficher: (v) => nf.format(v), borne: (v) => `${nf.format(v)} %`,
    aide: (v, m) => `À ${pourcent(v)}, ces murs vaudraient ${kEuros((m.loyer / v) * 100)}.`,
    vrai: (m) => m.rendement,
    titre: (m) => lieu(m),
    contexte: (m) => [["Loyer annuel", eur(m.loyer)], ["Surface", m.surface ? `${nf.format(m.surface)} m²` : "Non donnée"], ["Loyer au m²", m.loyer_m2 ? `${nf.format(m.loyer_m2)} €` : "Non donné"]],
    reponse: (m) => ({ etiquette: "Le rendement de l'annonce", suite: "%",
      details: [["Prix demandé", kEuros(m.prix)], ["Loyer", `${eur(m.loyer)} par an`]] }),
  },
};

// Les flèches disent dans quel sens chaque fait pousse le chiffre qu'on cherche.
const SENS = {
  plus: { Icone: TrendingUp, classe: "text-pos", mot: "À la hausse" },
  moins: { Icone: TrendingDown, classe: "text-neg", mot: "À la baisse" },
  egal: { Icone: Minus, classe: "text-ardoise", mot: "" },
};

function Pourquoi({ explication, titre }) {
  const { ville, lignes = [] } = explication || {};
  if (!ville && !lignes.length) return null;
  return (
    <div className="grid gap-3">
      <Etiquette>{titre}</Etiquette>
      {ville && <p className="m-0 text-[15px] leading-[1.55] text-encre">{ville.texte}</p>}
      {lignes.length > 0 && (
        <div className="grid rounded-[18px] bg-ctl">
          {lignes.map((l, k) => {
            const s = SENS[l.sens] || SENS.egal;
            return (
              <div key={l.cle} className={`flex gap-3.5 px-4 py-3.5 ${k ? "border-t border-trait" : ""}`}>
                <s.Icone className={`mt-0.5 h-4 w-4 flex-none ${s.classe}`} strokeWidth={2} aria-label={s.mot || undefined} />
                <div className="min-w-0">
                  <p className="m-0 text-[14px] leading-[1.5] text-encre">{l.fait}</p>
                  <p className="m-0 mt-1 text-[13px] leading-[1.5] text-ardoise">{l.lecon}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Une partie de six manches à curseur. `jeu` : « rue » ou « rendement ». `urlScore` et `urlClassement` disent où va la
 * partie finie ; `anonyme` : classement en pseudos (client).
 */
export default function LaRue({ jeu = "rue", urlScore = "/api/formation/score", urlClassement = "/api/formation/classement", anonyme = true, nombre = 6, onFinie }) {
  const [tirage, setTirage] = useState(0);
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["formation-partie", jeu, tirage],
    queryFn: () => base44.request("GET", `/api/formation/partie/${jeu}?n=${nombre}`),
    staleTime: Infinity,
  });
  const manches = (data?.manches || []).slice(0, nombre);
  const [i, setI] = useState(0);
  const [t, setT] = useState(null);
  const [faits, setFaits] = useState([]);
  const m = manches[i];
  const sorte = m ? SORTES[m.type] : null;
  const curseur = t ?? (sorte ? sorte.versCurseur(sorte.depart) : 0);
  const estime = sorte ? sorte.versValeur(curseur) : 0;
  const fait = faits[i];
  const total = faits.reduce((s, f) => s + (f?.points || 0), 0);
  const n = manches.length;
  const finie = n > 0 && i >= n && faits.filter(Boolean).length === n;
  const partie = usePartieEnvoyee({ finie, tirage, jeu, total, n, urlScore, onFinie });
  const rejouer = () => { setTirage((x) => x + 1); setI(0); setFaits([]); setT(null); };

  if (isError || !n) return <EtatPartie isError={isError} refetch={refetch} charge={isFetching} vide="Aucune manche à jouer pour l'instant." />;

  if (!m) {
    return (
      <FinDePartie jeu={jeu} total={total} n={n} partie={partie} onRejouer={rejouer} urlClassement={urlClassement} anonyme={anonyme}
        manches={faits.filter(Boolean).map((f) => ({
          titre: `${f.sorte.titre(f.m)} · ${f.m.ville || ""}`,
          sous: `${f.sorte.nom} · ${f.sorte.afficher(f.estime)} pour ${f.sorte.afficher(f.vrai)} ${f.sorte.unite}`,
          points: f.points,
        }))} />
    );
  }

  const vrai = sorte.vrai(m);
  // La vue se cherche par l'adresse, tournée vers le local (le point seul tombait parfois dans une boutique) ; le point
  // d'une annonce aide à lever les homonymes, et sert seul quand l'annonce n'a pas d'adresse.
  const vue = m.type === "loyer" ? { adresse: m.adresse }
    : m.adresse ? { adresse: `${m.adresse}, ${m.ville || ""}`, pres: m.point || null } : { point: m.point || null };
  const valider = () => setFaits((f) => { const c = f.slice(); c[i] = { m, sorte, estime, vrai, points: points(estime, vrai) }; return c; });
  const ecart = fait ? Math.round(((estime - vrai) / vrai) * 100) : 0;
  const r = fait ? sorte.reponse(m) : null;
  const pts = Math.round(Math.abs(estime - vrai) * 10) / 10;
  const ecartDit = m.type === "rendement"
    ? (pts === 0 ? "Pile dessus" : `Vous étiez ${nf.format(pts)} point${pts >= 2 ? "s" : ""} ${estime > vrai ? "au-dessus" : "en dessous"}`)
    : (ecart === 0 ? "Pile dessus" : `Vous étiez ${Math.abs(ecart)} % ${ecart > 0 ? "au-dessus" : "en dessous"}`);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="k-card p-2.5 lg:sticky lg:top-6 lg:self-start">
        <div className="h-[520px] max-md:h-[300px]"><VueRue key={`${tirage}-${i}-${m.adresse}`} {...vue} /></div>
      </div>
      <section className="k-card flex min-w-0 flex-col gap-6 px-7 py-7 max-md:px-5">
        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="k-pastille">{sorte.nom}</span>
            <span className="text-[13px] tabular-nums text-ardoise">Manche {i + 1} sur {n} · {total} pts</span>
          </div>
          <Segments n={n} faites={i + (fait ? 1 : 0)} />
          <h2 className="m-0 mt-5 font-titre text-[26px] font-normal leading-tight tracking-[-0.01em] text-encre">{sorte.titre(m)}</h2>
          <p className="m-0 mt-1 text-[14px] text-ardoise">{m.ville}</p>
        </div>

        {sorte.contexte && (
          <div className="grid grid-cols-3 gap-4 rounded-[18px] bg-ctl px-4 py-4">
            {sorte.contexte(m).map(([k, v]) => <div key={k} className="min-w-0"><Etiquette>{k}</Etiquette><p className="m-0 mt-1.5 font-titre text-[18px] tabular-nums text-encre">{v}</p></div>)}
          </div>
        )}

        <div>
          <p className="m-0 text-[15px] text-craie">{sorte.question}</p>
          <p className="k-nombre m-0 mt-3 leading-none" style={{ fontSize: 44 }}>{sorte.afficher(estime)}<span style={{ fontSize: 16, color: "var(--k-secondary)" }}> {sorte.unite}</span></p>
          <input type="range" min={0} max={1} step={0.001} value={curseur} disabled={!!fait} onChange={(e) => setT(Number(e.target.value))}
            aria-label={sorte.question} className="mt-5 w-full accent-menthe disabled:opacity-50" />
          <div className="mt-1 flex justify-between text-[12.5px] tabular-nums text-brume"><span>{sorte.borne(sorte.bornes[0])}</span><span>{sorte.borne(sorte.bornes[1])}</span></div>
          <p className="m-0 mt-3 text-[13.5px] text-ardoise">{sorte.aide(estime, m)}</p>
        </div>

        {!fait ? (
          <button type="button" onClick={valider} className="k-btn k-btn--principal self-start !text-[14px]"><Check className="h-4 w-4" /> Valider</button>
        ) : (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="grid gap-5 border-t border-trait pt-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <Etiquette>{r.etiquette}</Etiquette>
                <p className="k-nombre m-0 mt-2 leading-none" style={{ fontSize: 34 }}>{sorte.afficher(vrai)}<span style={{ fontSize: 14, color: "var(--k-secondary)" }}> {r.suite}</span></p>
                <p className={`m-0 mt-2 text-[14px] ${fait.points >= 100 ? "text-pos" : fait.points === 0 ? "text-neg" : "text-ardoise"}`}>{ecartDit}</p>
              </div>
              <p className="m-0 text-right">
                <span className="k-nombre block leading-none" style={{ fontSize: 44 }}>{fait.points}</span>
                <span className="text-[12.5px] text-brume">points</span>
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {r.details.map(([k, v]) => <div key={k}><Etiquette>{k}</Etiquette><p className="m-0 mt-1 text-[13.5px] tabular-nums text-craie">{v}</p></div>)}
            </div>
            <Pourquoi explication={m.explication} titre={m.type === "rendement" ? "Pourquoi ce rendement" : "Pourquoi ce prix"} />
            <button type="button" onClick={() => { setI((x) => x + 1); setT(null); }} className="k-btn k-btn--principal justify-self-start !text-[14px]">
              {i + 1 >= n ? "Voir mon score" : "Manche suivante"} <ArrowRight className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </section>
    </div>
  );
}
