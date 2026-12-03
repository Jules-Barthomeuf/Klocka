import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

// « Se connecter en tant que » (3 déc. 2026, Jules : « je dois pouvoir me connecter sur chaque personne : dans la partie
// mandataire en tant qu'un mandataire, en tant qu'admin pour voir ce que voit Maxime »). Les super admins seuls
// (GET/POST /api/auth/en-tant-que). Le serveur rend une session de fenêtre au nom de la personne ; un nouvel onglet la
// reçoit par le fragment #session= (src/lib/local-sdk) : l'onglet de Jules garde son compte. Aucun usage n'est compté
// au nom de la personne dans cet onglet, et il ne change pas de domaine.

const GROUPES = [["admin", "Équipe Klocka"], ["mandataire", "Mandataires"], ["user", "Clients"]];
const ROLE = { admin: "Équipe", mandataire: "Mandataire", user: "Client" };

const dateCourte = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : null);

/** La fenêtre de choix : une recherche, puis les comptes par groupe, une ligne par personne. */
export function FenetreEnTantQue({ ouvert, onFermer }) {
  const [q, setQ] = useState("");
  const [enCours, setEnCours] = useState(null);
  const { data, isLoading } = useQuery({
    queryKey: ["en-tant-que"],
    queryFn: () => base44.request("GET", "/api/auth/en-tant-que"),
    enabled: ouvert,
    staleTime: 60_000,
  });
  const comptes = useMemo(() => {
    const t = q.trim().toLowerCase();
    const tous = data?.comptes || [];
    return t ? tous.filter((c) => `${c.nom || ""} ${c.email}`.toLowerCase().includes(t)) : tous;
  }, [data, q]);

  const ouvrir = async (c) => {
    // L'onglet s'ouvre dans le clic même : ouvert après la réponse du serveur, le navigateur le bloquerait.
    const onglet = window.open("", "_blank");
    setEnCours(c.email);
    try {
      const r = await base44.request("POST", "/api/auth/en-tant-que", { body: { email: c.email } });
      const adresse = `${window.location.origin}/#session=${r.jeton_session}`;
      if (onglet) { onglet.opener = null; onglet.location.href = adresse; } else window.open(adresse, "_blank", "noopener");
      onFermer();
    } catch (e) {
      onglet?.close();
      toast.error(e?.message || "Connexion impossible");
    } finally {
      setEnCours(null);
    }
  };

  return (
    <Dialog open={ouvert} onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="flex max-h-[min(640px,calc(100dvh-48px))] max-w-[520px] flex-col gap-0 overflow-hidden rounded-[18px] border-trait bg-surface-pleine p-0">
        <div className="px-5 pb-3 pt-5">
          <DialogTitle className="text-[20px] font-normal tracking-[-0.01em] text-encre">Se connecter en tant que</DialogTitle>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">Un nouvel onglet s'ouvre sur son compte ; celui-ci reste le vôtre.</p>
          <label className="mt-4 flex h-10 items-center gap-2 rounded-[10px] border border-trait px-3 focus-within:border-bord-vif">
            <Search className="h-4 w-4 flex-none text-brume" strokeWidth={1.8} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou adresse" aria-label="Chercher une personne"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" style={{ background: "transparent" }} />
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-trait px-2 pb-3">
          {isLoading && <p className="py-8 text-center text-[13.5px] text-brume">Chargement…</p>}
          {!isLoading && !comptes.length && <p className="py-8 text-center text-[13.5px] text-brume">Personne ne correspond à cette recherche.</p>}
          {GROUPES.map(([role, titre]) => {
            const liste = comptes.filter((c) => (GROUPES.some(([r]) => r === c.role) ? c.role : "user") === role);
            if (!liste.length) return null;
            return (
              <section key={role} className="pt-3">
                <p className="m-0 px-3 pb-1 text-[11px] uppercase tracking-[.14em] text-brume">{titre} · {liste.length}</p>
                {liste.map((c) => (
                  <button key={c.email} type="button" onClick={() => ouvrir(c)} disabled={!!enCours}
                    className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left transition-colors hover:bg-relief disabled:opacity-60" style={{ background: "transparent" }}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] text-encre">{c.nom || c.email}</span>
                      <span className="block truncate text-[12.5px] text-ardoise">
                        {[c.nom ? c.email : null, c.role === "admin" && c.aussi_mandataire ? "aussi mandataire" : null, c.derniere_connexion ? `vu le ${dateCourte(c.derniere_connexion)}` : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {enCours === c.email && <Loader2 className="h-4 w-4 flex-none animate-spin text-ardoise" />}
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Le bandeau de l'onglet « en tant que » : qui on regarde, et le retour à son propre compte. */
export function BandeauEnTantQue({ user }) {
  if (!user?.incarne_par) return null;
  const revenir = () => base44.auth.logout(`${window.location.origin}/`);
  return (
    <div role="status" className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-full border border-bord-vif bg-surface-pleine py-1.5 pl-4 pr-1.5 text-[13.5px] text-ardoise shadow-lg max-md:bottom-[calc(env(safe-area-inset-bottom)+5rem)]">
      <span aria-hidden="true" className="h-2 w-2 flex-none rounded-full bg-ambre" />
      <span className="whitespace-nowrap">En tant que <span className="text-encre">{user.full_name || user.email}</span> · {ROLE[user.role] || "Client"}</span>
      <button type="button" onClick={revenir} className="h-8 whitespace-nowrap rounded-full border border-trait px-3 text-[13px] text-encre transition-colors hover:bg-encre/10" style={{ background: "transparent" }}>
        Revenir à mon compte
      </button>
    </div>
  );
}
