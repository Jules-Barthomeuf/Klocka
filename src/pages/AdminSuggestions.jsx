import React, { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/components/providers/UserProvider";
import { ChevronDown, Image as ImageIcon, Loader2, Mic, Pencil, Square, Trash2, X } from "lucide-react";
import { useDictee } from "@/lib/dictee";
import { toast } from "@/components/ui/avis";
import BoiteSaisie, { BoutonBarre } from "@/components/BoiteSaisie";
import BordureEcoute from "@/components/BordureEcoute";
import { TitrePage } from "@/components/mandataire/elements";

// Le feedback : un chat, une capture d'écran si on veut, rien d'autre. Chaque
// remarque a un état qu'on change d'un clic : à faire, en cours, fait, refusé.

// L'urgence retirée (16 nov. 2026, Jules : « enlève Urgence Normal dans les feedback ») : ni à la saisie, ni sur les
// remarques, ni en tri.

// Au dessin du simulateur (6 déc. 2026, Jules : « redesigne la partie Feedback ») : chaque état est une pastille ronde,
// l'état retenu sur `seg-on`, son mot dans la couleur de son rôle (jetons, plus d'hexadécimal).
const STATUTS = [
  { id: "nouveau", label: "À faire", texte: "text-encre" },
  { id: "en_cours", label: "En cours", texte: "text-ambre" },
  { id: "termine", label: "Fait", texte: "text-pos" },
  { id: "refuse", label: "Refusé", texte: "text-neg" },
];
// Les anciens états « accepté » se lisent comme « en cours ».
const normaliser = (s) => (STATUTS.some((x) => x.id === s) ? s : s === "accepte" ? "en_cours" : "nouveau");

const quand = (iso) => {
  if (!iso || isNaN(new Date(iso))) return "";
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} · ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
};

