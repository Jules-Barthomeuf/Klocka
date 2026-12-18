import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";

export function useCurrentUser() {
  return useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
    // Frais 30 s (18 déc. 2026) : un compte relu à chaque composant monté triplait /api/auth/me au démarrage d'une page ;
    // les accès changés se voient toujours dans la minute (refetchInterval) et au retour sur l'onglet.
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    // Une page que Jules cache à un collègue quitte sa barre dans la minute, sans qu'il recharge (14 nov. 2026).
    refetchInterval: 60000,
    refetchOnMount: true,
    refetchOnReconnect: true,
    retry: false,
    suspense: false
  });
}