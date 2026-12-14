import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Send, SkipForward, Trash2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { accoladesRestantes, remplirModele } from "../../../server/prospection/modele-relance.js";
import AccoladesAFinir from "@/components/prospection/AccoladesAFinir";
import SesDerniersMails from "@/components/prospection/SesDerniersMails";

// Garder le contact (13 déc. 2026, Jules : « quand on arrive, en haut, 5 relances à faire, le mail dessous qu'on peut
// modifier ; on peut passer une relance, une autre la remplace ; un bouton pour écrire le même message que le précédent ;
// on envoie, la suivante arrive ; 5 fois, 30 secondes »). Les admins hors Paul ; le serveur choisit les agents et écrit le
// mail (server/prospection/garder-contact.js), rien ne part sans « Envoyer ». Une fois les 5 envoyées, le bloc disparaît.
// Le premier jour (même jour, Jules : « 4 modèles proposés, on modifie, Enregistrer comme modèle ; après, on a juste
// celui-ci ») : tant que la personne n'a pas enregistré le sien, le bloc s'ouvre sur le choix du modèle.
// Plus à l'arrivée depuis le soir du 13 déc. : seulement dans le mode Relation des Relances (Relances.jsx). En pop-up à l'arrivée (13 déc. 2026, Jules : « une pop-up dès qu'on arrive sur la plateforme ; on peut juste fermer avec
// la croix, des fois on est pressé ; ça n'a pas de rapport avec le Dashboard ») : montée par Layout sur toutes les pages,
// une fois par visite ; fermée (croix, Échap, clic à côté), elle ne revient pas avant la prochaine ouverture de Klocka.

const FERMEE = "klocka-garder-contact-fermee";
const fermeeIci = () => { try { return sessionStorage.getItem(FERMEE) === "1"; } catch { return false; } };
const noterFermee = () => { try { sessionStorage.setItem(FERMEE, "1"); } catch { /* stockage refusé : elle reviendra */ } };

const depuis = (iso) => {
  if (!iso) return null;
  const j = Math.round((Date.now() - Date.parse(`${iso}T12:00:00Z`)) / 864e5);
  return j < 60 ? `il y a ${j} jours` : `il y a ${Math.round(j / 30)} mois`;
};
const memeMessage = (texte, prenom) => {
  const salut = prenom ? `Bonjour ${prenom},` : "Bonjour,";
  const debut = /^\s*(Bonjour|Hello|Salut)[^\n]*\n/i;
  return debut.test(texte) ? texte.replace(debut, `${salut}\n`) : `${salut}\n\n${texte}`;
};

const CHAMP = "rounded-[12px] border-0 bg-encre/[0.05] px-3 text-[14.5px] text-encre outline-none focus:bg-encre/[0.08]";

