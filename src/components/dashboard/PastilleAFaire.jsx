import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus } from "lucide-react";
import Calendrier from "@/components/ui/calendrier";
import TexteEnPlace from "@/components/ui/texte-en-place";
import { CadreEpingle } from "@/components/dashboard/CadreEpingle";
import { toast } from "@/components/ui/avis";
import { base44 } from "@/api/base44Client";
import { allerA } from "@/lib/aller";
import { ICONE_ACTION } from "@/components/fiche-dossier/ActionApercu";
import { useNavigate } from "react-router-dom";
import { ouvrirCompteRendu } from "@/lib/compte-rendu-transfert";
import RelancesDuJour, { useMesRelances } from "@/components/dashboard/RelancesDuJour";

// « À faire », en haut à droite de l'accueil (20 nov. 2026, Jules). Depuis le 28 nov. 2026, un panneau épinglé à droite
// du chat (voir CadreEpingle.jsx), au dessin de la capture de Jules (cases carrées, parties, la date à droite), avec
// « N tâches faites aujourd'hui » en bas. Un clic sur une action l'envoie au chat, qui rouvre sa
// conversation et pose l'action à droite ; le tic la ferme et l'écrit, datée, sur ses fiches.

const useMesActions = () => useQuery({ queryKey: ["fiche-dossier-mes-actions"], queryFn: () => base44.request("GET", "/api/fiche-dossier/mes-actions"), staleTime: 20_000, refetchInterval: 120_000, retry: false });

const isoJour = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const majuscule = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
/** La date à droite (capture de Jules du 28 nov.) : Aujourd'hui, Demain, « Ven. » dans la semaine, « Lun. 7 » plus loin. */
function quand(iso) {
  if (!iso) return "";
  const auj = isoJour();
  if (iso === auj) return "Aujourd'hui";
  if (iso === isoJour(new Date(Date.now() + 864e5))) return "Demain";
  const d = new Date(`${iso}T12:00:00`);
  const ecart = Math.round((d - new Date(`${auj}T12:00:00`)) / 864e5);
  const jourSem = majuscule(d.toLocaleDateString("fr-FR", { weekday: "short" }));
  if (ecart < 0) return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return ecart < 7 ? jourSem : `${jourSem} ${d.getDate()}`;
}

const demain = () => isoJour(new Date(Date.now() + 864e5));

/**
 * Le jour d'un rappel, qui se change d'un clic (3 déc. 2026, Jules : « pouvoir changer manuellement les rappels / et en
 * rajouter manuellement ») : le calendrier du mois (components/ui/calendrier.jsx) dans un petit menu, au dessin de la date
 * des actions du mode appel, avec Aujourd'hui, Demain et Sans date au-dessus.
 */
