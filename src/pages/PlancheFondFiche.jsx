import React, { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { initialesDe } from "@/components/preanalyse/CarteDossier";
import { Historique } from "@/components/fiche-dossier/FicheClient";
import { EXEMPLE_NOM, FicheDense, HISTORIQUE_EXEMPLE, ResumeExemple } from "@/pages/PlancheFicheClient";
import { COULEURS, DEFAUT, FONDS, FORMES, VERSIONS, differentDuDefaut, garder, propre, reglageGarde, styles } from "@/lib/fond-fiche";

// La planche du fond des fiches (18 déc. 2026, Jules : « revoir le fond de la carte d'une personne ou d'une agence ; le fond
// est noir, teste autre chose ; que je puisse moi-même changer les trucs »). Sept versions en haut, puis chaque réglage à la
// main à gauche : le fond du panneau, la couleur et la forme du halo, sa force et sa taille, le voile et le flou derrière,
// le contour, le rayon, l'ombre. À droite, la fiche d'un client inventé posée sur une fausse page, telle qu'elle s'ouvre.
// « Utiliser sur mes fiches » garde le réglage dans ce navigateur : toutes les fiches s'ouvrent avec (src/lib/fond-fiche.js).
// Réservée à l'équipe, hors menu (adresse /PlancheFondFiche).

const ONGLETS = ["Résumé", "Détails", "Historique"];

function Choix({ titre, choix, valeur, onChoisir }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12.5px] text-ardoise">{titre}</span>
      <div className="flex flex-wrap gap-1.5">
        {choix.map(([k, mot]) => (
          <button key={k} type="button" onClick={() => onChoisir(k)} aria-pressed={valeur === k}
            className={`rounded-full px-3 py-1 text-[13px] transition-colors ${valeur === k ? "bg-encre text-fond" : "bg-ctl text-craie hover:text-encre"}`}>{mot}</button>
        ))}
      </div>
    </div>
  );
}

function Curseur({ titre, valeur, min, max, pas = 1, unite = "", onChanger }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between text-[12.5px] text-ardoise"><span>{titre}</span><span className="tabular-nums text-encre">{valeur}{unite}</span></span>
      <input type="range" min={min} max={max} step={pas} value={valeur} onChange={(e) => onChanger(Number(e.target.value))} className="w-full accent-[rgb(var(--k-menthe-rgb))]" />
    </label>
  );
}

/** Une fausse page derrière la fiche : de quoi juger le voile et le flou. */
function FaussePage() {
  return (
    <div aria-hidden className="absolute inset-0 flex flex-col gap-5 p-8">
      <div className="h-8 w-64 rounded-full bg-encre/[0.12]" />
      <div className="grid grid-cols-4 gap-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-[18px] bg-carte p-4">
            <div className="h-4 w-2/3 rounded-full bg-encre/[0.14]" />
            <div className="h-7 w-1/2 rounded-full" style={{ background: `rgb(var(--k-${["menthe", "pervenche", "or", "ambre"][i % 4]}-rgb) / 0.45)` }} />
            <div className="h-3 w-full rounded-full bg-encre/[0.08]" />
            <div className="h-3 w-4/5 rounded-full bg-encre/[0.08]" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-11 rounded-[14px] bg-ligne" />)}
      </div>
    </div>
  );
}

