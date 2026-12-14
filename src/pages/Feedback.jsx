import React, { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/components/providers/UserProvider";
import { Image as ImageIcon, Loader2, Mic, Square, X } from "lucide-react";
import { useDictee } from "@/lib/dictee";
import { toast } from "@/components/ui/avis";
import BoiteSaisie, { BoutonBarre } from "@/components/BoiteSaisie";
import BordureEcoute from "@/components/BordureEcoute";
import AdminSuggestions from "@/pages/AdminSuggestions";
import { TitrePage } from "@/components/mandataire/elements";

// Le Feedback des mandataires et des clients (30 oct. 2026, Jules : « la page feedback a changé ») : la même boîte que
// la page de l'équipe (texte, capture, dictée) et ses remarques en lignes, avec leur état. L'état se lit ici et se
// change seulement dans la page de l'équipe. La remarque est enregistrée, rien de plus : plus de mail à l'envoi.

// L'état en pastille ronde au dessin du simulateur (6 déc. 2026, Jules : « redesigne la partie Feedback »), son mot dans la
// couleur de son rôle ; elle se lit, elle ne se clique pas.
const STATUTS = {
  nouveau: { label: "À faire", classe: "text-ardoise" },
  en_cours: { label: "En cours", classe: "text-ambre" },
  accepte: { label: "En cours", classe: "text-ambre" },
  termine: { label: "Fait", classe: "text-pos" },
  refuse: { label: "Refusé", classe: "text-neg" },
};

const quand = (iso) => {
  if (!iso || isNaN(new Date(iso))) return "";
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })} · ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
};

