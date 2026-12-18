import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Mic } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { EN_APERCU } from "@/lib/apercu";
import { prechaufferDictee, useDictee } from "@/lib/dictee";
import { creerEcoute } from "@/lib/ecoute-vocale";
import { ecrireDirect, listerChamps, ouvrirDirect } from "@/lib/pilote-champ";
import { createPageUrl } from "@/utils";
import { CHAMPS_RECHERCHE } from "@/lib/champs-recherche";

// La commande à la voix (16 déc. 2026, Jules : « naviguer dans l'application juste en parlant » ; la touche Fn n'arrive
// pas au navigateur, Jules : « la touche Option, ça me va très bien »).
// Option en bascule (même jour, Jules : « j'appuie sur Option une fois pour lancer le micro, qui va toujours m'écouter,
// peu importe si je change de page ; je réappuie pour l'enlever ») : un appui bref sur Option seule allume, un autre
// éteint. Monté par le Layout, le micro reste ouvert d'une page à l'autre.
// La phrase finie est aiguillée (src/lib/ecoute-vocale.js) : le code fait seul les ordres évidents, Haiku comprend le
// reste, le bruit est ignoré sans carte. La bulle en haut de l'écran, la carte dessous (même jour, Jules).

const APPUI_BREF_MS = 700; // Option lâchée avant : c'est un appui, pas Option tenue pour une autre touche
const COUPURE_MS = 3 * 60 * 1000; // micro coupé après trois minutes sans un mot (la dictée est facturée à la minute)
const HAIKU_MS = 3000; // Haiku répond en 3 s, sinon rien n'est écrit (16 déc. 2026, Jules)
const SURLIGNE = ["ring-2", "ring-menthe", "rounded-md"]; // les champs entre lesquels Haiku hésite

