import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, RotateCcw } from "lucide-react";
import { base44 } from "@/api/base44Client";
import Chargement from "@/components/ui/Chargement";

// Ce que partagent les exercices de Se former (5 déc. 2026, Jules) : l'envoi de la partie finie, le classement en
// pseudos, le pseudo modifiable et l'écran de fin de partie. Dessin : docs/design-system.md, « Se former ».

export const nf = new Intl.NumberFormat("fr-FR");

export const Etiquette = ({ children, className = "" }) => <p className={`m-0 text-[12px] uppercase tracking-[.14em] text-brume ${className}`}>{children}</p>;

/** La barre à segments d'une partie : la couleur système pour les manches faites. */
export function Segments({ n, faites }) {
  return (
    <div className="mt-3 flex gap-1.5" aria-hidden="true">
      {Array.from({ length: n }, (_, k) => <span key={k} className="h-[4px] flex-1 rounded-full" style={{ background: k < faites ? "rgb(var(--k-couleur-rgb))" : "var(--k-ctl)" }} />)}
    </div>
  );
}

/** Envoie la partie finie une fois par tirage ; rend { id } de la partie gardée (null si rien n'a été gardé). */
export function usePartieEnvoyee({ finie, tirage, jeu, total, n, urlScore = "/api/formation/score", onFinie }) {
  const [partie, setPartie] = useState(null);
  const envoyee = useRef(-1);
  useEffect(() => {
    if (!finie || envoyee.current === tirage) return;
    envoyee.current = tirage;
    base44.request("POST", urlScore, { body: { jeu, points: total, manches: n } })
      .then((r) => { setPartie({ id: r?.id || null }); onFinie?.(); })
      .catch(() => setPartie({ id: null }));
  }, [finie, tirage, jeu, total, n, urlScore, onFinie]);
  useEffect(() => { if (!finie) setPartie(null); }, [finie]);
  return partie;
}

const jourCourt = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");

