import React from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { J, alpha } from "@/design/jetons";
import KlockSalut from "@/components/klock/KlockSalut";

// Le plan de travail (maquette du 28 septembre 2026) : le salut, le chat au
// centre, puis deux colonnes, ce qui est dû et ce qu'on avait laissé en plan.
// Rien ne part vers l'extérieur sans que le texte ait été relu : une action
// « mail » ouvre un brouillon éditable, jamais un envoi.

// L'Accueil (17 oct. 2026, Jules) : `apresChat` (raccourcis et cartes de Haka) se pose sous la saisie,
// `bas` (À valider, Fait par Haka) se pose sous la saisie.
// `question` (19 déc. 2026, Paul AI) : ce que le salut demande, à la place de « Que puis-je faire pour vous ? ».
// `klock` (22 déc. 2026, Jules) : le salut de Klock, au-dessus de la saisie, à la place de la phrase (KlockSalut).
export default function PlanDeTravail({ chat = null, conversation = false, historique = null, apresChat = null, bas = null, question = "Que puis-je faire pour vous ?", klock = false }) {
  const utilisateur = useUser();
  const brut = (utilisateur?.full_name || utilisateur?.email || "").split(/[ .@_]/)[0] || "";
  const prenom = brut ? brut.charAt(0).toUpperCase() + brut.slice(1) : "";

  const { data: sante } = useQuery({ queryKey: ["sante"], queryFn: () => base44.request("GET", "/api/health"), staleTime: 60000 });

  return (
    <div>
      {/* Un message envoyé : le salut et les colonnes s'effacent, le chat
          devient le fil. L'arbre ne change pas, le chat garde son état. */}
      {/* Plus bas sur l'ordinateur (1er nov. 2026, Jules : « le chat n'est pas assez bas ») : centré dans la hauteur, puis
          descendu de 6 % au lieu d'être remonté de 10 %. */}
      <header className={conversation ? "flex flex-col" : `relative flex flex-col items-center text-center max-md:pt-8 ${apresChat ? "min-h-[calc(100dvh-4.5rem)] justify-center pt-[6vh] max-md:min-h-[calc(100dvh-7rem)] max-md:justify-center max-md:pt-8" : "pt-[13vh]"}`}>
        {/* Plus de halo propre derrière le salut : le fond « Halo » commun
            (FondHalo, Layout) suffit, le même que sur Projets (18 oct. 2026, Jules). */}
        {!conversation && klock && <KlockSalut prenom={prenom} />}
        {!conversation && !klock && (
          <motion.h1 initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="k-titre-page k-balayage relative m-0 text-encre">
            Bonjour{prenom ? ` ${prenom}` : ""}. {question}
          </motion.h1>
        )}
        {chat && <div className={conversation ? "h-full w-full" : `relative mt-9 w-full max-md:mt-6 ${apresChat ? "max-w-[820px]" : "max-w-[660px]"}`}>{chat}</div>}
        {!conversation && !historique && apresChat && <div className="relative w-full">{apresChat}</div>}
        {/* L'historique des conversations sous la saisie (7 nov. 2026, Jules : « dans l'assistant on ne peut pas voir
            l'historique des conversations ») : le bouton le demandait, la colonne n'était jamais posée. */}
        {!conversation && historique && <div className="relative mt-8 w-full text-left">{historique}</div>}
      </header>

      {/* Le stockage, tant qu'il n'est pas sûr : on ne découvre pas la perte après coup. */}
      {!conversation && sante?.hebergeur === "render" && !sante?.base?.persistante && (
        <div className="mt-8 rounded-bloc border px-5 py-4" style={{ borderColor: alpha("alerte", 0.4), background: J["surface-pleine"] }}>
          <p className="m-0 text-[11px] uppercase tracking-[.18em] text-alerte">La base sera effacée au prochain déploiement</p>
          <p className="m-0 mt-1.5 text-[13.5px] leading-[1.6] text-craie">{sante.base?.diagnostic}</p>
          <p className="m-0 mt-1.5 text-[12.5px] text-brume">
            Chemin : {sante.base?.emplacement} · déclaré : {sante.base?.declaree ? "oui" : "non"} · disque monté : {sante.base?.disque_monte ? "oui" : "non"}
          </p>
        </div>
      )}

      {/* Ce qui est dû, seul : « Reprenez là où vous en étiez » est retiré (16 oct. 2026, Jules). Un
          bloc vide se cache : une barre au-dessus du néant ne sépare rien. */}
      {/* Historique ouvert : une seule grande colonne à la place des deux. */}
      {!conversation && historique && <div className="mt-[9vh] max-md:mt-10">{historique}</div>}
      {!conversation && !historique && bas && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.08 }} className="mx-auto max-w-[1000px]">
          {bas}
        </motion.div>
      )}
      {/* « Ce qui vous attend » retiré (15 nov. 2026, Jules : « supprime complètement les notifications et tout ça »). */}
    </div>
  );
}
