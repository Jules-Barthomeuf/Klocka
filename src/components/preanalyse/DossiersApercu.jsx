import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { createPageUrl } from "@/utils";
import Chiffre from "@/components/socle/Chiffre";
import { PointNouveau } from "@/components/conversations/DossiersMandataire";
import { nomEtSous } from "@/components/preanalyse/CarteDossier";
import { estEcarte } from "@/lib/dossiers-architecture";
import { ilYa, montant, pourcent } from "@/lib/chiffres";
import { prixDe, responsablesDe, rendementDe, villeDe } from "@/lib/liste-dossiers";

// La page Dossiers en deux moitiés (6 déc. 2026, Jules : « la liste à gauche, un tableau comme dans l'analyse ; à droite
// une preview du dossier, à la dernière page vue ; moitié-moitié ») : à gauche, le tableau de l'Analyse (sans carte, un
// filet par ligne, une ligne sur deux teintée), les dossiers ouverts le plus récemment d'abord (l'ordre du serveur). Puis
// (même jour, Jules : « l'aperçu en passant la souris ; la personne d'abord, avec sa photo, puis le dossier ») : les
// colonnes Personne, Dossier, Prix, Rdt ; le survol d'une ligne montre son aperçu, un clic ouvre le dossier. À droite,
// sur toute la hauteur, le dossier lui-même, chargé dans un cadre en mode aperçu (`?apercu=1`, lib/apercu.js) et réduit
// pour garder la mise en page d'un grand écran : il s'ouvre sur la dernière page vue par l'équipe, sans compter comme
// une ouverture.

// La page montrée telle qu'on la voit sur un ordinateur (6 déc. 2026, Jules : « mettre la bonne page, sans déformer ni
// revoir le layout ») : 1 440 px de large, réduite à la largeur de l'aperçu.
const LARGEUR_PAGE = 1440;
const COLONNES = "grid-cols-[128px_minmax(0,1fr)_104px_64px_32px]";
// Le survol ne charge l'aperçu qu'une fois la souris posée : traverser la liste ne charge pas dix dossiers.
const DELAI_SURVOL = 70;

/** La personne qui s'occupe du dossier : sa photo (celle de la Prospection) ou son initiale, et son prénom. */
function Personne({ noms, photos }) {
  const premier = noms[0] || null;
  const photo = premier ? photos?.[premier.toLowerCase()] : null;
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-ctl text-[12px] font-medium text-encre">
        {photo ? <img src={photo} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : premier ? premier[0].toUpperCase() : "?"}
      </span>
      <span className={`min-w-0 truncate text-[14px] ${premier ? "text-encre" : "text-ardoise"}`}>{premier || "Personne"}{noms.length > 1 ? ` +${noms.length - 1}` : ""}</span>
    </span>
  );
}

/**
 * L'aperçu, un écran fixe (6 déc. 2026, Jules : « on ne peut pas toucher ni modifier ; il ne faut pas que ça charge ;
 * c'est très lent au survol ») : deux cadres seulement, démarrés une fois. L'un est montré ; l'autre, caché, va au dossier
 * survolé comme un clic dans l'application (sans redémarrer, App.jsx, PiloteApercu), et prend la place du premier dès
 * qu'il se dit prêt ; jusque-là, l'écran ne bouge pas. Au repos, le cadre caché va d'avance au voisin de la ligne choisie.
 * Aucun clic ne passe dans les cadres. `projet` : l'identifiant est celui d'un projet, montré tel que le client le voit
 * (page Projets, 7 déc. 2026) ; `donnees(id)` : ce projet déjà lu par la page, donné au cadre.
 */
