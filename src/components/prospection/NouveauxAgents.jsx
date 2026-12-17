import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, ExternalLink, Loader2, Mail } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { montant } from "../../../server/montants.js";

/**
 * Nouveaux (17 déc. 2026, Jules : « une page à Paris, on va en avoir 20 nouveaux agents ; leur envoyer un mail depuis la
 * plateforme, puisqu'on sait déjà l'annonce ; pas automatisé, on sélectionne les agents qu'on veut »). Les agents ajoutés
 * depuis l'extension (mode Annonces), à gauche ; au centre le premier mail, écrit par le code à partir de son annonce,
 * corrigé sur place, envoyé de la boîte Gmail de qui clique ; à droite ses annonces. Plusieurs cochés partent ensemble
 * après un récapitulatif, chacun avec son texte (corrigé ou non). Rien ne part sans un clic. Le dessin est celui de la boîte
 * des Mails de Relances (version G de /PlancheRelances).
 */

const TRANSPARENT = { background: "transparent" };
const TYPES = { murs_loues: "Murs loués", murs_libres: "Murs libres", fonds: "Fonds de commerce", bureaux: "Bureaux" };
const dansUnChamp = (e) => !!e.target.closest?.("input,textarea,select,[contenteditable=true]");
const jourCourt = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }) : "");
const initiales = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const decrire = (a) => [TYPES[a.type] || null, a.ville, montant(a.prix), a.loyer ? `loyer ${montant(a.loyer)} par an` : null, a.rendement ? `${String(a.rendement).replace(".", ",")} %` : null].filter(Boolean).join(" · ");

