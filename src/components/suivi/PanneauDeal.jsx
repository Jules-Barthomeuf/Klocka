import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2, Maximize2, Phone, Plus, Trash2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useFondFiche } from "@/lib/fond-fiche";
import { toast } from "@/components/ui/avis";
import { MOTS, ORDRE, duree, joursDepuis, nomDe, dossierDe, ton } from "@/components/suivi/TableauTransactions";

// La fiche d'un deal, refaite d'une page blanche le 21 déc. 2026 (Jules : « le nom, le deal, la frise, l'offre depuis
// 18 jours, c'est bien ; ensuite la prochaine action, et un peu l'historique des échanges ; le message prêt, j'enlève »).
// Trois choses, dans l'ordre :
//   1. où en est le deal : la frise et depuis quand ;
//   2. la prochaine action : est-ce qu'on attend quelque chose, ou est-ce à nous de faire, et pour quand ;
//   3. l'historique des échanges : ce qu'on a noté, et les appels du client avec leur transcription.
// La prochaine action se range dans les promesses du deal (server/promesses-deals.js : « nous » = à nous de faire,
// « eux » = on attend), la première ouverte étant la prochaine. Plus tard, la fin d'un appel la remplira d'elle-même.
// Rien n'est écrit dans Twenty ; les champs de la transaction restent dans « Tout le détail » (FicheTransaction).

const aujourdhui = () => new Date().toLocaleDateString("fr-CA");
const dateCourte = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(".", "") : "");
const jourDe = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }).replace(".", "") : "");
const prenom = (nom) => String(nom || "").trim().split(/\s+/)[0] || "";
// « jules.b@klocka.immo » → « Jules » ; un nom reste tel quel.
const quiEcrit = (p) => {
  const t = String(p || "").trim();
  if (!t.includes("@")) return prenom(t);
  const m = t.split("@")[0].split(/[._-]/)[0];
  return m ? m[0].toUpperCase() + m.slice(1) : "";
};
const joursEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86_400_000);
const initiales = (t) => String(t || "").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase() || "?";
const TITRE = "m-0 text-[15px] font-normal text-ardoise";
const CHAMP = "min-w-0 rounded-[12px] border border-trait bg-transparent px-3 py-2 text-[14px] text-encre outline-none placeholder:text-brume focus:border-bord-vif max-md:text-[16px]";
const BOUTON_DOUX = "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] text-craie transition-colors hover:bg-encre/[0.08] hover:text-encre";

/** Poser ou changer la prochaine action : à nous de faire ou on attend, quoi, qui, pour quand. */
function FormAction({ depart = null, onEnregistrer, onAnnuler }) {
  const [cote, setCote] = useState(depart?.cote || "nous");
  const [texte, setTexte] = useState(depart?.texte || "");
  const [qui, setQui] = useState(depart?.qui || "");
  const [echeance, setEcheance] = useState(depart?.echeance || "");
  const [attente, setAttente] = useState(false);
  const valider = async () => {
    if (!texte.trim() || attente) return;
    setAttente(true);
    try { await onEnregistrer({ cote, texte, qui, echeance }); }
    catch (e) { toast.error(e?.message || "Pas enregistrée"); setAttente(false); }
  };
  const entree = (e) => { if (e.key === "Enter") valider(); if (e.key === "Escape") { e.stopPropagation(); onAnnuler(); } };
  return (
    <div className="mt-3 flex flex-col gap-2">
      <div role="group" aria-label="Qui doit agir" className="flex gap-1.5">
        {[["nous", "À nous de faire"], ["eux", "On attend"]].map(([v, m]) => (
          <button key={v} type="button" aria-pressed={cote === v} onClick={() => setCote(v)} className="k-pastille-ronde k-pastille-ronde--texte">{m}</button>
        ))}
      </div>
      <input autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} onKeyDown={entree} className={`${CHAMP} w-full`}
        placeholder={cote === "nous" ? "Quoi (envoyer le projet de compromis…)" : "Quoi (les PV d'AG, la réponse à l'offre…)"} />
      <div className="flex items-center gap-2">
        <input value={qui} onChange={(e) => setQui(e.target.value)} onKeyDown={entree} className={`${CHAMP} flex-1`}
          placeholder={cote === "nous" ? "Qui chez nous" : "De qui (le vendeur, l'agent, le notaire…)"} />
        <input type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} onKeyDown={entree} aria-label="Pour quand" className={`${CHAMP} w-[150px] flex-none`} />
      </div>
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={onAnnuler} className={BOUTON_DOUX} style={{ background: "transparent" }}>Annuler</button>
        <button type="button" onClick={valider} disabled={!texte.trim() || attente} className="k-btn k-btn--principal !h-9 !px-4 !text-[13.5px] disabled:opacity-40">
          {attente && <Loader2 className="h-4 w-4 animate-spin" />}Enregistrer
        </button>
      </div>
    </div>
  );
}

