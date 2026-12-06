import React, { useMemo, useState } from "react";
import LecteurRessource, { estVideo } from "@/components/ressources/LecteurRessource";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Play, ArrowRight, Check } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";

// Plages d'ordre par étape + message contextuel
const etapeConfig = {
  1: {
    orders: [1, 2, 3],
    reason: "Vous débutez votre parcours : ces fondamentaux vous donnent les bases indispensables pour comprendre l'immobilier commercial avant d'aller plus loin."
  },
  2: {
    orders: [4, 5, 8],
    reason: "Maintenant que vous maîtrisez les bases, il est temps d'explorer des typologies plus spécifiques et de travailler votre posture d'investisseur."
  },
  3: {
    orders: [6, 7],
    reason: "Vous êtes prêt pour les sujets techniques : modes de calcul, bail commercial et compromis sont essentiels pour sécuriser vos futures opérations."
  },
  // Financement : le compromis et le dossier bancaire.
  4: {
    orders: [7, 8, 9],
    mots: /compromis|financ|banqu|pr[êe]t|notaire|acte/i,
    reason: "Le financement se joue maintenant : compromis, dossier bancaire et acte authentique, ce qu'il faut avoir en tête pour tenir les délais."
  },
  // Signé : la vie du bien commence — la gestion locative.
  5: {
    orders: [9, 10, 11],
    mots: /gestion locative|locataire|bail|charges|quittance|exploitation/i,
    reason: "Votre bien est signé : place à la gestion locative, bail, charges, relation locataire, ce qui fait durer un rendement."
  },
};

function pickRandomResource(resources, viewedIds, userEtape) {
  const config = etapeConfig[Math.min(userEtape, 5)] || etapeConfig[1];
  // Aux dernières étapes, le thème prime sur le numéro d'ordre : une ressource
  // de gestion locative peut être arrivée n'importe où dans la liste.
  const parMots = config.mots
    ? resources.filter((r) => config.mots.test(`${r.titre || ""} ${r.description || ""} ${r.categorie || ""}`))
    : [];
  const tranche = parMots.length ? parMots : resources.filter(r => config.orders.includes(r.ordre));
  const unseen = tranche.filter(r => !viewedIds.includes(r.id));
  
  const pool = unseen.length > 0 ? unseen : tranche;
  if (pool.length === 0) return null;
  
  const picked = pool[Math.floor(Math.random() * pool.length)];
  return { resource: picked, reason: config.reason, allViewed: unseen.length === 0 };
}

export default function DashboardSuggestedResources({ user }) {
  const navigate = useNavigate();
  const userEtape = user?.etape_actuelle || 1;
  const viewedResources = user?.viewed_resources || [];
  const [lue, setLue] = useState(null);

  const { data: resources = [] } = useQuery({
    queryKey: ['resources-all'],
    queryFn: () => base44.entities.Resource.filter({ visible: true }, "ordre"),
    initialData: []
  });

  // Mémoriser le pick pour ne pas changer à chaque re-render
  const suggestion = useMemo(() => {
    if (resources.length === 0) return null;
    return pickRandomResource(resources, viewedResources, userEtape);
  }, [resources.length, viewedResources.length, userEtape]);

  if (!suggestion) return null;

  const { resource, reason, allViewed } = suggestion;

  const handleOpen = () => {
    if (!viewedResources.includes(resource.id)) {
      base44.auth.updateMe({ viewed_resources: [...viewedResources, resource.id] }).catch(() => {});
    }
    // Une vidéo se lit dans la page ; un article s'ouvre dans un onglet.
    if (estVideo(resource) || !resource.url_fichier) setLue(resource);
    else window.open(resource.url_fichier, '_blank');
  };

  const typeMot = { video: "Vidéo", webinar: "Webinar", pdf: "Fiche", article: "Article", guide: "Guide" }[resource.type] || "Ressource";
  const video = ["video", "webinar"].includes(resource.type);
  const vue = viewedResources.includes(resource.id);
  // Au dessin de la page Ressources (5 déc. 2026, Jules : « sur le dashboard client, le reste n'est pas pareil, c'est
  // bizarre ») : le titre de section dehors, « Toutes les ressources » à droite ; une carte `k-card` : la vignette teintée
  // (durée en pastille, bouton de lecture au milieu, coche dans la couleur système si vue), puis le type, le titre, la
  // raison de la suggestion et « Regarder ».
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="k-section-titre">Ressource suggérée</h2>
        <button type="button" onClick={() => navigate(createPageUrl("Ressources"))} className="inline-flex items-center gap-1.5 text-[14px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
          Toutes les ressources <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <button type="button" onClick={handleOpen} className="k-card group flex w-full items-stretch gap-6 p-2.5 text-left transition-colors hover:bg-encre/[0.03] max-md:flex-col max-md:gap-3">
        <span className="relative block aspect-[16/10] w-[300px] flex-none overflow-hidden rounded-[20px] max-md:w-full"
          style={{ background: "linear-gradient(150deg, rgb(var(--k-couleur-rgb) / 0.16), rgb(var(--k-surface-pleine-rgb)) 70%)" }}>
          {resource.image_miniature && <img src={resource.image_miniature} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
          {resource.duree_minutes && <span className="absolute left-3.5 top-3.5 rounded-full bg-fond/55 px-3 py-1 text-[13px] text-encre backdrop-blur-md">{typeMot} · {resource.duree_minutes} min</span>}
          {vue && <span className="absolute right-3.5 top-3.5 grid h-7 w-7 place-items-center rounded-full" style={{ background: "rgb(var(--k-couleur-rgb))" }}><Check className="h-3.5 w-3.5 text-fond" strokeWidth={2.4} /></span>}
          <span className="absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-encre/90 text-fond shadow-[0_10px_30px_rgb(0_0_0/0.35)] transition-transform duration-300 group-hover:scale-110">
            <Play className={`h-4 w-4 ${video ? "ml-0.5 fill-current" : ""}`} />
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 py-2 pr-4 max-md:px-2 max-md:pb-3">
          <span className="text-[12.5px] uppercase tracking-[0.1em]" style={{ color: "rgb(var(--k-couleur-rgb))" }}>{typeMot}{vue && <span className="normal-case tracking-normal text-ardoise"> · vu</span>}</span>
          <span className="text-[19px] leading-7 text-encre">{resource.titre}</span>
          <span className="text-[14px] leading-[1.6] text-ardoise">{allViewed ? "Déjà vue : un rappel ne fait jamais de mal." : reason}</span>
          <span className="mt-2 inline-flex items-center gap-1.5 text-[14px] text-encre">{video ? "Regarder" : "Lire"} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span>
        </span>
      </button>
      <LecteurRessource ressource={lue} onFermer={() => setLue(null)} />
    </motion.section>
  );
}