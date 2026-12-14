import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlarmClock, Bell, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { useCompteHaka, usePropositions } from "@/components/haka/useFileHaka";
import { ilYa } from "@/components/dashboard/ChatDashboard";
import NotificationsVolet from "@/components/haka/NotificationsVolet";
import ApercuFicheRecue from "@/components/haka/ApercuFicheRecue";

// La cloche, dans la barre du haut (17 oct. 2026, Jules, variante B : « l'accueil reste celui de Max, ce qui
// attend passe par une cloche »). Entre les boîtes connectées et le mode appel, sur toutes les pages de
// l'équipe. Le compteur ne compte que ce qui attend une action de la personne connectée : ses dossiers et
// les relances de ses agents. Un clic ouvre le volet « Ce qui t'attend », le reste de la page s'assombrit.
// On ne valide rien dans le volet : il sert à savoir et à aller au bon endroit, où l'objet vit avec son contexte.

const orange = "bg-ambre";
const vert = "bg-menthe";

/** Pure : les lignes du volet, depuis mes propositions et les lignes dues de « Ce qui vous attend ». */
export function lignesDeLaCloche({ propositions = [], dues = [], alertes = [] } = {}) {
  // Les alertes des automatismes (Jules seul) : en erreur, plafond atteint, planifié qui n'a pas tourné.
  const lignes = alertes.map((a) => ({ cle: `alerte:${a.cle}`, teinte: orange, phrase: a.phrase, lieu: a.lieu, quand: a.le ? ilYa(a.le) : "aujourd'hui", lien: a.lien, action: true, le: a.le }));
  const relances = propositions.filter((p) => p.type === "relance_mail");
  for (const p of propositions) {
    if (p.type === "relance_mail") continue;
    const info = Array.isArray(p.actions) && p.actions.length === 1 && p.actions[0] === "vu";
    const dossier = p.dossier ? `/Dossiers?deal_id=${p.dossier}` : null;
    if (p.type === "preanalyser_fiche") {
      // Une fiche reçue (19 oct. 2026, Jules) : rien n'est pré-analysé sans un clic. Depuis le 20 oct. : « Voir » ouvre la
      // fiche ou le mail, et c'est là qu'on la rentre ou non (un humain dans la boucle).
      const de = p.charge?.de || p.charge?.de_email || null;
      lignes.push({ cle: p.id, teinte: orange, phrase: "Une nouvelle fiche commerciale est arrivée", lieu: [de && `De ${de}`, p.charge?.objet].filter(Boolean).join(" · ") || p.resume || "Fiche reçue", quand: ilYa(p.cree_le), lien: null, fiche: p.id, proposition: p, action: true, le: p.cree_le });
    } else if (Array.isArray(p.actions) && p.actions.includes("oui_non")) {
      // Haka ambiant (22 oct. 2026, Jules) : un mail lu, un geste prêt ; Oui ou Non dans la ligne, Non dit pourquoi.
      lignes.push({ cle: p.id, teinte: orange, phrase: p.titre, lieu: [p.charge?.de_mail && `De ${p.charge.de_mail}`, p.charge?.objet_mail].filter(Boolean).join(" · ") || p.resume || "Mail reçu", quand: ilYa(p.cree_le), lien: `/AValider?id=${p.id}`, ouiNon: p, action: true, le: p.cree_le });
    } else if (p.type === "meme_bien_recu") {
      lignes.push({ cle: p.id, teinte: vert, phrase: p.titre, lieu: "Dossier", quand: ilYa(p.cree_le), lien: dossier || `/AValider?id=${p.id}`, vu: p.id, action: false, le: p.cree_le });
    } else if (p.type === "demande_documents") {
      lignes.push({ cle: p.id, teinte: orange, phrase: "Demande de documents prête", lieu: `Dossier · ${String(p.titre || "").replace(/^Demander les documents\s*[·:-]?\s*/i, "") || "ouvrir"}`, quand: ilYa(p.cree_le), lien: dossier || `/AValider?id=${p.id}`, action: true, le: p.cree_le });
    } else {
      lignes.push({ cle: p.id, teinte: info ? vert : orange, phrase: p.titre, lieu: p.dossier ? "Dossier" : "À valider", quand: ilYa(p.cree_le), lien: dossier && !info ? dossier : `/AValider?id=${p.id}`, action: !info, le: p.cree_le });
    }
  }
  if (relances.length) {
    const recente = relances.map((p) => p.cree_le).sort().pop();
    lignes.push({ cle: "relances", teinte: orange, phrase: `${relances.length} relance${relances.length > 1 ? "s" : ""} préparée${relances.length > 1 ? "s" : ""}`, lieu: "Relation", quand: ilYa(recente), lien: "/Prospection?partie=listes", action: true, n: relances.length, le: recente });
  }
  // Ce qui était déjà dû avant Haka (rappels, promesses, relances de dossier) : le volet le reprend.
  for (const l of dues) {
    lignes.push({ cle: `${l.source}:${l.id}`, teinte: l.nouveau ? vert : orange, phrase: l.titre, lieu: l.dossier || l.detail || (l.source === "rappel" ? "Rappel" : l.source === "promesse" ? "Promesse" : "Relance"), quand: l.nouveau ? "à l'instant" : l.dans < 0 ? `en retard de ${-l.dans} jour${-l.dans > 1 ? "s" : ""}` : "aujourd'hui", lien: l.lien || null, action: !l.nouveau, ancien: l, le: null });
  }
  return lignes;
}

