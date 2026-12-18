import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Trash2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";

// La fiche d'une transaction (9 déc. 2026, Jules : « on va plus aller dans le CRM, on va tout piloter ici et ce sera
// juste synchronisé dans le CRM »). Chaque champ s'écrit dans Twenty dès qu'on le quitte (ou Entrée) ; le « + » d'une
// colonne l'ouvre vierge, et « Créer la transaction » la crée dans Twenty. Champs écrits : CHAMPS de
// server/suivi-transactions.js, rien d'autre.
//
// 10 déc. 2026 (Jules : « dès que je clique sur une carte, la carte au milieu ; le fond noir à droite, sans halo, ça me
// plaît pas ; et c'est pas rempli alors que c'est marqué dans les cartes ») : une fenêtre au centre, en verre (`k-verre`)
// avec le halo de la couleur choisie en haut, la page floutée derrière. Le verre épaissi le même jour (Jules : « trop
// transparent, on voit le fond derrière ; un peu plus opaque ») : la matière des menus ouverts, `--k-verre-epais`. Le haut reprend la carte (client, dossier), puis
// l'étape en frise (gardée : « ça c'est bien »), puis deux colonnes : la transaction à gauche ; le client, le bien et
// l'agent à droite. Chaque champ prend la première valeur connue : la transaction, sinon la carte, sinon la fiche liée
// (Client, Propriétés, Agent immobilier) ; « À compléter » seulement quand personne ne sait.
//
// Même jour (Jules : « dans la carte, je dois pouvoir tout modifier, le titre et tout ; compléter le CRM, pas besoin, les
// synchronisations se font automatiquement ; l'étape depuis 9 mois, on le voit pas assez ») : le titre (le client) se
// modifie, et chaque ligne du client, du bien et de l'agent s'écrit dans sa fiche du CRM ; le serveur synchronise la
// transaction à l'ouverture (ficheTransaction), plus de bouton ; « depuis » en pastille teintée à côté de l'étape.
// « Suivi par » devient Leader et co-leader, avec la prime de chacun (même jour, Jules).

const ETAPES = [["LOI_EN_COURS", "LOI"], ["OFFRE_ACCEPTEE", "Offre"], ["FINANCEMENT_OK", "Financement"], ["COMPROMIS", "Compromis"], ["FINALISEE", "Acte"]];
const ARRETS = [["AVORTEE", "Avortée"], ["OFFRE_REFUSEE", "Offre refusée"], ["FINANCEMENT_OUT", "Financement refusé"], ["PREEMPTION", "Préemption"]];

const nombre = (n) => (n == null || n === 0 || n === "" ? "" : Number(n).toLocaleString("fr-FR"));
const enNombre = (t) => (/^\d+(\.\d+)?$/.test(String(t || "")) ? nombre(t) : t || "");
const joursDepuis = (d) => (d ? Math.max(0, Math.round((Date.now() - new Date(`${d}T12:00:00`).getTime()) / 86400000)) : null);
// Plus de 30 jours dans l'étape : `ambre` ; plus de 60 : `alerte` (les seuils du tableau). La Finalisée n'alerte pas.
const teinteDepuis = (j, finie) => (finie || j == null || j <= 30 ? "bg-encre/[0.08] text-encre" : j > 60 ? "bg-alerte/15 text-alerte" : "bg-ambre/15 text-ambre");
// L'étape et sa durée dans le titre (10 déc. 2026, Jules : « en haut dans le titre : Offre depuis 39 jours »).
const MOT_ETAPE = Object.fromEntries([...ETAPES, ...ARRETS]);
const dureeLongue = (j) => (j === 0 ? "aujourd'hui" : j === 1 ? "1 jour" : j < 60 ? `${j} jours` : `${Math.round(j / 30)} mois`);
const dateLongue = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : null);
const nomsDe = (texte) => String(texte || "").split(/[,;/&]| et /).map((x) => x.trim()).filter(Boolean);
const meme = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const champ = "block w-full min-w-0 rounded-[10px] border border-transparent bg-transparent px-2 py-1 text-[14px] text-encre outline-none transition-colors placeholder:text-brume hover:border-trait focus:border-bord-doux focus:bg-surface max-md:text-[16px]";

