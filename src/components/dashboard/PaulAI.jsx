// Paul AI (19 déc. 2026, Jules : « un clone de Paul qui a tout le contexte, pour ne plus avoir à le déranger »), vue du
// Dashboard (`?vue=paul`). Puis (même jour, Jules : « un chat comme quand on parle à l'assistant : enlève les menus du haut,
// juste Paul AI en haut, un message au milieu de la page et le chat en bas, vraiment même layout que l'assistant »), puis
// (« quasiment pareil que la page assistant », capture de l'accueil) : l'accueil et le chat de l'assistant eux-mêmes (ChatDashboard, espace `paul`), branché par `repondre` sur /api/paul-ai/demander, le portrait
// de Paul à la place de celui de l'assistant. Quand il n'est pas sûr, « Poser la question à Paul » sous la réponse la range
// dans « Questions à Paul » (panneau à droite), où Paul, ou Jules qui recopie un vocal, répond ; chaque réponse devient une
// règle du chat (server/paul-ai/chat.js).
import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MessageCircleQuestion, Send, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import ChatDashboard from "@/components/dashboard/ChatDashboard";
import PlanDeTravail from "@/components/dashboard/PlanDeTravail";

const PHOTO = "/equipe/paul.jpg";
// La pilule des raccourcis de l'assistant (RaccourcisHaka), pour « Questions à Paul ».
const PILULE = "inline-flex h-9 min-w-0 items-center gap-2 rounded-full bg-ctl px-[15px] text-[14px] text-encre transition-[background-color,transform] duration-300 hover:bg-encre/[0.16] active:scale-[0.97]";

const Portrait = () => <img src={PHOTO} alt="Paul AI" draggable={false} className="h-9 w-9 flex-none select-none rounded-full object-cover" />;
const date = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");