/** Pure : le nombre d'éléments qui attendent une action (une ligne groupée compte pour ses éléments). */
export const compteurDeLaCloche = (lignes) => lignes.filter((l) => l.action).reduce((n, l) => n + (l.n || 1), 0);

/** `mandataire` (25 oct. 2026, Jules : « le truc de notifications comme dans l'admin ») : la même cloche, ses seules notifications ; la file de Haka et « Ce qui vous attend » restent à l'équipe. */
/** Le nombre de notifications non lues d'un mandataire (la même lecture que la cloche, partagée). */
export function useNonLuesMandataire(enabled = true) {
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => base44.request("GET", "/api/notifications"), enabled, refetchInterval: 30_000, staleTime: 15_000 });
  return (q.data?.notifications || []).filter((x) => !x.lue && x.genre !== "question_haka").length;
}

/** Ouvre les notifications depuis ailleurs (le menu du téléphone, 1er nov. 2026). */
export const ouvrirCloche = () => window.dispatchEvent(new CustomEvent("klocka:ouvrir-cloche"));

// `sansBoutonTelephone` : au téléphone, la cloche n'a plus de bouton (1er nov. 2026, Jules) ; le nombre va sur le
// hamburger et la ligne « Notifications » du menu l'ouvre. `sansBouton` : plus d'icône du tout (10 nov. 2026, Jules) ;
// le volet s'ouvre encore par `ouvrirCloche`.
export default function Cloche({ className = "", mandataire = false, sansBoutonTelephone = false, sansBouton = false }) {
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    const ouvrir = () => setOuvert(true);
    window.addEventListener("klocka:ouvrir-cloche", ouvrir);
    return () => window.removeEventListener("klocka:ouvrir-cloche", ouvrir);
  }, []);
  const navigate = useNavigate();
  const user = useUser();
  const equipe = !mandataire;
  const actif = !!useCompteHaka({ enabled: equipe }).data?.actif;
  const moi = usePropositions("moi", { enabled: equipe });
  // Les fiches reçues dans une boîte commune (sourcing@) n'ont pas de propriétaire : elles sonnent aussi.
  const commun = usePropositions("commun", { enabled: equipe });
  const alertes = useQuery({ queryKey: ["haka-alertes"], queryFn: () => base44.request("GET", "/api/haka/alertes"), enabled: equipe, refetchInterval: 120_000, retry: false });
  const attend = useQuery({ queryKey: ["ce-qui-attend"], queryFn: () => base44.request("GET", "/api/assistant/attend"), enabled: equipe, refetchInterval: 60_000, staleTime: 30_000 });
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: () => base44.request("GET", "/api/notifications"), enabled: mandataire, refetchInterval: 30_000, staleTime: 15_000 });
  const lignes = useMemo(() => {
    const dues = (attend.data?.lignes || []).filter((l) => l.nouveau || (l.dans != null && l.dans <= 0));
    const fichesCommunes = (commun.data?.propositions || []).filter((p) => p.type === "preanalyser_fiche");
    return lignesDeLaCloche({ propositions: actif ? [...(moi.data?.propositions || []), ...fichesCommunes] : [], dues, alertes: alertes.data?.alertes || [] });
  }, [actif, moi.data, commun.data, attend.data, alertes.data]);

  useEffect(() => {
    if (!ouvert) return undefined;
    const touche = (e) => { if (e.key === "Escape") setOuvert(false); };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [ouvert]);

  const ouvrir = (l) => {
    setOuvert(false);
    // Une information se lit en ouvrant l'objet, puis disparaît.
    if (l.vu) base44.request("POST", `/api/haka/propositions/${l.vu}/valider`, { body: {} }).catch(() => {});
    if (l.lien) navigate(l.lien);
  };
  // Pré-analyser ou non une fiche reçue : la ligne part, la pré-analyse tourne en fond et prévient quand elle est prête.
  const [decidees, setDecidees] = useState(() => new Set());
  const [apercu, setApercu] = useState(null); // la proposition ouverte
  // Retirer une ligne, ou la remettre à plus tard (21 oct. 2026, Jules) : pour soi seul, gardé côté serveur.
  const masques = useQuery({ queryKey: ["cloche-masques"], queryFn: () => base44.request("GET", "/api/haka/cloche/masques"), staleTime: 60_000, retry: false });
  const [retirees, setRetirees] = useState(() => new Set());
  const [rappelDe, setRappelDe] = useState(null); // la clé de la ligne dont le menu « Me le rappeler » est ouvert
  const cachees = new Set([...(masques.data?.cles || []), ...retirees]);
  const retirer = (l, jusqua = null) => {
    setRetirees((s) => new Set([...s, l.cle]));
    setRappelDe(null);
    base44.request("POST", "/api/haka/cloche/masquer", { body: { cle: l.cle, jusqua, phrase: jusqua ? l.phrase : null, lien: jusqua ? l.lien || null : null } })
      .then(() => { masques.refetch(); attend.refetch(); })
      .catch(() => setRetirees((s) => { const n = new Set(s); n.delete(l.cle); return n; }));
  };
  // Les dates proposées : demain, lundi, dans une semaine, à 9 h.
  const aNeufHeures = (d) => { d.setHours(9, 0, 0, 0); return d.toISOString(); };
  const dates = () => {
    const demain = new Date(); demain.setDate(demain.getDate() + 1);
    const lundi = new Date(); lundi.setDate(lundi.getDate() + (((8 - lundi.getDay()) % 7) || 7));
    const semaine = new Date(); semaine.setDate(semaine.getDate() + 7);
    return [["Demain", aNeufHeures(demain)], ["Lundi", aNeufHeures(lundi)], ["Dans une semaine", aNeufHeures(semaine)]];
  };
  // Le compteur ne compte que ce qui reste : ni les lignes retirées ou remises à plus tard, ni les fiches tranchées.
  const n = mandataire
    ? (notifications.data?.notifications || []).filter((x) => !x.lue && x.genre !== "question_haka").length
    : compteurDeLaCloche(lignes.filter((l) => !cachees.has(l.cle) && !decidees.has(l.fiche) && !decidees.has(l.cle)));
  const trancher = (l, choix, extra = {}) => {
    setDecidees((s) => new Set([...s, l.fiche]));
    base44.request("POST", `/api/haka/propositions/${l.fiche}/valider`, { body: { choix, ...extra } })
      .then(() => { moi.refetch(); commun.refetch(); })
      .catch(() => setDecidees((s) => { const n = new Set(s); n.delete(l.fiche); return n; }));
  };
  // Oui / Non d'une question de Haka ambiant : la ligne part tout de suite ; Non demande d'abord pourquoi.
  const [motifDe, setMotifDe] = useState(null);
  const [motif, setMotif] = useState("");
  const repondre = (l, oui) => {
    const id = l.ouiNon.id;
    setDecidees((s) => new Set([...s, l.cle]));
    setMotifDe(null); setMotif("");
    base44.request("POST", `/api/haka/propositions/${id}/${oui ? "valider" : "rejeter"}`, { body: oui ? {} : { motif: motif.trim() } })
      .then(() => { moi.refetch(); commun.refetch(); attend.refetch(); })
      .catch(() => setDecidees((s) => { const n = new Set(s); n.delete(l.cle); return n; }));
  };
  const fait = (l) => {
    base44.request("POST", `/api/assistant/attend/${l.ancien.source}/${encodeURIComponent(l.ancien.id)}/fait`).then(() => attend.refetch()).catch(() => {});
  };

  return (
    <div className={`${ouvert ? "z-[56]" : "z-40"} ${className}`}>
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} aria-haspopup="dialog"
        aria-label={n ? `Ce qui t'attend : ${n}` : "Ce qui t'attend"} title="Ce qui t'attend"
        className={`relative grid h-[38px] w-[38px] place-items-center rounded-full border border-trait bg-surface-pleine text-ardoise transition-colors duration-300 hover:border-bord-doux hover:text-encre ${sansBouton ? "hidden" : sansBoutonTelephone ? "max-md:hidden" : ""}`}>
        <motion.span className="grid place-items-center" animate={{ rotate: ouvert ? [0, -14, 10, -6, 0] : 0 }} transition={{ duration: 0.5 }}><Bell className="h-4 w-4" strokeWidth={1.7} /></motion.span>
        <AnimatePresence initial={false}>
          {n > 0 && (
            <motion.span key={n} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 24 }}
              className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ambre px-1 text-[11px] font-medium tabular-nums text-fond">{n}</motion.span>
          )}
        </AnimatePresence>
      </button>
      {createPortal(
        <AnimatePresence>
          {ouvert && (
            <>
              <motion.div key="voile" className="fixed inset-0 z-[54] bg-black/25" onClick={() => setOuvert(false)}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
              <motion.div key="volet" role="dialog" aria-label="Ce qui t'attend"
                className="fixed right-4 top-[66px] z-[55] w-[440px] max-w-[calc(100vw-2rem)] origin-top-right overflow-hidden rounded-[18px] border border-bord-doux bg-rail shadow-[0_24px_60px_rgb(0_0_0/0.28)]"
                initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.97 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                <div className="flex items-center justify-between border-b border-trait px-5 py-3.5">
                  <p className="m-0 text-[14px] text-encre">{mandataire ? "Notifications" : "Ce qui t'attend"}</p>
                  <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className="grid h-7 w-7 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
                </div>
                <div className="max-h-[min(60vh,520px)] overflow-y-auto px-2 py-1.5">
                  {mandataire ? (
                    !n && !(notifications.data?.notifications || []).some((x) => x.genre !== "question_haka") && <p className="m-0 px-3 py-6 text-center text-[13.5px] text-brume">Aucune notification pour l'instant.</p>
                  ) : !lignes.length ? (
                    <p className="m-0 px-3 py-6 text-center text-[13.5px] text-brume">Rien n'attend votre action pour l'instant.</p>
                  ) : lignes.filter((l) => !decidees.has(l.fiche) && !decidees.has(l.cle) && !cachees.has(l.cle)).map((l, i) => (
                    <motion.div key={l.cle} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: Math.min(i * 0.04, 0.25), ease: [0.22, 1, 0.36, 1] }}
                      className="group relative flex items-start gap-3 rounded-[12px] px-3 py-3 transition-colors hover:bg-encre/[0.04]">
                      <span className={`mt-[7px] h-[7px] w-[7px] flex-none rounded-full ${l.teinte}`} aria-label={l.action ? "Action attendue" : "Information"} />
                      <div className="min-w-0 flex-1">
                        <p className="m-0 text-[14.5px] leading-[1.4] text-encre">{l.phrase}</p>
                        <p className="m-0 mt-0.5 truncate text-[12.5px] text-ardoise">{[l.lieu, l.quand].filter(Boolean).join(" · ")}</p>
                      </div>
                      {l.ouiNon ? (
                        <span className="flex flex-none items-center gap-1.5">
                          <button type="button" onClick={() => { setMotifDe((k) => (k === l.cle ? null : l.cle)); setMotif(""); }} aria-expanded={motifDe === l.cle} className="inline-flex h-8 items-center rounded-full border border-trait px-3.5 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>Non</button>
                          <button type="button" onClick={() => repondre(l, true)} className="inline-flex h-8 items-center rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe transition-colors hover:bg-menthe-survol">Oui</button>
                        </span>
                      ) : l.fiche ? (
                        <button type="button" onClick={() => { setOuvert(false); setApercu(l.proposition); }} className="inline-flex h-8 flex-none items-center rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe transition-colors hover:bg-menthe-survol">Voir</button>
                      ) : l.lien ? (
                        <button type="button" onClick={() => ouvrir(l)} className="inline-flex h-8 flex-none items-center rounded-full border border-trait px-3.5 text-[13px] text-encre transition-colors hover:border-bord-vif" style={{ background: "transparent" }}>Ouvrir</button>
                      ) : l.ancien ? (
                        <button type="button" onClick={() => fait(l)} className="inline-flex h-8 flex-none items-center rounded-full border border-trait px-3.5 text-[13px] text-ardoise transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>Fait</button>
                      ) : null}
                      <span className="flex flex-none items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
                        <button type="button" onClick={() => setRappelDe((k) => (k === l.cle ? null : l.cle))} aria-label="Me le rappeler plus tard" title="Me le rappeler plus tard"
                          className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:bg-relief hover:text-encre" style={{ background: "transparent" }}><AlarmClock className="h-4 w-4" /></button>
                        <button type="button" onClick={() => retirer(l)} aria-label="Retirer de la liste" title="Retirer de la liste"
                          className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:bg-relief hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
                      </span>
                      {motifDe === l.cle && (
                        <form onSubmit={(e) => { e.preventDefault(); if (motif.trim().length >= 3) repondre(l, false); }} className="absolute inset-x-3 top-[calc(100%-4px)] z-10 flex items-center gap-2 rounded-[14px] border border-bord-doux bg-surface-pleine p-2 shadow-[0_18px_40px_rgb(0_0_0/0.18)]">
                          <input autoFocus value={motif} onChange={(e) => setMotif(e.target.value)} placeholder={`Pourquoi non ? (${mandataire ? "Assistant KPartners" : "Assistant Klocka"} en apprend)`} className="h-9 min-w-0 flex-1 rounded-full border border-trait bg-surface px-3.5 text-[13.5px] text-encre outline-none focus:border-bord-vif max-md:text-[16px]" />
                          <button type="submit" disabled={motif.trim().length < 3} className="inline-flex h-9 flex-none items-center rounded-full bg-encre px-3.5 text-[13px] text-fond disabled:opacity-40">Confirmer</button>
                        </form>
                      )}
                      {rappelDe === l.cle && (
                        <div className="absolute right-3 top-[calc(100%-6px)] z-10 flex flex-col overflow-hidden rounded-[14px] border border-bord-doux bg-surface-pleine py-1 shadow-[0_18px_40px_rgb(0_0_0/0.18)]">
                          {dates().map(([mot, iso]) => (
                            <button key={mot} type="button" onClick={() => retirer(l, iso)} className="px-4 py-2 text-left text-[13.5px] text-craie hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>{mot}</button>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  ))}
                  {/* Mes notifications, sous ce qui attend (19 oct. 2026, Jules) : chacune se lit ou s'efface d'un clic. */}
                  <NotificationsVolet mandataire={mandataire} onOuvrir={(lien) => { setOuvert(false); navigate(lien); }} />
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body,
      )}
      {apercu && <ApercuFicheRecue proposition={apercu} onFermer={() => setApercu(null)} onTrancher={(choix, extra) => { trancher({ fiche: apercu.id }, choix, extra); setApercu(null); }} />}
    </div>
  );
}
