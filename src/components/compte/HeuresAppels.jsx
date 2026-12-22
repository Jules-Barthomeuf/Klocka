import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { Groupe } from "@/components/compte/Reglages";
import { Switch } from "@/components/ui/switch";

// Mes heures pour enregistrer un appel (20 déc. 2026, Jules : « je veux pouvoir set les heures qu'on veut, adapté au
// calendrier : en semaine de 9 h à 17 h, oui ; en dehors, je ne veux pas voir la notification »). Au début de ces heures,
// la notification « On t'appelle ? Touche ici » arrive sur le portable relié et y reste ; en dehors, rien
// (server/enregistrer-appel.js). « M'envoyer la notification » la fait venir tout de suite, pour voir.
const JOURS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Jeu"], [5, "Ven"], [6, "Sam"], [0, "Dim"]];

// Allumé depuis l'ordinateur : il pourra prévenir à l'écran si son onglet attend qu'on le regarde pour ouvrir le micro
// (src/lib/telecommande-appel.js). Demandé sur le geste, comme le veulent les navigateurs.
function demanderNotifOrdinateur(oui) {
  try { if (oui && typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch?.(() => {}); } catch { /* rien */ }
}

export default function HeuresAppels({ nu = false }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["heures-appels"], queryFn: () => base44.request("GET", "/api/appel-distant/heures") });
  const [h, setH] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { if (data?.heures && !h) setH(data.heures); }, [data, h]);
  const garder = async (champs) => {
    const suite = { ...h, ...champs };
    setH(suite);
    try {
      const r = await base44.request("PUT", "/api/appel-distant/heures", { body: suite });
      setH(r.heures);
      queryClient.setQueryData(["heures-appels"], (d) => ({ ...(d || {}), heures: r.heures, maintenant: r.maintenant }));
    } catch (e) { toast.error(e?.message || "Pas enregistré."); }
  };
  const essai = async () => {
    setEnvoi(true);
    try { await base44.request("POST", "/api/appel-distant/essai"); toast.success("Envoyée : regarde ton portable"); }
    catch (e) { toast.error(e?.message || "Pas envoyée."); }
    setEnvoi(false);
  };
  if (!h) return null;
  const champHeure = "h-10 w-[112px] rounded-[10px] border border-bord-doux bg-transparent px-3 text-[14px] text-encre outline-none focus:border-bord-vif";
  const contenu = (
    <div className="flex flex-col gap-4 p-4">
      <label className="flex items-center justify-between gap-4">
        <span className="text-[14px] text-encre">Garder la notification « On t'appelle ? » sur mon portable</span>
        <Switch checked={h.actif} onCheckedChange={(v) => { garder({ actif: v }); demanderNotifOrdinateur(v); }} aria-label="Activer la notification d'enregistrement" />
      </label>
      <div className={`flex flex-col gap-4 ${h.actif ? "" : "pointer-events-none opacity-40"}`}>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Les jours">
          {JOURS.map(([j, mot]) => {
            const pris = h.jours.includes(j);
            return (
              <button key={j} type="button" aria-pressed={pris} onClick={() => garder({ jours: pris ? h.jours.filter((x) => x !== j) : [...h.jours, j] })}
                className={`h-9 min-w-[52px] rounded-full px-3 text-[13.5px] transition-colors ${pris ? "bg-encre text-fond" : "text-ardoise hover:text-encre"}`}
                style={pris ? undefined : { background: "transparent", boxShadow: "inset 0 0 0 1px var(--k-bord-doux)" }}>{mot}</button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[14px] text-ardoise">
          De <input type="time" value={h.debut} onChange={(e) => setH({ ...h, debut: e.target.value })} onBlur={() => garder({})} className={champHeure} aria-label="Début" />
          à <input type="time" value={h.fin} onChange={(e) => setH({ ...h, fin: e.target.value })} onBlur={() => garder({})} className={champHeure} aria-label="Fin" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={essai} disabled={envoi} className="inline-flex h-10 items-center rounded-full bg-menthe px-5 text-[14px] text-sur-menthe disabled:opacity-60">
          {envoi ? "Envoi…" : "M'envoyer la notification maintenant"}
        </button>
        {data?.portables === 0 && <span className="text-[13px] text-ardoise">Aucun portable relié : ouvre Klocka depuis l'écran d'accueil du téléphone et accepte les notifications.</span>}
      </div>
    </div>
  );
  if (nu) return contenu;
  return (
    <Groupe titre="Enregistrer les appels qu'on reçoit"
      note="Pendant ces heures, une notification reste sur ton portable. Quelqu'un t'appelle : tu décroches en haut-parleur, tu demandes son accord, tu touches la notification. Le micro de ton ordinateur enregistre aussitôt (Klocka doit y être ouverte). « Terminer », et la suite arrive sur l'ordinateur.">
      {contenu}
    </Groupe>
  );
}
