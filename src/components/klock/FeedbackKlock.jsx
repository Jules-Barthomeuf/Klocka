import React, { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Mic, Square, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { useDictee } from "@/lib/dictee";
import { toast } from "@/components/ui/avis";
import { BoutonBarre } from "@/components/BoiteSaisie";
import { Klock, KlockBulle } from "./Klock";
import { useKlock } from "./klock-cerveau";

// Klock reçoit les remarques de l'équipe (18 déc. 2026, Jules : « intègre Klock dans la page Feedback », KLOCK.md).
// Assemblé d'après PageFeedback.exemple.tsx, aux couleurs de l'app (jetons) ; le dessin et le cerveau sont copiés tels
// quels. Les deux appels de la partie 8 :
//   - analyse : POST /api/feedback/analyse, des règles sans IA (server/feedback-klock.js) ;
//   - traite : la remarque enregistrée dans le Feedback, comme avant (capture comprise). Rien d'autre ne s'y branche :
//     la veille du clone la lit d'elle-même (server/clone.js).

const QUESTIONS_MAX = 2;
const pageAvant = () => { try { return sessionStorage.getItem("klocka-page-avant-feedback"); } catch { return null; } };

/**
 * Une remarque rangée dans le Feedback, comme depuis la page. Aussi depuis la conversation de Klock (22 déc. 2026) : un
 * message qui ressemble à un problème y part en un clic.
 */
export async function enregistrerRemarque({ texte, user, precisions = [], capture_url = null }) {
  // Les précisions suivent la remarque dans son texte : l'équipe et le clone les lisent sans rien changer.
  const suite = precisions.map((x) => `${x.question} ${x.reponse}`).join("\n");
  await base44.entities.Suggestion.create({
    contenu: suite ? `${texte.trim()}\n\n${suite}` : texte.trim(),
    precisions,
    capture_url,
    page: pageAvant(),
    via: "klock",
    statut: "nouveau",
    client_email: user?.email || "admin@klocka.fr",
    client_name: user?.full_name || user?.email || "Admin Klocka",
  });
}

// Le thème de l'app (attribut data-theme de <html>, posé par personnalisation.js), suivi s'il change.
export function useThemeApp() {
  const lire = () => (document.documentElement.getAttribute("data-theme") === "clair" ? "clair" : "sombre");
  const [theme, setTheme] = useState(lire);
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(lire()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return theme;
}

// Un peu dézoomé (18 déc. 2026, Jules : « c'est trop zoomé ») : 240 px au lieu de 300, 200 sur un petit écran ; la marge
// basse garde le rapport de la spec (−38 pour 300).
// En fenêtre, depuis le petit Klock du coin (19 déc. 2026, Jules) : 170 px, la marge au même rapport.
function useTaille(compact) {
  const petit = () => window.matchMedia("(max-width: 640px)").matches;
  const [p, setP] = useState(petit);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 640px)");
    const f = () => setP(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  if (compact) return { taille: 170, marge: -21 };
  return p ? { taille: 200, marge: -25 } : { taille: 240, marge: -30 };
}

const BOUTON = "k-btn !h-11 !rounded-full !px-5 !text-[14.5px] font-medium";

export default function FeedbackKlock({ onEnvoye, compact = false }) {
  const user = useUser();
  const klock = useKlock();
  const theme = useThemeApp();
  const { taille, marge } = useTaille(compact);
  const [texte, setTexte] = useState("");
  const [reponse, setReponse] = useState("");
  const [curseur, setCurseur] = useState(null);
  const [capture, setCapture] = useState(null); // File
  const [apercu, setApercu] = useState(null); // URL locale
  const precisions = useRef([]); // [{ question, reponse }]
  const minuteur = useRef(0);
  const fichierRef = useRef(null);
  const monte = useRef(true);
  useEffect(() => () => { monte.current = false; clearTimeout(minuteur.current); }, []);

  const ecrit = (t) => { setTexte(t); klock.ecrit(t); };
  const { supporte: dicteeOk, ecoute, demarrer, arreter } = useDictee({ onTexte: ecrit });

  const suitLeTexte = (longueur, ligne) => {
    setCurseur((longueur % ligne) / ligne);
    clearTimeout(minuteur.current);
    minuteur.current = window.setTimeout(() => setCurseur(null), 700);
  };

  const choisirCapture = (f) => {
    if (!f || !f.type?.startsWith("image/")) return;
    if (apercu) URL.revokeObjectURL(apercu);
    setCapture(f);
    setApercu(URL.createObjectURL(f));
  };
  const retirerCapture = () => { setCapture(null); if (apercu) URL.revokeObjectURL(apercu); setApercu(null); };

  const api = {
    analyse: (t, p) => base44.request("POST", "/api/feedback/analyse", {
      body: { texte: t, precisions: p.map((x) => x.reponse), questions: p.map((x) => x.question), page: pageAvant() },
    }),
    traite: async (t, p) => {
      let capture_url = null;
      if (capture) capture_url = (await base44.integrations.Core.UploadFile({ file: capture }))?.file_url || null;
      await enregistrerRemarque({ texte: t, user, precisions: p, capture_url });
    },
  };

  const envoie = async () => {
    if (!texte.trim()) { klock.champVide(); return; }
    if (ecoute) arreter();
    klock.lit();
    try {
      const faites = precisions.current.length;
      const analyse = faites >= QUESTIONS_MAX ? { clair: true } : await api.analyse(texte, precisions.current);
      if (!monte.current) return;
      if (!analyse?.clair && analyse?.question) { klock.demande({ texte: analyse.question, choix: analyse.choix ?? [] }); return; }
      klock.travaille(faites > 0);
      await api.traite(texte, precisions.current);
      if (!monte.current) return;
      klock.termine();
      onEnvoye?.();
    } catch {
      if (monte.current) klock.echoue();
    }
  };

  const repond = (valeur) => {
    precisions.current = [...precisions.current, { question: klock.question?.texte || "", reponse: valeur || "Je ne sais pas" }];
    setReponse("");
    void envoie();
  };

  const encore = () => { precisions.current = []; setTexte(""); retirerCapture(); klock.recommence(); };
  // Le texte et la capture restent : seules les précisions sont reposées.
  const reessaie = () => { precisions.current = []; klock.recommence(false); };

  const occupe = klock.phase === "lecture" || klock.phase === "travail";

  return (
    <div className="k-klock-compact flex flex-col items-center">
      <KlockBulle mot={klock.mot} theme={theme} />
      {/* Klock est debout sur la carte : marge basse négative, et la carte passe devant ses pieds. */}
      <div style={{ margin: `8px 0 ${marge}px` }}>
        <Klock action={klock.action} humeur={klock.humeur} theme={theme} taille={taille} regardTexte={curseur} onClick={klock.touche} />
      </div>
      <section
        aria-label="Ton feedback"
        className={`relative flex ${compact ? "min-h-[124px]" : "min-h-[180px]"} w-full max-w-[560px] flex-col rounded-[24px] bg-surface-pleine p-5 text-encre`}
        onPaste={(e) => { if (klock.phase !== "saisie") return; const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); choisirCapture(f); } }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { if (klock.phase !== "saisie") return; e.preventDefault(); choisirCapture(e.dataTransfer?.files?.[0]); }}
      >
        {klock.phase === "saisie" && (
          <>
            <textarea
              aria-label="Ton feedback"
              placeholder="Un bug, une idée, un truc qui t'agace…"
              value={texte}
              onFocus={klock.reveille}
              onChange={(e) => { ecrit(e.target.value); suitLeTexte(e.target.value.length, 62); }}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void envoie(); } }}
              className={`${compact ? "min-h-[40px]" : "min-h-[80px]"} w-full resize-none border-0 bg-transparent p-0 text-[16px] leading-6 text-encre outline-none placeholder:text-brume`}
            />
            {apercu && (
              <div className="relative mt-2 inline-block self-start">
                <img src={apercu} alt="Capture" className="max-h-[120px] rounded-[10px] bg-ctl" />
                <button type="button" onClick={retirerCapture} className="k-btn k-btn--verre absolute -right-2 -top-2 !h-6 !w-6 !p-0 text-ardoise hover:text-encre" aria-label="Retirer la capture"><X className="h-3.5 w-3.5" /></button>
              </div>
            )}
            <div className="mt-auto flex items-center justify-between gap-3 pt-3">
              <span className="flex items-center gap-1">
                <input ref={fichierRef} type="file" accept="image/*" className="hidden" onChange={(e) => { choisirCapture(e.target.files?.[0]); e.target.value = ""; }} />
                <BoutonBarre onClick={() => fichierRef.current?.click()} actif={!!capture} title="Joindre une capture d'écran (ou Ctrl+V)" aria-label="Joindre une capture d'écran"><ImageIcon className="h-4 w-4" /></BoutonBarre>
                <BoutonBarre onClick={() => (dicteeOk ? (ecoute ? arreter() : demarrer()) : toast.error("La dictée n'est pas prise en charge par ce navigateur", { description: "Chrome ou Edge la proposent." }))} alerte={ecoute} title={ecoute ? "Arrêter la dictée" : "Dicter"} aria-label={ecoute ? "Arrêter la dictée" : "Dicter"}>{ecoute ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</BoutonBarre>
              </span>
              <button type="button" onClick={() => void envoie()} className={`${BOUTON} k-btn--principal`}>Envoyer à Klock</button>
            </div>
          </>
        )}

        {klock.phase === "question" && klock.question && (
          <>
            <p className="m-0 truncate text-[15px] leading-[22px] text-ardoise">« {texte} »</p>
            <div role="group" aria-label="Réponses possibles" className="mt-3.5 flex flex-wrap gap-2">
              {klock.question.choix.map((x) => (
                <button key={x} type="button" onClick={() => repond(x)} className="k-btn !h-10 !rounded-full bg-ctl !px-3.5 !text-[14.5px] font-medium text-encre hover:bg-encre/[0.1]">{x}</button>
              ))}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); repond(reponse.trim()); }} className="mt-auto flex flex-wrap gap-2 pt-3.5">
              <input
                aria-label="Ta réponse à Klock"
                placeholder="Ou réponds avec tes mots…"
                value={reponse}
                onChange={(e) => { setReponse(e.target.value); suitLeTexte(e.target.value.length, 40); }}
                className="h-11 min-w-0 flex-[1_1_200px] rounded-full border border-bord bg-transparent px-4 text-[15px] text-encre outline-none placeholder:text-brume focus:border-bord-vif"
              />
              <button type="submit" className={`${BOUTON} k-btn--principal`}>{reponse.trim() ? "Répondre" : "Je ne sais pas"}</button>
            </form>
          </>
        )}

        {occupe && (
          <>
            <p className="m-0 line-clamp-3 break-words text-[16px] leading-6 text-ardoise">{texte}</p>
            <div role="status" className="mt-auto pt-3 text-[15px] font-medium leading-[22px]">
              {klock.phase === "lecture" ? "Lecture du feedback" : klock.pause ? "Petite pause" : "Préparation de la modification"}
            </div>
          </>
        )}

        {klock.phase === "fini" && (
          <>
            <h2 className="m-0 text-[21px] font-medium leading-7 tracking-[-0.02em]">Les modifications arrivent bientôt</h2>
            <p className="m-0 mt-2 line-clamp-3 break-words text-[16px] leading-6 text-ardoise">« {texte} »</p>
            <div className="mt-auto flex justify-end pt-4">
              <button type="button" onClick={encore} className={`${BOUTON} bg-ctl text-encre hover:bg-encre/[0.1]`}>Envoyer un autre feedback</button>
            </div>
          </>
        )}

        {klock.phase === "erreur" && (
          <>
            <p className="m-0 text-[16px] leading-6">Ton feedback n'a pas été envoyé. Ton texte est gardé.</p>
            <div className="mt-auto flex justify-end pt-4">
              <button type="button" onClick={reessaie} className={`${BOUTON} k-btn--principal`}>Réessayer</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