/** Le choix du modèle : quatre propositions (et le sien, s'il existe), modifiables, l'aperçu rempli pour le premier agent. */
function ChoixModele({ data, agent, onFini }) {
  const queryClient = useQueryClient();
  const choix = [...(data.modele ? [{ cle: "mien", nom: "Mon modèle", ...data.modele }] : []), ...data.propositions];
  const [cle, setCle] = useState(choix[0].cle);
  const [objet, setObjet] = useState(choix[0].objet);
  const [texte, setTexte] = useState(choix[0].texte);
  const [envoi, setEnvoi] = useState(false);
  const prendre = (m) => { setCle(m.cle); setObjet(m.objet); setTexte(m.texte); };
  // Supprimer un modèle (14 déc. 2026, Jules : « on doit pouvoir supprimer un modèle qu'on veut ») : le sien est effacé, un
  // modèle proposé disparaît de sa liste seulement ; le dernier qui reste ne se supprime pas.
  const nomDe = choix.find((m) => m.cle === cle)?.nom;
  const supprimer = async () => {
    if (!window.confirm(`Supprimer le modèle « ${nomDe} » de ta liste ?`)) return;
    setEnvoi(true);
    try {
      await base44.request("POST", "/api/garder-contact/modele/supprimer", { body: { cle } });
      const reste = choix.filter((m) => m.cle !== cle);
      if (reste[0]) prendre(reste[0]);
      toast.success("Modèle supprimé.");
      await queryClient.invalidateQueries({ queryKey: ["garder-contact"] });
    } catch (e) { toast.error(e?.message || "Le modèle n'a pas été supprimé."); } finally { setEnvoi(false); }
  };
  const apercu = agent ? remplirModele({ objet, texte }, agent.vars) : null;
  const enregistrer = async () => {
    setEnvoi(true);
    try {
      await base44.request("POST", "/api/garder-contact/modele", { body: { objet, texte } });
      toast.success("Modèle enregistré : il servira pour chaque relance.");
      await queryClient.invalidateQueries({ queryKey: ["garder-contact"] });
      onFini();
    } catch (e) { toast.error(e?.message || "Le modèle n'a pas été enregistré."); } finally { setEnvoi(false); }
  };
  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-relief px-5 py-4">
      <p className="m-0 text-[14px] leading-[21px] text-ardoise">
        Choisis ton mail de relance, change ce que tu veux, puis enregistre-le : il servira pour chaque agent.
        Les mots entre accolades se remplissent seuls : {"{prénom}"}, {"{à ville}"}, {"{recherches}"}, {"{liste des recherches}"}, {"{ville}"}, {"{mois}"}, {"{analyste}"}, {"{signature}"}. Une autre accolade reste à écrire avant l'envoi.
      </p>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Les modèles">
        {choix.map((m) => (
          <button key={m.cle} type="button" aria-pressed={m.cle === cle} onClick={() => prendre(m)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{m.nom}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-2">
          <input value={objet} onChange={(e) => setObjet(e.target.value)} aria-label="Objet du modèle" className={`h-10 ${CHAMP}`} />
          <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={12} aria-label="Texte du modèle" className={`resize-y py-2.5 leading-[1.55] ${CHAMP}`} />
        </div>
        {apercu && (
          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-[12.5px] text-brume">Pour {agent.nom}</span>
            <span className="text-[14.5px] text-encre">{apercu.objet}</span>
            <p className="m-0 whitespace-pre-wrap text-[14px] leading-[1.55] text-craie">{apercu.texte}</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {choix.length > 1 && choix.some((m) => m.cle === cle) && (
          <button type="button" onClick={supprimer} disabled={envoi} className="k-btn k-btn--secondaire mr-auto inline-flex h-10 items-center gap-1.5 px-4 disabled:opacity-40">
            <Trash2 className="h-4 w-4" />Supprimer ce modèle
          </button>
        )}
        {data.modele && <button type="button" onClick={onFini} className="k-btn k-btn--secondaire h-10 px-4">Annuler</button>}
        <button type="button" onClick={enregistrer} disabled={envoi || !objet.trim() || !texte.trim()} className="k-btn k-btn--principal h-10 px-5 disabled:opacity-40">
          {envoi ? "Enregistrement…" : "Enregistrer comme modèle"}
        </button>
      </div>
    </div>
  );
}

export default function GarderContact() {
  const queryClient = useQueryClient();
  // Un instant après l'arrivée, comme le record : la page se charge d'abord.
  const [pret, setPret] = useState(false);
  const [fermee, setFermee] = useState(fermeeIci);
  useEffect(() => { const t = setTimeout(() => setPret(true), 1500); return () => clearTimeout(t); }, []);
  const { data } = useQuery({ queryKey: ["garder-contact"], queryFn: () => base44.request("GET", "/api/garder-contact"), enabled: pret && !fermee, staleTime: 60_000, refetchOnWindowFocus: false, retry: false });
  const relances = data?.relances || [];
  const [choisi, setChoisi] = useState(null);
  const courante = relances.find((r) => r.id === choisi) || relances[0] || null;
  const [objet, setObjet] = useState("");
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  // Le dernier message envoyé dans cette visite, sinon le dernier envoyé avant (le serveur le garde).
  const [precedent, setPrecedent] = useState(null);
  const dernier = precedent || data?.precedent || null;
  const [changer, setChanger] = useState(false);
  // À droite, ses derniers mails et leur date (14 déc. 2026, Jules) : le fil de l'agent, comme dans Relances.
  const fil = useQuery({ queryKey: ["relances-fil", courante?.id], queryFn: () => base44.request("GET", `/api/prospection/relances/fil?agent=${encodeURIComponent(courante.id)}`), enabled: !!courante?.id && !fermee, staleTime: 5 * 60_000, retry: false });

  useEffect(() => {
    if (!courante) return;
    setObjet(courante.objet);
    setTexte(courante.texte);
  }, [courante?.id, courante?.objet, courante?.texte]);

  const ouverte = !fermee && !!data?.concerne && !!courante;
  const fermer = () => { noterFermee(); setFermee(true); };
  useEffect(() => {
    if (!ouverte) return undefined;
    const echap = (e) => { if (e.key === "Escape") fermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [ouverte]);

  if (!ouverte) return null;
  const choisir = changer || !data.modele;

  const suivante = async () => {
    setChoisi(null);
    await queryClient.invalidateQueries({ queryKey: ["garder-contact"] });
  };
  const envoyer = async () => {
    setEnvoi(true);
    try {
      await base44.request("POST", "/api/garder-contact/envoyer", { body: { agent_id: courante.id, objet, texte } });
      setPrecedent({ objet, texte });
      toast.success(`Mail envoyé à ${courante.prenom || courante.nom}.`);
      await suivante();
    } catch (e) { toast.error(e?.message || "Le mail n'est pas parti."); } finally { setEnvoi(false); }
  };
  const passer = async () => {
    setEnvoi(true);
    try {
      await base44.request("POST", "/api/garder-contact/passer", { body: { agent_id: courante.id } });
      await suivante();
    } catch (e) { toast.error(e?.message || "La relance n'a pas été passée."); } finally { setEnvoi(false); }
  };
  const restantes = accoladesRestantes(objet, texte);
  const prenomAgent = courante.prenom || String(courante.nom || "").split(/\s+/)[0] || "lui";
  const reprendre = () => {
    if (!dernier) return;
    setObjet(dernier.objet);
    setTexte(memeMessage(dernier.texte, courante.prenom));
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center p-4 max-md:p-0" role="presentation">
      <div className="absolute inset-0 bg-fond/50 backdrop-blur-[6px]" onClick={fermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label="Garder le contact" style={{ background: "rgb(var(--k-fond-rgb))", border: "1px solid rgb(var(--k-encre-rgb) / 0.14)" }}
        className="k-verre k-entree relative flex max-h-[88vh] w-full max-w-[1120px] flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)] max-md:h-full max-md:max-h-none max-md:rounded-none">
        <div className="flex items-start gap-3 px-8 pb-3 pt-7 max-md:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 font-titre text-[26px] font-medium leading-tight text-encre">Garder le contact</h2>
            <p className="m-0 mt-1 flex flex-wrap items-baseline gap-x-3 text-[14px] tabular-nums text-ardoise">
              <span>{data.faits} / {data.par_jour} mails envoyés aujourd'hui</span>
            </p>
          </div>
          {/* « Modifier mon email type » (14 déc. 2026, Jules), en vue à côté de la croix ; il remplace le lien discret
              « Changer mon modèle ». */}
          {data.modele && !changer && <button type="button" onClick={() => setChanger(true)} className="k-pastille-ronde inline-flex flex-none items-center gap-1.5"><Pencil className="h-3.5 w-3.5" />Modifier mon email type</button>}
          <button type="button" onClick={fermer} aria-label="Fermer" className="k-btn k-btn--rond h-9 w-9 flex-none"><X className="h-4 w-4" /></button>
        </div>
        <section className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-8 pb-8 max-md:px-5" aria-label="Les relances du jour">
      {choisir ? <ChoixModele data={data} agent={courante} onFini={() => setChanger(false)} /> : <>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les relances du jour">
        {relances.map((r) => (
          <button key={r.id} type="button" role="tab" aria-selected={r.id === courante.id} onClick={() => setChoisi(r.id)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">
            {r.nom}
          </button>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-3 rounded-[18px] bg-relief px-5 py-4">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13.5px] text-ardoise">
          <span className="text-[15px] text-encre">{courante.nom}</span>
          {[courante.agence, courante.ville, courante.dernier_contact ? `dernier contact ${depuis(courante.dernier_contact)}` : null].filter(Boolean).map((x) => <span key={x}>· {x}</span>)}
          <span className="basis-full text-[12.5px] text-brume">{courante.email}</span>
        </div>
        <input value={objet} onChange={(e) => setObjet(e.target.value)} aria-label="Objet"
          className="h-10 rounded-[12px] border-0 bg-encre/[0.05] px-3 text-[14.5px] text-encre outline-none focus:bg-encre/[0.08]" />
        <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={10} aria-label="Le mail"
          className="resize-y rounded-[12px] border-0 bg-encre/[0.05] px-3 py-2.5 text-[14.5px] leading-[1.55] text-encre outline-none focus:bg-encre/[0.08]" />
        <AccoladesAFinir restantes={restantes} appel={courante.appel} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={reprendre} disabled={!dernier || envoi} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4 disabled:opacity-40">
              <Copy className="h-4 w-4" />Même message que le précédent
            </button>
            <button type="button" onClick={passer} disabled={envoi} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4 disabled:opacity-40">
              <SkipForward className="h-4 w-4" />Passer
            </button>
          </div>
          <button type="button" onClick={envoyer} disabled={envoi || !objet.trim() || !texte.trim() || restantes.length > 0} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5 disabled:opacity-40">
            <Send className="h-4 w-4" />{envoi ? "Envoi…" : "Envoyer"}
          </button>
        </div>
      </div>
      <aside className="min-w-0 lg:max-h-[60vh] lg:overflow-y-auto [scrollbar-width:none]">
        <SesDerniersMails fil={fil.data?.fil || []} chargement={fil.isLoading} prenom={prenomAgent} />
      </aside>
      </div>
      </>}
        </section>
      </div>
    </div>,
    document.body,
  );
}