export function Apercu({ dealId, avance = [], projet = false, donnees = null }) {
  const boite = useRef(null);
  const refs = [useRef(null), useRef(null)];
  const [taille, setTaille] = useState({ l: 0, h: 0 });
  // Chaque cadre : son adresse de départ (fixée une fois), le dossier qu'il montre, s'il est prêt.
  const [cadres, setCadres] = useState([{ src: null, id: null, pret: false }, { src: null, id: null, pret: false }]);
  const [visible, setVisible] = useState(0);
  const cadresVus = useRef(cadres);
  cadresVus.current = cadres;
  const voulu = useRef(dealId);
  voulu.current = dealId;
  useLayoutEffect(() => {
    const el = boite.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const mesurer = () => setTaille((t) => (t.l === el.clientWidth && t.h === el.clientHeight ? t : { l: el.clientWidth, h: el.clientHeight }));
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    mesurer();
    return () => ro.disconnect();
  }, []);
  const adresse = (id) => (projet ? `${createPageUrl("ProjetDetail")}?id=${encodeURIComponent(id)}&apercu=1` : `${window.location.pathname}?deal_id=${encodeURIComponent(id)}&apercu=1`);
  const donneesVues = useRef(donnees);
  donneesVues.current = donnees;
  const aller = (i, id) => refs[i].current?.contentWindow?.postMessage({ klocka: "apercu-aller", deal_id: id, projet, donnees: donneesVues.current?.(id) || null }, window.location.origin);
  const envoyer = (i, id) => {
    setCadres((c) => c.map((x, k) => (k !== i ? x : x.src ? { ...x, id, pret: false } : { src: adresse(id), id, pret: false })));
    // Un cadre réveillé d'avance qui n'écoute pas encore recevra le projet à son « je t'écoute » (plus bas).
    if (cadres[i].src && cadres[i].ecoute !== false) aller(i, id);
  };
  // Les projets (18 déc. 2026, Jules, par son clone : « les projets chargent pas vite ») : le premier cadre démarre dès
  // l'ouverture de la page, sans projet, pendant que la liste se lit ; il dit quand il écoute, et le projet choisi lui
  // est envoyé sans redémarrer. Avant, il ne démarrait qu'une fois la liste lue.
  useEffect(() => {
    if (!projet || !taille.l || cadres[0].src || cadres[1].src) return;
    setCadres((c) => [{ src: `${createPageUrl("ProjetDetail")}?apercu=1&veille=1`, id: null, pret: false, ecoute: false }, c[1]]);
  }, [projet, taille.l, cadres]);
  // « Prêt » : le message du cadre ; le cadre qui montre le dossier voulu passe devant.
  useEffect(() => {
    const recu = (e) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.klocka === "apercu-veille") {
        const i = refs.findIndex((r) => r.current?.contentWindow === e.source);
        if (i < 0) return;
        const x = cadresVus.current[i];
        setCadres((c) => c.map((y, k) => (k === i ? { ...y, ecoute: true } : y)));
        if (x?.id) aller(i, x.id);
        return;
      }
      if (e.data?.klocka !== "apercu-pret") return;
      const i = refs.findIndex((r) => r.current?.contentWindow === e.source);
      if (i < 0) return;
      setCadres((c) => c.map((x, k) => (k === i && x.id === e.data.deal_id ? { ...x, pret: true } : x)));
    };
    window.addEventListener("message", recu);
    return () => window.removeEventListener("message", recu);
  }, []);
  // Le dossier voulu : déjà montré, prêt dans l'autre cadre (on bascule), ou envoyé à l'autre cadre.
  useEffect(() => {
    if (!dealId || !taille.l) return;
    const i = cadres.findIndex((x) => x.id === dealId);
    if (i >= 0) { if (cadres[i].pret && i !== visible) setVisible(i); return; }
    // Le cadre réveillé d'avance, encore sans projet, d'abord.
    const enVeille = cadres.findIndex((x) => x.src && !x.id);
    const libre = enVeille >= 0 ? enVeille : cadres[visible].src ? 1 - visible : visible;
    envoyer(libre, dealId);
  }, [dealId, taille.l, cadres, visible]);
  // Au repos, le cadre caché va au voisin (la souris y passe ensuite).
  useEffect(() => {
    const cache = 1 - visible;
    const montre = cadres[visible];
    if (!montre.pret || montre.id !== voulu.current) return;
    if (cadres[cache].src && !cadres[cache].pret) return;
    const suivant = avance.find((id) => id !== montre.id);
    if (suivant && cadres[cache].id !== suivant) envoyer(cache, suivant);
  }, [cadres, visible, avance]);
  const echelle = taille.l ? taille.l / LARGEUR_PAGE : 1;
  const rien = !cadres.some((x) => x.pret);
  return (
    <div ref={boite} className={`relative h-full overflow-hidden rounded-carte bg-fond ${projet ? "" : "border border-card-border"}`}>
      {taille.l > 0 && cadres.map((x, i) => x.src && (
        <iframe key={i} ref={refs[i]} title={projet ? "Aperçu du projet" : "Aperçu du dossier"} tabIndex={-1} aria-hidden={i !== visible} src={x.src}
          data-montre={x.id || ""}
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0 transition-opacity duration-100"
          style={{ width: LARGEUR_PAGE, height: taille.h / echelle, transform: `scale(${echelle})`, opacity: i === visible && x.pret ? 1 : 0 }} />
      ))}
      {rien && <div className="absolute inset-0 grid place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ardoise" /></div>}
    </div>
  );
}

