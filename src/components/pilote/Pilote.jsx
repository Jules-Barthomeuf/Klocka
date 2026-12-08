import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Square, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { EN_APERCU } from "@/lib/apercu";
import { Arret, creerGestes } from "@/lib/pilote-gestes";
import { ecrireOffre, finirSansEcran } from "@/lib/pilote-offre";
import { laisserEnAttente, verserDataRoom } from "@/lib/pilote-dataroom";
import "./pilote.css";

// Le pilote (7 déc. 2026, Jules : « je veux le voir exécuter des tâches, c'est ça le rendu magique » ; « qu'on puisse
// l'utiliser dans l'application elle-même »). Le chat comprend la demande, puis l'écran travaille tout seul : un curseur
// va d'un bouton à l'autre et écrit dans la page. En bas, ce qu'il fait et « Arrêter » (Échap aussi). Posé par le Layout,
// il reste d'une page à l'autre. Une tâche s'ajoute dans TACHES ; on la lance par l'événement « klocka:piloter ».

const TACHES = {
  offre: { faire: ecrireOffre, secours: finirSansEcran, secouru: "L'offre est enregistrée, mais je n'ai pas pu la remplir à l'écran." },
  dataroom: { faire: verserDataRoom, secours: laisserEnAttente, secouru: "Les pièces sont dans le Drive, pas encore dans la Data Room : « Importer depuis Google Drive »." },
};

const REPOS = { etat: null, annonce: false, texte: "", x: 0, y: 0, clic: false, cadre: null };