// Le prompt rédigé pour Claude, sous une remarque née d'un pouce : on le copie,
// on le colle, il corrige la cause. L'échange se déplie en dessous.
function PromptCorrection({ r }) {
  const [copie, setCopie] = useState(false);
  const [voirPrompt, setVoirPrompt] = useState(false);
  const [echange, setEchange] = useState(false);
  const copier = async () => {
    try { await navigator.clipboard.writeText(r.prompt_correction); setCopie(true); setTimeout(() => setCopie(false), 1800); }
    catch { window.prompt("Copiez le prompt :", r.prompt_correction); }
  };
  const bas = r.pouce === "bas";
  return (
    // Une carte du panneau du simulateur (`k-sim-carte`, blanche en clair), sans liseré qui double son fond.
    <div className="k-sim-carte mt-3 rounded-[18px] bg-encre/[0.055] px-4 py-3.5 shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={`m-0 text-[14px] font-medium ${bas ? "text-neg" : "text-pos"}`}>
          {bas ? "À corriger" : "À préserver"}<span className="font-normal text-ardoise"> · prompt pour Claude</span>
        </p>
        <button type="button" onClick={copier} className="k-btn !h-8 bg-ctl !px-3.5 !text-[14px] font-medium text-encre hover:bg-encre/[0.1]">{copie ? "Copié" : "Copier"}</button>
      </div>
      {voirPrompt
        ? <p className="m-0 mt-2 max-h-[240px] overflow-y-auto whitespace-pre-wrap text-[13.5px] leading-[1.6] text-craie">{r.prompt_correction}</p>
        : <button type="button" onClick={() => setVoirPrompt(true)} className="mt-1.5 border-0 p-0 text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Voir le prompt</button>}
      {r.echange?.reponse && (
        <>
          <button type="button" onClick={() => setEchange((o) => !o)} className="ml-5 mt-1.5 inline-flex items-center gap-1 border-0 p-0 text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
            {echange ? "Replier l'échange" : "Voir l'échange"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${echange ? "rotate-180" : ""}`} />
          </button>
          {echange && (
            <div className="mt-2 space-y-2 border-t border-divider pt-2">
              {r.echange.question && <p className="m-0 whitespace-pre-wrap text-[13.5px] leading-[1.6] text-ardoise"><span className="text-brume">Question · </span>{r.echange.question}</p>}
              <p className="m-0 whitespace-pre-wrap text-[13.5px] leading-[1.6] text-craie"><span className="text-brume">Réponse · </span>{r.echange.reponse}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AdminSuggestions() {
  const user = useUser();
  const queryClient = useQueryClient();
  const [texte, setTexte] = useState("");
  const [capture, setCapture] = useState(null); // File
  const [apercu, setApercu] = useState(null); // URL locale
  const [filtre, setFiltre] = useState("tous");
  const [zoom, setZoom] = useState(null);
  const [edition, setEdition] = useState(null); // { id, texte }
  // Répondre à une remarque (12 déc. 2026, Jules) : l'auteur la voit en avis dans son app, et sur son portable s'il est relié.
  const [reponse, setReponse] = useState(null); // { id, texte }
  const fichierRef = useRef(null);
  // Le micro : la dictée remplit le champ, on relit, on envoie.
  const { supporte: dicteeOk, ecoute, demarrer, arreter } = useDictee({ onTexte: (t) => setTexte(t) });

  const { data: remarques = [], isLoading } = useQuery({
    queryKey: ["all-suggestions"],
    queryFn: () => base44.entities.Suggestion.list("-created_date"),
    initialData: [],
  });
  const rafraichir = () => queryClient.invalidateQueries({ queryKey: ["all-suggestions"] });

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
        client_email: user?.email || "admin@klocka.fr",
        client_name: user?.full_name || user?.email || "Admin Klocka",
      });
    },
    onSuccess: () => { setTexte(""); retirerCapture(); rafraichir(); },
    onError: (e) => toast.error(e?.message || "Envoi impossible"),
  });

  const changerStatut = useMutation({
    mutationFn: ({ id, statut }) => base44.entities.Suggestion.update(id, { statut }),
    onSuccess: rafraichir,
    onError: (e) => toast.error(e?.message || "Changement impossible"),
  });

  // Une remarque se corrige après coup, sans la refaire.
  const modifier = useMutation({
    mutationFn: ({ id, contenu }) => base44.entities.Suggestion.update(id, { contenu }),
    onSuccess: () => { setEdition(null); rafraichir(); },
    onError: (e) => toast.error(e?.message || "Modification impossible"),
  });

  const repondre = useMutation({
    mutationFn: ({ id, texte }) => base44.request("POST", `/api/feedback/${id}/reponse`, { body: { texte } }),
    onSuccess: (_r, v) => { setReponse(null); rafraichir(); toast.success(v.texte ? "Réponse envoyée : l'auteur la verra dans son app" : "Réponse retirée"); },
    onError: (e) => toast.error(e?.message || "Réponse impossible"),
  });
  const supprimer = useMutation({
    mutationFn: (id) => base44.entities.Suggestion.delete(id),
    onSuccess: rafraichir,
    onError: (e) => toast.error(e?.message || "Suppression impossible"),
  });

  const compte = (id) => remarques.filter((r) => normaliser(r.statut) === id).length;
  // Les plus récentes d'abord.
  const parDate = (a, b) => String(b.created_date || "").localeCompare(String(a.created_date || ""));
  const visibles = remarques
    .filter((r) => filtre === "tous" || normaliser(r.statut) === filtre)
    .sort(parDate);

  return (
    <div className="min-h-screen bg-fond text-encre px-5 md:px-10 py-8 md:py-12">
      <div className="max-w-[1100px] mx-auto">
        <TitrePage titre="Feedback" className="mb-3.5 md:!pr-[112px]" />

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
          sous={
            <>
              {apercu && (
                <div className="relative inline-block mb-3">
                  <img src={apercu} alt="Capture" className="max-h-[160px] rounded-[10px] bg-ctl" />
                  <button type="button" onClick={retirerCapture} className="k-btn k-btn--verre absolute -right-2 -top-2 !h-6 !w-6 !p-0 text-ardoise hover:text-encre" aria-label="Retirer la capture"><X className="h-3.5 w-3.5" /></button>
                </div>
              )}
              {/* La boîte de saisie n'a pas de marge sous son contenu : cet espace l'écarte du filet de la barre du bas. */}
              <div aria-hidden className="h-4" />
            </>
          }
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

        {/* Les remarques au dessin des tableaux de l'Analyse (6 déc. 2026, Jules : « redesigne la partie Feedback ») : le titre
            en DM Sans 17, les états en pastilles rondes séparées comme Graphiques / Revente, puis des lignes sans carte, un
            filet `divider` entre elles, l'en-tête en `ardoise`, le survol `encre/0.05`. */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1 pb-3">
          <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">Remarques</h2>
          <div role="group" aria-label="Filtrer par état" className="flex flex-wrap items-center gap-1.5">
            {[{ id: "tous", label: "Tout" }, ...STATUTS].map((s) => (
              <button key={s.id} type="button" onClick={() => setFiltre(s.id)} aria-pressed={filtre === s.id} className="k-pastille-ronde k-pastille-ronde--texte">
                {s.label}<span className="font-normal tabular-nums text-ardoise">{s.id === "tous" ? remarques.length : compte(s.id)}</span>
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <p className="m-0 inline-flex items-center gap-2 border-t border-divider px-2 py-8 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</p>
        ) : visibles.length === 0 ? (
          <p className="m-0 border-t border-divider px-2 py-8 text-[15px] text-ardoise">Rien ici pour l'instant.</p>
        ) : (
          <div>
            <div className="flex items-center gap-5 py-2.5 pl-2 pr-2 text-[15px] text-ardoise max-md:hidden">
              <span className="flex-1">Remarque</span>
              <span className="w-[372px] flex-none">État</span>
            </div>
            {visibles.map((r) => {
              const statut = normaliser(r.statut);
              return (
                <div key={r.id} className="group/ligne relative flex gap-5 border-t border-divider py-[15px] pl-2 pr-2 max-md:flex-wrap max-md:gap-3">
                  <span aria-hidden className="pointer-events-none absolute inset-0 transition-colors group-hover/ligne:bg-encre/[0.05]" />
                  {r.capture_url && (
                    <button type="button" onClick={() => setZoom(r.capture_url)} className="relative h-[80px] w-[120px] flex-none overflow-hidden rounded-[10px] border-0 bg-ctl p-0 max-md:h-[60px] max-md:w-[88px]" aria-label="Agrandir" title="Agrandir">
                      <img src={r.capture_url} alt="" className="h-full w-full object-cover" />
                    </button>
                  )}
                  <div className="relative min-w-0 flex-1">
                    {edition?.id === r.id ? (
                      <div>
                        <textarea autoFocus value={edition.texte} onChange={(e) => setEdition({ id: r.id, texte: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); modifier.mutate({ id: r.id, contenu: edition.texte.trim() }); } if (e.key === "Escape") setEdition(null); }} rows={Math.min(8, Math.max(2, edition.texte.split("\n").length))} className="w-full resize-y rounded-[12px] border-0 bg-ctl px-3 py-2 text-[15px] leading-[22px] text-encre outline-none focus:ring-1 focus:ring-inset focus:ring-bord-vif max-md:text-[16px]" />
                        <div className="mt-2 flex items-center gap-1.5">
                          <button type="button" onClick={() => modifier.mutate({ id: r.id, contenu: edition.texte.trim() })} disabled={modifier.isPending || !edition.texte.trim()} className="k-btn k-btn--principal !h-8 !px-3.5 !text-[14px] font-medium disabled:opacity-40">Enregistrer</button>
                          <button type="button" onClick={() => setEdition(null)} className="k-btn k-btn--verre !h-8 !px-3.5 !text-[14px] font-medium">Annuler</button>
                        </div>
                      </div>
                    ) : (
                      <p className="m-0 whitespace-pre-wrap text-[15px] leading-[22px] text-encre">{r.contenu}</p>
                    )}
                    {/* La note du design d'une présentation, donnée par un client (16 oct. 2026) : cinq étoiles. */}
                    {r.note_design ? (
                      <p className="m-0 mt-1 flex items-center gap-2 text-[13.5px] text-craie" aria-label={`Design noté ${r.note_design} sur 5`}>
                        <span className="text-[16px] tracking-[2px] text-ambre">{"★".repeat(r.note_design)}<span className="text-brume">{"★".repeat(5 - r.note_design)}</span></span>
                        Design de la présentation · {r.note_design}/5
                      </p>
                    ) : null}
                    {r.prompt_correction && <PromptCorrection r={r} />}
                    {reponse?.id === r.id ? (
                      <div className="mt-2.5">
                        <textarea autoFocus value={reponse.texte} placeholder="C'est bon, j'ai réglé le problème…" onChange={(e) => setReponse({ id: r.id, texte: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); repondre.mutate({ id: r.id, texte: reponse.texte.trim() }); } if (e.key === "Escape") setReponse(null); }} rows={Math.min(8, Math.max(2, reponse.texte.split("\n").length))} className="w-full resize-y rounded-[12px] border-0 bg-ctl px-3 py-2 text-[15px] leading-[22px] text-encre outline-none placeholder:text-brume focus:ring-1 focus:ring-inset focus:ring-bord-vif max-md:text-[16px]" />
                        <div className="mt-2 flex items-center gap-1.5">
                          <button type="button" onClick={() => repondre.mutate({ id: r.id, texte: reponse.texte.trim() })} disabled={repondre.isPending || (!reponse.texte.trim() && !r.reponse)} className="k-btn k-btn--principal !h-8 !px-3.5 !text-[14px] font-medium disabled:opacity-40">{reponse.texte.trim() ? "Envoyer" : "Retirer la réponse"}</button>
                          <button type="button" onClick={() => setReponse(null)} className="k-btn k-btn--verre !h-8 !px-3.5 !text-[14px] font-medium">Annuler</button>
                        </div>
                      </div>
                    ) : r.reponse?.texte ? (
                      <button type="button" onClick={() => setReponse({ id: r.id, texte: r.reponse.texte })} className="relative mt-2.5 block w-full rounded-[12px] border-0 bg-ctl px-3 py-2 text-left" title="Modifier la réponse">
                        <span className="block text-[13.5px] text-ardoise">Réponse de {r.reponse.nom}{r.reponse.le ? ` · ${quand(r.reponse.le)}` : ""} · {r.reponse_vue ? "vue" : "pas encore vue"}</span>
                        <span className="mt-0.5 block whitespace-pre-wrap text-[15px] leading-[22px] text-encre">{r.reponse.texte}</span>
                      </button>
                    ) : (
                      <button type="button" onClick={() => setReponse({ id: r.id, texte: "" })} className="relative mt-1.5 border-0 bg-transparent p-0 text-[13.5px] text-ardoise underline decoration-divider underline-offset-2 hover:text-encre">Répondre</button>
                    )}
                    <p className="m-0 mt-1.5 flex flex-wrap items-center gap-x-2 text-[13.5px] text-ardoise">
                      <span>{r.client_name || r.client_email}{r.created_date ? ` · ${quand(r.created_date)}` : ""}</span>
                      {/* D'où part la remarque : « ça ne marche pas » ne dit
                          pas où, l'adresse de la page le dit. */}
                      {r.page && (
                        <>
                          <span className="text-brume">·</span>
                          <a href={r.page} className="text-ardoise underline decoration-divider underline-offset-2 hover:text-encre max-md:break-all" aria-label="Ouvrir la page d'où vient la remarque" title="Ouvrir la page d'où vient la remarque">{r.page}</a>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="relative flex w-[372px] flex-none items-start gap-1.5 max-md:w-full max-md:flex-wrap max-md:items-center">
                    {STATUTS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={statut === s.id}
                        onClick={() => statut !== s.id && changerStatut.mutate({ id: r.id, statut: s.id })}
                        className={`k-pastille-ronde k-pastille-ronde--texte ${statut === s.id ? s.texte : "!bg-transparent text-ardoise hover:!bg-seg-on hover:text-encre"}`}
                      >
                        {s.label}
                      </button>
                    ))}
                    <span className="ml-auto flex items-center gap-0.5 max-md:ml-auto">
                      <button type="button" onClick={() => setEdition({ id: r.id, texte: r.contenu || "" })} className="grid h-[30px] w-[30px] place-items-center rounded-full border-0 p-0 text-ardoise bg-transparent opacity-0 transition hover:bg-ctl hover:text-encre focus-visible:opacity-100 group-hover/ligne:opacity-100 max-md:opacity-100" aria-label="Modifier" title="Modifier"><Pencil className="h-4 w-4" /></button>
                      <button type="button" onClick={() => window.confirm("Supprimer cette remarque ?") && supprimer.mutate(r.id)} className="grid h-[30px] w-[30px] place-items-center rounded-full border-0 p-0 text-ardoise bg-transparent opacity-0 transition hover:bg-ctl hover:text-neg focus-visible:opacity-100 group-hover/ligne:opacity-100 max-md:opacity-100" aria-label="Supprimer" title="Supprimer"><Trash2 className="h-4 w-4" /></button>
                    </span>
                  </div>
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
