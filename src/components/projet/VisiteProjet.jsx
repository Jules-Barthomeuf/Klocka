import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, ImagePlus, Loader2, Plus, Timer, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { Carte, EnTeteOnglet } from "./Cartes";
import VisiteVirtuelle from "./VisiteVirtuelle";
import AvatarAK from "@/components/AvatarAK";

// L'onglet Visite d'un projet (28 déc. 2026, Jules : « un onglet Visite à droite de Marché ; les admins mettent les photos
// qu'ils veulent, ça fait le truc et on le voit en 3D directement dans la page »). La visite faite se montre à tous ceux
// qui voient le projet ; l'équipe Klocka a en plus « Photos de la visite » : ajouter ou retirer des photos (et le plan),
// une précision pour Klock, puis « Lancer ». Klock la fabrique sur le Mac de Jules (veille du clone, VISITE_3D) et elle
// paraît ici, avec une notification. Voir server/visite-3d.js.

const jour = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const mmss = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

function Chrono({ depuis, attente }) {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setMaintenant(Date.now()), 1000); return () => clearInterval(t); }, []);
  const passe = Math.max(0, (maintenant - Date.parse(depuis)) / 1000);
  const depasse = passe > attente;
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-ardoise">
      <Timer className={`h-4 w-4 ${depasse ? "text-ambre" : "text-encre"}`} strokeWidth={1.8} />
      <span className="tabular-nums text-encre">{mmss(passe)}</span>
      <span>{depasse ? "· un peu plus long que prévu, vous serez notifié" : `· environ ${Math.round(attente / 60)} min estimées, vous serez notifié`}</span>
    </span>
  );
}

// `partie` : « haut » le titre et la visite (au-dessus de la barre des onglets), « bas » le reste (sous la barre).
export default function VisiteProjet({ project, equipe = false, partie = "tout" }) {
  const queryClient = useQueryClient();
  const cle = ["visite-projet", project.id];
  const { data: etat } = useQuery({
    queryKey: cle,
    queryFn: () => base44.request("GET", `/api/projets/${project.id}/visite`),
    enabled: equipe,
    refetchInterval: (q) => (q.state.data?.demande?.statut === "en_attente" ? 15000 : false),
  });
  const visite = equipe ? etat?.visite ?? project.visite_3d?.visite : project.visite_3d?.visite;
  const haut = (
    <>
      <EnTeteOnglet titre="Visite" contexte={visite ? `Faite d'après les photos le ${jour(visite.le)}` : null} />
      {visite ? <VisiteVirtuelle key={visite.dossier} dossier={visite.dossier} maj={visite.modifie_le} partie={partie === "tout" ? "tout" : "scene"} />
        : <Carte className="p-6 text-[14px] text-ardoise">{equipe ? "Pas encore de visite. Ajoutez les photos du local et le plan, puis Lancer : Klock fabrique la visite et vous êtes notifié quand elle est prête." : "La visite de ce local n'est pas encore prête."}</Carte>}
      {/* Le chat juste sous la visite (28 déc. 2026, Jules), au-dessus de la barre des onglets. */}
      {equipe && visite && <ChatVisite id={project.id} etat={etat} majEtat={(e) => e && queryClient.setQueryData(cle, e)} />}
    </>
  );
  const bas = (
    <>
      {visite && partie === "bas" && <VisiteVirtuelle key={visite.dossier} dossier={visite.dossier} maj={visite.modifie_le} partie="dessous" />}
      {equipe && <PhotosVisite id={project.id} etat={etat} majEtat={(e) => e && queryClient.setQueryData(cle, e)} />}
    </>
  );
  if (partie === "haut") return <div>{haut}</div>;
  if (partie === "bas") return <div>{bas}</div>;
  return <div>{haut}{bas}</div>;
}