/**
 * Un champ qui s'écrit dans Twenty quand on le quitte, s'il a changé. `valeur` : ce que Twenty porte ; `connu` : ce que
 * l'on sait d'ailleurs quand Twenty est vide (la carte, une fiche liée), montré tel quel et écrit à la première retouche.
 */
function Champ({ valeur, connu = "", onValider, placeholder = "À compléter", type = "text", enEuros = false, className = "" }) {
  const base = valeur || connu || "";
  const [texte, setTexte] = useState(base);
  useEffect(() => setTexte(base), [base]);
  return (
    <span className="relative block min-w-0">
      <input value={texte} type={type} placeholder={placeholder} inputMode={enEuros ? "decimal" : undefined}
        onChange={(e) => setTexte(e.target.value)} onBlur={() => { if (String(texte).trim() !== String(base).trim()) onValider(texte); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setTexte(base); e.stopPropagation(); e.currentTarget.blur(); } }}
        className={`${champ} ${enEuros ? "pr-6 tabular-nums" : ""} ${className}`} />
      {enEuros && texte !== "" && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[14px] text-brume">€</span>}
    </span>
  );
}

/** Un choix (statut du client, mandat), écrit dès qu'on le change. */
function Choix({ valeur, options, onValider }) {
  return (
    <select value={valeur || ""} onChange={(e) => onValider(e.target.value)}
      className={`${champ} cursor-pointer appearance-none ${valeur ? "" : "text-brume"}`}>
      <option value="">À compléter</option>
      {options.map(([v, mot]) => <option key={v} value={v}>{mot}</option>)}
    </select>
  );
}

/** Une ligne : libellé à gauche, valeur à droite. En lecture (`children`), rien quand la valeur manque. */
function Ligne({ libelle, children, edite = false }) {
  if (!edite && (children == null || children === "" || children === false)) return null;
  return (
    <div className="grid min-h-[38px] grid-cols-[118px_minmax(0,1fr)] items-center gap-2 border-b border-trait last:border-b-0">
      <span className="text-[13px] text-ardoise">{libelle}</span>
      {edite ? children : <span className="min-w-0 truncate px-2 text-[14px] text-encre">{children}</span>}
    </div>
  );
}

function Partie({ titre, lien, children }) {
  return (
    <section className="mb-5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="m-0 text-[12px] font-normal uppercase tracking-[0.08em] text-brume">{titre}</h3>
        {lien && <Link to={lien} className="inline-flex items-center gap-1 text-[12px] text-brume no-underline hover:text-encre">CRM <ExternalLink className="h-3 w-3" /></Link>}
      </div>
      {children}
    </section>
  );
}

const lienExterne = (url, mot) => url && <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-encre no-underline hover:underline">{mot}<ExternalLink className="h-3 w-3 text-brume" /></a>;
const tel = (t) => t && <a href={`tel:${t.replace(/\s/g, "")}`} className="text-encre no-underline hover:underline">{t}</a>;

/** L'étape en frise, comme sur la carte, chaque point cliquable avec son mot dessous. */
function Frise({ statut, onChoisir }) {
  const rang = ETAPES.findIndex(([k]) => k === statut);
  return (
    <div className="flex items-start">
      {ETAPES.map(([k, mot], i) => (
        <React.Fragment key={k}>
          {i > 0 && <span className={`mt-[11px] h-[2px] flex-1 ${i <= rang ? "bg-menthe" : "bg-encre/[0.10]"}`} />}
          <button type="button" onClick={() => k !== statut && onChoisir(k)} aria-pressed={k === statut} title={`Passer à ${mot}`}
            className="group flex w-16 flex-none flex-col items-center gap-1.5">
            <span className={`mt-[6px] h-3 w-3 rounded-full transition-transform group-hover:scale-125 ${i < rang ? "bg-menthe" : i === rang ? "bg-menthe ring-4 ring-menthe/25" : "bg-encre/[0.14]"}`} />
            <span className={`text-[12.5px] ${i === rang ? "text-encre" : "text-brume group-hover:text-ardoise"}`}>{mot}</span>
          </button>
        </React.Fragment>
      ))}
    </div>
  );
}

