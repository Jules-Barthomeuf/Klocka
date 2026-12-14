import React from "react";

// Ses derniers mails, en tête de la colonne de droite (14 déc. 2026, Jules : « on doit voir à droite les derniers mails qu'il
// nous a envoyés, et quand ») : les trois plus récents, le plus récent d'abord, avec le jour, l'objet et la première ligne.
// Le fil de l'agent (`/api/prospection/relances/fil`, Gmail lu sans IA) les donne déjà ; rien de nouveau ne paie.
const JOUR = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : "");
const ilYA = (iso) => {
  const j = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  return j <= 0 ? "aujourd'hui" : j === 1 ? "hier" : j < 60 ? `il y a ${j} jours` : `il y a ${Math.round(j / 30)} mois`;
};
const premiereLigne = (t) => String(t || "").split("\n").map((l) => l.trim()).filter(Boolean).find((l) => !/^(bonjour|hello|salut|madame|monsieur)\b/i.test(l)) || "";

export default function SesDerniersMails({ fil = [], chargement = false, prenom = "lui" }) {
  const siens = fil.filter((e) => e.type === "reponse").sort((a, b) => String(b.le).localeCompare(String(a.le))).slice(0, 3);
  return (
    <section className="flex flex-col gap-2" aria-label="Ses derniers mails">
      <span className="text-[12.5px] text-brume">Ses derniers mails</span>
      {chargement ? <p className="m-0 text-[13.5px] text-ardoise">Lecture des mails…</p>
        : !siens.length ? <p className="m-0 text-[13.5px] text-ardoise">{prenom === "lui" ? "Il" : prenom} ne nous a pas encore écrit.</p>
        : siens.map((e, i) => (
          <div key={`${e.le}-${i}`} className="flex flex-col gap-0.5 rounded-[14px] bg-relief px-3.5 py-2.5">
            <span className="text-[12px] tabular-nums text-ardoise">{JOUR(e.le)} · {ilYA(e.le)}{e.pieces ? ` · ${e.pieces} pièce${e.pieces > 1 ? "s" : ""} jointe${e.pieces > 1 ? "s" : ""}` : ""}</span>
            {e.objet && <span className="truncate text-[13.5px] text-encre">{e.objet}</span>}
            {premiereLigne(e.texte) && <span className="line-clamp-2 text-[13px] leading-[1.45] text-craie">{premiereLigne(e.texte)}</span>}
          </div>
        ))}
    </section>
  );
}