// Le chat de la visite (28 déc. 2026, Jules : « les admins vont pouvoir chatter et modifier la visite comme ils veulent »).
// Une retouche simple (noms, départ, cacher une pièce, titre, surfaces, à vérifier, « annule ») est faite tout de suite
// par le serveur, sans IA (server/visite-3d-ordres.js). Le reste (sol, mobilier, lumière) part à Klock, la session
// Claude Code du Mac de Jules sur son abonnement, qui ne refait que les pièces touchées : quelques minutes, Mac allumé.
const IDEES = ["Renomme la Salle arrière en Réserve", "Commence la visite par la rue", "Mets un parquet plus clair dans la salle"];
function ChatVisite({ id, etat, majEtat }) {
  const [texte, setTexte] = useState("");
  const fin = useRef(null);
  const fil = etat?.fil || [];
  const demande = etat?.demande;
  const attend = demande?.statut === "en_attente" && demande?.type === "modification";
  const envoyer = useMutation({
    mutationFn: (t) => base44.request("POST", `/api/projets/${id}/visite/message`, { body: { texte: t } }),
    onSuccess: (r) => { majEtat(r?.etat); setTexte(""); },
    onError: (e) => toast.error(e?.message || "Message non envoyé"),
  });
  useEffect(() => { fin.current?.scrollIntoView({ block: "nearest" }); }, [fil.length, attend]);
  const partir = () => { const t = texte.trim(); if (t && !envoyer.isPending) envoyer.mutate(t); };
  return (
    <Carte className="mt-4 p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="m-0 text-[17px] font-medium text-encre">Modifier la visite</h3>
        <span className="text-[13px] text-ardoise">Noms, départ, pièces, surfaces : tout de suite. Sol, mobilier, lumière : quelques minutes.</span>
      </div>
      {fil.length > 0 && (
        <div className="mb-3 max-h-[360px] space-y-3 overflow-y-auto pr-1">
          {fil.map((m, i) => (m.de === "klock" ? (
            <div key={i} className="flex items-start gap-2.5">
              <AvatarAK className="h-8 w-8" />
              <p className="m-0 max-w-[80%] whitespace-pre-line pt-1 text-[14.5px] leading-relaxed text-encre">{m.texte}</p>
            </div>
          ) : (
            <div key={i} className="flex justify-end">
              <p className="m-0 max-w-[80%] whitespace-pre-line rounded-[18px] bg-barre px-4 py-2.5 text-[14.5px] leading-relaxed text-encre">{m.texte}</p>
            </div>
          )))}
          {attend && demande?.maj && <div className="pl-[42px]"><Chrono depuis={demande.le} attente={etat?.attente || 2700} /></div>}
          <div ref={fin} />
        </div>
      )}
      {!fil.length && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {IDEES.map((t) => (
            <button key={t} type="button" onClick={() => setTexte(t)} className="h-9 rounded-full border border-trait bg-surface-pleine px-3.5 text-[13.5px] text-encre hover:bg-surface">{t}</button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2 rounded-[18px] bg-barre p-2 pl-4">
        <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={1} maxLength={2000} aria-label="Ce qu'il faut changer dans la visite"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); partir(); } }}
          placeholder={attend ? "Ajouter une précision, Klock lira tout ensemble" : "Ce qu'il faut changer dans la visite"}
          className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[14.5px] text-encre placeholder:text-brume focus:outline-none" />
        <button type="button" onClick={partir} disabled={!texte.trim() || envoyer.isPending} aria-label="Envoyer à Klock"
          className="grid h-9 w-9 flex-none place-items-center rounded-full bg-encre text-fond disabled:opacity-40">
          {envoyer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" strokeWidth={2} />}
        </button>
      </div>
    </Carte>
  );
}

function PhotosVisite({ id, etat, majEtat }) {
  const champ = useRef(null);
  const [ouvert, setOuvert] = useState(false);
  const [survol, setSurvol] = useState(false);
  const [note, setNote] = useState("");
  const url = (c) => `/api/projets/${id}/visite/${c}`;
  const geste = (fn, echec, apres) => ({ mutationFn: fn, onSuccess: (r) => { majEtat(r?.etat); apres?.(r); }, onError: (e) => toast.error(e?.message || echec) });
  const deposer = useMutation(geste((fichiers) => { const f = new FormData(); for (const x of fichiers) f.append("fichiers", x); return base44.request("POST", url("photos"), { body: f, isForm: true }); }, "Photos non ajoutées"));
  const enlever = useMutation(geste((u) => base44.request("POST", url("photos/retirer"), { body: { url: u } }), "Photo non retirée"));
  const lancer = useMutation(geste(() => base44.request("POST", url("lancer"), { body: { note } }), "Pas lancé",
    () => { toast.success("Demande envoyée à Klock : vous serez notifié quand la visite sera prête"); setOuvert(false); setNote(""); }));
  const retirer = useMutation(geste(() => base44.request("POST", url("retirer"), { body: {} }), "Rien n'a changé"));
  const photos = etat?.photos || [];
  const demande = etat?.demande;
  const attend = demande?.statut === "en_attente";
  const n = photos.length;
  const ajouter = (liste) => { const l = [...(liste || [])].filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.type)); if (l.length) deposer.mutate(l); };
  return (
    <div className="mt-4 space-y-3 px-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {attend && demande?.le ? <Chrono depuis={demande.le} attente={etat?.attente || 2700} /> : (
          <span className="text-[13px] text-ardoise">
            {etat?.visite ? "Réservé à l'équipe : de nouvelles photos et « Relancer » refont la visite."
              : n ? `${n} photo${n > 1 ? "s" : ""} prête${n > 1 ? "s" : ""}, pas encore lancée${n > 1 ? "s" : ""}.`
                : "Réservé à l'équipe : les photos du local et le plan font la visite."}
          </span>
        )}
        <span className="flex items-center gap-2">
          {etat?.visite && <button type="button" onClick={() => retirer.mutate()} className="h-9 rounded-full px-3 text-[13px] text-ardoise hover:text-encre">Retirer la visite</button>}
          <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
            className={`inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux px-4 text-[13.5px] text-encre hover:bg-surface ${ouvert ? "bg-ctl" : ""}`}>
            <ImagePlus className="h-4 w-4" strokeWidth={1.8} />Photos de la visite{n ? ` · ${n}` : ""}
          </button>
        </span>
      </div>
      {ouvert && (
        <div className="k-card space-y-4 p-4"
          onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)}
          onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouter(e.dataTransfer.files); }}>
          <input ref={champ} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { ajouter(e.target.files); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-3">
            {photos.map((c) => (
              <figure key={c.url} className="group relative m-0 h-[104px] w-[140px] overflow-hidden rounded-[12px] bg-ctl">
                <img src={c.url} alt={c.nom || "Photo du local"} className="h-full w-full object-cover" loading="lazy" />
                <button type="button" onClick={() => enlever.mutate(c.url)} disabled={enlever.isPending} aria-label={`Retirer ${c.nom || "cette photo"}`} title="Retirer"
                  className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-fond/80 text-encre opacity-100 transition-opacity hover:bg-fond md:opacity-0 md:group-hover:opacity-100 disabled:opacity-50">
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </figure>
            ))}
            {n < 40 && (
              <button type="button" onClick={() => champ.current?.click()} disabled={deposer.isPending}
                className={`grid h-[104px] w-[140px] place-items-center rounded-[12px] border border-dashed text-[13px] text-ardoise transition-colors hover:text-encre disabled:opacity-60 ${survol ? "border-menthe bg-menthe/10" : "border-bord-doux"}`}>
                <span className="flex flex-col items-center gap-1.5">
                  {deposer.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" strokeWidth={1.8} />}
                  Ajouter
                </span>
              </button>
            )}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={600} placeholder="Une précision pour Klock, si besoin (ex. la cave n'est pas sur le plan, la terrasse fait 18 couverts)"
            className="w-full resize-none rounded-[12px] border border-bord-doux bg-transparent px-3 py-2 text-[14px] text-encre placeholder:text-brume focus:border-bord-vif focus:outline-none" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12.5px] text-ardoise">Photos de chaque pièce, le plan en image, une photo de la façade. 40 au plus. Glissez-les ici.</span>
            <span className="flex items-center gap-2">
              <button type="button" onClick={() => setOuvert(false)} className="k-btn k-btn--verre h-10 !px-4 !text-[14px]">Fermer</button>
              <button type="button" onClick={() => lancer.mutate()} disabled={!n || lancer.isPending || attend} className="k-btn k-btn--principal h-10 !px-5 !text-[14px]">
                {lancer.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{attend ? "Déjà lancé" : etat?.visite ? "Relancer" : "Lancer"}
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
