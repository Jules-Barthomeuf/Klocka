import React from "react";
import { base44 } from "@/api/base44Client";
import MenuProfil from "@/components/MenuProfil";
import { useUser } from "@/components/providers/UserProvider";

// La carte du profil dans la bande de 48 px des Outils et de l'Emailing (7 déc. 2026, Jules : « c'est important de l'avoir
// dans toutes les pages ») : leur cadre cache celle du coin de l'écran. La photo à 32 px, pour tenir dans la bande.
export default function ProfilBande() {
  const user = useUser();
  if (!user) return null;
  return (
    <span className="flex [&>div>button>*]:!h-8 [&>div>button>*]:!w-8">
      <MenuProfil user={user} vue="admin" onDeconnexion={() => base44.auth.logout(window.location.origin + "/Connexion")} />
    </span>
  );
}
