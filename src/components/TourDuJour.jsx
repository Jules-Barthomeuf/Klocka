import React, { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Download, FolderOpen, FolderUp, HeartHandshake, LayoutDashboard, MonitorPlay, Orbit, Pin, SquareKanban, Target, ToggleRight, Trash2, Users, Wallet, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { tourDuJour } from "@/lib/tour-du-jour";

// Le tour du jour (13 déc. 2026, Jules : « chaque jour, ce qu'il y a de nouveau dans la plateforme, en 30 secondes ; que
// les admins »). Le contenu est dans src/lib/tour-du-jour.js. Une carte au milieu, une slide à la fois : Suivant, Retour,
// les points pour savoir où on en est, « Voir » pour aller sur la page, la croix ou Échap pour fermer. Vu une fois par
// personne et par tour (dans ce navigateur), puis plus jamais. Montée par Layout pour les admins, sur toutes les pages.

const ICONES = { dashboard: LayoutDashboard, honoraires: Wallet, objectif: Target, kanban: SquareKanban, clients: Users, ruche: Orbit, ecran: MonitorPlay, relation: HeartHandshake,
  telecharger: Download, dossier: FolderOpen, supprimer: Trash2, developpeur: ToggleRight, charger: FolderUp, epingler: Pin };
const couleur = (a = 1) => `rgb(var(--k-couleur-rgb) / ${a})`;
const cleVu = (id, email) => `klocka:tour-vu:${id}:${email}`;
const dejaVu = (id, email) => { try { return localStorage.getItem(cleVu(id, email)) === "1"; } catch { return false; } };
const noterVu = (id, email) => { try { localStorage.setItem(cleVu(id, email), "1"); } catch { /* stockage refusé : il reviendra */ } };

// Ouvert ou non, pour que les autres fenêtres d'arrivée (la question de l'objectif du Dashboard) attendent qu'il soit fermé.
let ouvertIci = false;
const abonnes = new Set();
const poserOuvert = (v) => { ouvertIci = v; abonnes.forEach((f) => f()); };
export const useTourOuvert = () => useSyncExternalStore((f) => { abonnes.add(f); return () => abonnes.delete(f); }, () => ouvertIci, () => false);

export default function TourDuJour() {
  const user = useUser();
  const email = user?.email || "";
  const navigate = useNavigate();
  const [tour, setTour] = useState(null);
  const [rang, setRang] = useState(0);

  // Un instant après l'arrivée, comme le record : la page se charge d'abord.
  useEffect(() => {
    if (!email) return undefined;
    const t = tourDuJour();
    if (!t || dejaVu(t.id, email)) return undefined;
    const minuterie = setTimeout(() => { noterVu(t.id, email); setTour(t); poserOuvert(true); }, 1200);
    return () => clearTimeout(minuterie);
  }, [email]);

  const fermer = () => { setTour(null); poserOuvert(false); };
  const slides = tour?.slides || [];
  const derniere = rang >= slides.length - 1;
  const suivant = () => (derniere ? fermer() : setRang((r) => r + 1));

  useEffect(() => {
    if (!tour) return undefined;
    const touche = (e) => {
      if (e.key === "Escape") fermer();
      else if (e.key === "ArrowRight") suivant();
      else if (e.key === "ArrowLeft") setRang((r) => Math.max(0, r - 1));
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });

  if (!tour || !slides.length) return null;
  const s = slides[rang];
  const Icone = ICONES[s.icone] || LayoutDashboard;
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center p-4" role="presentation">
      <div className="absolute inset-0 bg-fond/55 backdrop-blur-[6px]" onClick={fermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={tour.titre} style={{ background: "var(--k-verre-epais)" }}
        className="k-verre k-entree relative flex w-full max-w-[520px] flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)]">
        <div className="flex items-center justify-between gap-3 px-7 pt-6">
          <span className="text-[13px] text-ardoise">{tour.titre} · {rang + 1} / {slides.length}</span>
          <button type="button" onClick={fermer} aria-label="Fermer" className="k-btn k-btn--rond h-8 w-8 flex-none"><X className="h-4 w-4" /></button>
        </div>
        {/* La slide : l'icône dans un carré à la couleur choisie, le titre, une ou deux phrases. */}
        <div key={rang} className="k-entree flex min-h-[250px] flex-col gap-4 px-7 pb-2 pt-6">
          <span className="grid h-14 w-14 place-items-center rounded-[16px]" style={{ background: couleur(0.16), color: couleur(1) }}><Icone className="h-7 w-7" strokeWidth={1.7} /></span>
          <h2 className="m-0 font-titre text-[26px] font-medium leading-tight text-encre">{s.titre}</h2>
          <p className="m-0 text-[15.5px] leading-[1.6] text-craie">{s.texte}</p>
          {s.lien && (
            <button type="button" onClick={() => { fermer(); navigate(s.lien); }} className="inline-flex w-fit items-center gap-1.5 text-[14px] text-ardoise underline-offset-2 hover:text-encre hover:underline" style={{ background: "transparent" }}>
              Voir<ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 px-7 pb-6 pt-5">
          <div className="flex flex-1 items-center gap-1.5" aria-hidden>
            {slides.map((_, i) => (
              <span key={i} className="h-1.5 rounded-full transition-all duration-300" style={{ width: i === rang ? 18 : 6, background: i === rang ? couleur(1) : "rgb(var(--k-encre-rgb) / 0.18)" }} />
            ))}
          </div>
          {rang > 0 && <button type="button" onClick={() => setRang((r) => r - 1)} className="k-btn k-btn--secondaire h-10">Retour</button>}
          <button type="button" onClick={suivant} className="k-btn k-btn--principal h-10 min-w-[104px] justify-center">{derniere ? "OK" : "Suivant"}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