function LigneClassement({ l, neuve }) {
  const nom = l.nom || l.prenom || "?";
  return (
    <div className={`grid grid-cols-[28px_36px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 ${neuve ? "rounded-[14px] bg-seg-on" : ""}`}>
      <span className={`font-titre text-[16px] tabular-nums ${l.rang <= 3 ? "text-encre" : "text-brume"}`}>{l.rang}</span>
      <span className={`grid h-9 w-9 place-items-center overflow-hidden rounded-full text-[13px] ${l.moi ? "bg-encre text-fond" : "bg-ctl text-craie"}`}>
        {l.photo ? <img src={l.photo} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : l.equipe && !l.moi && l.nom ? "K" : nom.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 truncate text-[15px] text-encre">
        {nom}<span className="ml-2 text-[12.5px] text-brume">{neuve ? "cette partie" : jourCourt(l.le)}</span>
      </span>
      <span className="font-titre text-[16px] tabular-nums text-encre">{l.points}<span className="ml-1 text-[12px] text-brume">/ {l.sur}</span></span>
    </div>
  );
}

export function Pseudo({ pseudo, onChange }) {
  const [edition, setEdition] = useState(false);
  const [valeur, setValeur] = useState(pseudo || "");
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setValeur(pseudo || ""), [pseudo]);
  const valider = async (e) => {
    e.preventDefault();
    setEnvoi(true); setErreur(null);
    try {
      const r = await base44.request("POST", "/api/formation/pseudo", { body: { pseudo: valeur } });
      onChange?.(r.pseudo); setEdition(false);
    } catch (err) { setErreur(err?.message || "Ce pseudo n'a pas pu être gardé."); } finally { setEnvoi(false); }
  };
  if (!edition) {
    return (
      <p className="m-0 flex flex-wrap items-center gap-x-2 text-[13px] text-ardoise">
        Les autres vous voient sous le pseudo <span className="text-encre">{pseudo}</span>
        <button type="button" onClick={() => setEdition(true)} className="inline-flex items-center gap-1 text-encre underline-offset-4 hover:underline">
          <Pencil className="h-3.5 w-3.5" /> Modifier
        </button>
      </p>
    );
  }
  return (
    <form onSubmit={valider} className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input autoFocus value={valeur} maxLength={24} onChange={(e) => setValeur(e.target.value)} aria-label="Votre pseudo"
          className="h-10 min-w-0 flex-1 rounded-[12px] border border-bord-doux bg-ctl px-3.5 text-[14px] text-encre outline-none focus:border-bord-vif max-md:text-[16px]" />
        <button type="submit" disabled={envoi} className="k-btn k-btn--principal !h-10 !text-[13.5px]">Garder</button>
        <button type="button" onClick={() => { setEdition(false); setErreur(null); setValeur(pseudo || ""); }} className="k-btn k-btn--discret !h-10 !text-[13.5px]">Annuler</button>
      </div>
      {erreur ? <p className="m-0 text-[12.5px] text-neg">{erreur}</p> : <p className="m-0 text-[12.5px] text-brume">Votre nom n'apparaît jamais aux autres clients.</p>}
    </form>
  );
}

function Classement({ jeu, partie, urlClassement, anonyme }) {
  const [pseudo, setPseudo] = useState(null);
  const params = new URLSearchParams({ jeu });
  if (partie?.id) params.set("partie", partie.id);
  const { data, isLoading } = useQuery({
    queryKey: ["classement", urlClassement, jeu, partie?.id || null],
    queryFn: () => base44.request("GET", `${urlClassement}?${params.toString()}`),
    enabled: !!partie,
  });
  const lignes = data?.lignes || [];
  return (
    <section className="k-card p-6 max-md:p-4">
      <div className="mb-3 flex items-baseline justify-between gap-3 px-3">
        <h3 className="m-0 font-titre text-[19px] font-normal text-encre">Classement</h3>
        {data?.total ? <span className="text-[13px] text-ardoise">{nf.format(data.total)} partie{data.total > 1 ? "s" : ""}</span> : null}
      </div>
      {!partie || isLoading ? <div className="py-6"><Chargement taille="petit" titre="Le classement arrive" /></div>
        : !lignes.length ? <p className="m-0 px-3 py-4 text-[14px] text-ardoise">Aucune partie encore.</p>
          : (
            <div className="grid gap-0.5">
              {lignes.map((l) => <LigneClassement key={l.id} l={l} neuve={l.id === partie.id} />)}
              {data?.partie && (
                <>
                  <p className="m-0 py-1 text-center text-[13px] text-brume">···</p>
                  <LigneClassement l={data.partie} neuve />
                </>
              )}
            </div>
          )}
      {anonyme && (data?.pseudo || pseudo) && <div className="mt-4 border-t border-trait px-3 pt-4"><Pseudo pseudo={pseudo || data.pseudo} onChange={setPseudo} /></div>}
    </section>
  );
}

/**
 * La fin d'une partie : le score et une phrase, « Rejouer », puis le classement et les manches une à une.
 * `manches` : [{ titre, sous, points }].
 */
export function FinDePartie({ jeu, total, n, partie, manches, onRejouer, urlClassement = "/api/formation/classement", anonyme = true }) {
  const moyenne = Math.round(total / n);
  return (
    <div className="grid gap-5">
      <section className="k-card flex flex-wrap items-end justify-between gap-6 px-7 py-7 max-md:px-5">
        <div>
          <Etiquette>Partie terminée</Etiquette>
          <p className="k-nombre m-0 mt-3 leading-none" style={{ fontSize: 56 }}>{total}<span style={{ fontSize: 22, color: "var(--k-secondary)" }}> / {n * 100}</span></p>
          <p className="m-0 mt-3 text-[15px] text-ardoise">
            {moyenne >= 80 ? "Vous raisonnez comme un professionnel." : moyenne >= 50 ? "Le bon raisonnement, presque à chaque fois." : "Chaque partie affine votre œil : relisez les explications de vos manches."}
          </p>
        </div>
        <button type="button" onClick={onRejouer} className="k-btn k-btn--principal !text-[14px]"><RotateCcw className="h-4 w-4" /> Rejouer</button>
      </section>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Classement jeu={jeu} partie={partie} urlClassement={urlClassement} anonyme={anonyme} />
        <section className="k-card p-6 max-md:p-4">
          <h3 className="m-0 mb-3 px-1 font-titre text-[19px] font-normal text-encre">Vos manches</h3>
          {manches.map((f, k) => (
            <div key={k} className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 px-1 py-3 ${k ? "border-t border-trait" : ""}`}>
              <span className="min-w-0">
                <span className="block truncate text-[15px] text-encre">{f.titre}</span>
                <span className="block text-[13px] tabular-nums text-ardoise">{f.sous}</span>
              </span>
              <span className={`font-titre text-[17px] tabular-nums ${f.points >= 80 ? "text-pos" : f.points <= 20 ? "text-neg" : "text-encre"}`}>{f.points}</span>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

/** Le chargement, l'erreur et l'absence de manches, dits de la même façon pour tous les exercices. */
export function EtatPartie({ isError, refetch, charge, vide }) {
  if (isError) {
    return (
      <div className="k-card px-7 py-10 text-center">
        <p className="m-0 text-[15px] text-ardoise">L'exercice n'a pas pu se charger.</p>
        <button type="button" onClick={() => refetch()} className="k-btn k-btn--verre mt-5 !text-[14px]">Réessayer</button>
      </div>
    );
  }
  if (charge) return <div className="k-card py-16"><Chargement taille="grand" titre="L'exercice se prépare" etats={["On choisit les manches", "On prépare les réponses", "Presque prêt"]} /></div>;
  return <p className="k-card m-0 px-7 py-10 text-center text-[15px] text-ardoise">{vide}</p>;
}
