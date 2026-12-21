import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/avis";
import { roleDuTexte } from "../../../../server/fiche-deal-calcul.js";

// Ce que les quatre onglets de la fiche d'un deal partagent (21 déc. 2026, la maquette V9 de Jules) : dates, montants,
// champs, boutons ronds, anneau.

export const aujourdhui = () => new Date().toLocaleDateString("fr-CA");
export const enDate = (iso) => new Date(String(iso).length === 10 ? `${iso}T12:00:00` : iso);
export const dateCourte = (iso) => {
  if (!iso) return "";
  const d = enDate(iso);
  const autreAnnee = Math.abs(d - Date.now()) > 300 * 86_400_000;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(autreAnnee ? { year: "2-digit" } : {}) }).replace(".", "");
};
export const joursEntre = (a, b) => Math.round((enDate(b.slice(0, 10)) - enDate(a.slice(0, 10))) / 86_400_000);
export const joursDepuisLe = (iso) => (iso ? Math.max(0, joursEntre(enDate(iso).toLocaleDateString("fr-CA"), aujourdhui())) : null);
export const ilYa = (iso) => { const j = joursDepuisLe(iso); return j == null ? null : j === 0 ? "aujourd'hui" : j === 1 ? "hier" : `il y a ${j} j`; };
// « JulesB », le nom que Twenty garde de Monday → « Jules ».
export const prenom = (nom) => (String(nom || "").trim().split(/\s+/)[0] || "").replace(/([a-zà-ÿ])[A-Z]$/, "$1");
// « jules.b@klocka.immo » → « Jules » ; un nom reste tel quel.
export const quiEcrit = (p) => {
  const t = String(p || "").trim();
  if (!t.includes("@")) return prenom(t);
  const m = t.split("@")[0].split(/[._-]/)[0];
  return m ? m[0].toUpperCase() + m.slice(1) : "";
};
export const majuscule = (t) => { const s = String(t || ""); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
/** Qui tient une promesse : « Nous · Jules », « L'agent ». */
export const quiDe = (p) => (p.cote === "nous" ? ["Nous", prenom(p.qui)].filter(Boolean).join(" · ") : majuscule(p.qui) || "Eux");
export const initiales = (t) => String(t || "").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase() || "?";

/** Un montant, le sigle € en petit ; en M€ dès un million. */
export function Euros({ n, sigle = "0.6em" }) {
  if (n == null) return null;
  const m = n >= 1_000_000;
  const t = m ? (n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : Math.round(n).toLocaleString("fr-FR");
  return <span className="whitespace-nowrap tabular-nums">{t}<span className="ml-[3px] text-brume" style={{ fontSize: sigle }}>{m ? "M€" : "€"}</span></span>;
}

export const POLICE = { fontFamily: "inherit" };
export const CHAMP = "h-11 min-w-0 rounded-full border border-encre/[0.08] bg-encre/[0.035] px-[18px] text-[14.5px] text-encre outline-none placeholder:text-brume focus:border-encre/[0.28] max-md:text-[16px]";
export const PILULE = "inline-flex h-10 flex-none items-center gap-2 rounded-full border border-encre/[0.08] bg-encre/[0.06] px-4 text-[14px] text-encre transition-colors hover:bg-encre/[0.12] disabled:opacity-40";
export const PETITE = "inline-flex h-8 flex-none items-center rounded-full border border-encre/[0.08] bg-encre/[0.06] px-3 text-[13px] text-encre transition-colors hover:bg-encre/[0.12] disabled:opacity-40";
const NU = { background: "transparent" };

export function Rond({ mot, onClick, taille = "h-11 w-11", href = null, children }) {
  const c = `grid ${taille} flex-none place-items-center rounded-full border border-encre/[0.06] bg-encre/[0.05] text-encre transition-colors hover:bg-encre/[0.12]`;
  return href ? <a href={href} target="_blank" rel="noreferrer" aria-label={mot} title={mot} className={c}>{children}</a>
    : <button type="button" onClick={onClick} aria-label={mot} title={mot} className={c}>{children}</button>;
}

/** Des choix en pilules : [[valeur, mot]]. */
export function Choix({ nom, options, valeur, onChoisir }) {
  return (
    <div role="group" aria-label={nom} className="flex flex-wrap gap-1.5">
      {options.map(([v, mot]) => (
        <button key={v} type="button" aria-pressed={valeur === v} onClick={() => onChoisir(v)}
          className={`h-8 max-w-full truncate rounded-full border px-3 text-[13px] transition-colors ${valeur === v ? "border-encre/[0.28] bg-encre/[0.16] text-encre" : "border-encre/[0.06] bg-encre/[0.03] text-ardoise hover:text-encre"}`}>{mot}</button>
      ))}
    </div>
  );
}

/** Le bloc d'un formulaire et son pied : Retirer à gauche, Annuler et Enregistrer à droite. Entrée enregistre, Échap annule. */
export function Formulaire({ peut, onValider, onAnnuler, onRetirer = null, mot = "Enregistrer", children }) {
  const [attente, setAttente] = useState(false);
  const faire = async (f) => {
    if (attente) return;
    setAttente(true);
    try { await f(); onAnnuler(); } catch (e) { toast.error(e?.message || "Pas enregistré"); setAttente(false); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (peut) faire(onValider); }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onAnnuler(); } }}
      className="flex flex-col gap-3 rounded-[20px] border border-encre/[0.06] bg-encre/[0.035] p-4">
      {children}
      <div className="flex items-center gap-2">
        {onRetirer && <button type="button" disabled={attente} onClick={() => faire(onRetirer)} className="h-9 rounded-full px-2 text-[13.5px] text-ardoise hover:text-alerte" style={NU}>Retirer</button>}
        <span className="flex-1" />
        <button type="button" onClick={onAnnuler} className="h-9 rounded-full px-3 text-[13.5px] text-ardoise hover:text-encre" style={NU}>Annuler</button>
        <button type="submit" disabled={!peut || attente} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-encre px-4 text-[13.5px] text-fond disabled:opacity-40">
          {attente && <Loader2 className="h-4 w-4 animate-spin" />}{mot}
        </button>
      </div>
    </form>
  );
}

