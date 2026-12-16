import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Mic } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { EN_APERCU } from "@/lib/apercu";
import { prechaufferDictee, useDictee } from "@/lib/dictee";
import { comprendreCommande, demandeArret, normaliser, resoudreChoix } from "@/lib/commande-vocale";
import { trouverChamp } from "@/lib/pilote-champ";
import { createPageUrl } from "@/utils";

// La commande à la voix (16 déc. 2026, Jules : « naviguer dans l'application juste en parlant » ; la touche Fn n'arrive
// pas au navigateur, Jules : « la touche Option, ça me va très bien »).
// Option en bascule (même jour, Jules : « j'appuie sur Option une fois pour lancer le micro, qui va toujours m'écouter,
// peu importe si je change de page ; je réappuie pour l'enlever ») : un appui bref sur Option seule allume, un autre
// éteint. Monté par le Layout, le micro reste ouvert d'une page à l'autre.
// Chaque mot entendu est comparé aux pages, dossiers et projets (src/lib/commande-vocale.js, sans IA ni serveur) : un
// dossier ou un projet trouvé seul s'ouvre aussitôt, une page après un court silence ; après un silence plus long, la
// phrase reçoit sa réponse : la question « Quel dossier ? » quand il y en a plusieurs (la réponse suivante choisit), ou
// « je n'ai pas compris ». La bulle en haut de l'écran, le texte dessous (même jour, Jules).

const APPUI_BREF_MS = 700; // Option lâchée avant : c'est un appui, pas Option tenue pour une autre touche
const SILENCE_PAGE_MS = 450; // une page s'ouvre si la phrase n'a pas bougé pendant ce temps
// Puis la phrase est finie : elle reçoit sa réponse. Assez long pour une hésitation au milieu de la phrase (16 déc. 2026,
// Jules : « peu importe ce que je dis, je n'ai pas compris » : à 1,4 s, « ouvre le dossier… de Quimper » se coupait en deux).
const SILENCE_PHRASE_MS = 2300;
const SILENCE_CHAMP_MS = 900; // un nombre dit peut encore grandir (« 30 » puis « 30 000 »)
const COUPURE_MS = 3 * 60 * 1000; // micro coupé après trois minutes sans un mot (la dictée est facturée à la minute)

export default function CommandeVocale() {
  const user = useUser();
  const actif = !EN_APERCU && user?.role === "admin";
  return actif ? <Ecoute /> : null;
}

