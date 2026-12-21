import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Klock } from "./Klock";
import FeedbackKlock, { useThemeApp } from "./FeedbackKlock";

// Le chat est lourd : il ne se charge qu'à la première ouverture.
const ChatDashboard = lazy(() => import("@/components/dashboard/ChatDashboard"));

// Le petit Klock du coin (19 déc. 2026, Jules : « une petite Klock de feedback en bas à droite, pour les admins sauf
// Paul ; on passe la souris ou on clique, et ça ouvre le feedback comme dans la page, sans quitter celle où on est »).
// Depuis le 21 déc. 2026 (oui de Jules), on lui parle de là, au clavier ou au micro, sur toutes les pages : la fenêtre
// s'ouvre sur la conversation, et « Signaler un problème » garde le Feedback à côté (FeedbackKlock, la même remarque que
// sur la page, avec la page où l'on est). Le chat est celui du Dashboard (`cible="coin"`) : il laisse de côté ce que la
// page envoie à son propre chat.
//
// Le survol ouvre, et la souris qui s'en va referme, sauf si l'on a commencé : un clic, une touche, ou du texte, et la
// fenêtre reste jusqu'à la croix, Échap ou un clic à côté. Fermée, elle reste montée : la conversation et le texte en
// cours sont gardés, de page en page.

const GRACE_MS = 300;
const VUES = [["parler", "Parler à Klock"], ["signaler", "Signaler un problème"]];

export default function KlockDuCoin() {
  const qc = useQueryClient();
  const theme = useThemeApp();
  const [ouvert, setOuvert] = useState(false);
  const [monte, setMonte] = useState(false);
  const [tenu, setTenu] = useState(false);
  const [vue, setVue] = useState("parler");
  const [signalerVu, setSignalerVu] = useState(false);
  const [conversation, setConversation] = useState(0); // « Nouvelle conversation » en ouvre une neuve
  const zone = useRef(null);
  const dedans = useRef(false);
  const fermeture = useRef(0);

  // Seul dans le coin depuis le 20 déc. 2026 : la bulle de l'assistant n'y est plus.
  const bas = 20;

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
  const choisir = (v) => { setVue(v); if (v === "signaler") setSignalerVu(true); };

  useEffect(() => () => clearTimeout(fermeture.current), []);
  // La conversation qu'on ne voit plus se tait et coupe le micro.
  const parle = ouvert && vue === "parler";
  useEffect(() => { if (monte && !parle) window.dispatchEvent(new CustomEvent("klocka:coin-ferme")); }, [monte, parle]);
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e) => { if (e.key === "Escape" && !e.defaultPrevented) fermer(); };
    // Un menu ou une fenêtre ouverts depuis la conversation sont posés ailleurs dans la page : `dedans` les reconnaît.
    const clic = (e) => {
      const dansLaFenetre = dedans.current || zone.current?.contains(e.target);
      dedans.current = false;
      if (tenu && !dansLaFenetre) fermer();
    };
    window.addEventListener("keydown", touche);
    window.addEventListener("mousedown", clic);
    return () => { window.removeEventListener("keydown", touche); window.removeEventListener("mousedown", clic); };
  }, [ouvert, tenu]);

  const ROND = "grid h-8 w-8 place-items-center rounded-full text-ardoise hover:bg-encre/[0.08] hover:text-encre";
  return (
    <div ref={zone} className="fixed right-5 z-[45] flex flex-col items-end gap-3 print:hidden max-md:hidden" style={{ bottom: bas }}
      onMouseEnter={() => ouvrir()} onMouseLeave={quitter}>
      {monte && (
        <section
          aria-label="Klock"
          hidden={!ouvert}
          onMouseDown={() => { dedans.current = true; setTenu(true); }}
          onKeyDown={(e) => { if (e.key !== "Escape") setTenu(true); }}
          className={`relative w-[520px] max-w-[calc(100vw-40px)] flex-col overflow-hidden rounded-[24px] border border-trait bg-fond shadow-[var(--k-pop-shadow)] animate-in fade-in slide-in-from-bottom-2 duration-150 ${ouvert ? "flex" : ""}`}
          style={{ height: vue === "parler" ? "min(640px, calc(100vh - 120px))" : "auto", maxHeight: "calc(100vh - 120px)" }}
        >
          <div className="flex flex-none items-stretch gap-6 border-b border-trait pl-5 pr-3">
            <div role="tablist" aria-label="Klock" className="mr-auto flex gap-6">
              {VUES.map(([cle, mot]) => (
                <button key={cle} type="button" role="tab" aria-selected={vue === cle} onClick={() => choisir(cle)} style={{ background: "transparent" }}
                  className={`-mb-px h-12 border-b-2 px-0.5 text-[15px] ${vue === cle ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`}>{mot}</button>
              ))}
            </div>
            <div className="flex items-center gap-0.5">
              {vue === "parler" && (
                <button type="button" onClick={() => setConversation((n) => n + 1)} aria-label="Nouvelle conversation" title="Nouvelle conversation" className={ROND} style={{ background: "transparent" }}>
                  <Plus className="h-4 w-4" />
                </button>
              )}
              <button type="button" onClick={fermer} aria-label="Fermer" title="Fermer" className={ROND} style={{ background: "transparent" }}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className={vue === "parler" ? "min-h-0 flex-1 px-5" : "hidden"}>
            <Suspense fallback={<p className="m-0 pt-6 text-[14px] text-ardoise">Klock arrive…</p>}>
              <ChatDashboard key={conversation} espace="admin" cible="coin" compact sansBarreHaut sansSkills filVide="Dis-moi ce qu'il te faut, à l'écrit ou au micro." />
            </Suspense>
          </div>
          {signalerVu && (
            <div className={vue === "signaler" ? "min-h-0 overflow-y-auto px-5 pb-5 pt-4" : "hidden"}>
              <FeedbackKlock compact onEnvoye={() => qc.invalidateQueries({ queryKey: ["all-suggestions"] })} />
            </div>
          )}
        </section>
      )}
      <Klock action={ouvert ? "pret" : "ennui"} theme={theme} taille={64} suitLaSouris={ouvert}
        onClick={() => (ouvert && tenu ? fermer() : ouvrir(true))} />
    </div>
  );
}