// Sécuriser le deal (12 déc. 2026, Jules : les deals meurent après la LOI, vendeur trop lent, pas de financement, offre
// refusée, acheteur qui se retire, travaux de copropriété découverts tard). Ce que Klocka retient (server/suivi-deals.js),
// pas écrit dans Twenty : le financement vérifié, les PV d'AG reçus, les échéances de la LOI ; pour un deal arrêté, sa cause.
const SOURCE_ECHEANCES = { loi: "De la LOI rédigée dans Klocka", estimees: "Estimées : la règle de la LOI (7, 9 et 23 jours) depuis la création", saisies: "Saisies à la main" };
const dateCourte = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");

function Pilules({ valeur, options, onChoisir }) {
  return (
    <div className="flex flex-wrap gap-1.5 px-2 py-1">
      {options.map(([v, mot]) => (
        <button key={String(v)} type="button" onClick={() => v !== valeur && onChoisir(v)} aria-pressed={v === valeur}
          className={`h-8 rounded-full border px-3 text-[13px] transition-colors ${v === valeur ? "border-menthe bg-menthe/15 text-encre" : "border-trait text-ardoise hover:text-encre"}`}>{mot}</button>
      ))}
    </div>
  );
}

function SecuriserDeal({ deal, onDeal }) {
  const e = deal?.echeances;
  const date = (k, libelle) => (
    <Ligne libelle={libelle} edite>
      <Champ valeur={e?.[k] || ""} type="date" placeholder="" onValider={(x) => onDeal({ echeances: { [k]: x } })} />
    </Ligne>
  );
  return (
    <Partie titre="Sécuriser le deal">
      {deal?.alertes?.length > 0 && (
        <ul className="m-0 mb-2 list-none rounded-[14px] bg-relief p-0 px-3 py-2">
          {deal.alertes.map((a) => (
            <li key={a.cle} className="flex items-center gap-2 py-1 text-[13.5px]">
              <span className={`h-1.5 w-1.5 flex-none rounded-full ${a.niveau === "alerte" ? "bg-alerte" : "bg-ambre"}`} />
              <span className={a.niveau === "alerte" ? "text-alerte" : "text-ardoise"}>{a.texte}</span>
            </li>
          ))}
        </ul>
      )}
      <Ligne libelle="Financement" edite>
        <Pilules valeur={deal?.financement === "verifie" ? "verifie" : ""} options={[["verifie", "Vérifié"], ["", "À vérifier"]]} onChoisir={(v) => onDeal({ financement: v })} />
      </Ligne>
      <Ligne libelle="PV d'AG reçus" edite>
        <Pilules valeur={!!deal?.pieces_copro} options={[[true, "Oui, lus"], [false, "Non"]]} onChoisir={(v) => onDeal({ pieces_copro: v })} />
      </Ligne>
      {date("validite", "Réponse vendeur")}
      {date("documents", "Pièces dues le")}
      {date("exclusivite", "Fin d'exclusivité")}
      {e && (
        <p className="m-0 pt-1.5 text-[12px] text-brume">
          {SOURCE_ECHEANCES[e.source]}{e.date_loi && e.source !== "saisies" ? ` (lettre du ${dateCourte(e.date_loi)})` : ""}{e.saisies?.length && e.source !== "saisies" ? ", retouchées à la main" : ""}
        </p>
      )}
    </Partie>
  );
}

function CauseArret({ deal, causes, onDeal }) {
  const [note, setNote] = useState(deal?.cause_note || "");
  useEffect(() => setNote(deal?.cause_note || ""), [deal?.cause_note]);
  return (
    <Partie titre="Pourquoi c'est arrêté">
      <Ligne libelle="Cause" edite>
        <Choix valeur={deal?.cause || ""} options={causes} onValider={(v) => onDeal({ raison_arret: v })} />
      </Ligne>
      <Ligne libelle="En un mot" edite>
        <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Ce qui s'est passé"
          onBlur={() => { if (note.trim() !== (deal?.cause_note || "")) onDeal({ raison_note: note }); }}
          onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }}
          className={champ} />
      </Ligne>
    </Partie>
  );
}

/** Supprimer la transaction (18 déc. 2026, Jules : « pouvoir supprimer les transactions qu'on veut, très facilement ») :
 *  la poubelle, puis « Supprimer ? » Oui / Non ; la ligne part dans la corbeille de Twenty. */
