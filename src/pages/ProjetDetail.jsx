import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@/components/providers/UserProvider";
import { useLocation } from "react-router-dom";
import { EN_APERCU, direPret } from "@/lib/apercu";
import { motion, AnimatePresence, MotionGlobalConfig } from "framer-motion";
import ProjetContent from "../components/projet/ProjetContent";

// Au survol de la page Projets, le projet se montre fini, sans ses entrées en fondu.
if (EN_APERCU) MotionGlobalConfig.skipAnimations = true;

export default function ProjetDetail() {
  const user = useUser();
  // Lu dans l'adresse : l'aperçu de la page Projets change de projet sans recharger la page.
  const params = new URLSearchParams(useLocation().search);
  const projectId = params.get("id");
  // Un lien peut ouvrir un onglet : la notification « C'est prêt » de la visite mène à `onglet=visite`.
  const ongletDemande = params.get("onglet");
  const [showDoorAnimation, setShowDoorAnimation] = useState(false);

  const { data: project, isLoading } = useQuery({
    queryKey: ['project', projectId],
    queryFn: async () => {
      // En aperçu, ce projet seul : lire tous les projets à chaque survol serait lent.
      if (EN_APERCU) return base44.entities.Project.get(projectId);
      const projects = await base44.entities.Project.list();
      return projects.find((p) => p.id === projectId);
    },
    enabled: !!projectId,
    staleTime: EN_APERCU ? 60_000 : 0,
    gcTime: EN_APERCU ? 5 * 60_000 : 0,
  });
  // En aperçu, le cadre passe devant dès que le projet est dessiné.
  const pret = EN_APERCU && !isLoading && !!user && !!projectId;
  useEffect(() => { if (pret) { window.scrollTo(0, 0); direPret(projectId, 30); } }, [pret, projectId]);

  if (!user || isLoading || !projectId) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-menthe/30 border-t-menthe rounded-full animate-spin"></div>
    </div>
  );

  if (!project) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-encre/30">Projet introuvable.</p>
    </div>
  );

  const userEtape = user.etape_actuelle || 1;
  const isAdmin = user.role === "admin";
  const previewClientMode = localStorage.getItem('previewClientMode') === 'true';
  const showAsClient = !isAdmin || previewClientMode;


  return (
    <>
      <AnimatePresence>
        {showDoorAnimation && (
          <motion.div className="fixed inset-0 z-[9999] flex items-center justify-center bg-fond" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, delay: 1.5 }}>
            <motion.div className="absolute top-0 left-0 h-full w-1/2 bg-fond border-r border-menthe/30" initial={{ x: 0 }} animate={{ x: "-100%" }} transition={{ duration: 0.8, delay: 1, ease: "easeInOut" }} />
            <motion.div className="absolute top-0 right-0 h-full w-1/2 bg-fond border-l border-menthe/30" initial={{ x: 0 }} animate={{ x: "100%" }} transition={{ duration: 0.8, delay: 1, ease: "easeInOut" }} />
            <motion.h1 className="relative z-10 text-5xl max-md:text-3xl font-light text-encre px-8 text-center" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} onAnimationComplete={() => setTimeout(() => setShowDoorAnimation(false), 1500)}>
              {project.titre}
            </motion.h1>
          </motion.div>
        )}
      </AnimatePresence>

      <ProjetContent key={project.id} project={project} isAdmin={isAdmin} showAsClient={showAsClient} ongletDemande={ongletDemande} />
    </>
  );
}