function ChoixJour({ valeur, onChoisir, label, className, children }) {
  const [place, setPlace] = useState(null);
  useEffect(() => {
    if (!place) return undefined;
    const echap = (e) => { if (e.key === "Escape") setPlace(null); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [place]);
  const LARGEUR = 324, HAUTEUR = 410;
  const ouvrir = (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    setPlace({ left: Math.max(8, Math.min(r.right - LARGEUR, window.innerWidth - LARGEUR - 8)), top: r.bottom + HAUTEUR > window.innerHeight ? Math.max(8, r.top - HAUTEUR) : r.bottom + 6 });
  };
  const choisir = (d) => { setPlace(null); if (d !== (valeur || null)) onChoisir(d); };
  return (
    <>
      <button type="button" onClick={ouvrir} aria-haspopup="dialog" aria-expanded={!!place} title="Changer la date" className={className} style={{ background: "transparent" }}>{children}</button>
      {place && createPortal(
        <>
          <div className="fixed inset-0 z-[85]" onClick={() => setPlace(null)} />
          <div role="dialog" aria-label={label} className="fixed z-[90] rounded-[14px] border border-bord-vif bg-surface-pleine p-3 shadow-[0_18px_40px_rgb(0_0_0/0.18)]" style={{ ...place, width: LARGEUR }}>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {[["Aujourd'hui", isoJour()], ["Demain", demain()], ["Sans date", null]].map(([mot, d]) => (
                <button key={mot} type="button" onClick={() => choisir(d)} aria-pressed={(valeur || null) === d}
                  className={`h-8 rounded-full border px-3 text-[13.5px] transition-colors ${(valeur || null) === d ? "border-menthe text-menthe" : "border-trait text-craie hover:text-encre"}`} style={{ background: "transparent" }}>
                  {mot}
                </button>
              ))}
            </div>
            <Calendrier valeur={valeur || ""} onChoisir={choisir} label={label} />
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

/** « Ajouter un rappel », sous les parties de À faire (3 déc. 2026, Jules) : ce qu'il faut faire, le jour (Demain d'office). */
function AjouterRappel({ onAjoute }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const [jour, setJour] = useState(demain);
  const [envoi, setEnvoi] = useState(false);
  const fermer = () => { setOuvert(false); setTexte(""); setJour(demain()); };
  const valider = async () => {
    const t = texte.trim();
    if (!t || envoi) return;
    setEnvoi(true);
    try {
      await base44.request("POST", "/api/fiche-dossier/a-faire", { body: { texte: t, echeance: jour } });
      fermer();
      onAjoute?.();
    } catch (e) {
      toast.error(e?.message || "Le rappel n'a pas été ajouté.");
    } finally {
      setEnvoi(false);
    }
  };
  if (!ouvert) {
    return (
      <button type="button" onClick={() => setOuvert(true)}
        className="flex w-full items-center gap-3 rounded-[16px] px-4 py-2 text-left text-[14px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
        <Plus className="h-4 w-4 flex-none" strokeWidth={1.8} />Ajouter un rappel
      </button>
    );
  }
  return (
    <section className="k-voile-carte rounded-[16px] px-4 pb-3 pt-3">
      <div className="flex items-start gap-3">
        <span aria-hidden className="mt-[3px] h-[17px] w-[17px] flex-none rounded-[5px] border-[1.5px] border-bord-vif" />
        <input autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ce qu'il faut faire" aria-label="Le rappel"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } if (e.key === "Escape") fermer(); }}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 pt-px text-[15px] leading-[1.4] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        <ChoixJour valeur={jour} onChoisir={setJour} label="Le jour du rappel" className="flex-none pt-[2px] text-[13.5px] tabular-nums text-ardoise transition-colors hover:text-encre">
          {jour ? quand(jour) : "Sans date"}
        </ChoixJour>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button type="button" onClick={fermer} className="h-8 rounded-full px-3 text-[13.5px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>Annuler</button>
        <button type="button" onClick={valider} disabled={!texte.trim() || envoi} className="h-8 rounded-full bg-menthe px-3.5 text-[13.5px] text-sur-menthe transition-opacity disabled:opacity-40">Ajouter</button>
      </div>
    </section>
  );
}

/** Le panneau « À faire », épinglé à droite du chat (voir CadreEpingle.jsx). */
export default function ListeAFaire() {
  const { data, refetch } = useMesActions();
  const actions = data?.actions || [];
  const faites = data?.faites || [];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const rafraichirFiches = () => { for (const k of [["fiche-dossier"], ["fiche-dossier-jour"]]) queryClient.invalidateQueries({ queryKey: k }); };
  // Cocher (25 nov. 2026, Jules : « on coche, ça enlève l'action, et ça met dans l'historique relancé le x novembre »).
  // Le 28 nov. au soir (Jules : « dès qu'on clique sur le petit carré, après ça disparaît, avec un trait ») : la case se
  // coche et le texte se barre, puis la ligne s'efface en douceur et la liste se resserre (1,1 s) ; un second clic
  // pendant ce temps la garde. Les faites du jour se revoient (et se rouvrent) depuis le pied du panneau.
  const [partantes, setPartantes] = useState(() => new Set());
  const minuteurs = useRef(new Map());
  useEffect(() => () => { for (const t of minuteurs.current.values()) clearTimeout(t); }, []);
  const cocher = (a) => {
    if (partantes.has(a.id)) {
      clearTimeout(minuteurs.current.get(a.id));
      minuteurs.current.delete(a.id);
      setPartantes((p) => { const n = new Set(p); n.delete(a.id); return n; });
      base44.request("PATCH", `/api/fiche-dossier/actions/${a.id}`, { body: { statut: "ouverte" } }).catch(() => {});
      return;
    }
    setPartantes((p) => new Set(p).add(a.id));
    base44.request("PATCH", `/api/fiche-dossier/actions/${a.id}`, { body: { statut: "faite" } }).catch((e) => toast.error(e?.message || "L'action n'a pas changé."));
    minuteurs.current.set(a.id, setTimeout(() => {
      minuteurs.current.delete(a.id);
      setPartantes((p) => { const n = new Set(p); n.delete(a.id); return n; });
      basculer(a, true, { dejaEcrit: true });
    }, 1100));
  };
  const [voirFaites, setVoirFaites] = useState(false);
  const basculer = async (a, faite, { dejaEcrit = false } = {}) => {
    queryClient.setQueryData(["fiche-dossier-mes-actions"], (d) => {
      if (!d) return d;
      const sans = (l) => (l || []).filter((x) => x.id !== a.id);
      return faite ? { ...d, actions: sans(d.actions), faites: [...sans(d.faites), { ...a, statut: "faite" }] } : { ...d, actions: [...sans(d.actions), { ...a, statut: "ouverte" }], faites: sans(d.faites) };
    });
    if (!dejaEcrit) {
      try {
        await base44.request("PATCH", `/api/fiche-dossier/actions/${a.id}`, { body: { statut: faite ? "faite" : "ouverte" } });
      } catch (e) {
        toast.error(e?.message || "L'action n'a pas changé.");
      }
    }
    refetch();
    rafraichirFiches();
  };
  // Corriger un rappel à la main (3 déc. 2026, Jules) : son texte au crayon, son jour d'un clic sur la date.
  const [edition, setEdition] = useState(null);
  const changer = async (a, patch) => {
    queryClient.setQueryData(["fiche-dossier-mes-actions"], (d) => (d ? { ...d, actions: (d.actions || []).map((x) => (x.id === a.id ? { ...x, ...patch } : x)) } : d));
    try {
      await base44.request("PATCH", `/api/fiche-dossier/actions/${a.id}`, { body: patch });
    } catch (e) {
      toast.error(e?.message || "Le rappel n'a pas changé.");
    }
    refetch();
    rafraichirFiches();
  };
  const reprendre = (a) => {
    if (a.genre === "transfert") { ouvrirCompteRendu(a.cr, navigate, a.conversation_id).then(() => refetch()); return; }
    if (a.genre === "notification") {
      base44.request("POST", `/api/notifications/${encodeURIComponent(a.notification)}/lue`).catch(() => {}).then(() => refetch());
      if (a.lien) { if (/^https?:/.test(a.lien)) allerA(a.lien); else navigate(a.lien); }
      return;
    }
    window.dispatchEvent(new CustomEvent("klocka:reprendre-action", { detail: { action: a } }));
  };

  // Les parties, dans l'ordre du travail : à lire (comptes rendus, notifications), en retard, aujourd'hui, à venir, sans
  // date. Les faites n'y sont plus (28 nov. 2026) : elles se revoient depuis le pied.
  const auj = isoJour();
  const aLire = actions.filter((a) => a.genre === "transfert" || a.genre === "notification");
  const taches = actions.filter((a) => !aLire.includes(a));
  const parties = [
    ["À lire", aLire],
    ["En retard", taches.filter((a) => a.echeance && a.echeance < auj)],
    ["Aujourd'hui", taches.filter((a) => a.echeance === auj)],
    ["À venir", taches.filter((a) => a.echeance && a.echeance > auj)],
    ["Sans date", taches.filter((a) => !a.echeance)],
  ].filter(([, l]) => l.length);
  const n = faites.length;
  // Les relances du jour en tête (1er déc. 2026, Jules : « les relances vont se mettre dans À faire, cinq par jour »).
  const relances = useMesRelances().data;
  const avecRelances = !!relances?.ok && ((relances.lot || []).length > 0 || (relances.questions || []).length > 0);

  return (
    // Plus de « Aucune tâche faite aujourd'hui » (6 déc. 2026, Jules) : le pied n'existe que s'il y a des tâches faites.
    <CadreEpingle titre="À faire"
      pied={n ? (
        <div className="border-t border-trait">
          {/* Les faites du jour, barrées, à revoir ou à rouvrir d'un clic sur leur case. */}
          {voirFaites && n > 0 && (
            <ul className="k-entree m-0 max-h-[40vh] list-none overflow-y-auto px-6 pt-3">
              {faites.map((a) => (
                <li key={a.id} className="flex items-start gap-3 py-[7px]">
                  <button type="button" role="checkbox" aria-checked onClick={() => basculer(a, false)} aria-label={`Rouvrir : ${a.titre}`}
                    className="mt-[3px] grid h-[17px] w-[17px] flex-none place-items-center rounded-[5px] border-[1.5px] border-menthe bg-menthe text-sur-menthe">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </button>
                  <span className="min-w-0 flex-1 break-words pt-px text-[15px] leading-[1.4] text-ardoise line-through decoration-ardoise">{a.titre}</span>
                </li>
              ))}
            </ul>
          )}
          {n ? (
            <button type="button" onClick={() => setVoirFaites((v) => !v)} aria-expanded={voirFaites}
              className="w-full px-6 py-4 text-left text-[13.5px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
              {`${n} tâche${n > 1 ? "s" : ""} faite${n > 1 ? "s" : ""} aujourd'hui`} · {voirFaites ? "Masquer" : "Voir"}
            </button>
          ) : null}
        </div>
      ) : null}>
      {/* Une carte grise arrondie par partie, comme les Fiches (28 nov. 2026, Jules : « dans À faire, une card autour de
          chaque, avec À venir, etc. ») ; « Ajouter un rappel » sous la dernière, même quand la liste est vide (3 déc. 2026). */}
      <div className="flex flex-col gap-3 px-4 pb-4 pt-1">
        {/* « Ajouter un rappel » en haut, sous le titre et au-dessus des Relances (6 déc. 2026, Jules) ; il était sous la dernière partie. */}
        <AjouterRappel onAjoute={() => { refetch(); rafraichirFiches(); }} />
        {!parties.length && !avecRelances ? <p className="m-0 px-2 py-2 text-[14px] leading-[1.5] text-ardoise">Rien à faire : les actions de tes notes viendront ici.</p> : (
        <>
          <RelancesDuJour />
          {parties.map(([titre, liste]) => (
            <section key={titre} className="k-voile-carte rounded-[16px] px-4 pb-2 pt-3">
              <h3 className="m-0 pb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">{titre}</h3>
              <ul className="m-0 list-none p-0">
                {liste.map((a) => {
                  const part = partantes.has(a.id);
                  const fait = a.statut === "faite" || part;
                  const lire = titre === "À lire";
                  const I = ICONE_ACTION[a.genre] || ICONE_ACTION.tache;
                  const date = lire ? "" : quand(a.echeance);
                  const fiches = (a.fiches || []).map((f) => f.nom).filter(Boolean).join(", ");
                  return (
                    <li key={a.id} className={`group/rappel flex items-start gap-3 py-[7px] ${part ? "k-tache-part" : ""}`}>
                      {lire ? <I className="mt-[3px] h-[17px] w-[17px] flex-none text-ardoise" strokeWidth={1.7} /> : (
                        <button type="button" role="checkbox" aria-checked={fait} onClick={() => cocher(a)} aria-label={fait ? `Rouvrir : ${a.titre}` : `Fait : ${a.titre}`}
                          className={`mt-[3px] grid h-[17px] w-[17px] flex-none place-items-center rounded-[5px] border-[1.5px] transition-colors ${fait ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif text-transparent hover:border-menthe"}`} style={fait ? undefined : { background: "transparent" }}>
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </button>
                      )}
                      {edition === a.id ? (
                        <TexteEnPlace autoFocus valeur={a.titre} onEnregistrer={(t) => { if (t) changer(a, { titre: t }); }} onQuitter={() => setEdition(null)}
                          classeCase="flex-1 pt-px" className="text-[15px] leading-[1.4] text-encre max-md:text-[16px]" />
                      ) : (
                        <button type="button" onClick={() => reprendre(a)} title={[a.resume, fiches].filter(Boolean).join(" · ") || undefined}
                          className={`min-w-0 flex-1 break-words pt-px text-left text-[15px] leading-[1.4] ${fait ? "text-ardoise line-through decoration-ardoise" : "text-encre hover:text-menthe"}`} style={{ background: "transparent" }}>
                          {a.titre}
                        </button>
                      )}
                      {/* Le crayon au survol : le texte se corrige sur place (Entrée enregistre, Échap annule), car un clic sur le
                          texte garde son rôle, rouvrir l'action dans le chat (3 déc. 2026). */}
                      {!lire && !fait && edition !== a.id && (
                        <button type="button" onClick={() => setEdition(a.id)} aria-label={`Modifier : ${a.titre}`} title="Modifier le texte"
                          className="mt-[3px] grid h-[18px] w-[18px] flex-none place-items-center text-brume opacity-0 transition-opacity hover:text-encre focus-visible:opacity-100 group-hover/rappel:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
                        </button>
                      )}
                      {/* La date d'une tâche en retard à l'accent, plus en ambre (1er déc. 2026, Jules : « en couleur système ») ;
                          un clic la change (3 déc. 2026), « Dater » au survol d'une tâche sans date. */}
                      {lire ? null : fait ? (date && <span className="flex-none pt-[2px] text-[13.5px] tabular-nums text-ardoise">{date}</span>) : (
                        <ChoixJour valeur={a.echeance || null} onChoisir={(d) => changer(a, { echeance: d })} label={`Le jour de : ${a.titre}`}
                          className={`flex-none pt-[2px] text-[13.5px] tabular-nums transition-colors hover:text-encre ${date ? (a.echeance < auj ? "text-menthe" : "text-ardoise") : "text-brume opacity-0 focus-visible:opacity-100 group-hover/rappel:opacity-100 max-md:opacity-100"}`}>
                          {date || "Dater"}
                        </ChoixJour>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
        )}
      </div>
    </CadreEpingle>
  );
}