function QuestionOuverte({ q, peutRepondre }) {
  const [texte, setTexte] = useState("");
  const client = useQueryClient();
  const repondre = useMutation({
    mutationFn: () => base44.request("POST", `/api/paul-ai/questions/${q.id}/reponse`, { body: { reponse: texte } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["paul-ai-questions"] }),
  });
  return (
    <li className="flex flex-col gap-2 border-b border-trait py-4 last:border-b-0">
      <div className="text-[15px] leading-[1.5] text-encre">{q.question}</div>
      <div className="text-[13px] text-ardoise">{q.posee_par_nom || q.posee_par || "L'équipe"}{q.created_date ? ` · ${date(q.created_date)}` : ""}</div>
      {q.essai && <div className="text-[14px] leading-[1.5] text-brume">Paul AI pensait : {q.essai}</div>}
      {peutRepondre && (
        <form onSubmit={(e) => { e.preventDefault(); if (texte.trim()) repondre.mutate(); }} className="mt-1 flex items-end gap-2">
          <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={2} placeholder="La réponse de Paul, avec sa raison…"
            className="min-h-[56px] flex-1 resize-y rounded-[14px] border border-trait bg-transparent px-3 py-2 text-[16px] leading-[1.5] text-encre outline-none placeholder:text-brume focus:border-bord-vif" />
          <button type="submit" aria-label="Répondre" disabled={!texte.trim() || repondre.isPending} className="grid h-9 w-9 flex-none place-items-center rounded-full bg-menthe text-sur-menthe disabled:opacity-40">{repondre.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</button>
        </form>
      )}
    </li>
  );
}

function PanneauQuestions({ lu, onFermer }) {
  const [toutes, setToutes] = useState(false);
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  const { ouvertes = [], repondues = [], peut_repondre: peutRepondre = false } = lu.data || {};
  const vues = toutes ? repondues : repondues.slice(0, 5);
  return (
    <aside aria-label="Questions à Paul" className="fixed bottom-2 right-2 top-2 z-50 flex w-[400px] max-w-[calc(100vw-16px)] flex-col rounded-[14px] border border-trait bg-rail">
      <div className="flex flex-none items-center justify-between border-b border-trait px-5 py-3">
        <h2 className="m-0 text-[15px] font-medium text-encre">Questions à Paul</h2>
        <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:bg-relief hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {lu.isLoading && <p className="m-0 text-[14px] text-ardoise">Chargement des questions…</p>}
        {lu.isError && <p className="m-0 text-[14px] text-alerte">Les questions n'ont pas pu être lues.</p>}
        {lu.data && (
          <div className="flex flex-col gap-8">
            <div>
              <h3 className="m-0 mb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">En attente · {ouvertes.length}</h3>
              {ouvertes.length === 0
                ? <p className="m-0 text-[14px] text-ardoise">Aucune question en attente.</p>
                : <ul className="m-0 list-none p-0">{ouvertes.map((q) => <QuestionOuverte key={q.id} q={q} peutRepondre={peutRepondre} />)}</ul>}
            </div>
            <div>
              <h3 className="m-0 mb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">Réponses de Paul · {repondues.length}</h3>
              {repondues.length === 0
                ? <p className="m-0 text-[14px] text-ardoise">Ses réponses apparaîtront ici et serviront de règles à Paul AI.</p>
                : (
                  <ul className="m-0 list-none p-0">
                    {vues.map((q) => (
                      <li key={q.id} className="flex flex-col gap-1.5 border-b border-trait py-4 last:border-b-0">
                        <div className="text-[15px] leading-[1.5] text-ardoise">{q.question}</div>
                        <div className="whitespace-pre-wrap text-[15px] leading-[1.5] text-encre">{q.reponse}</div>
                        <div className="text-[13px] text-brume">{q.rapportee ? "Rapportée par l'équipe" : "Paul"}{q.repondu_le ? ` · ${date(q.repondu_le)}` : ""}</div>
                      </li>
                    ))}
                  </ul>
                )}
              {repondues.length > 5 && <button type="button" onClick={() => setToutes((t) => !t)} className="mt-2 text-[14px] font-medium text-ardoise hover:text-encre" style={{ background: "transparent" }}>{toutes ? "Voir moins" : `Voir les ${repondues.length}`}</button>}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

export default function PaulAI() {
  const client = useQueryClient();
  const lu = useQuery({ queryKey: ["paul-ai-questions"], queryFn: () => base44.request("GET", "/api/paul-ai/questions"), staleTime: 15_000 });
  const [panneau, setPanneau] = useState(false);
  const [conversation, setConversation] = useState(false);
  // La dernière réponse du chat : si Paul AI n'est pas sûr, « Poser la question à Paul » s'affiche dessous.
  const [derniere, setDerniere] = useState(null);
  const [posee, setPosee] = useState(false);
  const repondre = async ({ texte, historique, signal }) => {
    const r = await base44.request("POST", "/api/paul-ai/demander", {
      body: { question: texte, historique: (historique || []).map((m) => ({ role: m.role, content: m.contenu || "" })) }, signal,
    });
    return { reponse: r.texte, a_demander: r.a_demander, question: texte };
  };
  const poser = useMutation({
    mutationFn: () => base44.request("POST", "/api/paul-ai/questions", { body: { question: derniere.question, essai: derniere.reponse } }),
    onSuccess: () => { setPosee(true); client.invalidateQueries({ queryKey: ["paul-ai-questions"] }); },
  });
  const enAttente = lu.data?.ouvertes?.length || 0;
  const finFil = derniere?.a_demander ? (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-[14px] text-ardoise">Paul AI n'est pas sûr de sa réponse.</span>
      {posee
        ? <span className="inline-flex items-center gap-1.5 text-[14px] text-menthe-texte"><Check className="h-4 w-4" aria-hidden />Question posée à Paul</span>
        : <button type="button" onClick={() => poser.mutate()} disabled={poser.isPending} className="inline-flex h-9 items-center rounded-full bg-menthe px-4 text-[14px] font-medium text-sur-menthe hover:bg-menthe-survol disabled:opacity-60">Poser la question à Paul</button>}
    </div>
  ) : null;
  // Au dessin de l'assistant (AdminDashboardView, 19 déc. 2026, Jules : « quand on arrive sur Paul AI, quasiment pareil que
  // la page assistant ») : le salut et la saisie au centre (PlanDeTravail), puis le fil en colonne une fois la question posée.
  const boutonQuestions = (
    <button type="button" onClick={() => setPanneau(true)} className={PILULE}>
      <MessageCircleQuestion className="h-[15px] w-[15px] text-ardoise" strokeWidth={1.7} />Questions à Paul{enAttente ? ` · ${enAttente}` : ""}
    </button>
  );
  // Sous la saisie, la place des raccourcis de l'assistant reste vide (Jules : « enlève Questions à Paul aussi ») : la
  // saisie reste à la même hauteur que la sienne. « Questions à Paul » ne reste que dans la barre du fil.
  return (
    <div className={conversation ? "k-colonne-chat mx-auto h-[100dvh] min-h-0 w-full max-w-[860px] overflow-hidden px-5" : "mx-auto max-w-[1100px] px-5 pt-4 max-md:pb-14 md:px-8"}>
      {!conversation && <div className="min-h-[38px]" />}
      <PlanDeTravail
        conversation={conversation}
        question="Que veux-tu demander à Paul ?"
        chat={<ChatDashboard espace="paul" repondre={repondre} avatar={<Portrait />} onConversation={setConversation}
          onReponse={(r) => { setDerniere(r); setPosee(false); }} finFil={finFil} libelleAccueil="Paul AI" finBarre={boutonQuestions}
          sansSkills epure saisieAssistant placeholderAccueil="Ta question pour Paul : un deal, un client, une négo…" placeholderFil="Que dirait Paul ?" />}
        apresChat={<div aria-hidden className="mt-5 h-9" />}
      />
      {panneau && <PanneauQuestions lu={lu} onFermer={() => setPanneau(false)} />}
    </div>
  );
}