export default function Feedback() {
  const user = useUser();
  const queryClient = useQueryClient();
  const [texte, setTexte] = useState("");
  const [capture, setCapture] = useState(null); // File
  const [apercu, setApercu] = useState(null); // URL locale
  const [zoom, setZoom] = useState(null);
  const fichierRef = useRef(null);
  const { supporte: dicteeOk, ecoute, demarrer, arreter } = useDictee({ onTexte: (t) => setTexte(t) });

  const { data: remarques = [], isLoading } = useQuery({
    queryKey: ["suggestions", user?.email],
    queryFn: () => base44.entities.Suggestion.filter({ client_email: user.email }, "-created_date"),
    enabled: !!user?.email,
    initialData: [],
  });

  const choisirCapture = (f) => {
    if (!f || !f.type.startsWith("image/")) return;
    setCapture(f);
    setApercu(URL.createObjectURL(f));
  };
  const retirerCapture = () => { setCapture(null); if (apercu) URL.revokeObjectURL(apercu); setApercu(null); };

  const envoyer = useMutation({
    mutationFn: async () => {
      let capture_url = null;
      if (capture) {
        const r = await base44.integrations.Core.UploadFile({ file: capture });
        capture_url = r?.file_url || null;
      }
      return base44.entities.Suggestion.create({
        contenu: texte.trim(),
        capture_url,
        statut: "nouveau",
        client_email: user.email,
        client_name: user.full_name || user.email,
      });
    },
    onSuccess: () => {
      setTexte(""); retirerCapture();
      queryClient.invalidateQueries({ queryKey: ["suggestions"] });
      toast.success("Merci, c'est noté");
    },
    onError: (e) => toast.error(e?.message || "Envoi impossible"),
  });

  if (!user) return null;
  // Un admin, même en vue mandataire ou client, voit les remarques de tout le monde (30 oct. 2026, Jules : « une
  // collègue a envoyé des feedbacks aujourd'hui, je ne les vois plus »).
  if (user.role === "admin") return <AdminSuggestions />;

  return (
    <div className="min-h-screen bg-fond text-encre px-5 md:px-10 py-8 md:py-12">
      <div className="max-w-[1100px] mx-auto">
        <TitrePage titre="Feedback" className="mb-4" />

        <BordureEcoute actif={ecoute} radius="20px">
        <BoiteSaisie
          compact
          voile
          conteneur={{
            onPaste: (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); choisirCapture(f); } },
            onDragOver: (e) => e.preventDefault(),
            onDrop: (e) => { e.preventDefault(); choisirCapture(e.dataTransfer?.files?.[0]); },
          }}
          valeur={texte}
          onChange={setTexte}
          rows={2}
          maxLignes={5}
          placeholder="Une remarque, un bug, une idée… Collez une capture d'écran directement ici."
          onEnvoyer={() => envoyer.mutate()}
          peutEnvoyer={!!texte.trim() || !!capture}
          enCours={envoyer.isPending}
          libelle="Envoyer"
          sous={apercu && (
            <div className="relative inline-block mb-3">
              <img src={apercu} alt="Capture" className="max-h-[160px] rounded-[10px] bg-ctl" />
              <button type="button" onClick={retirerCapture} className="k-btn k-btn--verre absolute -right-2 -top-2 !h-6 !w-6 !p-0 text-ardoise hover:text-encre" aria-label="Retirer la capture"><X className="h-3.5 w-3.5" /></button>
            </div>
          )}
          gauche={
            <>
              <input ref={fichierRef} type="file" accept="image/*" className="hidden" onChange={(e) => { choisirCapture(e.target.files?.[0]); e.target.value = ""; }} />
              <BoutonBarre onClick={() => fichierRef.current?.click()} actif={!!capture} title="Joindre une capture d'écran"><ImageIcon className="w-4 h-4" /></BoutonBarre>
              <BoutonBarre onClick={() => (dicteeOk ? (ecoute ? arreter() : demarrer()) : toast.error("La dictée n'est pas prise en charge par ce navigateur", { description: "Chrome ou Edge la proposent." }))} alerte={ecoute} title={ecoute ? "Arrêter la dictée" : "Dicter votre remarque"}>{ecoute ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</BoutonBarre>
              <span className="text-[11px] text-brume ml-1 max-md:hidden">{ecoute ? "Je vous écoute…" : "Ctrl+V colle une capture"}</span>
            </>
          }
        />
        </BordureEcoute>

        {/* Mes remarques au dessin des tableaux de l'Analyse (6 déc. 2026) : le titre en DM Sans 17, des lignes sans carte, un
            filet `divider` entre elles, le survol `encre/0.05`. */}
        <h2 className="m-0 mt-10 px-1 pb-3 font-titre text-[17px] font-medium leading-6 text-encre">
          Mes remarques<span className="ml-2 font-sans text-[14px] font-normal tabular-nums text-ardoise">{remarques.length}</span>
        </h2>

        {isLoading ? (
          <p className="m-0 inline-flex items-center gap-2 border-t border-divider px-2 py-8 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</p>
        ) : remarques.length === 0 ? (
          <p className="m-0 border-t border-divider px-2 py-8 text-[15px] text-ardoise">Rien ici pour l'instant.</p>
        ) : (
          <div>
            {remarques.map((r) => {
              const statut = STATUTS[r.statut] || STATUTS.nouveau;
              return (
                <div key={r.id} className="group/ligne relative flex gap-5 border-t border-divider py-[15px] pl-2 pr-2 max-md:flex-wrap max-md:gap-3">
                  <span aria-hidden className="pointer-events-none absolute inset-0 transition-colors group-hover/ligne:bg-encre/[0.05]" />
                  {r.capture_url && (
                    <button type="button" onClick={() => setZoom(r.capture_url)} className="relative h-[80px] w-[120px] flex-none overflow-hidden rounded-[10px] border-0 bg-ctl p-0 max-md:h-[60px] max-md:w-[88px]" aria-label="Agrandir" title="Agrandir">
                      <img src={r.capture_url} alt="" className="h-full w-full object-cover" />
                    </button>
                  )}
                  <div className="relative min-w-0 flex-1">
                    <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-[22px] text-encre">{r.contenu}</p>
                    {r.created_date && <p className="m-0 mt-1.5 text-[13.5px] text-ardoise">{quand(r.created_date)}</p>}
                    {/* La réponse de l'équipe (12 déc. 2026), sous la remarque. */}
                    {r.reponse?.texte && (
                      <div className="mt-2.5 rounded-[12px] bg-ctl px-3 py-2">
                        <p className="m-0 text-[13.5px] text-ardoise">Réponse de {r.reponse.nom}{r.reponse.le ? ` · ${quand(r.reponse.le)}` : ""}</p>
                        <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-[22px] text-encre">{r.reponse.texte}</p>
                      </div>
                    )}
                  </div>
                  <span className={`relative inline-flex h-[30px] flex-none items-center self-start rounded-full bg-ctl px-3 text-[14px] font-medium ${statut.classe}`}>{statut.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {zoom && (
          <div onClick={() => setZoom(null)} className="fixed inset-0 z-[80] flex cursor-zoom-out items-center justify-center bg-fond/90 p-8 backdrop-blur-sm duration-200 animate-in fade-in max-md:p-3">
            <img src={zoom} alt="Capture" className="max-h-full max-w-full rounded-[12px]" />
          </div>
        )}
      </div>
    </div>
  );
}