/** La prochaine action, en grand : qui doit agir, quoi, pour quand (rouge passée). */
function ProchaineAction({ ouvertes, chargement, onPoser, onChanger, onFaite }) {
  const [edition, setEdition] = useState(null); // null, "neuve" ou l'action changée
  const p = ouvertes[0] || null;
  const ensuite = ouvertes.slice(1);
  const jour = aujourdhui();
  const retard = p?.echeance && p.echeance < jour ? joursEntre(p.echeance, jour) : 0;
  const fermer = () => setEdition(null);
  return (
    <section className="mt-6 border-t border-trait pt-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className={TITRE}>Prochaine action</h3>
        {p && !edition && (
          <button type="button" onClick={() => setEdition("neuve")} className="inline-flex items-center gap-1 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
            <Plus className="h-3.5 w-3.5" />Une autre
          </button>
        )}
      </div>
      {chargement && !p ? <p className="m-0 mt-3 text-[14px] text-brume">Lecture…</p>
        : edition ? <FormAction key={edition === "neuve" ? "neuve" : edition.id} depart={edition === "neuve" ? null : edition}
            onAnnuler={fermer} onEnregistrer={async (v) => { await (edition === "neuve" ? onPoser(v) : onChanger(edition, v)); fermer(); }} />
        : !p ? (
          <div className="mt-3 flex flex-col items-start gap-3">
            <p className="m-0 text-[15px] text-ardoise">Rien de prévu : on n'attend rien, et rien n'est à faire.</p>
            <button type="button" onClick={() => setEdition("neuve")} className="k-btn k-btn--principal !h-9 !px-4 !text-[13.5px]"><Plus className="h-4 w-4" />Poser la prochaine action</button>
          </div>
        ) : (
          <div className="mt-3">
            <span className={`inline-flex rounded-full px-3 py-1 text-[13px] ${retard ? "bg-alerte/15 text-alerte" : p.cote === "nous" ? "bg-menthe/15 text-encre" : "bg-encre/[0.08] text-craie"}`}>
              {p.cote === "nous" ? "À nous de faire" : "On attend"}{p.qui ? ` · ${p.qui}` : ""}
            </span>
            <p className="m-0 mt-2.5 text-[22px] leading-[1.3] text-encre">{p.texte}</p>
            <p className={`m-0 mt-1 text-[14px] ${retard ? "text-alerte" : "text-ardoise"}`}>
              {p.echeance ? <>Pour le {dateCourte(p.echeance)}{retard ? ` · ${retard} jour${retard > 1 ? "s" : ""} de retard` : p.echeance === jour ? " · aujourd'hui" : ""}</> : "Sans date"}
            </p>
            <div className="mt-3 flex gap-1.5">
              <button type="button" onClick={() => onFaite(p)} className="k-btn k-btn--principal !h-9 !px-4 !text-[13.5px]">{p.cote === "nous" ? "C'est fait" : "C'est arrivé"}</button>
              <button type="button" onClick={() => setEdition(p)} className={BOUTON_DOUX} style={{ background: "transparent" }}>Changer</button>
            </div>
            {ensuite.length > 0 && (
              <div className="mt-5">
                <span className="text-[12.5px] text-brume">Ensuite</span>
                <ul className="m-0 mt-1 list-none p-0">
                  {ensuite.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => setEdition(x)} title="Changer"
                        className="flex w-full items-baseline gap-2 rounded-[10px] py-1.5 text-left text-[14px] hover:text-encre" style={{ background: "transparent" }}>
                        <span className="flex-none text-brume">{x.cote === "nous" ? "À faire" : "Attendu"}</span>
                        <span className="min-w-0 flex-1 truncate text-craie">{x.texte}</span>
                        {x.echeance && <span className={`flex-none tabular-nums ${x.echeance < jour ? "text-alerte" : "text-brume"}`}>{dateCourte(x.echeance)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
    </section>
  );
}

/** Un appel du client : le jour, qui, le résumé, la transcription au clic. */
function Appel({ a }) {
  const [ouvert, setOuvert] = useState(false);
  const minutes = a.duree_s ? Math.max(1, Math.round(a.duree_s / 60)) : null;
  return (
    <li className="border-t border-trait py-3.5 first:border-t-0">
      <span className="flex items-center gap-1.5 text-[12.5px] text-brume">
        <Phone className="h-3.5 w-3.5" />{["Appel", jourDe(a.le), quiEcrit(a.par), minutes && `${minutes} min`].filter(Boolean).join(" · ")}
      </span>
      {a.resume ? <p className="m-0 mt-1 whitespace-pre-line text-[14px] leading-[1.55] text-encre">{a.resume}</p> : <p className="m-0 mt-1 text-[13.5px] text-brume">Pas de résumé.</p>}
      {a.transcription && (
        <>
          <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert}
            className="mt-1.5 inline-flex items-center gap-1 text-[13px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
            {ouvert ? "Masquer la transcription" : "Lire la transcription"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${ouvert ? "rotate-180" : ""}`} />
          </button>
          {ouvert && <p className="m-0 mt-2 max-h-[360px] overflow-y-auto whitespace-pre-line rounded-[12px] bg-encre/[0.04] p-3 text-[13px] leading-[1.6] text-craie">{a.transcription}</p>}
        </>
      )}
    </li>
  );
}

/** L'historique des échanges : noter un échange, puis les notes et les appels du client mêlés, le plus récent d'abord. */
function Historique({ echanges, appels, chargement, onNoter }) {
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const noter = async () => {
    if (!texte.trim() || envoi) return;
    setEnvoi(true);
    try { await onNoter(texte); setTexte(""); }
    catch (e) { toast.error(e?.message || "Pas enregistré"); }
    finally { setEnvoi(false); }
  };
  const fil = [
    ...echanges.map((e) => ({ type: "note", le: e.le || e.created_date, x: e })),
    ...appels.map((a) => ({ type: "appel", le: a.le, x: a })),
  ].sort((a, b) => String(b.le).localeCompare(String(a.le)));
  return (
    <section className="mt-6 border-t border-trait pt-6">
      <h3 className={TITRE}>Historique des échanges</h3>
      <div className="mt-3 flex items-center gap-2">
        <input value={texte} onChange={(e) => setTexte(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") noter(); }}
          placeholder="Noter un échange (appel, mail, visite…)" className={`${CHAMP} flex-1`} />
        <button type="button" onClick={noter} disabled={!texte.trim() || envoi} aria-label="Noter l'échange"
          className="grid h-9 w-9 flex-none place-items-center rounded-full bg-encre/[0.08] text-encre transition-opacity disabled:opacity-40">
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        </button>
      </div>
      {chargement && !fil.length ? <p className="m-0 mt-3 text-[14px] text-brume">Lecture…</p>
        : !fil.length ? <p className="m-0 mt-3 text-[14px] text-brume">Aucun échange pour l'instant.</p>
        : (
          <ul className="m-0 mt-2 list-none p-0">
            {fil.map((f) => f.type === "appel" ? <Appel key={`a-${f.x.id}`} a={f.x} /> : (
              <li key={`n-${f.x.id}`} className="border-t border-trait py-3.5 first:border-t-0">
                <span className="text-[12.5px] text-brume">{[jourDe(f.le), quiEcrit(f.x.par)].filter(Boolean).join(" · ")}</span>
                <p className="m-0 mt-1 whitespace-pre-line text-[14px] leading-[1.55] text-encre">{f.x.texte}</p>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

/**
 * La fiche d'un deal, sur toute la hauteur à droite de la page, au fond des fiches (useFondFiche, src/lib/fond-fiche.js).
 */
export default function PanneauDeal({ carte, onFermer, onDetail, onSupprimer = null }) {
  // Supprimer la transaction (21 déc. 2026, Jules) : « Supprimer ? » Oui / Non dans la tête ; elle part dans la corbeille de Twenty.
  const [aSupprimer, setASupprimer] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const supprimer = async () => {
    setSuppression(true);
    try { await onSupprimer(carte); } catch { setSuppression(false); setASupprimer(false); }
  };
  const fond = useFondFiche();
  const queryClient = useQueryClient();
  const cle = `${carte.objet}:${carte.id}`;
  const { data: suite, isLoading } = useQuery({
    queryKey: ["deal-suite", cle, carte.clients || ""],
    queryFn: () => base44.request("GET", `/api/suivi-transactions/deal/${carte.objet}/${carte.id}/suite${carte.clients ? `?client=${encodeURIComponent(carte.clients)}` : ""}`),
    staleTime: 30_000,
  });
  const relire = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["deal-suite", cle] }),
    queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] }),
  ]);
  const ecrire = async (methode, chemin, body) => { await base44.request(methode, chemin, body ? { body } : undefined); await relire(); };
  const poser = (valeurs) => ecrire("POST", `/api/suivi-transactions/deal/${carte.objet}/${carte.id}/promesses`, { valeurs });
  const changer = (p, valeurs) => ecrire("PATCH", `/api/suivi-transactions/promesses/${p.id}`, { valeurs });
  const faite = (p) => changer(p, { faite: true }).then(() => toast(p.cote === "nous" ? "Fait" : "Arrivé")).catch((e) => toast.error(e?.message || "Pas enregistré"));
  const noter = (texte) => ecrire("POST", `/api/suivi-transactions/deal/${carte.objet}/${carte.id}/echanges`, { texte });

  useEffect(() => {
    // Échap ferme la fiche, sauf quand « Tout le détail » est ouvert par-dessus : il se ferme d'abord.
    const f = (e) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[role="dialog"][aria-modal="true"]')) onFermer(); };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onFermer]);

  const leader = (carte.suivi_par || [])[0] || "";
  const j = joursDepuis(carte.depuis);
  const rang = ORDRE.indexOf(carte.statut);
  // Sur toute la hauteur, collée au bord droit : le fond et le halo des fiches, sans arrondi ni cadre, un filet à gauche.
  const style = { ...fond.panneau, borderRadius: 0, border: "none", borderLeft: fond.panneau.border, boxShadow: "-24px 0 60px rgb(0 0 0 / 0.22)" };
  return (
    <aside aria-label={`Deal ${nomDe(carte)}`} style={style} className="k-entree relative flex h-full w-full flex-col overflow-hidden">
      {fond.halo && <div aria-hidden className="pointer-events-none absolute" style={fond.halo} />}
      <header className="relative flex items-center gap-3 px-6 pb-2 pt-6">
        <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-encre/[0.08] text-[14px] text-encre">{initiales(nomDe(carte))}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[22px] leading-tight text-encre">{nomDe(carte)}</div>
          <div className="truncate text-[13.5px] text-ardoise">{dossierDe(carte)}</div>
        </div>
        {aSupprimer ? (
          <span className="flex flex-none items-center gap-1.5 text-[13px]">
            <span className="text-alerte">Supprimer ?</span>
            <button type="button" onClick={supprimer} disabled={suppression} className="rounded-full bg-alerte/15 px-3 py-1 text-alerte hover:bg-alerte/25 disabled:opacity-40">{suppression ? "…" : "Oui"}</button>
            <button type="button" onClick={() => setASupprimer(false)} className="rounded-full px-3 py-1 text-ardoise hover:text-encre" style={{ background: "transparent" }}>Non</button>
          </span>
        ) : onSupprimer && (
          <button type="button" onClick={() => setASupprimer(true)} title="Supprimer la transaction" aria-label="Supprimer la transaction"
            className="grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise hover:bg-encre/[0.06] hover:text-alerte" style={{ background: "transparent" }}><Trash2 className="h-4 w-4" /></button>
        )}
        <button type="button" onClick={onDetail} title="Tout le détail : champs du CRM, client, bien, agent" aria-label="Tout le détail"
          className="grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise hover:bg-encre/[0.06] hover:text-encre" style={{ background: "transparent" }}><Maximize2 className="h-4 w-4" /></button>
        <button type="button" onClick={onFermer} aria-label="Fermer"
          className="grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise hover:bg-encre/[0.06] hover:text-encre" style={{ background: "transparent" }}><X className="h-[18px] w-[18px]" /></button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto px-6 pb-8">
        {/* Où en est le deal : la frise, chaque étape nommée, et depuis quand. */}
        <section className="pt-4">
          <div className="flex items-start">
            {ORDRE.map((e, k) => (
              <React.Fragment key={e}>
                {k > 0 && <span className={`mt-[5px] h-[2px] flex-1 ${k <= rang ? "bg-menthe" : "bg-encre/[0.10]"}`} />}
                <span className="flex w-[72px] flex-none flex-col items-center gap-1.5">
                  <span className={`h-3 w-3 rounded-full ${k < rang ? "bg-menthe" : k === rang ? "bg-menthe ring-4 ring-menthe/25" : "bg-encre/[0.14]"}`} />
                  <span className={`text-[12.5px] ${k === rang ? "text-encre" : "text-brume"}`}>{MOTS[e]}</span>
                </span>
              </React.Fragment>
            ))}
          </div>
          <p className="m-0 mt-3 text-center text-[13.5px] text-ardoise">
            {MOTS[carte.statut] || "Sans statut"}{j != null && <span className={ton(j, false)}> depuis {duree(j)}</span>}{leader && <> · suivi par {prenom(leader)}</>}
          </p>
        </section>

        <ProchaineAction ouvertes={suite?.ouvertes || []} chargement={isLoading} onPoser={poser} onChanger={changer} onFaite={faite} />
        <Historique echanges={suite?.echanges || []} appels={suite?.appels || []} chargement={isLoading} onNoter={noter} />
      </div>
    </aside>
  );
}
