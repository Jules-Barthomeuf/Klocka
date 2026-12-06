import React, { useState, useEffect } from "react";
import { libelleProfil } from "@/lib/profils";
import { base44 } from "@/api/base44Client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/components/providers/UserProvider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Mail, Phone, Loader2, Users } from "lucide-react";
import { BOUTON_LIGNE, CARTE, Groupe } from "@/components/compte/Reglages";
import LinkPartnerDialog from "../components/partner/LinkPartnerDialog";
import { motion } from "framer-motion";
import { toast } from "@/components/ui/avis";

export default function MonCompte() {
  const user = useUser();
  const [formData, setFormData] = useState({
    full_name: "",
    telephone: "",
  });
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (user) {
      setFormData({
        full_name: user.full_name || "",
        telephone: user.telephone || "",
      });
    }
  }, [user]);

  const updateMutation = useMutation({
    mutationFn: (data) => base44.auth.updateMe(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['current-user'] });
      toast.success("Profil mis à jour avec succès");
    },
    onError: () => {
      toast.error("Erreur lors de la mise à jour");
    }
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    updateMutation.mutate(formData);
  };

  if (!user) return null;

  const userEtape = user.etape_actuelle || 1;
  const isAdmin = user.role === "admin";
  const previewClientMode = localStorage.getItem('previewClientMode') === 'true';
  const showAsClient = !isAdmin || previewClientMode;


  // Au dessin du simulateur (6 déc. 2026, Jules : « redesigne la partie Feedback et Mon profil ») : des groupes titrés en
  // DM Sans 17 au-dessus d'une carte du panneau des champs (`k-sim-carte`), des filets `divider` entre les lignes, les
  // boutons en verre ou pleins, les couleurs par jetons seulement (plus de dégradé menthe, de violet ni de rouge brut).
  const champ = "h-10 rounded-[10px] border-0 bg-ctl px-3 text-[15px] text-encre shadow-none placeholder:text-brume focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-bord-vif md:text-[15px] max-md:text-[16px]";
  return (
    <div className="min-h-screen bg-fond px-5 py-6 md:p-10">
      <div className="mx-auto max-w-[760px]">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <div className="mb-8 flex items-center justify-between gap-4">
            <div>
              <h1 className="k-titre-page m-0 text-encre">Mon Compte</h1>
              <p className="m-0 mt-1.5 text-[15px] text-ardoise">Gérez vos informations personnelles</p>
            </div>
            <div className="flex items-center gap-3">
              <p className="m-0 text-[15px] text-encre max-md:hidden">{user.full_name || user.email.split('@')[0]}</p>
              <div className="grid h-10 w-10 place-items-center rounded-full bg-ctl font-titre text-[17px] font-medium text-encre">
                {(user.full_name || user.email).charAt(0).toUpperCase()}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-8">
            <Groupe nu titre="Informations personnelles">
              <form onSubmit={handleSubmit} className={`${CARTE} flex flex-col gap-5 p-5`}>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="full_name" className="text-[14px] font-normal text-ardoise">Nom complet</Label>
                  <Input
                    id="full_name"
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    className={champ}
                    placeholder="Votre nom complet"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="email" className="text-[14px] font-normal text-ardoise">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ardoise" />
                    <Input
                      id="email"
                      value={user.email}
                      disabled
                      className={`${champ} cursor-not-allowed pl-10 text-ardoise disabled:opacity-100`}
                    />
                  </div>
                  <p className="m-0 text-[13.5px] text-ardoise">L'email ne peut pas être modifié</p>
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="telephone" className="text-[14px] font-normal text-ardoise">Téléphone</Label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ardoise" />
                    <Input
                      id="telephone"
                      value={formData.telephone}
                      onChange={(e) => setFormData({ ...formData, telephone: e.target.value })}
                      className={`${champ} pl-10`}
                      placeholder="+33 6 12 34 56 78"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button type="submit" disabled={updateMutation.isPending} className="k-btn k-btn--principal !h-10 !text-[14px] font-medium disabled:opacity-50">
                    {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    {updateMutation.isPending ? "Enregistrement..." : "Enregistrer les modifications"}
                  </button>
                </div>
              </form>
            </Groupe>

            {/* Partenaires liés */}
            {!user.est_compte_shadow && (
              <Groupe nu titre="Investir à deux" note="Gérez les partenaires liés à votre compte d'investissement.">
                <div className={CARTE}>
                  {user.comptes_lies && user.comptes_lies.length > 0 ? (
                    <div className="divide-y divide-divider">
                      {user.comptes_lies.map((email) => (
                        <div key={email} className="flex min-w-0 items-center gap-2.5 px-5 py-[15px]">
                          <Mail className="h-4 w-4 flex-shrink-0 text-ardoise" />
                          <span className="min-w-0 truncate text-[15px] text-encre">{email}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="m-0 px-5 py-[15px] text-[15px] text-ardoise">Aucun partenaire lié pour le moment.</p>
                  )}
                  <div className="flex justify-end border-t border-divider px-5 py-3.5">
                    <button type="button" onClick={() => setLinkDialogOpen(true)} className={BOUTON_LIGNE}>Gérer les partenaires</button>
                  </div>
                </div>
              </Groupe>
            )}

            {user.est_compte_shadow && user.compte_maitre_email && (
              <Groupe nu titre="Compte lié">
                <div className={`${CARTE} flex items-center gap-3 px-5 py-[15px]`}>
                  <Users className="h-5 w-5 flex-none text-ardoise" />
                  <p className="m-0 text-[15px] text-craie">Vous voyez les projets de {user.compte_maitre_email}</p>
                </div>
              </Groupe>
            )}

            <Groupe nu titre="Votre profil investisseur">
              <div className={`${CARTE} px-5 py-[15px]`}>
                {user.profil_investisseur ? (
                  <p className="m-0 font-titre text-[20px] font-medium capitalize text-encre">{libelleProfil(user.profil_investisseur)}</p>
                ) : (
                  <p className="m-0 text-[15px] text-ardoise">Profil non défini</p>
                )}
              </div>
            </Groupe>

            {/* Suppression du compte */}
            <Groupe nu titre="Supprimer le compte" note="La suppression de votre compte est irréversible. Toutes vos données seront définitivement effacées.">
              <div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <button type="button" className="k-btn k-btn--verre !h-9 !text-[14px] font-medium !text-neg">Supprimer mon compte</button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="border-0 bg-surface-pleine">
                    <AlertDialogHeader>
                      <AlertDialogTitle className="font-titre text-[17px] font-medium text-encre">Supprimer votre compte ?</AlertDialogTitle>
                      <AlertDialogDescription className="text-[15px] text-ardoise">
                        Cette action est irréversible. Votre compte et toutes vos données seront définitivement supprimés.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel className="k-btn k-btn--verre !h-10 !border-0 !text-[14px] font-medium">Annuler</AlertDialogCancel>
                      <AlertDialogAction
                        className="k-btn !h-10 bg-neg/15 !text-[14px] font-medium text-neg hover:bg-neg/25"
                        onClick={() => base44.auth.deleteMe()}
                      >
                        Supprimer définitivement
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </Groupe>
          </div>
        </motion.div>
      </div>

      <LinkPartnerDialog 
        open={linkDialogOpen} 
        onOpenChange={setLinkDialogOpen} 
        user={user}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['current-user'] });
        }}
      />
    </div>
  );
}