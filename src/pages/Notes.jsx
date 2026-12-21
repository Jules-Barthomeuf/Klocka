import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, PanelRight, Plus, Trash2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { toast } from "@/components/ui/avis";
import { Recherche } from "@/components/mandataire/elements";
import { NOTE_A_COTE, usePanneauEpingle } from "@/components/dashboard/CadreEpingle";
import EditeurNote from "@/components/notes/EditeurNote";

// Notes (21 déc. 2026, Jules : « une page note entière ; on peut cliquer sur Notes et ça ouvre une page avec notes
// libres » ; puis, le soir : « juste à gauche la barre, et à droite juste le champ avec mes notes, et je peux en rajouter,
// tout simplement »). Ni titre, ni carte, ni boutons au-dessus du champ : ce qui agit sur une note est sur sa ligne. La Note
// de la colonne de l'assistant est l'une d'elles. « Voir celles de l'équipe » (qui gère les accès) : en lecture.

const CLE = ["notes"];
const recentes = (a, b) => String(b.maj_le || "").localeCompare(String(a.maj_le || ""));
const lignes = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
const nomDe = (n) => n.titre?.trim() || lignes(n.texte)[0] || "Sans titre";
const sansAccent = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
function quand(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const jour = (x) => x.toLocaleDateString("fr-FR");
  if (jour(d) === jour(new Date())) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}

