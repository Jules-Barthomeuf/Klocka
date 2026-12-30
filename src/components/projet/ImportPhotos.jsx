import React, { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, Plus, Timer, X } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// Déposer des photos pour Klock, en retirer, puis « Lancer » ; rien ne part avant (28 déc. 2026, Jules). Le même geste pour
// la visite et pour l'immeuble de la copropriété, chacun avec ses photos (29 déc. 2026, Jules : « un module d'import séparé
// pour la visite 3D et la copropriété »). `racine` : les routes ; `mots` : les textes ; `ouvertDepart` : déplié d'entrée.
const mmss = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

export function Chrono({ depuis, attente }) {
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

export default function ImportPhotos({ racine, etat, majEtat, fait = false, mots, max = 40, attenteDefaut = 2700, ouvertDepart = false }) {
  const champ = useRef(null);
  const [ouvert, setOuvert] = useState(ouvertDepart);
  const [survol, setSurvol] = useState(false);
  const [note, setNote] = useState("");
  const url = (c) => `${racine}/${c}`;
  const geste = (fn, echec, apres) => ({ mutationFn: fn, onSuccess: (r) => { majEtat(r?.etat); apres?.(r); }, onError: (e) => toast.error(e?.message || echec) });
  const deposer = useMutation(geste((fichiers) => { const f = new FormData(); for (const x of fichiers) f.append("fichiers", x); return base44.request("POST", url("photos"), { body: f, isForm: true }); }, "Photos non ajoutées"));
  const enlever = useMutation(geste((u) => base44.request("POST", url("photos/retirer"), { body: { url: u } }), "Photo non retirée"));
  const lancer = useMutation(geste(() => base44.request("POST", url("lancer"), { body: { note } }), "Pas lancé",
    () => { toast.success(mots.lance); setOuvert(false); setNote(""); }));
  const retirer = useMutation(geste(() => base44.request("POST", url("retirer"), { body: {} }), "Rien n'a changé"));
  const photos = etat?.photos || [];
  const demande = etat?.demande;
  const attend = demande?.statut === "en_attente";
  const n = photos.length;
  const ajouter = (liste) => { const l = [...(liste || [])].filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.type)); if (l.length) deposer.mutate(l); };
  return (
    <div className="mt-4 space-y-3 px-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {attend && demande?.le ? <Chrono depuis={demande.le} attente={etat?.attente || attenteDefaut} /> : (
          <span className="text-[13px] text-ardoise">
            {fait ? mots.refaire
              : n ? `${n} photo${n > 1 ? "s" : ""} prête${n > 1 ? "s" : ""}, pas encore lancée${n > 1 ? "s" : ""}.`
                : mots.vide}
          </span>
        )}
        <span className="flex items-center gap-2">
          {fait && <button type="button" onClick={() => retirer.mutate()} className="h-9 rounded-full px-3 text-[13px] text-ardoise hover:text-encre">{mots.retirer}</button>}
          <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
            className={`inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux px-4 text-[13.5px] text-encre hover:bg-surface ${ouvert ? "bg-ctl" : ""}`}>
            <ImagePlus className="h-4 w-4" strokeWidth={1.8} />{mots.bouton}{n ? ` · ${n}` : ""}
          </button>
        </span>
      </div>
      {attend && demande?.etapes?.length > 0 && (
        <ol className="m-0 list-none space-y-1.5 p-0" aria-label="Où en est Klock" aria-live="polite">
          {demande.etapes.map((e, i) => {
            const derniere = i === demande.etapes.length - 1;
            return (
              <li key={`${e.le}-${i}`} className={`flex items-center gap-2 text-[13px] ${derniere ? "text-encre" : "text-ardoise"}`}>
                {derniere ? <Loader2 className="h-3.5 w-3.5 flex-none animate-spin" /> : <Check className="h-3.5 w-3.5 flex-none text-menthe" strokeWidth={2.2} />}
                {e.texte}
              </li>
            );
          })}
        </ol>
      )}
      {ouvert && (
        <div className="k-card space-y-4 p-4"
          onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)}
          onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouter(e.dataTransfer.files); }}>
          <input ref={champ} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { ajouter(e.target.files); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-3">
            {photos.map((c) => (
              <figure key={c.url} className="group relative m-0 h-[104px] w-[140px] overflow-hidden rounded-[12px] bg-ctl">
                <img src={c.url} alt={c.nom || "Photo"} className="h-full w-full object-cover" loading="lazy" />
                <button type="button" onClick={() => enlever.mutate(c.url)} disabled={enlever.isPending} aria-label={`Retirer ${c.nom || "cette photo"}`} title="Retirer"
                  className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-fond/80 text-encre opacity-100 transition-opacity hover:bg-fond md:opacity-0 md:group-hover:opacity-100 disabled:opacity-50">
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </figure>
            ))}
            {n < max && (
              <button type="button" onClick={() => champ.current?.click()} disabled={deposer.isPending}
                className={`grid h-[104px] w-[140px] place-items-center rounded-[12px] border border-dashed text-[13px] text-ardoise transition-colors hover:text-encre disabled:opacity-60 ${survol ? "border-menthe bg-menthe/10" : "border-bord-doux"}`}>
                <span className="flex flex-col items-center gap-1.5">
                  {deposer.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" strokeWidth={1.8} />}
                  Ajouter
                </span>
              </button>
            )}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={600} placeholder={mots.note}
            className="w-full resize-none rounded-[12px] border border-bord-doux bg-transparent px-3 py-2 text-[14px] text-encre placeholder:text-brume focus:border-bord-vif focus:outline-none" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12.5px] text-ardoise">{mots.aide} {max} au plus. Glissez-les ici.</span>
            <span className="flex items-center gap-2">
              <button type="button" onClick={() => setOuvert(false)} className="k-btn k-btn--verre h-10 !px-4 !text-[14px]">Fermer</button>
              <button type="button" onClick={() => lancer.mutate()} disabled={!n || lancer.isPending || attend} className="k-btn k-btn--principal h-10 !px-5 !text-[14px]">
                {lancer.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{attend ? "Déjà lancé" : fait ? "Relancer" : "Lancer"}
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