export default function DossiersApercu({ dossiers, photos = {}, entete = null, pied = null, onOuvrir, onSurvol, onFin = null, menu = null }) {
  const [choisi, setChoisi] = useState(() => dossiers.find((d) => !d.demo)?.deal_id || null);
  const minuterie = useRef(null);
  // La liste change (filtre, recherche, page) : on garde le choix s'il y est encore, sinon le premier.
  useEffect(() => {
    if (!dossiers.some((d) => d.deal_id === choisi)) setChoisi(dossiers.find((d) => !d.demo)?.deal_id || null);
  }, [dossiers, choisi]);
  useEffect(() => () => clearTimeout(minuterie.current), []);
  const survoler = (d) => {
    onSurvol?.(d);
    clearTimeout(minuterie.current);
    if (!d.demo && d.deal_id !== choisi) minuterie.current = setTimeout(() => setChoisi(d.deal_id), DELAI_SURVOL);
  };
  const courant = dossiers.find((d) => d.deal_id === choisi) || null;
  // À préparer d'avance (6 déc. 2026, Jules : « c'est très lent au survol ») : les voisins de la ligne choisie d'abord
  // (la souris y passe ensuite), puis les premiers de la liste.
  const reels = dossiers.filter((d) => !d.demo);
  const ici = reels.findIndex((d) => d.deal_id === choisi);
  const avance = [reels[ici + 1], reels[ici - 1]].filter(Boolean).map((d) => d.deal_id);
  return (
    <div className="grid grid-cols-2 gap-6 max-lg:grid-cols-1" style={{ height: "calc(100dvh - 124px)", minHeight: 560 }}>
      <div className="flex min-h-0 flex-col">
        {entete}
        <div className="min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-width:thin]" onMouseLeave={() => clearTimeout(minuterie.current)}
          onScroll={(e) => { const el = e.currentTarget; if (onFin && el.scrollHeight - el.scrollTop - el.clientHeight < 400) onFin(); }}>
          <div className={`grid ${COLONNES} items-center gap-3 px-4 pb-2 text-[12.5px] text-ardoise`}>
            <span>Personne</span><span>Dossier</span><span className="text-right">Prix</span><span className="text-right">Rdt</span><span aria-hidden />
          </div>
          {dossiers.map((d, i) => {
            const { nom } = nomEtSous(d.titre || d.nom_fichier || d.deal_id);
            const ville = villeDe(d) || nomEtSous(d.titre || "").sous;
            const ici = d.deal_id === choisi;
            return (
              <div key={d.deal_id} data-deal={d.deal_id} role="button" tabIndex={0} aria-current={ici || undefined} title="Ouvrir le dossier"
                onClick={() => onOuvrir(d)} onMouseEnter={() => survoler(d)} onFocus={() => setChoisi(d.deal_id)}
                onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(d); }}
                className={`group grid ${COLONNES} cursor-pointer items-center gap-3 border-t border-divider px-4 py-3 outline-none transition-colors duration-300 focus-visible:bg-ctl
                  ${ici ? "bg-encre/[0.07]" : i % 2 ? "bg-encre/[0.025] hover:bg-encre/[0.05]" : "hover:bg-encre/[0.04]"} ${estEcarte(d) ? "opacity-55" : ""}`}>
                <Personne noms={responsablesDe(d)} photos={photos} />
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2 text-[14.5px] text-encre">
                    <span className="truncate">{nom}</span>
                    {(d.fil_non_lus || 0) > 0 && <PointNouveau n={d.fil_non_lus} />}
                  </div>
                  <div className="mt-0.5 truncate text-[12.5px] text-ardoise">{[ville, ilYa(d.maj_le)].filter(Boolean).join(" · ")}</div>
                </div>
                <span className="text-right"><Chiffre valeur={montant(prixDe(d))} taille={14.5} unite={12} interligne={20} espacement="0" /></span>
                <span className="text-right"><Chiffre valeur={pourcent(rendementDe(d))} taille={14.5} unite={12} interligne={20} espacement="0" /></span>
                {/* Le ⋯ du dossier, renommer, supprimer… (7 déc. 2026, Jules) : ses clics n'ouvrent pas la ligne. */}
                <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className={`transition-opacity max-lg:opacity-100 ${ici ? "opacity-100" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"}`}>{menu?.(d)}</span>
              </div>
            );
          })}
          {pied}
        </div>
      </div>
      <div className="min-h-0 max-lg:hidden">
        {courant ? <Apercu dealId={courant.deal_id} avance={avance} /> : (
          <div className="grid h-full place-items-center rounded-carte border border-card-border text-[14px] text-ardoise">Passe la souris sur un dossier.</div>
        )}
      </div>
    </div>
  );
}