export default function Notes() {
  const qc = useQueryClient();
  const naviguer = useNavigate();
  const [, epingler] = usePanneauEpingle();
  const [recherche, setRecherche] = useState("");
  const [tous, setTous] = useState(false);
  const [lue, setLue] = useState(null);
  // La note ouverte : `cle` ne bouge pas quand une note neuve reçoit son numéro, la frappe continue sans saut.
  const [ouverte, setOuverte] = useState(null);
  const [auDoigt, setAuDoigt] = useState(false); // au téléphone, la note par-dessus la liste
  const { data, isLoading, error } = useQuery({ queryKey: CLE, queryFn: () => base44.request("GET", "/api/notes"), refetchOnWindowFocus: true });
  const equipe = useQuery({ queryKey: ["brouillon-tous"], queryFn: () => base44.request("GET", "/api/fiche-dossier/brouillon/tous"), enabled: tous && !!data?.voir_tous, refetchInterval: tous ? 30_000 : false });

  const neuve = () => { setTous(false); setRecherche(""); setOuverte({ cle: `neuve-${Date.now()}`, id: null }); setAuDoigt(true); };
  // À l'arrivée : la dernière note écrite, sinon une page blanche.
  useEffect(() => {
    if (!data || ouverte) return;
    const n = data.notes[0];
    setOuverte(n ? { cle: n.id, id: n.id } : { cle: "neuve", id: null });
  }, [data, ouverte]);

  const poser = useCallback((f) => qc.setQueryData(CLE, (d) => (d ? { ...d, notes: f(d.notes).sort(recentes) } : d)), [qc]);
  const cleOuverte = ouverte?.cle;
  const enregistree = useCallback(async (r) => {
    // Une relecture partie avant l'enregistrement ramènerait l'ancien texte.
    await qc.cancelQueries({ queryKey: CLE });
    poser((l) => [{ id: r.id, titre: r.titre, texte: r.texte, maj_le: r.maj_le }, ...l.filter((n) => n.id !== r.id)]);
    setOuverte((o) => (o && o.cle === cleOuverte && !o.id ? { ...o, id: r.id } : o));
    qc.invalidateQueries({ queryKey: ["brouillon"] });
  }, [qc, poser, cleOuverte]);

  // Les notes supprimées : l'éditeur qui se ferme ne doit pas les réécrire.
  const [supprimees] = useState(() => new Set());
  const supprimer = async (id) => {
    const courante = ouverte?.id === id;
    supprimees.add(id);
    try {
      await base44.request("DELETE", `/api/notes/${id}`);
      await qc.cancelQueries({ queryKey: CLE });
      poser((l) => l.filter((n) => n.id !== id));
      if (courante) { setAuDoigt(false); setOuverte(null); }
      qc.invalidateQueries({ queryKey: ["brouillon"] });
      toast.success("Note supprimée", { action: { mot: "Annuler", faire: async () => {
        try {
          const n = await base44.request("POST", `/api/notes/${id}/remettre`);
          supprimees.delete(id);
          poser((l) => [n, ...l.filter((x) => x.id !== id)]);
          setOuverte({ cle: id, id });
          qc.invalidateQueries({ queryKey: ["brouillon"] });
        } catch (e) { toast.error(e?.message || "La note n'est pas revenue."); }
      } } });
    } catch (e) {
      supprimees.delete(id);
      toast.error(e?.message || "La note n'a pas été supprimée.");
    }
  };
  const mettreACote = (id) => {
    try { localStorage.setItem(NOTE_A_COTE, id); } catch { /* la première note, alors */ }
    epingler("brouillon");
    naviguer(createPageUrl("Dashboard"));
  };

  const source = tous ? equipe.data?.notes : data?.notes;
  const visibles = useMemo(() => {
    const q = sansAccent(recherche.trim());
    return (source || []).filter((n) => !q || sansAccent(`${n.titre} ${n.texte} ${tous ? n.nom : ""}`).includes(q));
  }, [source, recherche, tous]);
  const noteOuverte = ouverte?.id ? (data?.notes || []).find((n) => n.id === ouverte.id) : null;
  const noteLue = tous ? visibles.find((n) => n.id === lue) || visibles[0] : null;
  const choisie = tous ? noteLue?.id : ouverte?.id;
  const chargeListe = tous ? equipe.isLoading : isLoading;

  const ouvrir = (n) => { if (tous) setLue(n.id); else if (ouverte?.id !== n.id) setOuverte({ cle: n.id, id: n.id }); setAuDoigt(true); };
  const ACTION = "grid h-7 w-7 flex-none place-items-center rounded-full text-brume transition-colors hover:text-encre";

  return (
    <div className="flex h-[100dvh] text-encre max-md:h-[calc(100dvh-56px)]">
      {/* La barre : ajouter, puis ses notes. */}
      <aside aria-label="La liste des notes" className={`flex w-full flex-none flex-col px-3 pb-4 pt-6 md:w-[250px] md:border-r md:border-trait ${auDoigt ? "max-md:hidden" : ""}`}>
        <button type="button" onClick={neuve} className="mb-2 flex h-11 w-full flex-none items-center gap-2.5 rounded-[12px] px-3 text-left text-[15px] text-encre transition-colors hover:bg-relief" style={{ background: "transparent" }}><Plus className="h-4 w-4" strokeWidth={1.8} />Nouvelle note</button>
        {((source || []).length > 10 || recherche) && <Recherche value={recherche} onChange={setRecherche} placeholder="Rechercher" className="mb-2 w-full flex-none" />}
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
          {chargeListe ? <p className="m-0 px-3 py-2 text-[13.5px] text-ardoise">Les notes arrivent…</p>
            : (tous ? equipe.error : error) && !source ? <p className="m-0 px-3 py-2 text-[13.5px] text-alerte">Les notes ne se chargent pas. Recharge la page.</p>
            : !visibles.length && (recherche.trim() || tous) ? <p className="m-0 px-3 py-2 text-[13.5px] text-brume">{recherche.trim() ? "Aucune note ne contient ces mots." : "Personne n'a encore écrit de note."}</p>
            : (
              <ul className="m-0 list-none space-y-0.5 p-0">
                {visibles.map((n) => (
                  <li key={n.id} className={`group/note relative flex items-center rounded-[12px] transition-colors ${choisie === n.id ? "bg-ctl" : "hover:bg-relief"}`}>
                    <button type="button" aria-current={choisie === n.id ? "true" : undefined} onClick={() => ouvrir(n)} className="min-w-0 flex-1 px-3 py-2.5 text-left" style={{ background: "transparent" }}>
                      <span className="block truncate text-[15px] text-encre">{nomDe(n)}</span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-brume">{[tous ? n.nom : null, quand(n.maj_le)].filter(Boolean).join(" · ")}</span>
                    </button>
                    {!tous && (
                      <span className="flex flex-none pr-1.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/note:opacity-100 max-md:opacity-100">
                        <button type="button" onClick={() => mettreACote(n.id)} aria-label="Garder à côté de l'assistant" title="Garder à côté de l'assistant" className={`${ACTION} max-md:hidden`} style={{ background: "transparent" }}><PanelRight className="h-3.5 w-3.5" strokeWidth={1.8} /></button>
                        <button type="button" onClick={() => supprimer(n.id)} aria-label={`Supprimer ${nomDe(n)}`} title="Supprimer" className={ACTION} style={{ background: "transparent" }}><Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} /></button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
        </div>
        {data?.voir_tous && <button type="button" onClick={() => { setTous((v) => !v); setLue(null); }} className="mt-2 flex-none px-3 text-left text-[13px] text-brume hover:text-encre md:mb-8" style={{ background: "transparent" }}>{tous ? "Revenir à mes notes" : "Voir celles de l'équipe"}</button>}
      </aside>
      {/* Le champ, sur le fond de la page. */}
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col px-5 pt-8 md:pl-12 md:pr-[90px] ${auDoigt ? "" : "max-md:hidden"}`}>
        <button type="button" onClick={() => setAuDoigt(false)} className="mb-3 inline-flex h-9 flex-none items-center gap-1.5 self-start text-[14px] text-ardoise md:hidden" style={{ background: "transparent" }}><ArrowLeft className="h-4 w-4" />Mes notes</button>
        {tous ? (noteLue && (
          <section aria-label="La note, en lecture" className="min-h-0 w-full max-w-[820px] flex-1 overflow-y-auto pb-8">
            <p className="m-0 text-[13px] text-brume">{noteLue.nom} · {quand(noteLue.maj_le)}</p>
            {noteLue.titre?.trim() && <h2 className="m-0 mt-3 font-titre text-[24px] font-normal text-encre">{noteLue.titre}</h2>}
            <p className="m-0 mt-3 whitespace-pre-wrap break-words text-[16px] leading-[1.65] text-encre">{noteLue.texte}</p>
          </section>
        )) : ouverte && <EditeurNote key={ouverte.cle} note={noteOuverte} onEnregistree={enregistree} supprimees={supprimees} />}
      </div>
    </div>
  );
}
