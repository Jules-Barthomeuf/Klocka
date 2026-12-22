import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Mic, Square } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import HeuresAppels from "@/components/compte/HeuresAppels";

// Depuis le 21 déc. 2026 (Jules), le tap sur la notification suffit : l'enregistrement démarre avec lui.
// La télécommande du portable (20 déc. 2026, Jules : « quelqu'un les appelle ; ils disent Enregistrer, ça enregistre ; ils
// mettent Terminer, et ça envoie direct »). Le tap sur la notification « On t'appelle ? Touche ici » ouvre cette page.
// « Enregistrer » lance l'enregistrement sur l'ordinateur (téléphone en haut-parleur) ; « Terminer » l'arrête, et la suite
// (« C'était qui ? », la lecture, les actions) se fait sur l'ordinateur. Hors menu, sans la barre de l'application.
// L'état vient du serveur (server/enregistrer-appel.js), relu toutes les secondes et demie tant que la page est ouverte.

const duree = (depuis, maintenant) => {
  const s = Math.max(0, Math.round((maintenant - new Date(depuis).getTime()) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export default function Enregistrer() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["appel-distant"], queryFn: () => base44.request("GET", "/api/appel-distant"), refetchInterval: 1500, retry: false });
  const [maintenant, setMaintenant] = useState(Date.now());
  const [heures, setHeures] = useState(false);
  useEffect(() => { const t = setInterval(() => setMaintenant(Date.now()), 1000); return () => clearInterval(t); }, []);
  const geste = useMutation({
    mutationFn: (quoi) => base44.request("POST", `/api/appel-distant/${quoi}`),
    onSuccess: (r) => queryClient.setQueryData(["appel-distant"], r),
    onError: (e) => toast.error(e?.message || "Ça n'est pas parti."),
  });
  // Venu de la notification (`?go=1`, 21 déc. 2026) : l'enregistrement part tout de suite. L'adresse est nettoyée aussitôt,
  // pour qu'une page rouverte plus tard ne relance rien. Déjà lancé par le service worker : le serveur ne le refait pas.
  const parti = useRef(false);
  useEffect(() => {
    // `fin=1` (22 déc. 2026) : la notification « En appel · touche pour terminer » ; le serveur ne termine qu'une fois.
    const q = new URLSearchParams(window.location.search);
    const quoi = q.get("go") === "1" ? "demarrer" : q.get("fin") === "1" ? "terminer" : null;
    if (parti.current || !quoi) return;
    parti.current = true;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    geste.mutate(quoi);
  }, []);
  const e = q.data;
  const etat = e?.etat || "repos";
  const gros = "inline-flex h-40 w-40 flex-col items-center justify-center gap-2 rounded-full text-[17px] transition-transform active:scale-95 disabled:opacity-60";

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-7 px-6 text-center" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}>
      {q.isLoading ? <p className="m-0 text-[15px] text-ardoise">Un instant…</p>
        : q.error ? <p className="m-0 max-w-[30ch] text-[15px] text-ardoise">Klocka ne répond pas. Vérifie la connexion, puis rouvre la page.</p>
        : etat === "en_cours" || etat === "fin_demandee" ? (
          <>
            <div>
              <p className="m-0 inline-flex items-center gap-2 text-[15px] text-pos"><span className="h-2 w-2 animate-pulse rounded-full bg-pos" />Ton ordinateur enregistre</p>
              <p className="m-0 mt-2 font-titre text-[44px] font-medium tabular-nums tracking-[-0.02em] text-encre">{duree(e.depuis, maintenant)}</p>
            </div>
            <button type="button" onClick={() => geste.mutate("terminer")} disabled={etat === "fin_demandee" || geste.isPending} className={`${gros} bg-alerte text-white`}>
              <Square className="h-7 w-7" fill="currentColor" strokeWidth={0} />{etat === "fin_demandee" ? "Envoi…" : "Terminer"}
            </button>
            <p className="m-0 max-w-[32ch] text-[14px] text-ardoise">À la fin de l'appel. La suite t'attend sur l'ordinateur.</p>
          </>
        ) : etat === "demande" ? (
          <>
            <p className="m-0 max-w-[28ch] font-titre text-[24px] font-medium text-encre">J'attends ton ordinateur…</p>
            <p className={`m-0 max-w-[32ch] text-[14px] ${e.message ? "text-alerte" : "text-ardoise"}`}>{e.message ? e.message : e.ordi_present ? "Il a reçu l'ordre, l'enregistrement démarre." : "Ouvre Klocka sur ton ordinateur : l'enregistrement démarre dès qu'elle est là."}</p>
            <button type="button" onClick={() => geste.mutate("terminer")} className="h-11 rounded-full px-5 text-[15px] text-craie" style={{ background: "transparent" }}>Annuler</button>
          </>
        ) : (
          <>
            {e?.message === "envoye"
              ? <p className="m-0 inline-flex items-center gap-2 text-[15px] text-encre"><Check className="h-4 w-4 text-pos" />Envoyé. « C'était qui ? » t'attend sur l'ordinateur.</p>
              : e?.message ? <p className="m-0 max-w-[34ch] text-[14px] text-alerte">{e.message}</p> : null}
            <button type="button" onClick={() => geste.mutate("demarrer")} disabled={geste.isPending} className={`${gros} bg-menthe text-sur-menthe`}>
              <Mic className="h-8 w-8" strokeWidth={1.8} />Enregistrer
            </button>
            <p className="m-0 max-w-[32ch] text-[14px] leading-[1.5] text-ardoise">Mets le haut-parleur et demande son accord. Ton ordinateur enregistre, comme pour un appel de prospection.</p>
            {!e?.ordi_present && <p className="m-0 max-w-[34ch] text-[13.5px] text-alerte">Klocka n'est pas ouverte sur ton ordinateur en ce moment.</p>}
          </>
        )}
      {etat === "repos" && !q.isLoading && (
        <div className="w-full max-w-[420px]">
          <button type="button" onClick={() => setHeures((v) => !v)} className="text-[13.5px] text-ardoise underline-offset-4 hover:underline" style={{ background: "transparent" }}>
            {heures ? "Masquer mes heures" : "Mes heures de notification"}
          </button>
          {heures && <div className="mt-2 rounded-bloc bg-surface text-left"><HeuresAppels nu /></div>}
        </div>
      )}
    </div>
  );
}
