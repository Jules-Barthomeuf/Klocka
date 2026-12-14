import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { MODELES_PROPOSES } from "../../../server/prospection/modele-relance.js";

/*
 * « Personnaliser mes relances » (13 déc. 2026, Jules : « à gauche de ma tête, dans Mails et même dans Appels :
 * customiser mes relances ; on clique, on a les canevas de mail existants, qu'on peut modifier et enregistrer ; on peut en
 * créer d'autres ; on peut renommer tous les canevas »). Les canevas sont à chacun (server/prospection/canevas-relance.js) ;
 * le mode Mails de Relances les propose au-dessus de chaque mail.
 */

const CLE = ["relances-canevas"];
const PROPOSES = MODELES_PROPOSES.map((m) => ({ id: null, cle: m.cle, nom: m.nom, objet: m.objet, texte: m.texte, propose: true }));

/** Les canevas de la personne ; les quatre proposés tant que la liste n'est pas lue. */
export function useCanevas() {
  const q = useQuery({ queryKey: CLE, queryFn: () => base44.request("GET", "/api/prospection/relances/canevas"), staleTime: 60_000 });
  return q.data?.canevas || PROPOSES;
}

const VARIABLES = [["{prénom}", "son prénom"], ["{à ville}", "« à Nancy », ou « dans votre secteur »"], ["{recherches}", "nos recherches en une phrase"], ["{liste des recherches}", "une ligne par recherche"], ["{ville}", "« Nancy »"], ["{mois}", "le mois du dernier appel où tu l'as eu"], ["{analyste}", "ton prénom"], ["{signature}", "ta signature"]];
// Toute autre accolade ({détail de l'appel}…) reste à écrire à la main : l'envoi est bloqué tant qu'il en reste (14 déc. 2026).
const cleDe = (c) => c.id || `p:${c.cle}`;
const CHAMP = "w-full rounded-[12px] border-0 bg-relief px-3.5 py-2.5 text-encre outline-none placeholder:text-brume focus:bg-encre/[0.1]";

function Editeur({ c, onEnregistre, onSupprime }) {
  const queryClient = useQueryClient();
  const [t, setT] = useState(c);
  useEffect(() => { setT(c); }, [cleDe(c), c.nom, c.objet, c.texte]);
  const change = t.nom !== c.nom || t.objet !== c.objet || t.texte !== c.texte;
  const finir = (r, mot) => { queryClient.setQueryData(CLE, { ok: true, canevas: r.canevas }); toast.success(mot); };
  const enregistrer = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/relances/canevas", { body: { id: c.id, cle: c.id ? null : c.cle, nom: t.nom, objet: t.objet, texte: t.texte } }),
    onSuccess: (r) => { finir(r, "Canevas enregistré"); onEnregistre(r.canevas, t); },
    onError: (e) => toast.error(e?.message || "Le canevas n'est pas enregistré."),
  });
  const supprimer = useMutation({
    mutationFn: () => base44.request("POST", `/api/prospection/relances/canevas/${c.id}/supprimer`),
    onSuccess: (r) => { finir(r, c.modifie ? "Canevas d'origine rétabli" : "Canevas supprimé"); onSupprime(r.canevas); },
    onError: (e) => toast.error(e?.message || "Le canevas n'est pas supprimé."),
  });
  const occupe = enregistrer.isPending || supprimer.isPending;
  const nouveau = !c.id && !c.cle;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] text-brume">Nom du canevas</span>
        <input value={t.nom} onChange={(e) => setT({ ...t, nom: e.target.value })} placeholder="Par exemple : Après une visite" className={`${CHAMP} text-[15px]`} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] text-brume">Objet</span>
        <input value={t.objet} onChange={(e) => setT({ ...t, objet: e.target.value })} className={`${CHAMP} text-[14.5px]`} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] text-brume">Le mail</span>
        <textarea value={t.texte} onChange={(e) => setT({ ...t, texte: e.target.value })} rows={Math.min(18, Math.max(9, String(t.texte || "").split("\n").length + 1))}
          className={`${CHAMP} resize-y text-[14px] leading-[1.6]`} />
      </label>
      <p className="m-0 text-[12.5px] leading-[1.6] text-brume">
        Se remplissent pour chaque agent : {VARIABLES.map(([v, d], i) => <span key={v}>{i > 0 && " · "}<span className="text-craie">{v}</span> {d}</span>)}.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span>
          {c.id && (
            <button type="button" onClick={() => supprimer.mutate()} disabled={occupe} className="inline-flex h-10 items-center rounded-full px-3 text-[13.5px] text-ardoise hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>
              {c.modifie ? "Revenir au canevas d'origine" : "Supprimer ce canevas"}
            </button>
          )}
        </span>
        <button type="button" onClick={() => enregistrer.mutate()} disabled={occupe || (!change && !nouveau) || !t.nom.trim() || !t.objet.trim() || !t.texte.trim()}
          className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5 disabled:opacity-40">
          {enregistrer.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Enregistrer
        </button>
      </div>
    </div>
  );
}

