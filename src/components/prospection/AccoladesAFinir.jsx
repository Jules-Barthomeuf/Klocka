import React from "react";

// Ce qui reste à écrire dans un mail tiré d'un canevas (14 déc. 2026, Jules, sur un vrai essai : « ça devrait remplir les
// champs ») : le mois, la ville et le prénom de l'analyste se remplissent seuls (modele-relance.js) ; ce que la plateforme
// ne sait pas dire à la place de l'analyste, comme {détail de l'appel}, reste entre accolades et bloque l'envoi. Le résumé
// du dernier appel où on l'a eu est rappelé dessous, pour l'écrire vite.
const jour = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export default function AccoladesAFinir({ restantes = [], appel = null }) {
  if (!restantes.length) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-[14px] px-4 py-3 text-[13.5px] leading-[1.5]" style={{ background: "rgb(var(--k-couleur-rgb) / 0.10)" }} role="status">
      <p className="m-0 text-encre">À compléter avant l'envoi : {restantes.join(", ")}</p>
      {appel?.resume
        ? <p className="m-0 text-ardoise">Votre dernier appel, le {jour(appel.le)} : {appel.resume}</p>
        : <p className="m-0 text-ardoise">{appel ? `Votre dernier appel date du ${jour(appel.le)}, sans résumé noté.` : "Aucun appel où on l'a eu n'est noté."}</p>}
    </div>
  );
}