function SupprimerTransaction({ onSupprimer }) {
  const [demande, setDemande] = useState(false);
  const [attente, setAttente] = useState(false);
  const [erreur, setErreur] = useState(null);
  if (!demande) return <button type="button" onClick={() => setDemande(true)} aria-label="Supprimer la transaction" title="Supprimer la transaction" className="grid h-9 w-9 flex-none place-items-center rounded-full bg-encre/[0.06] text-ardoise hover:bg-encre/[0.12] hover:text-alerte"><Trash2 className="h-4 w-4" /></button>;
  return (
    <span className="flex flex-none items-center gap-1.5 text-[13.5px]">
      <span className="text-alerte">{erreur || "Supprimer ?"}</span>
      <button type="button" disabled={attente} onClick={async () => { setAttente(true); setErreur(null); try { await onSupprimer(); } catch (e) { setErreur(e?.message || "Impossible."); setAttente(false); } }}
        className="rounded-full bg-alerte/15 px-3 py-1 text-alerte hover:bg-alerte/25 disabled:opacity-40">{attente ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Oui"}</button>
      <button type="button" onClick={() => { setDemande(false); setErreur(null); }} className="rounded-full px-3 py-1 text-ardoise hover:bg-encre/[0.06] hover:text-encre" style={{ background: "transparent" }}>Non</button>
    </span>
  );
}

export default function FicheTransaction({ carte, statutNeuf = "LOI_EN_COURS", anneeNeuve, annees = [2026, 2027], equipe = [], causes = [], onDeal = null, onEcrire, onCreer, onFermer, onSupprimer = null }) {
  const neuve = !carte;
  const [brouillon, setBrouillon] = useState(() => ({ statut: statutNeuf }));
  const [annee, setAnnee] = useState(anneeNeuve || annees[0]);
  const [etat, setEtat] = useState(null); // { encours } | { ok } | { erreur }

  // Les fiches liées : lues à l'ouverture, relues après chaque écriture.
  const queryClient = useQueryClient();
  const { data: liees, isFetching, refetch } = useQuery({
    queryKey: ["suivi-transaction-fiche", carte?.objet, carte?.id],
    queryFn: () => base44.request("GET", `/api/suivi-transactions/${carte.objet}/${carte.id}`),
    enabled: !neuve, staleTime: 60_000,
  });
  // La transaction vient d'être synchronisée avec ses fiches : le tableau se relit.
  useEffect(() => { if (liees?.synchronise?.length) queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] }); }, [liees, queryClient]);
  const ecrireLiee = async (fiche, id, cle, valeur) => {
    setEtat({ encours: true });
    try {
      await base44.request("PATCH", `/api/suivi-transactions/liee/${fiche}/${id}/${cle}`, { body: { valeur } });
      setEtat({ ok: true }); refetch();
    } catch (e) { setEtat({ erreur: e?.message || "Twenty n'a pas répondu" }); }
  };

  useEffect(() => {
    const f = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", f);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", f); document.body.style.overflow = ""; };
  }, [onFermer]);

  const ecrire = async (valeurs) => {
    if (neuve) { setBrouillon((b) => ({ ...b, ...valeurs })); return; }
    setEtat({ encours: true });
    try { await onEcrire(valeurs); setEtat({ ok: true }); refetch(); } catch (e) { setEtat({ erreur: e?.message || "Twenty n'a pas répondu" }); }
  };
  const ecrireDeal = async (valeurs) => {
    setEtat({ encours: true, klocka: true });
    try { await onDeal(valeurs); setEtat({ ok: true, klocka: true }); } catch (e) { setEtat({ erreur: e?.message || "Pas enregistré" }); }
  };
  const creer = async () => {
    setEtat({ encours: true });
    try { await onCreer(annee, brouillon); } catch (e) { setEtat({ erreur: e?.message || "Twenty n'a pas répondu" }); }
  };

  const c = liees?.client;
  const b = liees?.bien;
  const a = liees?.agent;
  // Ce que Twenty porte (vide pour une neuve : le brouillon), et ce que l'on sait d'ailleurs.
  const v = neuve ? brouillon : {
    name: carte.nom_crm, clients: carte.clients_crm, proprietes: carte.bien || "", agentImmobilier: carte.agent || "", apporteur: carte.apporteur || "",
    prixAffiche: enNombre(carte.prix_affiche), prixNegocie: nombre(carte.prix_negocie), honoraires: nombre(carte.honoraires), retrocession: nombre(carte.retrocession),
    dateLoiAcceptee: carte.date_loi || "", dateCompromis: carte.date_compromis || "", dateActeAuthentique: carte.date_acte || "",
  };
  const connu = neuve ? {} : {
    clients: c?.nom || carte.clients || "",
    proprietes: b?.adresse || "",
    agentImmobilier: a?.nom || "",
    prixAffiche: b?.prix ? nombre(b.prix) : "",
  };
  const ligne = (k, libelle, opts = {}) => (
    <Ligne libelle={libelle} edite>
      <Champ valeur={v[k] || ""} connu={connu[k] || ""} enEuros={opts.euros} type={opts.date ? "date" : "text"} onValider={(x) => ecrire({ [k]: x })} />
    </Ligne>
  );
  // Une ligne d'une fiche liée : modifiable quand la fiche existe au CRM.
  const lie = (fiche, objetLie, cle, libelle, valeur, opts = {}) => objetLie?.id ? (
    <Ligne libelle={libelle} edite>
      {opts.options ? <Choix valeur={valeur} options={opts.options} onValider={(x) => ecrireLiee(fiche, objetLie.id, cle, x)} />
        : <Champ valeur={valeur == null ? "" : String(valeur)} enEuros={opts.euros} onValider={(x) => ecrireLiee(fiche, objetLie.id, cle, x)} />}
    </Ligne>
  ) : null;
  const sansFiche = (mot) => !neuve && liees && <p className="m-0 py-2 text-[12.5px] text-brume">Pas de fiche {mot} au CRM pour cette transaction.</p>;

  const statut = neuve ? brouillon.statut : carte.statut;
  const arretee = ARRETS.some(([k]) => k === statut);
  const suivi = nomsDe(neuve ? brouillon.personne : carte.personne);
  // Leader (le premier nommé) et co-leader (le second) : un clic choisit, un clic sur le choisi le retire. Seul, le leader
  // touche la prime entière (server/suivi-transactions.js, PRIMES).
  const choisirRole = (i, p) => {
    const l = [suivi[0] || "", suivi[1] || ""];
    const deja = l[i] && (meme(l[i], p.valeur) || meme(l[i], p.nom));
    l[i] = deja ? "" : p.valeur;
    if (!deja && l[1 - i] && (meme(l[1 - i], p.valeur) || meme(l[1 - i], p.nom))) l[1 - i] = "";
    ecrire({ personne: l.filter(Boolean).join(", ") });
  };
  const peutCreer = !!String(brouillon.name || brouillon.clients || "").trim();
  const j = !neuve && joursDepuis(carte.depuis);
  const sousTitre = neuve ? null : liees?.dossier?.nom || carte.dossier || v.proprietes || connu.proprietes || carte.nom;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-4 max-md:p-0" role="presentation">
      <div className="absolute inset-0 bg-fond/50 backdrop-blur-[6px]" onClick={onFermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={neuve ? "Nouvelle transaction" : `Transaction ${carte.nom}`}
        style={{ background: "var(--k-verre-epais)" }}
        className="k-verre k-entree relative flex max-h-[88vh] w-full max-w-[940px] flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)] max-md:h-full max-md:max-h-none max-md:rounded-none">
        {/* Le halo de la couleur choisie, en haut de la fenêtre, comme celui de la page. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[300px]"
          style={{ background: "radial-gradient(ellipse 640px 280px at 50% 0%, rgb(var(--k-halo-rgb) / 0.95) 0%, rgb(var(--k-halo-rgb) / 0.45) 45%, rgb(var(--k-halo-rgb) / 0) 100%)" }} />

        <div className="relative flex items-start gap-3 px-8 pb-2 pt-7 max-md:px-5">
          <div className="min-w-0 flex-1">
            {neuve ? (
              <>
                <Champ valeur={brouillon.name || ""} placeholder="Nom (Client - Ville)" onValider={(x) => ecrire({ name: x })} className="-ml-2 text-[28px] leading-tight" />
                <div className="k-seg k-seg--fin mt-2 inline-flex" role="radiogroup" aria-label="Tableau">
                  {annees.map((x) => <button key={x} type="button" role="radio" aria-checked={annee === x} aria-pressed={annee === x} onClick={() => setAnnee(x)}>Transactions {x}</button>)}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <Champ valeur={v.clients || ""} connu={connu.clients || ""} placeholder="Client" onValider={(x) => ecrire({ clients: x })}
                      className="-ml-2 font-[family-name:var(--k-police-titre)] text-[28px] leading-tight" />
                  </span>
                  {j != null && (
                    <span title={`Dans cette étape depuis le ${dateLongue(carte.depuis)}`}
                      className={`inline-flex h-8 flex-none items-center rounded-full px-3.5 text-[14px] tabular-nums ${teinteDepuis(j, statut === "FINALISEE" || arretee)}`}>
                      {MOT_ETAPE[statut] || "Sans étape"} depuis {dureeLongue(j)}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-[15px] text-ardoise">
                  {liees?.dossier?.lien ? <Link to={liees.dossier.lien} className="text-ardoise no-underline hover:text-encre">{sousTitre}</Link> : sousTitre}
                </div>
              </>
            )}
          </div>
          {onSupprimer && carte && <SupprimerTransaction onSupprimer={() => onSupprimer(carte)} />}
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 flex-none place-items-center rounded-full bg-encre/[0.06] text-ardoise hover:bg-encre/[0.12] hover:text-encre"><X className="h-4 w-4" /></button>
        </div>

        <div className="relative min-h-0 flex-1 overflow-y-auto px-8 pb-6 max-md:px-5">
          <div className="mt-4 rounded-[18px] bg-relief px-5 pb-3 pt-3.5">
            <span className="text-[12.5px] text-ardoise">Étape</span>
            <div className={`mt-2 ${arretee ? "opacity-50" : ""}`}><Frise statut={statut} onChoisir={(k) => ecrire({ statut: k })} /></div>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-trait pt-2.5 text-[12.5px]">
              <span className="text-brume">Arrêtée :</span>
              {ARRETS.map(([k, mot]) => (
                <button key={k} type="button" onClick={() => k !== statut && ecrire({ statut: k })} aria-pressed={statut === k}
                  className={statut === k ? "text-alerte" : "text-brume hover:text-encre"}>{mot}</button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-x-10 max-md:grid-cols-1">
            <div>
              {!neuve && onDeal && (arretee
                ? <CauseArret deal={carte.deal} causes={causes} onDeal={ecrireDeal} />
                : statut && statut !== "FINALISEE" && <SecuriserDeal deal={carte.deal} onDeal={ecrireDeal} />)}
              <Partie titre="Transaction" lien={neuve ? null : carte.lien}>
                {ligne("prixAffiche", "Prix affiché", { euros: true })}
                {ligne("prixNegocie", "Prix négocié", { euros: true })}
                {ligne("honoraires", "Honoraires", { euros: true })}
                {ligne("retrocession", "Rétrocession", { euros: true })}
                {ligne("dateLoiAcceptee", "LOI acceptée", { date: true })}
                {ligne("dateCompromis", "Compromis", { date: true })}
                {ligne("dateActeAuthentique", "Acte", { date: true })}
                {ligne("apporteur", "Apporteur")}
                {!neuve && ligne("name", "Nom au CRM")}
              </Partie>
              <Partie titre="Leader et co-leader">
                {[["Leader", 0], ["Co-leader", 1]].map(([mot, i]) => {
                  const prime = !neuve && (carte.primes || []).find((x) => x.nom === suivi[i]);
                  return (
                    <div key={mot} className="grid grid-cols-[118px_minmax(0,1fr)] items-start gap-2 border-b border-trait py-2 last:border-b-0">
                      <span className="pt-1.5 text-[13px] text-ardoise">{mot}{prime ? <span className="block text-[12px] text-brume">{prime.montant} €{prime.rang >= 6 ? " (6e projet et plus)" : ""}</span> : null}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {equipe.map((p) => {
                          const pris = !!suivi[i] && (meme(suivi[i], p.valeur) || meme(suivi[i], p.nom));
                          return (
                            <button key={p.valeur} type="button" onClick={() => choisirRole(i, p)} aria-pressed={pris}
                              className={`h-8 rounded-full border px-3 text-[13px] transition-colors ${pris ? "border-menthe bg-menthe/15 text-encre" : "border-trait text-ardoise hover:text-encre"}`}>{p.nom}</button>
                          );
                        })}
                        {suivi[i] && !equipe.some((p) => meme(suivi[i], p.valeur) || meme(suivi[i], p.nom)) && (
                          <button type="button" onClick={() => choisirRole(i, { valeur: suivi[i], nom: suivi[i] })} aria-pressed
                            className="h-8 rounded-full border border-menthe bg-menthe/15 px-3 text-[13px] text-encre">{suivi[i]}</button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </Partie>
            </div>

            <div>
              <Partie titre="Client" lien={c?.lien}>
                {ligne("clients", "Nom")}
                {lie("client", c, "telephone", "Téléphone", c?.telephone)}
                {lie("client", c, "email", "Mail", c?.email)}
                {lie("client", c, "ville", "Ville", c?.ville)}
                {lie("client", c, "fonction", "Fonction", c?.fonction)}
                {lie("client", c, "budget", "Budget", nombre(c?.budget), { euros: true })}
                {lie("client", c, "fonds_propres", "Fonds propres", nombre(c?.fonds_propres), { euros: true })}
                {lie("client", c, "revenu", "Revenus", nombre(c?.revenu), { euros: true })}
                {lie("client", c, "statut", "Statut", c?.statut, { options: liees?.choix?.statutClient || [] })}
                {lie("client", c, "mandat", "Mandat", c?.mandat, { options: liees?.choix?.mandatSigne || [] })}
                {!c && sansFiche("Client")}
              </Partie>
              <Partie titre="Bien" lien={b?.lien}>
                {ligne("proprietes", "Adresse")}
                {lie("bien", b, "prix", "Prix", nombre(b?.prix), { euros: true })}
                {lie("bien", b, "loyer", "Loyer par an", nombre(b?.loyer), { euros: true })}
                {b?.rendement ? <Ligne libelle="Rendement">{`${String(b.rendement).replace(".", ",")} %`}</Ligne> : null}
                {lie("bien", b, "surface", "Surface (m²)", b?.surface ? String(b.surface).replace(".", ",") : "")}
                {lie("bien", b, "activite", "Locataire", b?.activite)}
                {lie("bien", b, "drive", "Drive", b?.drive)}
                {lie("bien", b, "annonce", "Annonce", b?.annonce)}
                {(b?.drive || b?.annonce) && (
                  <div className="flex gap-4 py-2 pl-[126px] text-[13px]">{lienExterne(b.drive, "Ouvrir le Drive")}{lienExterne(b.annonce, "Voir l'annonce")}</div>
                )}
                {!b && sansFiche("Propriétés")}
              </Partie>
              <Partie titre="Agent immobilier" lien={a?.lien}>
                {ligne("agentImmobilier", "Nom")}
                {lie("agent", a, "agence", "Agence", a?.agence)}
                {lie("agent", a, "ville", "Ville", a?.ville)}
                {lie("agent", a, "telephone", "Téléphone", a?.telephone)}
                {lie("agent", a, "email", "Mail", a?.email)}
                {a?.telephone && <div className="py-2 pl-[126px] text-[13px]">{tel(a.telephone)}</div>}
                {!a?.id && sansFiche("Agent immobilier à ce nom")}
              </Partie>
              {!neuve && !liees && isFetching && (
                <div className="flex items-center gap-2 text-[13px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Lecture des fiches liées…</div>
              )}
            </div>
          </div>
        </div>

        <div className="relative flex min-h-[58px] items-center justify-between gap-3 border-t border-trait px-8 py-3 text-[12.5px] max-md:px-5">
          <span className={etat?.erreur ? "text-alerte" : "text-brume"}>
            {etat?.encours ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />{neuve ? "Création dans le CRM…" : etat.klocka ? "Enregistrement…" : "Enregistrement dans le CRM…"}</span>
              : etat?.erreur ? etat.erreur
              : etat?.ok ? (etat.klocka ? "Enregistré dans Klocka" : "Enregistré dans le CRM")
              : neuve ? "Créée dans le CRM à la validation" : `Transactions ${carte.annee} · chaque champ s'enregistre dans le CRM`}
          </span>
          {neuve ? (
            <button type="button" disabled={!peutCreer || etat?.encours} onClick={creer}
              className="h-9 flex-none rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe disabled:opacity-40">Créer la transaction</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