/** L'anneau : des arcs aux bouts ronds. `arcs` : [{ part (0 à 1), couleur, halo }] ; `vide` : l'espace entre deux. */
export function Anneau({ taille, rayon, arcs, vide, titre, children }) {
  const c = 2 * Math.PI * rayon;
  const m = taille / 2;
  let avant = 0;
  return (
    <div className="relative flex-none" style={{ width: taille, height: taille }}>
      <svg role="img" aria-label={titre} width={taille} height={taille} viewBox={`0 0 ${taille} ${taille}`} style={{ transform: "rotate(-90deg)" }}>
        {arcs.filter((a) => a.part > 0).map((a, i, l) => {
          const place = a.part * c;
          const long = Math.max(0.1, place - (l.length > 1 ? vide : 0));
          const debut = avant;
          avant += place;
          return <circle key={i} cx={m} cy={m} r={rayon} fill="none" strokeWidth="5" strokeLinecap="round" stroke={a.couleur}
            strokeDasharray={`${long.toFixed(1)} ${(c - long).toFixed(1)}`} strokeDashoffset={(-debut).toFixed(1)}
            style={a.halo ? { filter: "drop-shadow(0 0 6px rgb(var(--k-encre-rgb) / 0.45))" } : undefined} />;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
export const BLANC = "rgb(var(--k-encre-rgb))";
export const PERVENCHE = "rgb(var(--k-pervenche-rgb))";
export const ETEINT = "rgb(var(--k-pervenche-rgb) / 0.32)";
export const CREUX = "rgb(var(--k-encre-rgb) / 0.08)";

/** Un mail prêt dans Gmail (rien ne part sans un clic là-bas), sinon WhatsApp sur le numéro. */
export const lienMail = ({ email, sujet = "", texte = "" }) => `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to: email, su: sujet, body: texte })}`;
export function lienEcrire({ email, telephone, sujet, texte }) {
  if (email) return lienMail({ email, sujet, texte });
  const n = String(telephone || "").replace(/[^\d+]/g, "").replace(/^00/, "").replace(/^\+/, "").replace(/^0/, "33");
  return n ? `https://wa.me/${n}${texte ? `?text=${encodeURIComponent(texte)}` : ""}` : null;
}

/** Les coordonnées de qui tient une promesse : son rôle (« l'agent », « le notaire »), dans le CRM ou sur le deal. */
export function coordonneesDe(qui, { client, agent, personnes = [] }) {
  const role = roleDuTexte(qui);
  if (role === "client") return client || null;
  if (role === "agent") return agent || null;
  const m = String(qui || "").trim().toLowerCase();
  return personnes.find((p) => (role && String(p.role).startsWith(role)) || (m && p.nom.toLowerCase() === m)) || null;
}