// La page ouverte prête : ses champs, relus toutes les 150 ms, n'ont pas changé deux fois de suite (2,5 s au plus).
async function attendrePage() {
  const signature = () => listerChamps().map((c) => `${c.libelle}=${c.valeur}`).join("|");
  let avant = null;
  for (let i = 0; i < 17; i += 1) {
    await new Promise((r) => setTimeout(r, 150));
    const s = signature();
    if (s && s === avant) return;
    avant = s;
  }
}
// Les champs surlignés : ceux dont les ids sont donnés ; une liste vide les éteint tous.
function surligner(ids = []) {
  document.querySelectorAll("[data-voix-surligne]").forEach((el) => { el.classList.remove(...SURLIGNE); el.removeAttribute("data-voix-surligne"); });
  if (!ids.length) return;
  for (const c of listerChamps().filter((x) => ids.includes(x.id))) {
    const el = c.bloc || c.el;
    if (!el) continue;
    el.classList.add(...SURLIGNE);
    el.setAttribute("data-voix-surligne", "1");
  }
}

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

  // Les mêmes listes que la recherche du rail (⌘K), gardées une minute. Les projets, lus seulement quand on allume le micro
  // (allumer() les relit) : plus à chaque page ouverte (18 déc. 2026).
  const projets = useQuery({ queryKey: ["recherche-projets", "leger"], queryFn: () => base44.entities.Project.list("-updated_date", 400, undefined, CHAMPS_RECHERCHE), staleTime: 60000, enabled: false });
  const dossiers = useQuery({ queryKey: ["dossiers"], queryFn: () => base44.request("GET", "/api/preanalyse/dossiers"), staleTime: 60000, enabled: false });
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
  const [reponse, setReponse] = useState(null); // { texte, choix?, annulable? }
  // s : ce qui vit hors du rendu ici (l'appui sur Option, la coupure) ; la phrase, elle, vit dans l'écoute.
  const s = useRef({ coupure: null, appui: null });
  const effacer = useRef(null);

  // Le journal (16 déc. 2026) : la phrase entendue et ce que l'écran en a fait, pour rejouer les ratés dans le banc.
  // plus : la famille, les autres cibles (avec leur score), qui a décidé (code ou Haiku), le champ avant → après.
  const noter = (fait, plus = {}) => {
    const dit = ecoute.current?.dernier;
    if (!dit || !fait) return;
    const delai = ecoute.current.motA ? Date.now() - ecoute.current.motA : null;
    base44.request("POST", "/api/voix/journal", { body: { source: "app", ou: window.location.pathname + window.location.search, dit, fait, delai_ms: delai, ...plus } }).catch(() => {});
  };
  // La carte sous la bulle : la réponse, la question numérotée, ou l'écriture faite avec « Annuler ».
  const montrer = ({ texte, choix = null, duree = 6000, annulable = false, proposition = false }) => {
    setReponse({ texte, choix, annulable, proposition });
    clearTimeout(effacer.current);
    if (!choix) effacer.current = setTimeout(() => setReponse(null), duree);
  };
  const repondre = (texte, choix = null, duree = 6000, fait = texte, plus = {}) => {
    if (fait) noter(choix ? `${fait} [${choix.map((c) => c.titre).join(" | ")}]` : fait, plus);
    montrer({ texte, choix, duree });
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

  const eteindre = (message = null) => {
    if (!ecoute.current.allume) return;
    ecoute.current.eteindre();
    surligner([]);
    clearTimeout(s.current.coupure);
    setAllume(false); setEntendu("");
    d.current.arreter({ rapide: true });
    // « Micro coupé » : la bulle le dit déjà, sans carte en dessous (16 déc. 2026, Jules) ; elle s'efface vite.
    if (message === "Micro coupé.") repondre("", null, 1500);
    else if (message) repondre(message); else setReponse(null);
  };
  const reveiller = () => {
    clearTimeout(s.current.coupure);
    s.current.coupure = setTimeout(() => eteindreRef.current("Micro coupé après trois minutes sans un mot. Option pour le rallumer."), COUPURE_MS);
  };

  // L'écoute (src/lib/ecoute-vocale.js) : la même logique que le test des scénarios ; ici, le vrai écran.
  const ecoute = useRef(null);
  const env = useRef(null);
  env.current = {
    poser: (fn, ms) => setTimeout(fn, ms),
    oter: (id) => clearTimeout(id),
    maintenant: () => Date.now(),
    cibles: () => listes.current.cibles,
    compte: () => ({ email: user?.email || null }),
    champs: () => listerChamps(),
    ecrire: (champ, valeur) => ecrireDirect(champ, valeur),
    ouvrirChamp: async (champ) => { const el = await ouvrirDirect(champ); return el ? { ...champ, el, genre: "input" } : null; },
    champVivant: (champ) => !!champ.el?.isConnected,
    ouvrir: (aller) => ouvrir(aller),
    // L'assistant de Klocka sait rédiger une LOI (rediger_loi), mais la voix ne lui confie rien encore (16 déc. 2026,
    // Jules : « ne construis rien de nouveau pour ça ») ; dans Gmail, l'extension, elle, confie la tâche.
    confier: async () => ({ ok: false, texte: "Depuis la voix, je ne confie pas encore de tâche à l'assistant de Klocka : écrivez-la-lui, ou dites-la dans Gmail.", fait: "non confiée (Klocka)" }),
    // Haiku comprend la phrase que le code n'explique pas (server/voix-comprendre.js) : sans réponse en 3 s, rien.
    haiku: (demande) => new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), HAIKU_MS);
      base44.request("POST", "/api/voix/comprendre", { body: demande })
        .then((r) => { clearTimeout(t); resolve(r); }, () => { clearTimeout(t); resolve(null); });
    }),
    page: () => `${document.title || ""} (${window.location.pathname})`,
    dossier: () => {
      const id = new URLSearchParams(window.location.search).get("deal_id") || new URLSearchParams(window.location.search).get("id");
      return id ? listes.current.cibles.find((c) => c.id === id)?.titre || "" : "";
    },
    // Le dossier (Analyse ?deal_id=) ou le projet (AdminProjets ?id=) ouvert : la voix n'écrit que dans celui qui est visé.
    dossierOuvert: () => {
      const q = new URLSearchParams(window.location.search);
      return q.get("deal_id") || (/AdminProjets/i.test(window.location.pathname) ? q.get("id") : null) || null;
    },
    // Après une ouverture : la page a changé d'adresse et ses champs ne bougent plus (2,5 s au plus).
    attendrePage: () => attendrePage(),
    surligner: (ids) => surligner(ids),
    montrer: (o) => montrer(o),
    effacer: () => { clearTimeout(effacer.current); setReponse(null); },
    noter: (fait, trace) => noter(fait, trace),
    entendu: (seg) => setEntendu(seg),
    arreter: (message) => eteindreRef.current(message),
    reveiller: () => reveiller(),
  };
  if (!ecoute.current) {
    // Chaque appel passe par env.current : l'écoute voit toujours le dernier rendu (listes, navigation, utilisateur).
    ecoute.current = creerEcoute(Object.fromEntries(Object.keys(env.current).map((k) => [k, (...a) => env.current[k](...a)])));
  }

  const dictee = useDictee({ onTexte: (t) => ecoute.current.entendre(t) });
  const d = useRef(dictee);
  d.current = dictee;
  const eteindreRef = useRef(eteindre); eteindreRef.current = eteindre;
  // Essais sans micro (développement seulement) : window.__voix("ouvre le dossier du KFC") fait comme si on l'avait dit.
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__voix = (t) => ecoute.current.entendre(t);
    window.__voixChamps = () => listerChamps().map(({ id, libelle, valeur, unite, verrouille }) => ({ id, libelle, valeur, unite, verrouille }));
    return () => { delete window.__voix; delete window.__voixChamps; };
  }, []);

  const allumer = () => {
    if (ecoute.current.allume) return;
    ecoute.current.allumer();
    setAllume(true); setEntendu(""); setReponse(null);
    const { projets: p, dossiers: dd } = listes.current;
    if (!listes.current.cibles.length || p.isStale) { p.refetch(); dd.refetch(); }
    reveiller();
    d.current.demarrer();
  };
  const allumerRef = useRef(allumer); allumerRef.current = allumer;

  // La dictée s'arrête d'elle-même (connexion coupée, silence du navigateur) : allumé, on la relance.
  useEffect(() => {
    if (dictee.ecoute || !ecoute.current.allume) return undefined;
    if (dictee.erreur && /micro/i.test(dictee.erreur)) { eteindreRef.current(dictee.erreur); return undefined; }
    const relance = setTimeout(() => { if (ecoute.current.allume) { ecoute.current.repartir(); d.current.demarrer(); } }, 300);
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
        if (!ecoute.current.allume) prechaufferDictee(); // la connexion s'ouvre pendant l'appui : le premier mot arrive plus vite
        return;
      }
      // Une autre touche avec Option (un caractère, un raccourci) : ce n'était pas un appui pour la voix.
      e.appui = null;
      if (ev.key === "Escape" && ecoute.current.allume) eteindreRef.current("Micro coupé.");
    };
    const haut = (ev) => {
      if (ev.key !== "Alt") return;
      const bref = e.appui && Date.now() - e.appui < APPUI_BREF_MS;
      e.appui = null;
      if (!bref) return;
      if (ecoute.current.allume) eteindreRef.current("Micro coupé."); else allumerRef.current();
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
      clearTimeout(e.coupure);
      if (ecoute.current.allume) { ecoute.current.eteindre(); d.current.arreter({ rapide: true }); }
    };
  }, []);

  useEffect(() => () => clearTimeout(effacer.current), []);

  // La caméra parle à la voix (18 déc. 2026, src/components/pilote/LecteurLevres.jsx) : une phrase lue sur les lèvres
  // est traitée comme dite ; « Micro » allume ou coupe le micro.
  useEffect(() => {
    const dire = (ev) => { ecoute.current.phrase(ev.detail?.texte); };
    const micro = () => { if (ecoute.current.allume) eteindreRef.current("Micro coupé."); else allumerRef.current(); };
    window.addEventListener("klocka-dire", dire);
    window.addEventListener("klocka-micro", micro);
    return () => { window.removeEventListener("klocka-dire", dire); window.removeEventListener("klocka-micro", micro); };
  }, []);

  if (!allume && !reponse) return null;
  // La bulle du micro : micro allumé, ou « Micro coupé » ; une phrase lue sur les lèvres n'a que sa carte.
  return createPortal(
    <div data-voix role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex flex-col items-center gap-2 px-4">
      {(allume || !reponse?.texte) && (
        <div className="k-verre flex max-w-[640px] items-center gap-3 rounded-full border border-bord-doux bg-panel px-4 py-2.5 text-[14px] text-encre shadow-lg duration-300 animate-in fade-in slide-in-from-top-2">
          <span className={`grid h-7 w-7 flex-none place-items-center rounded-full ${allume ? "animate-pulse bg-menthe text-fond" : "bg-ctl text-ardoise"}`}>
            <Mic className="h-3.5 w-3.5" strokeWidth={2.4} />
          </span>
          <span className={`min-w-0 truncate ${entendu ? "" : "text-ardoise"}`}>
            {entendu || (allume ? (dictee.erreur || "Je vous écoute") : "Micro coupé")}
          </span>
          {allume && !entendu && <span className="flex-none text-[12px] text-ardoise">Option pour couper</span>}
        </div>
      )}
      {(reponse?.texte || reponse?.choix) && (
        <div className="k-verre w-full max-w-[440px] rounded-[16px] border border-bord-doux bg-panel px-4 py-3 text-[14px] leading-5 text-encre shadow-lg duration-300 animate-in fade-in slide-in-from-top-1">
          <p className="m-0">
            {reponse.texte}
            {reponse.proposition && (
              <>
                <span className="text-ardoise"> · </span>
                <button type="button" onClick={() => { setReponse(null); ecoute.current.accepter(); }} className="pointer-events-auto font-medium text-encre underline decoration-bord-vif underline-offset-2 hover:decoration-encre">Oui</button>
              </>
            )}
            {reponse.annulable && (
              <>
                <span className="text-ardoise"> · </span>
                <button type="button" onClick={() => { setReponse(null); ecoute.current.annuler(); }} className="pointer-events-auto font-medium text-encre underline decoration-bord-vif underline-offset-2 hover:decoration-encre">Annuler</button>
              </>
            )}
          </p>
          {reponse.choix && (
            <ol className="m-0 mt-2 list-none space-y-1 p-0">
              {reponse.choix.map((c, i) => (
                <li key={`${i}-${c.titre}`} className="flex gap-2">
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
