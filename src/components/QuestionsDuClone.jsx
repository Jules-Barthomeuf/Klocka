import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

/**
 * Les questions du clone (18 déc. 2026, Jules : « les questions, tu me les poses dans la plateforme ; je réponds, et
 * ensuite tu fais les trucs ou tu fais pas ») : une carte en bas à droite, pour Jules seul (le serveur ne rend rien aux
 * autres), une proposition à la fois : la remarque, le problème, ce que Claude propose ; Oui, Non, ou autre chose.
 * La réponse attend Claude, qui la lit à son prochain réveil (server/clone.js, scripts/veille-clone.mjs).
 */
export default function QuestionsDuClone() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["clone-propositions"], queryFn: () => base44.request("GET", "/api/clone/propositions?ouvertes=1"), refetchInterval: 5_000, staleTime: 4_000, retry: false });
  const liste = q.data?.propositions || [];
  const [cachee, setCachee] = useState(null);
  const [autre, setAutre] = useState(false);
  const [texte, setTexte] = useState("");
  const repondre = useMutation({
    mutationFn: ({ id, decision, texte: t }) => base44.request("POST", `/api/clone/propositions/${id}/reponse`, { body: { decision, texte: t } }),
    onSuccess: (_, v) => {
      setAutre(false); setTexte("");
      toast.success(v.decision === "non" ? "Noté : il ne le fait pas" : "Noté : il s'en occupe");
      queryClient.invalidateQueries({ queryKey: ["clone-propositions"] });
    },
    onError: (e) => toast.error(e?.message || "Réponse impossible"),
  });
  const p = liste.find((x) => x.id !== cachee) || null;
  if (!p) return null;
  const envoyer = (decision) => repondre.mutate({ id: p.id, decision, texte: decision === "autre" ? texte.trim() : "" });
  return (
    <section aria-label="Question du clone" className="fixed bottom-5 right-5 z-[70] flex w-[380px] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-[20px] bg-surface-pleine p-5 text-encre shadow-[var(--k-pop-shadow)] print:hidden max-md:bottom-24 max-md:right-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[13px] text-ardoise">Ton clone{liste.length > 1 ? ` · ${liste.length} questions` : ""}</span>
        <button type="button" onClick={() => setCachee(p.id)} aria-label="Plus tard" title="Plus tard" className="-mr-1 -mt-1 grid h-7 w-7 place-items-center rounded-full text-ardoise hover:bg-encre/[0.08] hover:text-encre" style={{ background: "transparent" }}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {p.remarque && <p className="m-0 text-[13px] leading-[1.5] text-ardoise">« {p.remarque} »{p.auteur ? ` · ${p.auteur}` : ""}</p>}
      {p.attente ? <p className="m-0 text-[14px] leading-[1.5] text-ardoise">Je regarde, ma proposition arrive dans une minute ou deux.</p> : <>
      <div className="flex flex-col gap-1">
        <span className="text-[12.5px] text-brume">Le problème</span>
        <p className="m-0 text-[14px] leading-[1.5]">{p.probleme}</p>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[12.5px] text-brume">Je propose</span>
        <p className="m-0 whitespace-pre-line text-[14px] leading-[1.5]">{p.proposition}</p>
      </div>
      {p.question && <p className="m-0 text-[14px] leading-[1.5] text-encre">{p.question}</p>}
      </>}
      {p.attente ? null : autre ? (
        <div className="flex flex-col gap-2">
          <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={3} autoFocus placeholder="Ce que tu veux à la place…"
            className="w-full resize-none rounded-[12px] border border-trait bg-transparent px-3 py-2 text-[14px] text-encre outline-none placeholder:text-brume focus:border-bord-doux" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAutre(false)} className="k-pastille-ronde k-pastille-ronde--texte">Retour</button>
            <button type="button" disabled={!texte.trim() || repondre.isPending} onClick={() => envoyer("autre")} className="k-pastille-ronde k-pastille-ronde--texte text-encre disabled:opacity-50">Envoyer</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setAutre(true)} className="k-pastille-ronde k-pastille-ronde--texte">Autre chose</button>
          <button type="button" disabled={repondre.isPending} onClick={() => envoyer("non")} className="k-pastille-ronde k-pastille-ronde--texte disabled:opacity-50">Non</button>
          <button type="button" disabled={repondre.isPending} onClick={() => envoyer("oui")} className="k-pastille-ronde k-pastille-ronde--texte text-encre disabled:opacity-50">Oui, fais-le</button>
        </div>
      )}
    </section>
  );
}
