import React, { useEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import Calendrier from "@/components/ui/calendrier";
import { ajouterJours } from "@/lib/projection-couts";

// La période choisie à la main (8 déc. 2026, Jules : « en haut aussi, on doit pouvoir sélectionner la période qu'on veut
// voir ; à gauche de 7J, Personnalisé »). Une pastille qui ouvre le calendrier du mois : un clic sur le premier jour, un clic
// sur le dernier, dans un ordre ou l'autre, et la page suit. En jours complets : la journée en cours a sa propre carte.

const PROFONDEUR = 180;
const court = (iso, mois = true) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", ...(mois ? { month: "short" } : {}), timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const libelle = ({ de, a }) => (de === a ? court(de) : `${court(de, de.slice(0, 7) !== a.slice(0, 7))} – ${court(a)}`);

/** Les périodes d'un clic, sans celles qui n'ont pas encore de jour complet. */
function raccourcis(aujourdhui) {
  const hier = ajouterJours(aujourdhui, -1);
  const lundi = ajouterJours(aujourdhui, -((new Date(`${aujourdhui}T12:00:00Z`).getUTCDay() + 6) % 7));
  const debutMois = `${aujourdhui.slice(0, 7)}-01`;
  const finMoisAvant = ajouterJours(debutMois, -1);
  return [
    ["Cette semaine", lundi, hier],
    ["Semaine dernière", ajouterJours(lundi, -7), ajouterJours(lundi, -1)],
    ["Ce mois-ci", debutMois, hier],
    ["Mois dernier", `${finMoisAvant.slice(0, 7)}-01`, finMoisAvant],
  ].filter(([, de, a]) => de <= a);
}

export default function ChoixPeriode({ valeur, onChoisir, aujourdhui }) {
  const [ouvert, setOuvert] = useState(false);
  const [debut, setDebut] = useState(null);
  const cadre = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (!cadre.current?.contains(e.target)) setOuvert(false); };
    const touche = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", touche);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", touche); };
  }, [ouvert]);
  const poser = (de, a) => { onChoisir(de <= a ? { de, a } : { de: a, a: de }); setDebut(null); setOuvert(false); };
  const hier = ajouterJours(aujourdhui, -1);
  return (
    <div ref={cadre} className="relative">
      <button type="button" onClick={() => { setDebut(null); setOuvert((o) => !o); }} aria-pressed={!!valeur} aria-expanded={ouvert} aria-haspopup="dialog" className="k-pastille-ronde">
        <CalendarDays strokeWidth={2.2} />{valeur ? libelle(valeur) : "Personnalisé"}
      </button>
      {ouvert && (
        <div role="dialog" aria-label="Choisir la période" className="absolute left-0 top-[38px] z-50 w-[300px] rounded-[18px] border border-bord bg-surface-pleine p-4 shadow-[0_18px_40px_rgb(0_0_0/0.18)]">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {raccourcis(aujourdhui).map(([mot, de, a]) => (
              <button key={mot} type="button" onClick={() => poser(de, a)} aria-pressed={valeur?.de === de && valeur?.a === a} className="k-pastille-ronde k-pastille-ronde--texte">{mot}</button>
            ))}
          </div>
          <Calendrier valeur={debut || valeur?.a || hier} plage={debut ? { de: debut, a: debut } : valeur} min={ajouterJours(aujourdhui, -PROFONDEUR)} max={hier}
            onChoisir={(j) => (debut ? poser(debut, j) : setDebut(j))} label="Les jours de la période" />
          <p className="m-0 mt-3 text-[12.5px] leading-[18px] text-ardoise">{debut ? `Du ${court(debut)} : choisissez le dernier jour.` : "Choisissez le premier jour, puis le dernier."}</p>
        </div>
      )}
    </div>
  );
}