function Ecoute() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const ici = useRef(pathname);
  ici.current = pathname;

  // Les mêmes listes que la recherche du rail (⌘K), gardées une minute.
  const projets = useQuery({ queryKey: ["recherche-projets"], queryFn: () => base44.entities.Project.list("-updated_date", 400), staleTime: 60000 });
  const dossiers = useQuery({ queryKey: ["dossiers"], queryFn: () => base44.request("GET", "/api/preanalyse/dossiers"), staleTime: 60000 });
  const cibles = useMemo(() => [
    ...(Array.isArray(dossiers.data) ? dossiers.data : dossiers.data?.dossiers || []).filter((d) => !d.archived)
      .map((d) => ({ genre: "dossier", id: d.deal_id, titre: d.titre || d.nom || d.nom_fichier || "Dossier sans nom", detail: d.ville || "" })),
    ...(projets.data || []).filter((p) => !p.archived)
      .map((p) => ({ genre: "projet", id: p.id, titre: p.titre || "Projet sans nom", detail: `${p.adresse_complete || ""} ${p.ville_secteur_champ1 || ""}` })),
  ], [projets.data, dossiers.data]);
  const listes = useRef({ cibles, projets, dossiers });
  listes.current = { cibles, projets, dossiers };

  const [allume, setAllume] = useState(false);
  const [entendu, setEntendu] = useState(""); // la phrase en cours
  const [reponse, setReponse] = useState(null); // { texte, choix? }
  // s : l'état qui vit hors du rendu. mots : les mots déjà traités de la dictée en cours ; attente : les cibles de la
  // question posée ; silence, phrase : les minuteries ; dernierMot : pour la coupure.
  const s = useRef({ allume: false, vu: [], courant: [], attente: null, silence: null, phrase: null, coupure: null, appui: null });
  const effacer = useRef(null);

  const repondre = (texte, choix = null, duree = 6000) => {
    setReponse({ texte, choix });
    clearTimeout(effacer.current);
    if (!choix) effacer.current = setTimeout(() => setReponse(null), duree);
  };

  const ouvrir = (aller) => {
    const qs = new URLSearchParams(aller.params || {}).toString();
    const chemin = createPageUrl(aller.page);
    // La page des projets lit son « ?id= » à l'arrivée : déjà dessus, on la recharge sur le projet (le micro se rallume
    // tout seul après le rechargement : sessionStorage).
    if (qs && aller.genre === "projet" && ici.current === chemin) {
      try { sessionStorage.setItem("klocka.voix", "1"); } catch { /* navigation privée */ }
      window.location.assign(`${chemin}?${qs}`);
    } else navigate(qs ? `${chemin}?${qs}` : chemin);
  };
  const ouvrirCible = (c) => ouvrir(c.genre === "dossier"
    ? { genre: "dossier", page: "Analyse", params: { deal_id: c.id } }
    : { genre: "projet", page: "AdminProjets", params: { id: c.id } });

  // Ce que la phrase demande : ouvrir, ou modifier un champ affiché (le pilote clique et écrit, src/lib/pilote-champ.js).
  const agir = (r) => {
    if (r.aller) { ouvrir(r.aller); repondre(r.dire); return; }
    if (r.modifier) {
      const t = trouverChamp(r.modifier.champ, r.modifier.brut);
      if (!t) { repondre(`Je ne vois pas de champ « ${r.modifier.champ} » sur cet écran. Ouvrez la page où il se trouve, puis redites-le.`); return; }
      if (t.verrouille) { repondre(`« ${t.libelle} » est verrouillé sur cet écran : il vient du projet. Modifiez-le dans le projet.`); return; }
      window.dispatchEvent(new CustomEvent("klocka:piloter", { detail: { tache: "champ", champ: r.modifier.champ, brut: r.modifier.brut, valeur: r.modifier.valeur, sans_annonce: true } }));
      repondre(`Je mets « ${t.libelle} » à ${r.modifier.valeur.toLocaleString("fr-FR")}.`);
    }
  };

  // La phrase est traitée : les mots suivants commencent la prochaine.
  const consommer = () => {
    const e = s.current;
    e.vu = e.courant;
    clearTimeout(e.silence); clearTimeout(e.phrase);
    setEntendu("");
  };

  const eteindre = (message = null) => {
    const e = s.current;
    if (!e.allume) return;
    e.allume = false;
    e.attente = null;
    clearTimeout(e.silence); clearTimeout(e.phrase); clearTimeout(e.coupure);
    setAllume(false); setEntendu("");
    d.current.arreter({ rapide: true });
    if (message) repondre(message); else setReponse(null);
  };
  const reveiller = () => {
    const e = s.current;
    clearTimeout(e.coupure);
    e.coupure = setTimeout(() => eteindreRef.current("Micro coupé après trois minutes sans un mot. Option pour le rallumer."), COUPURE_MS);
  };

  // La phrase finie (silence) : la réponse, ou la question.
  const finirPhrase = (seg) => {
    const e = s.current;
    if (!e.allume) return;
    if (e.attente) {
      const c = resoudreChoix(seg, e.attente);
      if (c?.annule) { e.attente = null; repondre("D'accord, je laisse."); consommer(); return; }
      if (c) { e.attente = null; ouvrirCible(c); repondre(`J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`); consommer(); return; }
    }
    const r = comprendreCommande(seg, { cibles: listes.current.cibles, final: true });
    if (r.aller || r.modifier) { e.attente = null; agir(r); }
    else if (r.choix) { e.attente = r.choix; repondre(r.dire, r.choix); }
    else if (!e.attente) repondre(r.dire);
    else repondre("Je n'ai pas compris lequel. Dites le numéro ou un mot de plus.", e.attente);
    consommer();
  };

  const entendre = (t) => {
    const e = s.current;
    if (!e.allume) return;
    // La dictée rend tout ce qui a été dit depuis qu'elle écoute : on retire le début déjà traité. Si elle a repris de
    // zéro (connexion relancée) ou réécrit le début, ce n'est plus le même début : tout le texte est nouveau.
    const mots = String(t || "").trim().split(/\s+/).filter(Boolean);
    e.courant = mots;
    const memes = e.vu.length && mots.length > e.vu.length
      && e.vu.filter((m, i) => normaliser(m) === normaliser(mots[i] || "")).length >= Math.ceil(e.vu.length * 0.8);
    const seg = (memes ? mots.slice(e.vu.length) : mots === e.vu ? [] : (mots.length <= e.vu.length && mots.every((m, i) => normaliser(m) === normaliser(e.vu[i] || ""))) ? [] : mots).join(" ");
    if (!seg) return;
    reveiller();
    setEntendu(seg);
    clearTimeout(e.silence); clearTimeout(e.phrase);
    if (demandeArret(seg)) { eteindre("Micro coupé."); return; }
    if (e.attente) {
      const c = resoudreChoix(seg, e.attente);
      if (c && !c.annule) { e.attente = null; ouvrirCible(c); repondre(`J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`); consommer(); return; }
    } else {
      const r = comprendreCommande(seg, { cibles: listes.current.cibles });
      if (import.meta.env.DEV) console.info("[voix]", JSON.stringify(seg), listes.current.cibles.length, "cibles", r);
      if (r.aller && r.sur) { agir(r); consommer(); return; }
      if (r.aller || r.modifier) e.silence = setTimeout(() => { agir(r); consommer(); }, r.modifier ? SILENCE_CHAMP_MS : SILENCE_PAGE_MS);
    }
    e.phrase = setTimeout(() => finirPhraseRef.current(seg), SILENCE_PHRASE_MS);
  };

  const dictee = useDictee({ onTexte: (t) => entendreRef.current(t) });
  const d = useRef(dictee);
  d.current = dictee;
  const entendreRef = useRef(entendre); entendreRef.current = entendre;
  const finirPhraseRef = useRef(finirPhrase); finirPhraseRef.current = finirPhrase;
  const eteindreRef = useRef(eteindre); eteindreRef.current = eteindre;
  // Essais sans micro (développement seulement) : window.__voix("ouvre le dossier du KFC") fait comme si on l'avait dit.
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__voix = (t) => entendreRef.current(t);
    return () => { delete window.__voix; };
  }, []);

  const allumer = () => {
    const e = s.current;
    if (e.allume) return;
    e.allume = true; e.vu = []; e.courant = []; e.attente = null;
    setAllume(true); setEntendu(""); setReponse(null);
    const { projets: p, dossiers: dd } = listes.current;
    if (!listes.current.cibles.length || p.isStale) { p.refetch(); dd.refetch(); }
    reveiller();
    d.current.demarrer();
  };
  const allumerRef = useRef(allumer); allumerRef.current = allumer;

  // La dictée s'arrête d'elle-même (connexion coupée, silence du navigateur) : allumé, on la relance.
  useEffect(() => {
    if (dictee.ecoute || !s.current.allume) return undefined;
    if (dictee.erreur && /micro/i.test(dictee.erreur)) { eteindreRef.current(dictee.erreur); return undefined; }
    const relance = setTimeout(() => { if (s.current.allume) { s.current.vu = []; s.current.courant = []; d.current.demarrer(); } }, 300);
    return () => clearTimeout(relance);
  }, [dictee.ecoute, dictee.erreur]);

  useEffect(() => {
    const e = s.current;
    // Rallumé après le rechargement voulu (un projet ouvert depuis la page des projets).
    try { if (sessionStorage.getItem("klocka.voix") === "1") { sessionStorage.removeItem("klocka.voix"); setTimeout(() => allumerRef.current(), 400); } } catch { /* rien */ }
    const bas = (ev) => {
      if (ev.key === "Alt" && !ev.repeat && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey) {
        e.appui = Date.now();
        if (!e.allume) prechaufferDictee(); // la connexion s'ouvre pendant l'appui : le premier mot arrive plus vite
        return;
      }
      // Une autre touche avec Option (un caractère, un raccourci) : ce n'était pas un appui pour la voix.
      e.appui = null;
      if (ev.key === "Escape" && e.allume) eteindreRef.current("Micro coupé.");
    };
    const haut = (ev) => {
      if (ev.key !== "Alt") return;
      const bref = e.appui && Date.now() - e.appui < APPUI_BREF_MS;
      e.appui = null;
      if (!bref) return;
      if (e.allume) eteindreRef.current("Micro coupé."); else allumerRef.current();
    };
    const annulerAppui = () => { e.appui = null; };
    window.addEventListener("keydown", bas, true);
    window.addEventListener("keyup", haut, true);
    window.addEventListener("pointerdown", annulerAppui, true);
    window.addEventListener("blur", annulerAppui);
    return () => {
      window.removeEventListener("keydown", bas, true);
      window.removeEventListener("keyup", haut, true);
      window.removeEventListener("pointerdown", annulerAppui, true);
      window.removeEventListener("blur", annulerAppui);
      clearTimeout(e.silence); clearTimeout(e.phrase); clearTimeout(e.coupure);
      if (e.allume) { e.allume = false; d.current.arreter({ rapide: true }); }
    };
  }, []);

  useEffect(() => () => clearTimeout(effacer.current), []);

  if (!allume && !reponse) return null;
  return createPortal(
    <div data-voix role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex flex-col items-center gap-2 px-4">
      <div className="k-verre flex max-w-[640px] items-center gap-3 rounded-full border border-bord-doux bg-panel px-4 py-2.5 text-[14px] text-encre shadow-lg duration-300 animate-in fade-in slide-in-from-top-2">
        <span className={`grid h-7 w-7 flex-none place-items-center rounded-full ${allume ? "animate-pulse bg-menthe text-fond" : "bg-ctl text-ardoise"}`}>
          <Mic className="h-3.5 w-3.5" strokeWidth={2.4} />
        </span>
        <span className={`min-w-0 truncate ${entendu ? "" : "text-ardoise"}`}>
          {entendu || (allume ? (dictee.erreur || "Je vous écoute") : "Micro coupé")}
        </span>
        {allume && !entendu && <span className="flex-none text-[12px] text-ardoise">Option pour couper</span>}
      </div>
      {reponse && (
        <div className="k-verre w-full max-w-[440px] rounded-[16px] border border-bord-doux bg-panel px-4 py-3 text-[14px] leading-5 text-encre shadow-lg duration-300 animate-in fade-in slide-in-from-top-1">
          <p className="m-0">{reponse.texte}</p>
          {reponse.choix && (
            <ol className="m-0 mt-2 list-none space-y-1 p-0">
              {reponse.choix.map((c, i) => (
                <li key={`${c.genre}-${c.id}`} className="flex gap-2">
                  <span className="w-4 flex-none text-right text-ardoise" style={{ fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                  <span className="min-w-0 truncate">{c.titre}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
