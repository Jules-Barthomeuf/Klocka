import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { Klock } from "./Klock";
import FeedbackKlock, { useThemeApp } from "./FeedbackKlock";

// Le petit Klock du coin (19 déc. 2026, Jules : « une petite Klock de feedback en bas à droite, pour les admins sauf
// Paul ; on passe la souris ou on clique, et ça ouvre le feedback comme dans la page, sans quitter celle où on est »).
// Le Feedback reste aussi dans la carte du profil. La fenêtre est la même que la page (FeedbackKlock) : la remarque part
// au même endroit, avec la page où l'on est (Layout la garde dans sessionStorage).
//
// Le survol ouvre, et la souris qui s'en va referme, sauf si l'on a commencé : un clic, une touche, ou du texte, et la
// fenêtre reste jusqu'à la croix, Échap ou un clic à côté. Fermée, elle reste montée : le texte en cours est gardé.

const GRACE_MS = 300;

export default function KlockDuCoin({ assistantVisible = false }) {
  const qc = useQueryClient();
  const theme = useThemeApp();
  const { prefs } = usePersonnalisation();
  const [ouvert, setOuvert] = useState(false);
  const [monte, setMonte] = useState(false);
  const [tenu, setTenu] = useState(false);
  const zone = useRef(null);
  const fermeture = useRef(0);

  // La pilule de l'assistant occupe déjà le coin sur la plupart des pages : Klock se pose au-dessus.
  const bas = assistantVisible && !["gauche", "masquee"].includes(prefs?.assistant) ? 84 : 20;

  const ouvrir = (garder = false) => {
    clearTimeout(fermeture.current);
    setMonte(true);
    setOuvert(true);
    if (garder) setTenu(true);
  };
  const fermer = () => { clearTimeout(fermeture.current); setOuvert(false); setTenu(false); };
  const quitter = () => {
    if (tenu) return;
    fermeture.current = window.setTimeout(() => setOuvert(false), GRACE_MS);
  };

  useEffect(() => () => clearTimeout(fermeture.current), []);
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e) => { if (e.key === "Escape") fermer(); };
    const clic = (e) => { if (tenu && zone.current && !zone.current.contains(e.target)) fermer(); };
    window.addEventListener("keydown", touche);
    window.addEventListener("mousedown", clic);
    return () => { window.removeEventListener("keydown", touche); window.removeEventListener("mousedown", clic); };
  }, [ouvert, tenu]);

  return (
    <div ref={zone} className="fixed right-5 z-[45] flex flex-col items-end gap-3 print:hidden max-md:hidden" style={{ bottom: bas }}
      onMouseEnter={() => ouvrir()} onMouseLeave={quitter}>
      {monte && (
        <section
          aria-label="Feedback"
          hidden={!ouvert}
          onMouseDown={() => setTenu(true)}
          onKeyDown={() => setTenu(true)}
          className="relative w-[520px] max-w-[calc(100vw-40px)] max-h-[calc(100vh-140px)] overflow-y-auto rounded-[24px] bg-fond px-5 pb-5 pt-4 shadow-[var(--k-pop-shadow)] animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          <button type="button" onClick={fermer} aria-label="Fermer" title="Fermer"
            className="absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full text-ardoise hover:bg-encre/[0.08] hover:text-encre" style={{ background: "transparent" }}>
            <X className="h-4 w-4" />
          </button>
          <FeedbackKlock compact onEnvoye={() => qc.invalidateQueries({ queryKey: ["all-suggestions"] })} />
        </section>
      )}
      <Klock action={ouvert ? "pret" : "ennui"} theme={theme} taille={64} suitLaSouris={ouvert}
        onClick={() => (ouvert && tenu ? fermer() : ouvrir(true))} />
    </div>
  );
}
