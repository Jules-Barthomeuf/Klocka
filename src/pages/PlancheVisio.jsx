import React, { useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche des écrans de l'appel de stratégie (12 déc. 2026, Jules : « une page avec les écrans, donc avant, pendant et
// ensuite les différents écrans après l'appel ; naviguer entre les différentes étapes et dans chaque écran »). Chaque étape
// ouvre le VRAI panneau de l'extension (extensions/klocka/visio.js) dans un cadre, sur un appel écrit d'avance
// (public/planche-visio.html) : on y clique comme dans Meet, sans IA, sans micro, et rien n'est enregistré ni envoyé.
// Réservée à l'équipe, hors menu (adresse /PlancheVisio).

const ETAPES = [
  { cle: "avant", nom: "Avant l'appel", texte: "Le panneau s'ouvre sur Meet, comme au clic sur « Appel de stratégie » dans l'extension. Le client est repris de l'agenda.",
    essayer: ["Le menu du type d'appel, en haut", "Le nom du client, modifiable", "« Essai : regarder un appel de stratégie joué » enchaîne sur l'appel"] },
  { cle: "pendant", nom: "Pendant l'appel", texte: "L'appel se joue tout seul, en une trentaine de secondes : la transcription défile et les questions se cochent au fil des réponses du client.",
    essayer: ["Ouvrir une section du questionnaire pour lire la réponse et sa citation", "Pause, puis reprendre", "« Terminer » à la fin de l'appel"] },
  { cle: "pause", nom: "En pause", texte: "L'appel est arrêté au milieu : les questions déjà répondues restent cochées, le reste attend.",
    essayer: ["Voir ce qui manque encore", "Reprendre ou terminer"] },
  { cle: "preparation", nom: "Préparation de la fiche", texte: "Après « Terminer », Klocka relit tout l'appel et prépare la fiche, le mail et la relance. Ici, sept secondes ; en vrai, une demi-minute.",
    essayer: ["Attendre : l'écran passe tout seul à l'après-appel"] },
  { cle: "apres", nom: "Après l'appel", texte: "La fiche de stratégie, les actions cochées (Twenty, mail, relance) et le chat pour corriger avant de valider.",
    essayer: ["Ouvrir la fiche, le mail ou la relance pour les lire et les modifier", "Dans la fiche, en bas : la transcription complète", "Écrire « pas de mail » dans le chat : l'email se décoche", "Valider : passe à « Tout est complété »"] },
  { cle: "recu", nom: "Tout est complété", texte: "Ce qui a été fait au OK : la fiche client, Twenty, le mail parti et la relance posée dans À faire.",
    essayer: ["Relire le reçu", "Recommencer revient au départ"] },
];

export default function PlancheVisio() {
  const user = useUser();
  const [i, setI] = useState(0);
  const [tour, setTour] = useState(0);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const e = ETAPES[i];
  const aller = (n) => { setI(n); setTour((t) => t + 1); };

  return (
    <div className="mx-auto flex h-screen w-full max-w-[1440px] flex-col gap-4 px-6 py-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="k-titre-page m-0 flex-1 text-encre">Les écrans de l'appel de stratégie</h1>
        <span className="text-[13.5px] text-ardoise">Un appel écrit d'avance : rien n'est enregistré ni envoyé.</span>
      </div>

      <nav className="flex flex-wrap items-center gap-1.5" aria-label="Étapes">
        {ETAPES.map((x, n) => (
          <button key={x.cle} type="button" onClick={() => aller(n)} aria-current={n === i ? "step" : undefined}
            className={`inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13.5px] transition-colors ${n === i ? "bg-pervenche/30 text-encre" : "bg-surface-pleine text-craie hover:text-encre"}`}>
            <span className={`grid h-5 w-5 place-items-center rounded-full text-[12px] tabular-nums ${n === i ? "bg-encre text-fond" : "bg-relief text-ardoise"}`}>{n + 1}</span>
            {x.nom}
          </button>
        ))}
      </nav>

      <div className="flex flex-wrap items-start gap-x-8 gap-y-2 rounded-[16px] bg-surface-pleine px-5 py-3.5">
        <p className="m-0 min-w-[280px] flex-1 text-[14px] leading-relaxed text-craie">{e.texte}</p>
        <ul className="m-0 flex min-w-[260px] flex-1 list-none flex-col gap-1 p-0 text-[13.5px] text-ardoise">
          {e.essayer.map((t) => <li key={t} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-pervenche" />{t}</li>)}
        </ul>
        <div className="flex items-center gap-1.5 self-center">
          <button type="button" onClick={() => aller(Math.max(0, i - 1))} disabled={i === 0} aria-label="Étape précédente"
            className="grid h-9 w-9 place-items-center rounded-full text-craie hover:bg-relief hover:text-encre disabled:opacity-30"><ChevronLeft size={18} /></button>
          <button type="button" onClick={() => setTour((t) => t + 1)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-craie hover:bg-relief hover:text-encre"><RotateCcw size={15} />Rejouer</button>
          <button type="button" onClick={() => aller(Math.min(ETAPES.length - 1, i + 1))} disabled={i === ETAPES.length - 1} aria-label="Étape suivante"
            className="grid h-9 w-9 place-items-center rounded-full text-craie hover:bg-relief hover:text-encre disabled:opacity-30"><ChevronRight size={18} /></button>
        </div>
      </div>

      <iframe key={`${e.cle}-${tour}`} title={`Panneau visio : ${e.nom}`} src={`/planche-visio.html?etape=${e.cle}`}
        className="min-h-[560px] w-full flex-1 rounded-[16px] border-0" />
    </div>
  );
}
