import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Mic } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { EN_APERCU } from "@/lib/apercu";
import { prechaufferDictee, useDictee } from "@/lib/dictee";
import { candidatsChamp, comprendreCommande, demandeArret, familleDe, meilleurChamp, nombreSeul, normaliser, resoudreChoix } from "@/lib/commande-vocale";
import { ecrireDirect, listerChamps, ouvrirDirect } from "@/lib/pilote-champ";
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
const SILENCE_FIN_MS = 1200; // un dossier, un projet : la phrase finie (« le dossier de… » ne s'ouvre pas au milieu)
const COUPURE_MS = 3 * 60 * 1000; // micro coupé après trois minutes sans un mot (la dictée est facturée à la minute)

export default function CommandeVocale() {
  const user = useUser();
  const actif = !EN_APERCU && user?.role === "admin";
  return actif ? <Ecoute /> : null;
}

function Ecoute() {
  const user = useUser();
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
  const s = useRef({ allume: false, arme: null, vu: [], courant: [], attente: null, silence: null, phrase: null, coupure: null, appui: null });
  const effacer = useRef(null);

  // Le journal (16 déc. 2026) : la phrase entendue et ce que l'écran en a fait, pour rejouer les ratés dans le banc.
  // plus : la famille, les autres cibles (avec leur score), qui a décidé (code ou Haiku), le champ avant → après.
  const noter = (fait, plus = {}) => {
    const dit = s.current.dernier;
    if (!dit || !fait) return;
    const delai = s.current.motA ? Date.now() - s.current.motA : null;
    base44.request("POST", "/api/voix/journal", { body: { source: "app", ou: window.location.pathname + window.location.search, dit, fait, delai_ms: delai, ...plus } }).catch(() => {});
  };
  const repondre = (texte, choix = null, duree = 6000, fait = texte, plus = {}) => {
    if (fait) noter(choix ? `${fait} [${choix.map((c) => c.titre).join(" | ")}]` : fait, plus);
    setReponse({ texte, choix });
    clearTimeout(effacer.current);
    if (!choix) effacer.current = setTimeout(() => setReponse(null), duree);
  };

  const ouvrir = (aller) => {
    // Un site hors de Klocka (MyNotary) : dans le même onglet ; un nouvel onglet ouvert sans clic serait bloqué.
    if (aller.genre === "site") { window.location.assign(aller.url); return; }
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

  // Ce que la phrase demande : ouvrir, ou modifier un champ affiché. Le champ, Haiku le choisit parmi ceux de l'écran
  // (16 déc. 2026, Jules : « modifie le loyer à 50 000 € » avait modifié l'indexation) ; le code vérifie, le pilote écrit.
  const agir = async (r, phrase) => {
    const trace = { famille: familleDe(r), decideur: "code", cibles: r.candidats || [] };
    if (r.aller) {
      const ou = r.aller.url || `${r.aller.page}${r.aller.params && Object.keys(r.aller.params).length ? `?${new URLSearchParams(r.aller.params)}` : ""}`;
      repondre(r.dire, null, 6000, `${r.dire} → ${ou}`, trace);
      ouvrir(r.aller);
      return;
    }
    if (!r.modifier) return;
    const champs = listerChamps();
    const libres = champs.filter((c) => !c.verrouille);
    if (!libres.length) { repondre(champs.length ? "Les champs de cet écran sont verrouillés." : "Je ne vois aucun champ à modifier sur cet écran.", null, 6000, undefined, trace); return; }
    if (r.modifier.champ) trace.cibles = candidatsChamp(r.modifier.champ, r.modifier.brut, libres).slice(0, 6).map((n) => ({ libelle: n.c.libelle, score: Math.round(n.note * 100) / 100 }));
    // D'abord sans IA, tout de suite ; Haiku seulement si aucun libellé ne ressemble, et il choisit toujours.
    let cible = r.modifier.champ ? meilleurChamp(r.modifier.champ, r.modifier.brut, libres) : null;
    let valeur = r.modifier.valeur ?? null;
    // Le seul champ qui ressemble est verrouillé (le loyer qui vient du projet) : on le dit, plutôt que d'en écrire un autre.
    if (!cible && r.modifier.champ) {
      const proche = meilleurChamp(r.modifier.champ, r.modifier.brut, champs.map((c) => ({ ...c, verrouille: false })));
      const tous = proche && champs.find((c) => c.id === proche.id);
      if (tous?.verrouille) { const t = `« ${tous.libelle} » est verrouillé ici : il vient du projet, modifiez-le dans le projet.`; repondre(t, null, 6000, t, trace); return; }
    }
    if (!cible) {
      trace.decideur = "haiku";
      try {
        const res = await base44.request("POST", "/api/voix/champ", { body: { phrase, champs: libres.map(({ id, libelle, valeur: v, unite }) => ({ id, libelle, valeur: v, unite })) } });
        cible = res?.id && libres.find((c) => c.id === res.id);
        if (res?.valeur !== undefined && res?.valeur !== null && valeur === null) valeur = res.valeur;
        if (!cible) { const t = res?.dire || "Je n'ai pas trouvé le champ."; repondre(t, null, 6000, t, trace); return; }
      } catch (err) { const t = err?.message || "Le serveur n'a pas répondu."; repondre(t, null, 6000, `Erreur : ${t}`, trace); return; }
    }
    try {
      if (valeur === null) {
        // Le chiffre cliqué devient un champ texte : c'est lui qui attend le nombre.
        const ouvert = await ouvrirDirect(cible);
        s.current.arme = { cible: ouvert ? { ...cible, el: ouvert, genre: "input" } : cible, jusque: Date.now() + 30000 };
        const t = `${cible.libelle} : dites la valeur.`;
        repondre(t, null, 6000, t, { ...trace, champ: { libelle: cible.libelle, avant: cible.valeur ?? null, apres: null } });
      } else {
        await ecrireDirect(cible, valeur);
        s.current.arme = null;
        const t = `${cible.libelle} : ${typeof valeur === "number" ? valeur.toLocaleString("fr-FR") : valeur}.`;
        repondre(t, null, 6000, t, { ...trace, champ: { libelle: cible.libelle, avant: cible.valeur ?? null, apres: valeur } });
      }
    } catch (err) { const t = err?.message || "Je n'ai pas pu écrire."; repondre(t, null, 6000, `Erreur : ${t}`, { ...trace, champ: { libelle: cible.libelle, avant: cible.valeur ?? null, apres: null } }); }
  };
  // Un nombre dit seul juste après « modifie le loyer » : il va dans le champ ouvert.
  const remplirArme = (seg) => {
    const a = s.current.arme;
    if (!a || Date.now() > a.jusque || !a.cible.el.isConnected) return false;
    const n = nombreSeul(seg);
    if (n === null) return false;
    s.current.arme = null;
    const trace = { famille: "champ", decideur: "code", champ: { libelle: a.cible.libelle, avant: a.cible.valeur ?? null, apres: n } };
    ecrireDirect(a.cible, n).then(() => { const t = `${a.cible.libelle} : ${n.toLocaleString("fr-FR")}.`; repondre(t, null, 6000, t, trace); }).catch((err) => { const t = err?.message || "Je n'ai pas pu écrire."; repondre(t, null, 6000, `Erreur : ${t}`, { ...trace, champ: { ...trace.champ, apres: null } }); });
    return true;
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
    // « Micro coupé » : la bulle le dit déjà, sans carte en dessous (16 déc. 2026, Jules) ; elle s'efface vite.
    if (message === "Micro coupé.") repondre("", null, 1500);
    else if (message) repondre(message); else setReponse(null);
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
      if (c?.annule) { e.attente = null; repondre("D'accord, je laisse.", null, 6000, undefined, { famille: "choix", decideur: "code" }); consommer(); return; }
      if (c) { e.attente = null; ouvrirCible(c); const t = `J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`; repondre(t, null, 6000, t, { famille: "choix", decideur: "code" }); consommer(); return; }
    }
    const r = comprendreCommande(seg, { cibles: listes.current.cibles, final: true, compte: { email: user?.email || null } });
    const trace = { famille: familleDe(r), decideur: "code", cibles: r.candidats || [] };
    if (r.aller || r.modifier) { e.attente = null; agir(r, seg); }
    // « Mets les documents dans le Drive » : c'est l'extension qui lit le mail ouvert.
    else if (r.mission) repondre("Cela se fait depuis le mail : dites-le dans Gmail, l'extension Klocka s'en occupe.", null, 6000, undefined, trace);
    else if (r.choix) { e.attente = r.choix; repondre(r.dire, r.choix, 6000, r.dire, trace); }
    else if (!e.attente) repondre(r.dire, null, 6000, r.dire, trace);
    else repondre("Je n'ai pas compris lequel. Dites le numéro ou un mot de plus.", e.attente, 6000, undefined, { famille: "choix", decideur: "code" });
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
    e.dernier = seg;
    e.motA = Date.now(); // le dernier mot reçu : le journal mesure le délai jusqu'à l'action
    if (demandeArret(seg)) { eteindre("Micro coupé."); return; }
    if (s.current.arme && nombreSeul(seg) !== null) {
      e.silence = setTimeout(() => { if (remplirArme(seg)) consommer(); }, SILENCE_CHAMP_MS);
      e.phrase = setTimeout(() => finirPhraseRef.current(seg), SILENCE_PHRASE_MS);
      return;
    }
    if (e.attente) {
      const c = resoudreChoix(seg, e.attente);
      if (c && !c.annule) e.silence = setTimeout(() => { e.attente = null; ouvrirCible(c); const t = `J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`; repondre(t, null, 6000, t, { famille: "choix", decideur: "code" }); consommer(); }, SILENCE_FIN_MS);
    } else {
      const r = comprendreCommande(seg, { cibles: listes.current.cibles, compte: { email: user?.email || null } });
      if (import.meta.env.DEV) console.info("[voix]", JSON.stringify(seg), listes.current.cibles.length, "cibles", r);
      if (r.aller && r.sur) { agir(r, seg); consommer(); return; }
      if (r.aller || r.modifier) e.silence = setTimeout(() => { agir(r, seg); consommer(); }, r.fin ? SILENCE_FIN_MS : r.modifier || r.long ? SILENCE_CHAMP_MS : SILENCE_PAGE_MS);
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
    window.__voixChamps = () => listerChamps().map(({ id, libelle, valeur, unite, verrouille }) => ({ id, libelle, valeur, unite, verrouille }));
    return () => { delete window.__voix; delete window.__voixChamps; };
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
    // Ouvert par la voix de l'extension (« ?voix=1 », extensions/klocka/voix.js) : le micro continue ici.
    const p = new URLSearchParams(window.location.search);
    if (p.get("voix") === "1") {
      p.delete("voix");
      const reste = p.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${reste ? `?${reste}` : ""}${window.location.hash}`);
      setTimeout(() => allumerRef.current(), 400);
    }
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
      {(reponse?.texte || reponse?.choix) && (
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