/** La fenêtre : la liste des canevas à gauche, celui choisi à droite. */
export function FenetreCanevas({ onFermer }) {
  const canevas = useCanevas();
  const [choisi, setChoisi] = useState(null); // la clé d'un canevas, ou « nouveau »
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  const vide = { id: null, cle: null, nom: "", objet: "", texte: "Bonjour {prénom},\n\n\n\nBien à vous,\n{signature}" };
  const c = choisi === "nouveau" ? vide : canevas.find((x) => cleDe(x) === choisi) || canevas[0];
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4 max-md:p-0" role="presentation">
      <div className="absolute inset-0 bg-fond/50 backdrop-blur-[6px]" onClick={onFermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label="Personnaliser mes relances" style={{ background: "var(--k-verre-epais)" }}
        className="k-verre k-entree relative flex max-h-[88vh] w-full max-w-[980px] flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)] max-md:h-full max-md:max-h-none max-md:rounded-none">
        <div className="flex items-start gap-3 px-8 pb-4 pt-7 max-md:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 font-titre text-[26px] font-medium leading-tight text-encre">Personnaliser mes relances</h2>
            <p className="m-0 mt-1 text-[14px] text-ardoise">Tes canevas de mail, proposés au-dessus de chaque relance par mail. Modifie-les, renomme-les, ajoute les tiens.</p>
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="k-btn k-btn--rond h-9 w-9 flex-none"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)] gap-6 overflow-y-auto px-8 pb-8 max-md:grid-cols-1 max-md:px-5">
          <nav className="flex flex-col gap-1" aria-label="Mes canevas">
            {canevas.map((x) => {
              const ici = choisi !== "nouveau" && cleDe(x) === cleDe(c);
              return (
                <button key={cleDe(x)} type="button" onClick={() => setChoisi(cleDe(x))} aria-current={ici ? "true" : undefined}
                  className={`flex flex-col rounded-[14px] px-3.5 py-2.5 text-left transition-colors ${ici ? "bg-seg-on" : "hover:bg-encre/[0.04]"}`} style={ici ? undefined : { background: "transparent" }}>
                  <span className="truncate text-[14.5px] text-encre">{x.nom}</span>
                  <span className="truncate text-[12px] text-brume">{x.propose ? "Proposé par Klocka" : x.modifie ? "Modifié par toi" : "Créé par toi"}</span>
                </button>
              );
            })}
            <button type="button" onClick={() => setChoisi("nouveau")} aria-current={choisi === "nouveau" ? "true" : undefined}
              className={`mt-1 inline-flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-left text-[14px] transition-colors ${choisi === "nouveau" ? "bg-seg-on text-encre" : "text-craie hover:bg-encre/[0.04] hover:text-encre"}`} style={choisi === "nouveau" ? undefined : { background: "transparent" }}>
              <Plus className="h-4 w-4" />Nouveau canevas
            </button>
          </nav>
          {c && (
            <Editeur key={choisi === "nouveau" ? "nouveau" : cleDe(c)} c={c}
              onEnregistre={(liste, t) => { const x = liste.find((y) => (c.id ? y.id === c.id : c.cle ? y.cle === c.cle : y.nom === t.nom.trim() && !y.propose)) || liste.at(-1); if (x) setChoisi(cleDe(x)); }}
              onSupprime={() => setChoisi(null)} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Le bouton de l'en-tête de Relances, dans les deux modes. */
export default function BoutonPersonnaliserRelances({ className = "" }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOuvert(true)} className={`k-pastille-ronde ${className}`}>Personnaliser mes relances</button>
      {ouvert && <FenetreCanevas onFermer={() => setOuvert(false)} />}
    </>
  );
}
