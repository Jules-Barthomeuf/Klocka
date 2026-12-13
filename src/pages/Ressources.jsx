import React, { useState, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/components/providers/UserProvider";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { BookOpen, Play, FileText, Check, Video, ArrowLeft } from "lucide-react";
import LecteurRessource, { estVideo } from "@/components/ressources/LecteurRessource";
import { EXERCICES, CartesExercices } from "@/pages/Formation";


const typeIcons = {
  video: Video,
  pdf: FileText,
  article: FileText,
  guide: BookOpen,
  webinar: Video
};

const typeLabels = {
  video: "Vidéo",
  pdf: "PDF",
  article: "Article",
  guide: "Guide",
  webinar: "Webinar"
};

// Les fonds des vignettes, à tour de rôle : la couleur système, puis deux teintes voisines, très sombres.
const TEINTES = [
  "linear-gradient(150deg, rgb(var(--k-couleur-rgb) / 0.16), rgb(var(--k-surface-pleine-rgb)) 70%)",
  "linear-gradient(150deg, rgb(var(--k-encre-rgb) / 0.08), rgb(var(--k-surface-pleine-rgb)) 70%)",
  "linear-gradient(150deg, rgb(var(--k-couleur-rgb) / 0.08), rgb(var(--k-fond-rgb)) 75%)",
];

function ResourceImage({ src, alt }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && (
        <div className="absolute inset-0 bg-encre/[0.03] animate-pulse" />
      )}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={`w-full h-full object-cover group-hover:scale-105 transition-all duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </>
  );
}

export default function Ressources() {
  const [lue, setLue] = useState(null);
  const [filtre, setFiltre] = useState("tout");
  const user = useUser();
  // Les exercices de Se former, ici depuis le 13 déc. 2026 (Jules) : un exercice ouvert prend la page (?exercice=rue).
  const [params, setParams] = useSearchParams();
  const exercice = EXERCICES.find((x) => x.cle === params.get("exercice")) || null;
  const ouvrir = (cle) => setParams((p) => { const n = new URLSearchParams(p); if (cle) n.set("exercice", cle); else n.delete("exercice"); return n; });
  const qc = useQueryClient();
  const finie = useCallback(() => qc.invalidateQueries({ queryKey: ["formation-moi"] }), [qc]);

  const { data: resources = [], isLoading } = useQuery({
    queryKey: ['resources'],
    queryFn: () => base44.entities.Resource.filter({ visible: true }, "ordre"),
    initialData: []
  });

  const viewedResources = user?.viewed_resources || [];
  const progressPercent = resources.length > 0 
    ? Math.round((viewedResources.length / resources.length) * 100) 
    : 0;

  const handleMarkAsViewed = async (resourceId) => {
    if (!user || viewedResources.includes(resourceId)) return;
    const newViewedResources = [...viewedResources, resourceId];
    await base44.auth.updateMe({ viewed_resources: newViewedResources });
  };

  const handleOpenResource = (resource) => {
    handleMarkAsViewed(resource.id);
    // Une vidéo se lit dans la page ; un article s'ouvre dans un onglet.
    if (estVideo(resource) || !resource.url_fichier) setLue(resource);
    else window.open(resource.url_fichier, '_blank');
  };

  if (!user || isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-fond">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-menthe"></div>
      </div>
    );
  }

  const isAdmin = user.role === "admin";
  // Un admin en « Vue Client » regarde comme un client en acculturation :
  // son propre numéro d'étape (souvent 0) ne doit pas lui fermer la page.
  const userEtape = isAdmin ? Math.max(1, user.etape_actuelle ?? 0) : (user.etape_actuelle ?? 0);
  const previewClientMode = localStorage.getItem('previewClientMode') === 'true';
  const showAsClient = !isAdmin || previewClientMode;


  if (exercice) {
    return (
      <div className="min-h-screen px-5 py-5 text-encre md:p-8">
        <div className="mx-auto max-w-[1240px]">
          <div className="mb-6 flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => ouvrir(null)} aria-label="Retour aux ressources" className="k-btn k-btn--verre k-btn--rond"><ArrowLeft className="h-4 w-4" /></button>
            <h1 className="k-titre-page m-0 text-encre">{exercice.titre}</h1>
          </div>
          <exercice.Jeu key={exercice.cle} onFinie={finie} />
        </div>
      </div>
    );
  }

  const hasResources = resources.length > 0;
  // Les familles du filtre : les vidéos (et webinars), les guides (et articles), les fiches (PDF).
  const familleDe = (r) => (["video", "webinar"].includes(r.type) ? "videos" : r.type === "pdf" ? "fiches" : "guides");
  const compte = (f) => resources.filter((r) => familleDe(r) === f).length;
  const filtres = [["tout", "Tout", resources.length], ["videos", "Vidéos", compte("videos")], ["guides", "Guides", compte("guides")], ["fiches", "Fiches", compte("fiches")]].filter(([c, , n]) => c === "tout" || n > 0);
  const vues = filtre === "tout" ? resources : resources.filter((r) => familleDe(r) === filtre);
  const suivante = resources.find((r) => !viewedResources.includes(r.id)) || resources[0];
  const vus = resources.filter((r) => viewedResources.includes(r.id)).length;
  const detail = (r) => [typeLabels[r.type] || "Ressource", r.duree_minutes ? `${r.duree_minutes} min` : null].filter(Boolean).join(" · ");

  // La page à la maquette Ressources (5 déc. 2026, Jules) : le titre seul (plus de « Formation » au-dessus) ; une carte
  // « Progression » à segments, un par ressource, à gauche, et « Continuer » à droite (la prochaine ressource pas encore
  // vue, un grand bouton de lecture) ; puis « Bibliothèque » avec son filtre en `k-seg` et des cartes : une vignette
  // teintée, la durée en pastille, le numéro en grand chiffre, le bouton de lecture au milieu ; le type dans la couleur
  // système, « vu » à côté, le titre dessous.
  return (
    <div className="min-h-screen px-5 py-5 text-encre md:p-8">
      <div className="mx-auto max-w-[1180px]">
        <h1 className="k-titre-page m-0 mb-8 text-encre md:mb-10">Ressources</h1>

        {hasResources ? (
          <>
            <section className="k-card mb-10 flex flex-wrap items-center gap-x-8 gap-y-6 px-7 py-6 max-md:px-5">
              <div className="min-w-[260px] flex-[1_1_420px]">
                <div className="flex items-end justify-between gap-3">
                  <span className="text-[15px] text-ardoise">Progression</span>
                  <span className="k-nombre leading-none" style={{ fontSize: 30 }}>{progressPercent}<span style={{ fontSize: 15, color: "var(--k-secondary)" }}> %</span></span>
                </div>
                <div className="mt-3 flex gap-1.5" aria-hidden="true">
                  {resources.map((r) => (
                    <span key={r.id} className="h-[5px] flex-1 rounded-full transition-colors duration-500"
                      style={{ background: viewedResources.includes(r.id) ? "rgb(var(--k-couleur-rgb))" : "var(--k-ctl)" }} />
                  ))}
                </div>
                <p className="m-0 mt-3 text-[14px] text-ardoise">{vus} sur {resources.length} ressource{resources.length > 1 ? "s" : ""} consultée{vus === 1 ? "" : "s"}</p>
              </div>
              <span aria-hidden className="h-16 w-px bg-trait max-md:hidden" />
              {suivante && (
                <button type="button" onClick={() => handleOpenResource(suivante)} className="group flex min-w-0 flex-[1_1_340px] items-center gap-5 text-left" style={{ background: "transparent" }}>
                  <span className="grid h-16 w-16 flex-none place-items-center rounded-full bg-encre text-fond transition-transform duration-300 group-hover:scale-105">
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] text-ardoise">{vus === resources.length ? "Revoir" : "Continuer"}</span>
                    <span className="block truncate text-[19px] leading-7 text-encre">{suivante.titre}</span>
                    <span className="block text-[14px]" style={{ color: "rgb(var(--k-couleur-rgb))" }}>{detail(suivante)}</span>
                  </span>
                </button>
              )}
            </section>

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="k-section-titre">Bibliothèque</h2>
              <div role="tablist" aria-label="Filtrer les ressources" className="k-seg max-w-full overflow-x-auto [scrollbar-width:none]">
                {filtres.map(([cle, mot, n]) => {
                  const ici = filtre === cle;
                  return (
                    <button key={cle} type="button" role="tab" aria-selected={ici} onClick={() => setFiltre(cle)} className={`relative !bg-transparent ${ici ? "!text-encre" : ""}`}>
                      {ici && <motion.span layoutId="ressources-filtre" transition={{ type: "spring", stiffness: 420, damping: 40 }} className="absolute inset-0 rounded-full bg-seg-on" aria-hidden="true" />}
                      <span className="relative">{mot} <span className="k-seg-compte">{n}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {vues.map((resource) => {
                const rang = resources.indexOf(resource);
                const isViewed = viewedResources.includes(resource.id);
                const video = ["video", "webinar"].includes(resource.type);
                const Icon = typeIcons[resource.type] || FileText;
                return (
                  <button key={resource.id} type="button" onClick={() => handleOpenResource(resource)}
                    className="k-card group flex flex-col p-2.5 text-left transition-colors hover:bg-encre/[0.03] duration-300 animate-in fade-in-0">
                    <span className="relative block aspect-[16/10] overflow-hidden rounded-[20px]" style={{ background: TEINTES[rang % TEINTES.length] }}>
                      {resource.image_miniature && <ResourceImage src={resource.image_miniature} alt={resource.titre} />}
                      <span aria-hidden className="pointer-events-none absolute -bottom-[0.28em] right-2 font-titre leading-none tracking-[-0.04em] text-encre/[0.08] transition-transform duration-500 group-hover:-translate-y-1" style={{ fontSize: 150 }}>{String(rang + 1).padStart(2, "0")}</span>
                      <span className="absolute left-4 top-4 rounded-full bg-fond/55 px-3 py-1 text-[13px] text-encre backdrop-blur-md">{detail(resource)}</span>
                      {isViewed && (
                        <span className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full" style={{ background: "rgb(var(--k-couleur-rgb))" }}>
                          <Check className="h-4 w-4 text-fond" strokeWidth={2.4} />
                        </span>
                      )}
                      <span className="absolute left-1/2 top-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-encre/90 text-fond shadow-[0_10px_30px_rgb(0_0_0/0.35)] transition-transform duration-300 group-hover:scale-110">
                        {video ? <Play className="ml-0.5 h-5 w-5 fill-current" /> : <Icon className="h-5 w-5" strokeWidth={1.8} />}
                      </span>
                    </span>
                    <span className="px-2.5 pb-3 pt-4">
                      <span className="block text-[12.5px] uppercase tracking-[0.1em]" style={{ color: "rgb(var(--k-couleur-rgb))" }}>
                        {typeLabels[resource.type] || "Ressource"}{isViewed && <span className="normal-case tracking-normal text-ardoise"> · vu</span>}
                      </span>
                      <span className="mt-1.5 block text-[17px] leading-6 text-encre">{resource.titre}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}

        <section className={hasResources ? "mt-12" : ""}>
          <h2 className="k-section-titre mb-4">S'entraîner</h2>
          <CartesExercices onOuvrir={ouvrir} />
        </section>

      </div>
      <LecteurRessource ressource={lue} onFermer={() => setLue(null)} />
    </div>
  );
}