export default function Pilote() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [s, setS] = useState(REPOS);
  const controleur = useRef(null);
  const aller = useRef(navigate);
  aller.current = navigate;

  useEffect(() => {
    if (EN_APERCU) return undefined;
    const lancer = async (e) => {
      const plan = e.detail || {};
      const tache = TACHES[plan.tache];
      if (!tache || controleur.current) return;
      const c = new AbortController();
      controleur.current = c;
      const maj = (patch) => setS((avant) => ({ ...avant, ...patch }));
      setS({ ...REPOS, etat: "marche", annonce: true, texte: "Je m'en occupe", x: window.innerWidth / 2, y: window.innerHeight * 0.62 });
      const outils = {
        gestes: creerGestes({ signal: c.signal, montrer: maj }),
        dire: (texte) => maj({ texte }),
        aller: (adresse) => aller.current(adresse),
        requete: (methode, adresse, options) => base44.request(methode, adresse, options),
        relire: (queryKey) => queryClient.invalidateQueries({ queryKey }),
      };
      try {
        // L'annonce d'abord, en grand : on comprend que l'écran va bouger tout seul.
        await outils.gestes.pause(1700);
        maj({ annonce: false });
        await outils.gestes.pause(250);
        const fin = await tache.faire(plan, outils);
        maj({ etat: "fini", texte: fin, cadre: null });
      } catch (err) {
        if (err instanceof Arret) maj({ etat: "arrete", texte: "Arrêté. Ce qui est déjà écrit est gardé.", cadre: null });
        else {
          console.warn("[pilote]", err);
          let texte = `${err?.message || "La page n'a pas répondu."}`;
          try { await tache.secours(plan, outils); texte = `${tache.secouru} ${texte}`; } catch { texte = `Je n'ai pas pu finir. ${texte}`; }
          maj({ etat: "echec", texte, cadre: null });
        }
      } finally { controleur.current = null; }
    };
    window.addEventListener("klocka:piloter", lancer);
    return () => { window.removeEventListener("klocka:piloter", lancer); controleur.current?.abort(); };
  }, [queryClient]);

  // L'extension a ouvert Klocka sur une tâche (« ?piloter= ») : on prend ce qu'il faut écrire, une fois, et on commence.
  const { pathname, search } = useLocation();
  const prise = useRef(null);
  // « Oui, dans la plateforme » (8 déc. 2026) : l'extension ouvre le dossier sur l'import qui attend (« ?verser=1 »).
  useEffect(() => {
    const p = new URLSearchParams(search);
    const deal = p.get("deal_id");
    if (EN_APERCU || p.get("verser") !== "1" || !deal || prise.current === `verser:${deal}`) return;
    prise.current = `verser:${deal}`;
    p.delete("verser");
    aller.current({ pathname, search: p.toString() }, { replace: true });
    window.dispatchEvent(new CustomEvent("klocka:piloter", { detail: { tache: "dataroom", deal_id: deal } }));
  }, [pathname, search]);
  useEffect(() => {
    const id = EN_APERCU ? null : new URLSearchParams(search).get("piloter");
    if (!id || prise.current === id) return;
    prise.current = id;
    const reste = new URLSearchParams(search);
    reste.delete("piloter");
    aller.current({ pathname, search: reste.toString() }, { replace: true });
    base44.request("POST", `/api/offres/${encodeURIComponent(id)}/pilote`)
      .then((r) => { if (r?.plan) window.dispatchEvent(new CustomEvent("klocka:piloter", { detail: r.plan })); else aller.current(`/Offres?loi=${encodeURIComponent(id)}`); })
      .catch(() => aller.current(`/Offres?loi=${encodeURIComponent(id)}`));
  }, [pathname, search]);

  const marche = s.etat === "marche";
  // Les fenêtres qui s'ouvrent d'elles-mêmes (record de l'équipe, récaps) attendent qu'il ait fini.
  useEffect(() => {
    if (!s.etat) return undefined;
    document.documentElement.dataset.pilote = "1";
    return () => { delete document.documentElement.dataset.pilote; };
  }, [s.etat]);
  // Pendant qu'il travaille, le clavier ne va pas dans la page ; Échap l'arrête.
  useEffect(() => {
    if (!marche) return undefined;
    const clavier = (e) => {
      if (!e.isTrusted) return;
      if (e.key === "Escape") controleur.current?.abort();
      else if (e.target?.closest?.(".pilote-barre") || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", clavier, true);
    return () => window.removeEventListener("keydown", clavier, true);
  }, [marche]);
  // Fini, la barre s'en va d'elle-même ; un échec reste jusqu'à la croix.
  useEffect(() => {
    if (s.etat !== "fini" && s.etat !== "arrete") return undefined;
    const t = setTimeout(() => setS(REPOS), s.etat === "fini" ? 9000 : 3500);
    return () => clearTimeout(t);
  }, [s.etat]);

  if (!s.etat) return null;
  return createPortal(
    <div className="pilote" data-etat={s.etat}>
      {marche && <div className="pilote-voile" aria-hidden="true" />}
      {marche && s.cadre && <div className="pilote-cadre" aria-hidden="true" style={{ left: s.cadre.left - 5, top: s.cadre.top - 4, width: s.cadre.width + 10, height: s.cadre.height + 8 }} />}
      {marche && !s.annonce && (
        <div className="pilote-curseur" aria-hidden="true" style={{ transform: `translate3d(${s.x}px, ${s.y}px, 0)` }}>
          <span className={`pilote-onde ${s.clic ? "pilote-onde--clic" : ""}`} />
          <svg width="24" height="26" viewBox="0 0 24 26" className={s.clic ? "pilote-fleche pilote-fleche--clic" : "pilote-fleche"}>
            <path d="M3 2.5 20.5 12 12.6 14.2 8.6 22Z" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </div>
      )}
      {marche && s.annonce && (
        <div className="pilote-annonce">
          <p className="m-0 font-titre text-[30px] font-medium leading-[1.2] tracking-[-0.01em] text-encre">Klocka prend le contrôle de votre écran</p>
          <p className="m-0 mt-2 text-[15px] text-ardoise">Échap pour l'arrêter à tout moment.</p>
        </div>
      )}
      <div className="pilote-barre" role="status" aria-live="polite">
        {marche ? <span className="pilote-point" aria-hidden="true" /> : s.etat === "fini" ? <Check className="h-4 w-4 flex-none text-encre" aria-hidden="true" /> : null}
        <span className="min-w-0 text-[14px] leading-[1.4] text-encre">
          {marche && <span className="mr-2 text-ardoise">Klocka contrôle l'écran</span>}
          <span key={s.texte} className="duration-300 animate-in fade-in-0">{s.texte}</span>
        </span>
        {marche ? (
          <button type="button" onClick={() => controleur.current?.abort()} title="Arrêter (Échap)"
            className="inline-flex h-8 flex-none items-center gap-1.5 rounded-full bg-ctl px-3 text-[13px] text-encre hover:bg-relief">
            <Square className="h-3 w-3" fill="currentColor" aria-hidden="true" />Arrêter
          </button>
        ) : (
          <button type="button" onClick={() => setS(REPOS)} aria-label="Fermer" title="Fermer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}>
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