export default function PlancheFondFiche() {
  const user = useUser();
  const [r, setR] = useState(() => reglageGarde() || DEFAUT);
  const [garde, setGarde] = useState(() => reglageGarde());
  const [onglet, setOnglet] = useState("Résumé");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const poser = (k, v) => setR((x) => propre({ ...x, [k]: v }));
  const st = styles(r);
  const version = VERSIONS.find(([, , v]) => JSON.stringify(propre(v)) === JSON.stringify(propre(r)))?.[0] || null;
  const memeQueGarde = garde && JSON.stringify(garde) === JSON.stringify(propre(r));

  return (
    <div className="flex w-full flex-col gap-5 px-6 py-6 max-md:px-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="k-titre-page m-0">Fond des fiches</h1>
          <p className="m-0 mt-1 text-[14px] text-ardoise">Choisissez une version, puis réglez à la main. « Utiliser sur mes fiches » l'applique à toutes vos fiches, dans ce navigateur seulement.</p>
          {differentDuDefaut(garde) && <p className="m-0 mt-1 text-[13.5px] text-statut-ambre">Ce réglage n'est que dans ce navigateur : en ligne et chez les autres, les fiches gardent le fond de tous. Demandez de le mettre pour tout le monde.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { garder(r); setGarde(propre(r)); }} disabled={memeQueGarde}
            className="inline-flex h-9 items-center rounded-full bg-encre px-4 text-[13.5px] text-fond transition-opacity disabled:opacity-40">
            {memeQueGarde ? "Utilisé sur mes fiches" : "Utiliser sur mes fiches"}
          </button>
          {garde && <button type="button" onClick={() => { garder(null); setGarde(null); setR(DEFAUT); }} className="inline-flex h-9 items-center rounded-full border border-trait px-4 text-[13.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>Revenir au fond de tous</button>}
        </div>
      </header>

      <div role="tablist" aria-label="Les versions" className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {VERSIONS.map(([k, mot, v]) => (
          <button key={k} type="button" role="tab" aria-selected={version === k} onClick={() => setR(propre(v))} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{k} · {mot}</button>
        ))}
        {!version && <span className="flex-none px-2 text-[13px] text-ardoise">Réglage à la main</span>}
      </div>

      <div className="flex items-start gap-6 max-lg:flex-col">
        {/* Les réglages. */}
        <aside className="flex w-[300px] flex-none flex-col gap-5 rounded-[18px] bg-carte p-5 max-lg:w-full">
          <Choix titre="Fond de la fiche" choix={FONDS} valeur={r.fond} onChoisir={(v) => poser("fond", v)} />
          <Choix titre="Couleur du halo" choix={COULEURS.map(([k, mot]) => [k, mot])} valeur={r.couleur} onChoisir={(v) => poser("couleur", v)} />
          <Choix titre="Place du halo" choix={FORMES} valeur={r.forme} onChoisir={(v) => poser("forme", v)} />
          <Curseur titre="Force du halo" valeur={r.halo} min={0} max={70} unite=" %" onChanger={(v) => poser("halo", v)} />
          <Curseur titre="Taille du halo" valeur={r.taille} min={120} max={700} pas={10} unite=" px" onChanger={(v) => poser("taille", v)} />
          <Curseur titre="Voile sur la page derrière" valeur={r.voile} min={0} max={95} unite=" %" onChanger={(v) => poser("voile", v)} />
          <Curseur titre="Flou de la page derrière" valeur={r.flou} min={0} max={24} unite=" px" onChanger={(v) => poser("flou", v)} />
          <Curseur titre="Arrondi des coins" valeur={r.rayon} min={0} max={40} unite=" px" onChanger={(v) => poser("rayon", v)} />
          <Choix titre="Contour" choix={[[0, "Aucun"], [1, "Fin"], [2, "Marqué"]]} valeur={r.contour} onChoisir={(v) => poser("contour", v)} />
          <Choix titre="Ombre" choix={[[true, "Oui"], [false, "Non"]]} valeur={r.ombre} onChoisir={(v) => poser("ombre", v)} />
        </aside>

        {/* La fiche, posée sur une fausse page, comme elle s'ouvre. */}
        <div className="relative h-[calc(100dvh-210px)] min-h-[620px] min-w-0 flex-1 overflow-hidden rounded-[18px] border border-trait bg-fond">
          <FaussePage />
          <div className="absolute inset-0" style={st.voile} />
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="relative flex h-full w-full max-w-[860px] flex-col overflow-hidden" style={st.panneau}>
              {st.halo && <div aria-hidden className="pointer-events-none absolute" style={st.halo} />}
              <div className="relative flex min-h-0 flex-auto flex-col overflow-y-auto px-8 pb-8 pt-7 max-md:px-5">
                <div className="flex items-start justify-between gap-4">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-titre text-[30px] font-medium leading-tight text-encre">{EXEMPLE_NOM}</span>
                    <ChevronRight className="h-6 w-6 flex-none text-ardoise" strokeWidth={2.4} />
                  </span>
                  <span className="grid h-14 w-14 flex-none place-items-center rounded-full font-titre text-[18px] text-encre ring-1 ring-encre/10"
                    style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>{initialesDe(EXEMPLE_NOM)}</span>
                </div>
                <div role="tablist" aria-label="Les onglets de la fiche" className="mt-6 flex items-center justify-center gap-1.5">
                  {ONGLETS.map((o) => <button key={o} type="button" role="tab" aria-selected={o === onglet} onClick={() => setOnglet(o)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{o}</button>)}
                </div>
                <div className="mt-6">
                  {onglet === "Résumé" ? <ResumeExemple /> : onglet === "Historique" ? <Historique entrees={HISTORIQUE_EXEMPLE} /> : <FicheDense />}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
