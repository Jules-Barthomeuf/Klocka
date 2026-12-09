import React, { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { etatDuTelephone, relierCeTelephone } from "@/lib/portable";

// « Recevoir les appels sur ce téléphone » (9 déc. 2026, Jules : « on clique sur Appeler, ça envoie le numéro dans le
// téléphone ») : une carte en bas de l'écran, dans Klocka ouverte depuis l'écran d'accueil du portable, tant que ce
// téléphone n'est pas relié. Un tap demande la permission et relie le téléphone ; « Plus tard » la range pour la journée.
// Déjà autorisé, le téléphone se relie sans rien montrer (un nouvel abonnement après une réinstallation).
const RANGEE = "klocka-recevoir-appels-plus-tard";

export function useRecevoirAppels() {
  const [etat, setEtat] = useState(() => (typeof window === "undefined" ? null : etatDuTelephone()));
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [relie, setRelie] = useState(false);
  useEffect(() => {
    if (etat?.possible && etat.permission === "granted") relierCeTelephone().then(() => setRelie(true), () => {});
  }, [etat?.possible, etat?.permission]);
  const activer = async () => {
    setEnCours(true); setErreur(null);
    try { await relierCeTelephone(); setRelie(true); } catch (e) { setErreur(e?.message || "Ça n'a pas marché."); }
    setEnCours(false); setEtat(etatDuTelephone());
  };
  return { etat, erreur, enCours, relie, activer };
}

export function BoutonRecevoirAppels({ className = "" }) {
  const { erreur, enCours, relie, activer } = useRecevoirAppels();
  return (
    <div className={`flex flex-col items-center gap-3 ${className}`}>
      {relie
        ? <p className="m-0 text-[15px] text-encre">Ce téléphone reçoit les appels. Sur l'ordinateur, « Appeler » enverra le numéro ici.</p>
        : <button type="button" onClick={activer} disabled={enCours} className="inline-flex h-12 items-center gap-2 rounded-full bg-menthe px-6 text-[15px] text-sur-menthe disabled:opacity-60">
            <Phone className="h-4 w-4" strokeWidth={1.8} />{enCours ? "Un instant…" : "Recevoir les appels sur ce téléphone"}
          </button>}
      {erreur && <p className="m-0 max-w-[34ch] text-center text-[13.5px] text-alerte">{erreur}</p>}
    </div>
  );
}

export default function CarteRecevoirAppels() {
  const { etat, erreur, enCours, relie, activer } = useRecevoirAppels();
  const [rangee, setRangee] = useState(() => { try { return localStorage.getItem(RANGEE) === new Date().toDateString(); } catch { return false; } });
  if (!etat?.installee || !etat.possible || etat.permission !== "default" || relie || rangee) return null;
  const plusTard = () => { try { localStorage.setItem(RANGEE, new Date().toDateString()); } catch { /* sans mémoire */ } setRangee(true); };
  return (
    <div role="dialog" aria-label="Recevoir les appels sur ce téléphone" className="fixed inset-x-3 z-50 rounded-bloc bg-surface-pleine p-4 shadow-lg" style={{ bottom: "calc(12px + env(safe-area-inset-bottom))", boxShadow: "inset 0 0 0 1px var(--k-bord-doux), 0 18px 40px rgb(0 0 0 / .25)" }}>
      <p className="m-0 text-[16px] text-encre">Recevoir les appels sur ce téléphone ?</p>
      <p className="m-0 mt-1 text-[13.5px] text-ardoise">Quand tu cliques sur « Appeler » sur l'ordinateur, le numéro arrive ici en notification : un tap, et ton portable appelle.</p>
      {erreur && <p className="m-0 mt-2 text-[13.5px] text-alerte">{erreur}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={activer} disabled={enCours} className="h-10 flex-1 rounded-full bg-menthe px-4 text-[14.5px] text-sur-menthe disabled:opacity-60">{enCours ? "Un instant…" : "Activer"}</button>
        <button type="button" onClick={plusTard} className="h-10 rounded-full px-4 text-[14.5px] text-craie" style={{ background: "transparent" }}>Plus tard</button>
      </div>
    </div>
  );
}
