import React, { useMemo, useState } from "react";
import { useUser } from "@/components/providers/UserProvider";
import { FicheVue } from "@/components/fiche-dossier/FicheDossier";
import { FicheNouvelle } from "@/components/fiche-dossier/FicheNouvelle";
import FondHalo from "@/components/projet/FondHalo";

// La planche de la fiche (1er déc. 2026, Jules) : un interrupteur Ancienne / Nouvelle pour comparer, sur le fond du
// thème, avec le halo s'il est allumé (remonté de 200 px). La nouvelle fiche est celle de la plateforme
// (src/components/fiche-dossier/FicheNouvelle.jsx). Sébastien Robic par défaut, ou ?cle=… Réservée à l'équipe, hors menu.

const CLE_DEFAUT = "agent:6b02f558-2e53-4211-8a6a-d1bc9e305456"; // Sébastien Robic

function Interrupteur({ choisi, onChoisir }) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-surface-pleine p-1" role="tablist">
      {[["ancienne", "Ancienne"], ["nouvelle", "Nouvelle"]].map(([v, mot]) => (
        <button key={v} type="button" role="tab" aria-selected={choisi === v} onClick={() => onChoisir(v)}
          className={`inline-flex h-9 items-center rounded-full px-4 text-[15px] transition-colors ${choisi === v ? "bg-encre text-fond" : "text-craie hover:text-encre"}`} style={choisi === v ? undefined : { background: "transparent" }}>{mot}</button>
      ))}
    </div>
  );
}

export default function PlancheFiche() {
  const user = useUser();
  const [cle, setCle] = useState(() => new URLSearchParams(window.location.search).get("cle") || CLE_DEFAUT);
  const [version, setVersion] = useState("nouvelle");
  const ouvrir = useMemo(() => (c) => { setCle(c?.cle || c); window.scrollTo({ top: 0 }); }, []);
  const racine = typeof document !== "undefined" ? document.documentElement.dataset : {};
  const avecHalo = racine.halo === "1" && racine.theme !== "clair";
  if (user && user.role !== "admin") return <p className="p-8 text-[15px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-fond">
      {avecHalo && <FondHalo remonte={200} />}
      <div className="relative z-10 mx-auto flex w-full max-w-[860px] flex-col gap-5 px-5 pb-16 pt-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1 text-[13.5px] text-ardoise">Planche de la fiche</span>
          <Interrupteur choisi={version} onChoisir={setVersion} />
          {cle !== CLE_DEFAUT && <button type="button" onClick={() => setCle(CLE_DEFAUT)} className="text-[13.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>Revenir à Sébastien Robic</button>}
        </div>
        {user?.role === "admin" && (version === "nouvelle"
          ? <FicheNouvelle key={cle} cle={cle} onOuvrir={ouvrir} />
          : <FicheVue key={cle} cle={cle} onOuvrir={ouvrir} onAction={() => {}} onVue={() => {}} />)}
      </div>
    </div>
  );
}
