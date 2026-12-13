import React, { useEffect, useState } from "react";
import { ArrowUp, X } from "lucide-react";
import AvatarAK from "@/components/AvatarAK";
import { EXEMPLES } from "./SimChatIA";

// L'invitation à tester une hypothèse (13 déc. 2026, Jules : « tout le monde ferme le chat » ; « une notification avec une
// question, et on peut tester une hypothèse »). Le chat ne s'ouvre plus à l'arrivée : après un temps sur les chiffres, une
// carte glisse en bas à droite, avec la question, les hypothèses en un tap et un champ libre. Un tap ou une question ouvre
// le chat et l'envoie ; la croix la retire pour la visite (sessionStorage). Ce que le client y dit arrive dans Suivi > Clients.
const DELAI_MS = 25000;
const CLE = "k-invitation-ia-vue";

export default function InvitationIA({ actif, chatOuvert, onDemande }) {
  const [visible, setVisible] = useState(false);
  const [texte, setTexte] = useState("");
  const dejaVue = () => { try { return sessionStorage.getItem(CLE) === "1"; } catch { return false; } };
  const retirer = () => { setVisible(false); try { sessionStorage.setItem(CLE, "1"); } catch { /* navigation privée */ } };

  useEffect(() => {
    if (!actif || chatOuvert || dejaVue()) return undefined;
    const t = setTimeout(() => setVisible(true), DELAI_MS);
    return () => clearTimeout(t);
  }, [actif, chatOuvert]);
  // Le client ouvre le chat de lui-même : l'invitation n'a plus lieu d'être.
  useEffect(() => { if (chatOuvert && visible) retirer(); }, [chatOuvert]);

  if (!visible) return null;
  const demander = (q) => { const m = String(q || "").trim(); if (!m) return; retirer(); onDemande(m); };
  return (
    <div role="dialog" aria-label="Tester une hypothèse"
      className="fixed bottom-4 right-4 z-40 w-[340px] max-w-[calc(100vw-32px)] rounded-[20px] border border-trait bg-fond p-4 shadow-[0_18px_40px_rgb(0_0_0/0.18)] duration-500 animate-in fade-in-0 slide-in-from-bottom-3">
      <div className="flex items-start gap-3">
        <AvatarAK className="h-8 w-8 flex-none" />
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[15px] font-medium leading-[1.4] text-encre">Et si vous testiez une hypothèse ?</p>
          <p className="m-0 mt-0.5 text-[13.5px] leading-[1.45] text-ardoise">Ce qui pourrait vous faire hésiter : je mets les chiffres à jour.</p>
        </div>
        <button type="button" onClick={retirer} aria-label="Fermer" className="-mr-1 -mt-1 grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {EXEMPLES.map((e) => (
          <button key={e} type="button" onClick={() => demander(e)} className="rounded-full bg-ctl px-3 py-1.5 text-left text-[13.5px] text-encre hover:bg-seg-on">{e}</button>
        ))}
      </div>
      <form onSubmit={(ev) => { ev.preventDefault(); demander(texte); }} className="mt-3 flex items-center gap-2 rounded-full bg-ctl py-1 pl-4 pr-1">
        <input value={texte} onChange={(ev) => setTexte(ev.target.value)} placeholder="Ou votre question…" className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-encre outline-none placeholder:text-brume" />
        <button type="submit" disabled={!texte.trim()} aria-label="Envoyer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise enabled:bg-encre enabled:text-fond disabled:opacity-50" style={{ background: texte.trim() ? undefined : "transparent" }}><ArrowUp className="h-4 w-4" /></button>
      </form>
    </div>
  );
}