function Ligne({ x, ici, coche, onCocher, onChoisir }) {
  return (
    <li className={`group flex items-start gap-1 rounded-[14px] transition-colors ${ici ? "bg-seg-on" : "hover:bg-encre/[0.04]"}`}>
      {!x.premier_mail_le && (
        <input type="checkbox" checked={coche} onChange={(e) => onCocher(e.target.checked)} aria-label={`Cocher ${x.nom}`} disabled={!x.email}
          title={x.email ? "Cocher pour l'envoi groupé" : "Pas d'adresse : ouvre-le pour l'ajouter"} className="ml-3 mt-[15px] h-4 w-4 flex-none accent-pervenche disabled:opacity-30" />
      )}
      <button type="button" onClick={onChoisir} aria-current={ici ? "true" : undefined} className="flex min-w-0 flex-1 flex-col px-3 py-3 text-left" style={TRANSPARENT}>
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate text-[14.5px] ${x.premier_mail_le ? "text-craie" : "font-medium text-encre"}`}>{x.nom}</span>
          {x.ville && <span className="flex-none text-[12px] text-brume">{x.ville}</span>}
        </span>
        <span className="block truncate text-[13px] text-craie">{x.agence && x.agence !== x.nom ? x.agence : x.annonce ? decrire(x.annonce) : ""}</span>
        <span className="block truncate text-[12px] text-brume">{x.premier_mail_le ? `Mail parti le ${jourCourt(x.premier_mail_le)}` : x.email ? x.mail.objet : "Pas d'adresse mail"}</span>
      </button>
    </li>
  );
}

function MailNouveau({ x, brouillon, onChange, onEnvoyer, onRetirer, onPasser, occupe }) {
  // {signature} devient le nom de qui envoie (prospection/mails.js) : caché du texte, rappelé dessous.
  const signe = /\{signature\}/.test(String(brouillon.corps || ""));
  const visible = String(brouillon.corps || "").replace(/\s*\{signature\}\s*$/, "");
  const champ = (k) => (e) => onChange({ ...brouillon, [k]: k === "corps" && signe ? `${e.target.value.replace(/\s+$/, "")}\n{signature}` : e.target.value });
  useEffect(() => {
    const clavier = (e) => {
      if (dansUnChamp(e) || e.metaKey || e.ctrlKey || e.altKey || occupe) return;
      if (e.key === "Enter" && brouillon.a) { e.preventDefault(); onEnvoyer(); }
      if (e.key.toLowerCase() === "p") { e.preventDefault(); onPasser(); }
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [occupe, brouillon, onEnvoyer, onPasser]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-[18px] bg-relief px-5 py-4">
        <input value={brouillon.a} onChange={champ("a")} aria-label="Destinataire" placeholder="Son adresse mail (absente de l'annonce)"
          className="w-full border-0 bg-transparent p-0 text-[12.5px] text-brume outline-none placeholder:text-alerte focus:text-encre max-md:text-[16px]" />
        <input value={brouillon.objet} onChange={champ("objet")} aria-label="Objet" className="w-full border-0 bg-transparent p-0 text-[15px] text-encre outline-none max-md:text-[16px]" />
        <textarea value={visible} onChange={champ("corps")} aria-label="Le mail" rows={Math.min(16, Math.max(8, visible.split("\n").length + 1))}
          className="w-full resize-y border-0 bg-transparent p-0 pt-1 text-[14.5px] leading-[1.6] text-craie outline-none max-md:text-[16px]" />
        {signe && <span className="text-[12.5px] text-brume">+ ta signature</span>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onRetirer} disabled={occupe} className="inline-flex h-10 items-center rounded-full px-3 text-[13.5px] text-ardoise hover:text-encre disabled:opacity-40" style={TRANSPARENT}>Retirer de la liste</button>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onPasser} disabled={occupe} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4 disabled:opacity-40"><ChevronRight className="h-4 w-4" />Passer</button>
          <button type="button" onClick={onEnvoyer} disabled={occupe || !brouillon.a || !brouillon.objet} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5 disabled:opacity-40">
            {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}Envoyer
          </button>
        </div>
      </div>
      <p className="m-0 text-[12px] text-brume">Il part de ta boîte Gmail. Cliquer dans le texte pour le corriger. {x.premier_mail_le ? "" : "Ensuite, l'agent entre dans les relances."}</p>
    </div>
  );
}

function SesAnnonces({ x }) {
  return (
    <aside className="flex flex-col gap-3 p-5" aria-label="Ses annonces">
      <span className="text-[12.5px] text-brume">{x.annonces.length > 1 ? `Ses ${x.annonces.length} annonces` : "Son annonce"}</span>
      <ul className="m-0 flex list-none flex-col p-0">
        {x.annonces.map((a) => (
          <li key={a.cle || a.lien || a.titre} className="flex flex-col gap-1 border-t border-trait py-3 first:border-t-0 first:pt-0">
            <span className="text-[14px] text-encre">{a.titre || TYPES[a.type] || "Annonce"}</span>
            <span className="text-[13px] text-craie">{decrire(a)}</span>
            <span className="flex items-center gap-3 text-[12.5px] text-brume">
              {a.site && <span>{a.site}</span>}
              {a.lien && <a href={a.lien} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ardoise hover:text-encre">Ouvrir<ExternalLink className="h-3.5 w-3.5" /></a>}
            </span>
          </li>
        ))}
      </ul>
      {(x.telephone || x.email) && (
        <div className="flex flex-col gap-1 border-t border-trait pt-3 text-[13px] text-craie">
          {x.telephone && <span>{x.telephone}</span>}
          {x.email && <span className="truncate">{x.email}</span>}
        </div>
      )}
      <p className="m-0 border-t border-trait pt-3 text-[12.5px] text-brume">Ajouté le {jourCourt(x.nouveau_le)}{x.nouveau_par ? ` par ${x.nouveau_par.split("@")[0].split(".")[0].replace(/^./, (c) => c.toUpperCase())}` : ""}.</p>
    </aside>
  );
}

export default function NouveauxAgents() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["nouveaux-agents"], queryFn: () => base44.request("GET", "/api/prospection/nouveaux"), staleTime: 30_000 });
  const [onglet, setOnglet] = useState("a_ecrire");
  const [choisi, setChoisi] = useState(null);
  const [brouillons, setBrouillons] = useState({});
  const [coches, setCoches] = useState(() => new Set());
  const [recap, setRecap] = useState(false);
  const [ville, setVille] = useState("");
  const toutes = useMemo(() => (onglet === "a_ecrire" ? data?.a_ecrire : data?.ecrits) || [], [data, onglet]);
  const villes = useMemo(() => [...new Set((data?.a_ecrire || []).map((x) => x.ville).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [data]);
  const liste = ville && onglet === "a_ecrire" ? toutes.filter((x) => x.ville === ville) : toutes;
  const x = liste.find((y) => y.id === choisi) || liste[0] || null;
  const brouillonDe = (y) => brouillons[y.id] || { a: y.email || "", objet: y.mail.objet, corps: y.mail.corps };
  const rafraichir = () => queryClient.invalidateQueries({ queryKey: ["nouveaux-agents"] });
  const suivant = () => { const i = liste.findIndex((y) => y.id === x?.id); const s = liste[i + 1] || liste[i - 1] || null; setChoisi(s?.id || null); };
  const oublier = (id) => { setBrouillons((b) => { const c = { ...b }; delete c[id]; return c; }); setCoches((s) => { const c = new Set(s); c.delete(id); return c; }); };

  const envoyerUn = (y) => { const b = brouillonDe(y); return base44.request("POST", "/api/prospection/nouveaux/envoyer", { body: { agent_id: y.id, a: b.a, objet: b.objet, corps: b.corps } }); };
  const envoyer = useMutation({
    mutationFn: (y) => envoyerUn(y).then((r) => ({ r, y })),
    onSuccess: ({ r, y }) => { toast.success(r.simule ? `Mail simulé (aucune boîte Gmail reliée) : ${r.a}` : `Mail parti à ${r.a}`); suivant(); oublier(y.id); rafraichir(); },
    onError: (e) => toast.error(e?.message || "Le mail n'est pas parti."),
  });
  const retirer = useMutation({
    mutationFn: (y) => base44.request("POST", `/api/prospection/nouveaux/${y.id}/retirer`).then(() => y),
    onSuccess: (y) => { toast.success(`${y.nom} retiré de la liste (il reste au carnet)`); suivant(); oublier(y.id); rafraichir(); },
    onError: (e) => toast.error(e?.message || "Ce n'est pas retiré."),
  });
  // L'envoi groupé : un par un, dans l'ordre, chacun avec son texte ; un raté n'arrête pas les autres.
  const groupe = useMutation({
    mutationFn: async () => {
      const cibles = (data?.a_ecrire || []).filter((y) => coches.has(y.id));
      const partis = []; const rates = [];
      for (const y of cibles) {
        try { await envoyerUn(y); partis.push(y); } catch (e) { rates.push(`${y.nom} : ${e?.message || "raté"}`); }
      }
      return { partis, rates };
    },
    onSuccess: ({ partis, rates }) => {
      setRecap(false);
      for (const y of partis) oublier(y.id);
      if (partis.length) toast.success(`${partis.length} mail${partis.length > 1 ? "s" : ""} parti${partis.length > 1 ? "s" : ""}`);
      if (rates.length) toast.error(`Pas partis : ${rates.join(" ; ")}`);
      rafraichir();
    },
  });
  const occupe = envoyer.isPending || retirer.isPending || groupe.isPending;

  useEffect(() => {
    const clavier = (e) => {
      if (dansUnChamp(e) || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
      e.preventDefault();
      const i = Math.max(0, liste.findIndex((y) => y.id === x?.id));
      const j = e.key === "ArrowDown" ? Math.min(liste.length - 1, i + 1) : Math.max(0, i - 1);
      if (liste[j]) setChoisi(liste[j].id);
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [liste, x?.id]);

  if (isLoading) return <p className="py-10 text-center text-[14px] text-ardoise">Chargement des nouveaux agents…</p>;
  if (error || !data?.ok) return <p className="py-10 text-center text-[14px] text-ardoise">Les nouveaux agents ne se chargent pas. Réessayez dans un instant.</p>;
  const aEcrire = data.a_ecrire || [];
  const cochesListe = aEcrire.filter((y) => coches.has(y.id));
  const cochables = liste.filter((y) => !y.premier_mail_le && y.email);
  const tousCoches = cochables.length > 0 && cochables.every((y) => coches.has(y.id));

  const tete = (
    <div className="flex flex-wrap items-center gap-2 pb-4">
      <span className="flex gap-1.5" role="tablist" aria-label="Nouveaux agents">
        {[["a_ecrire", `À écrire · ${aEcrire.length}`], ["ecrits", `Écrits · ${(data.ecrits || []).length}`]].map(([k, mot]) => (
          <button key={k} type="button" role="tab" aria-selected={onglet === k} onClick={() => { setOnglet(k); setChoisi(null); }}
            className={`k-pastille-ronde ${onglet === k ? "" : "!text-ardoise hover:!text-encre"}`}>{mot}</button>
        ))}
      </span>
      {onglet === "a_ecrire" && villes.length > 1 && (
        <select value={ville} onChange={(e) => { setVille(e.target.value); setChoisi(null); }} aria-label="Ville"
          className="h-9 rounded-full border border-trait bg-transparent px-3 text-[13.5px] text-craie outline-none">
          <option value="">Toutes les villes</option>
          {villes.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      )}
      {onglet === "a_ecrire" && cochesListe.length > 0 && (
        <button type="button" onClick={() => setRecap(true)} disabled={occupe} className="k-btn k-btn--principal ml-auto inline-flex h-9 items-center gap-1.5 px-4 disabled:opacity-40">
          <Mail className="h-4 w-4" />Envoyer les {cochesListe.length} cochés
        </button>
      )}
    </div>
  );

  if (!liste.length) {
    return (
      <div className="mx-auto w-full max-w-[1500px]">
        {tete}
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <p className="m-0 text-[15px] text-encre">{onglet === "a_ecrire" ? "Aucun nouvel agent à écrire." : "Aucun premier mail parti pour l'instant."}</p>
          {onglet === "a_ecrire" && <p className="m-0 max-w-[520px] text-[13.5px] text-ardoise">Dans l'extension Klocka, ouvre une page de résultats « murs de commerce », choisis « Annonces » puis « Analyser ». Coche les agents inconnus et « Ajouter » : ils arrivent ici, avec un mail écrit à partir de leur annonce.</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      {tete}
      {recap && (
        <div className="mb-4 flex flex-col gap-3 rounded-[18px] bg-surface p-5" role="dialog" aria-label="Envoyer les mails cochés">
          <span className="text-[15px] text-encre">Envoyer {cochesListe.length} mail{cochesListe.length > 1 ? "s" : ""} de ta boîte Gmail ?</span>
          <ul className="m-0 flex list-none flex-col p-0">
            {cochesListe.map((y) => (
              <li key={y.id} className="flex items-baseline justify-between gap-3 border-t border-trait py-2 text-[13.5px]">
                <span className="truncate text-encre">{y.nom} <span className="text-brume">· {brouillonDe(y).a}</span></span>
                <span className="flex-none text-ardoise">{brouillonDe(y).objet}{brouillons[y.id] ? " · corrigé" : ""}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRecap(false)} disabled={groupe.isPending} className="k-btn k-btn--secondaire inline-flex h-10 items-center px-4">Annuler</button>
            <button type="button" onClick={() => groupe.mutate()} disabled={groupe.isPending} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5">
              {groupe.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Envoyer les {cochesListe.length}
            </button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col">
          {cochables.length > 1 && (
            <label className="flex cursor-pointer items-center gap-2 px-3 pb-2 text-[13px] text-ardoise">
              <input type="checkbox" checked={tousCoches} onChange={(e) => setCoches((s) => { const c = new Set(s); for (const y of cochables) if (e.target.checked) c.add(y.id); else c.delete(y.id); return c; })} className="h-4 w-4 accent-pervenche" />
              Tout cocher{ville ? ` à ${ville}` : ""}
            </label>
          )}
          <ul className="m-0 flex list-none flex-col gap-1 p-0 lg:max-h-[720px] lg:overflow-y-auto">
            {liste.map((y) => (
              <Ligne key={y.id} x={y} ici={x?.id === y.id} coche={coches.has(y.id)} onChoisir={() => setChoisi(y.id)}
                onCocher={(oui) => setCoches((s) => { const c = new Set(s); if (oui) c.add(y.id); else c.delete(y.id); return c; })} />
            ))}
          </ul>
        </div>
        {x && (
          <div className="flex min-w-0 flex-col gap-4 rounded-[18px] bg-surface p-6 max-md:p-4">
            <div className="flex items-start gap-3">
              <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-relief text-[15px] text-craie">{initiales(x.nom)}</span>
              <div className="min-w-0 flex-1">
                <span className="block truncate text-[19px] text-encre">{x.nom}</span>
                <span className="block truncate text-[13.5px] text-ardoise">{[x.agence && x.agence !== x.nom ? x.agence : null, x.ville].filter(Boolean).join(" · ")}</span>
              </div>
            </div>
            {x.premier_mail_le
              ? <p className="m-0 text-[14px] text-ardoise">Premier mail parti le {jourCourt(x.premier_mail_le)}. La suite est dans Relances : une réponse le met en tête, à rappeler sous 24 h.</p>
              : <MailNouveau key={x.id} x={x} brouillon={brouillonDe(x)} occupe={occupe}
                onChange={(b) => setBrouillons((t) => ({ ...t, [x.id]: b }))}
                onEnvoyer={() => envoyer.mutate(x)} onRetirer={() => retirer.mutate(x)} onPasser={suivant} />}
          </div>
        )}
        {x && <div className="min-w-0 rounded-[18px] bg-surface lg:col-span-2 xl:col-span-1"><SesAnnonces x={x} /></div>}
      </div>
    </div>
  );
}
