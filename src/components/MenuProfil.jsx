import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { prechargerAuSurvol } from "@/lib/precharger";
import { toast } from "@/components/ui/avis";
import { useLocation, useNavigate } from "react-router-dom";
import { ChartColumn, ChevronDown, CircleUser, Coins, Ellipsis, Lightbulb, LogOut, Mail, MapPin, NotebookPen, Settings, ShieldCheck, UserRoundSearch } from "lucide-react";
import { FenetreEnTantQue } from "@/components/auth/EnTantQue";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { OPTIONS } from "@/lib/personnalisation";
import { createPageUrl } from "@/utils";
import { GROUPE_PARAMETRES, masquesDe } from "@/lib/menu";

// La photo de profil en haut à droite (25 nov. 2026, Jules : « une photo de profil en haut à droite, la personne passe
// la souris dessus et a les menus accessibles comme dans les Paramètres »). Au survol (ou d'un clic, au doigt), un menu
// mène droit à chaque section des Paramètres (src/pages/Personnalisation.jsx, ouverte par l'adresse : #profil, #mails,
// #apparence…) ; depuis le même jour, une rangée des seules entrées du Compte, et « Voir plus » vers les Paramètres. Les
// sections suivent celles de la page, telles que la session des Paramètres les a posées le même jour.

const ICONES = { profil: CircleUser, mails: Mail, agent: MapPin, habilitations: ShieldCheck, suivi: ChartColumn, feedback: Lightbulb, notes: NotebookPen };

const initiales = (nom) => String(nom || "").trim().split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map((m) => m[0].toUpperCase()).join("") || "?";

export function Avatar({ user, taille = 36 }) {
  const nom = user?.full_name || user?.email || "";
  return user?.picture
    ? <img src={user.picture} alt="" className="flex-none rounded-full object-cover" style={{ width: taille, height: taille }} draggable={false} />
    : <span className="grid flex-none place-items-center rounded-full bg-rail-actif text-[12.5px] font-medium text-encre" style={{ width: taille, height: taille }}>{initiales(nom)}</span>;
}

/** Les entrées du menu, selon qui regarde : [titre de groupe, [[clé, libellé, page, section]]]. */
export function entreesDuMenu({ user, vue }) {
  const admin = user?.role === "admin";
  const mandataire = vue === "mandataire";
  const equipe = admin && vue === "admin";
  const fermees = user?.pages_fermees || [];
  const compte = [
    ["profil", "Profil", "Personnalisation", "profil"],
    mandataire && ["agent", "Mes villes", "Personnalisation", "agent"],
    equipe && ["mails", "Mails", "Personnalisation", "mails"],
    ["apparence", "Apparence", "Personnalisation", "apparence"],
    mandataire && ["habilitations", "Habilitations", "Personnalisation", "habilitations"],
    // Le Feedback (25 nov. 2026, Jules : « mets feedback dans la carte compte »). Statistiques est passée dans les onglets du
    // Suivi le 3 déc. 2026 (Jules : « Statistiques mets dans Suivi »).
    equipe && !fermees.includes("Monitoring") && ["suivi", "Suivi", "Monitoring", null],
    // La Note dans la carte (14 déc. 2026, Jules : « truc notes dans la carte profil ») : la même note que la colonne
    // épinglée de l'assistant (/api/fiche-dossier/brouillon), réservée à l'équipe comme elle.
    // Le clic ouvre la page Notes, le survol garde le petit champ (21 déc. 2026, Jules).
    equipe && ["notes", "Notes", "Notes", null],
    // Toujours là : le champ s'ouvre dans la carte et envoie la remarque, sans passer par la page des remarques.
    ["feedback", "Feedback", equipe ? "AdminSuggestions" : "Feedback", null],
  ].filter(Boolean);
  const gestion = equipe && user?.gere_les_acces ? [
    ["acces", "Accès de l'équipe", "Personnalisation", "acces"],
    ["competences", "Compétences", "Personnalisation", "competences"],
    ["import", "Import des fiches", "Personnalisation", "import"],
    ["sources", "Sources", "Personnalisation", "sources"],
    ...GROUPE_PARAMETRES.entrees.filter((e) => !["Personnalisation", "Monitoring"].includes(e.cle) && !masquesDe(user?.email).includes(e.cle) && !fermees.includes(e.cle)).map((e) => [e.cle, e.label, e.cle, null]),
  ] : [];
  return [["Compte", compte], ["Gestion", gestion]].filter(([, l]) => l.length);
}

/**
 * Le Feedback dans la carte (25 nov. 2026, Jules : « le feedback dans la carte compte ; on passe dessus et ça ouvre juste
 * dessous un champ de texte qu'on remplit ») : la même entité que la page Feedback (Suggestion), rien d'automatique ;
 * Jules lit et change l'état à la main.
 */
function ChampFeedback({ user, texte, setTexte, onEnvoye }) {
  const qc = useQueryClient();
  const envoyer = useMutation({
    mutationFn: () => base44.entities.Suggestion.create({
      contenu: texte.trim(), statut: "nouveau",
      page: typeof window !== "undefined" ? window.location.pathname + window.location.search : null,
      client_email: user?.email || null, client_name: user?.full_name || user?.email || null,
    }),
    onSuccess: () => { setTexte(""); qc.invalidateQueries({ queryKey: ["all-suggestions"] }); toast.success("Remarque envoyée"); onEnvoye?.(); },
    onError: (e) => toast.error(e?.message || "Envoi impossible"),
  });
  const pret = texte.trim().length > 0 && !envoyer.isPending;
  return (
    <CarteDeCote titre="Une remarque pour l'équipe">
      {/* Le champ refait (14 déc. 2026, Jules : « pas le bon design pour le champ de texte ») : plus de cadre tracé, le fond
          gris de la Note (k-voile-carte), le texte en 14,5 px ; l'envoi en rond plein (bg-encre) dès qu'il y a un mot. */}
      <div className="k-voile-carte rounded-[16px]">
        <textarea autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} rows={4} placeholder="Une remarque, un bug, une idée…" aria-label="Votre remarque"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (pret) envoyer.mutate(); } }}
          className="block w-full resize-none rounded-[16px] border-0 bg-transparent px-5 pb-1 pt-4 text-[14.5px] leading-[1.6] text-encre outline-none placeholder:text-brume max-sm:text-[16px]" style={{ background: "transparent" }} />
        <div className="flex items-center justify-between gap-2 pb-2 pl-5 pr-2">
          <span className="text-[12px] text-brume">Entrée pour envoyer</span>
          <button type="button" onClick={() => envoyer.mutate()} disabled={!pret} aria-label="Envoyer la remarque" title="Envoyer"
            className="grid h-8 w-8 place-items-center rounded-full text-ardoise transition-colors enabled:bg-encre enabled:text-fond disabled:opacity-50" style={{ background: pret ? undefined : "transparent" }}>
            {envoyer.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowUp className="h-4 w-4" strokeWidth={2} />}
          </button>
        </div>
      </div>
    </CarteDeCote>
  );
}

/**
 * La petite carte posée à gauche d'une entrée (Feedback, Notes), hors de la carte du profil (3 déc. 2026, Jules) ; au
 * téléphone, la carte du profil occupe déjà la largeur : elle reste dessous, dans la carte.
 */
function CarteDeCote({ titre, children, large = false }) {
  return (
    // Au dessin de la colonne « Note » de l'assistant (14 déc. 2026, Jules : « du même style que le champ notes ; là il y a
    // l'effet et le champ de texte est opaque ») : le fond de la page, flouté, sans ombre, un liseré doux pour la détacher ;
    // le champ en voile à 3 % (k-voile-carte), comme celui de la Note.
    <div className={`rounded-[20px] bg-fond/85 px-2.5 pb-2.5 pt-1 shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[24px] duration-150 animate-in fade-in sm:absolute sm:right-[calc(100%+20px)] sm:top-[-8px] ${large ? "sm:w-[min(560px,calc(100vw-420px))]" : "sm:w-[320px]"} sm:p-3 sm:slide-in-from-right-1`}>
      <p className="m-0 mb-2.5 px-1 text-[15px] leading-[1.2] tracking-[-0.01em] text-encre">{titre}</p>
      {children}
    </div>
  );
}

/** La Note (14 déc. 2026) : le même texte que la colonne « Note » de l'assistant, enregistré une seconde après la frappe. */
function ChampNote() {
  const qc = useQueryClient();
  const { data, isFetched } = useQuery({ queryKey: ["brouillon"], queryFn: () => base44.request("GET", "/api/fiche-dossier/brouillon"), staleTime: 30_000, retry: false });
  const [texte, setTexte] = useState(null);
  const garde = useRef("");
  const [etat, setEtat] = useState("");
  useEffect(() => {
    if (!isFetched || texte !== null) return;
    setTexte(data?.texte || "");
    garde.current = data?.texte || "";
  }, [isFetched]);
  useEffect(() => {
    if (texte === null || texte === garde.current) return undefined;
    setEtat("…");
    const t = setTimeout(async () => {
      try {
        const r = await base44.request("PUT", "/api/fiche-dossier/brouillon", { body: { texte } });
        garde.current = r.texte;
        qc.setQueryData(["brouillon"], (d) => ({ ...(d || {}), ...r }));
        setEtat("Enregistrée");
      } catch (e) {
        setEtat("");
        toast.error(e?.message || "La note n'a pas été enregistrée.");
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [texte]);
  return (
    // Plus grande (14 déc. 2026, Jules : « l'onglet notes plus grand, la fenêtre est trop petite ») : 560 px de large et
    // le champ sur près des deux tiers de la hauteur de l'écran.
    <CarteDeCote titre="Ma note" large>
      <div className="k-voile-carte rounded-[16px]">
        <textarea autoFocus value={texte ?? ""} onChange={(e) => setTexte(e.target.value)} disabled={texte === null} placeholder="À vous maintenant" aria-label="La note"
          className="block h-[min(62vh,620px)] w-full resize-none max-sm:h-[40vh] rounded-[16px] border-0 bg-transparent px-5 pb-1 pt-4 text-[14.5px] leading-[1.6] text-encre outline-none placeholder:text-brume disabled:opacity-50 max-sm:text-[16px]" style={{ background: "transparent" }} />
        <p className="m-0 h-7 px-5 pb-2 text-right text-[12px] leading-5 text-brume">{etat || "La même que dans l'assistant"}</p>
      </div>
    </CarteDeCote>
  );
}

/**
 * `vue` : la vue que montre l'appli (admin, client, mandataire) ; elle choisit les entrées du Compte.
 */
export default function MenuProfil({ user, vue = "admin", onDeconnexion = null }) {
  const { prefs, changer } = usePersonnalisation();
  const [ouvert, setOuvert] = useState(false);
  const [cote, setCote] = useState(null); // « feedback » ou « notes » : la petite carte ouverte à gauche
  const [enTantQue, setEnTantQue] = useState(false);
  // « Autre » (3 déc. 2026, Jules : « un truc Autre avec dedans Mails, Se connecter en tant que et Paramètres ») : replié
  // par défaut, il s'ouvre d'un clic, sous lui (plus au survol depuis le 4 déc. 2026).
  const [autre, setAutre] = useState(false);
  // Le brouillon reste si la carte se ferme (un clic ailleurs) : on le retrouve en revenant sur Feedback.
  const [brouillon, setBrouillon] = useState("");
  useEffect(() => { if (!ouvert) { setCote(null); setAutre(false); } }, [ouvert]);
  // Le champ suit la souris (25 nov. 2026, Jules : « on passe la souris ça ouvre le feedback, on bouge la souris autre
  // part ça ferme le champ de texte ») : il se replie dès qu'elle quitte l'entrée Feedback et son champ.
  const replier = useRef(null);
  const fermer = useRef(null);
  const boite = useRef(null);
  const carte = useRef(null);
  // La carte au premier plan (4 déc. 2026, Jules : « la carte passe derrière, il faut qu'elle soit en premier plan ») :
  // posée sur le <body> par un portail, en position fixe sous la photo, au-dessus de tout ce que la page empile.
  const [place, setPlace] = useState(null);
  const navigate = useNavigate();
  const adresse = useLocation();
  useEffect(() => { setOuvert(false); }, [adresse.pathname, adresse.hash]);
  useEffect(() => {
    if (!ouvert) return undefined;
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    const dehors = (e) => { if (!boite.current?.contains(e.target) && !carte.current?.contains(e.target)) setOuvert(false); };
    window.addEventListener("keydown", echap);
    window.addEventListener("pointerdown", dehors);
    return () => { window.removeEventListener("keydown", echap); window.removeEventListener("pointerdown", dehors); };
  }, [ouvert]);
  useLayoutEffect(() => {
    if (!ouvert) return undefined;
    const caler = () => {
      const r = boite.current?.getBoundingClientRect();
      if (r) setPlace({ top: r.bottom + 8, right: Math.max(16, window.innerWidth - r.right) });
    };
    caler();
    window.addEventListener("resize", caler);
    window.addEventListener("scroll", caler, true);
    return () => { window.removeEventListener("resize", caler); window.removeEventListener("scroll", caler, true); };
  }, [ouvert]);
  if (!user) return null;
  // Le survol ouvre ; la souris qui sort referme après un court instant, le temps de descendre dans le menu.
  const entrer = () => { clearTimeout(fermer.current); setOuvert(true); };
  const sortir = () => { clearTimeout(fermer.current); fermer.current = setTimeout(() => setOuvert(false), 180); };
  const aller = (page, section) => {
    setOuvert(false);
    navigate(`${createPageUrl(page)}${section ? `#${section}` : ""}`);
    // Déjà sur la page : l'onglet suit l'adresse par « hashchange », que la navigation du routeur ne déclenche pas.
    if (section) setTimeout(() => window.dispatchEvent(new HashChangeEvent("hashchange")), 0);
  };
  const groupes = entreesDuMenu({ user, vue });
  const ligne = "flex h-9 w-full items-center gap-3 whitespace-nowrap rounded-[9px] px-2.5 text-left text-[14px] text-craie transition-colors hover:bg-relief hover:text-encre focus-visible:bg-relief focus-visible:text-encre focus-visible:outline-none";
  return (
    <div ref={boite} className="relative" onMouseEnter={entrer} onMouseLeave={sortir}>
      {/* Un anneau toujours là, séparé de la photo par un fin espace (25 nov. 2026, Jules, sur une image : « un rond comme
          ça tout le temps, la photo un peu plus grande ») ; il s'éclaire au survol. */}
      <button type="button" onClick={() => setOuvert((o) => !o)} onFocus={entrer} aria-haspopup="menu" aria-expanded={ouvert} aria-label="Mon compte et les paramètres"
        className={`grid place-items-center rounded-full border-[1.5px] p-[2px] transition-colors ${ouvert ? "border-encre/70" : "border-[color:var(--k-ring)] hover:border-encre/60"}`} style={{ background: "transparent" }}>
        {/* 44 px en tout, la hauteur de la recherche de l'en-tête (5 déc. 2026, Jules : « tous les boutons de la même hauteur
            que la barre de recherche, sur toutes les pages ») ; anneau --k-ring de 1,5 px. */}
        <Avatar user={user} taille={38} />
      </button>
      {user.gere_les_acces && <FenetreEnTantQue ouvert={enTantQue} onFermer={() => setEnTantQue(false)} />}
      {/* La carte sur le modèle de Jules (25 nov. 2026, une capture : « une carte un peu comme ça, ce ne sont pas les bons
          menus ») : la photo, le nom en gras et l'espace ; les entrées du Compte, une par ligne avec son icône ; l'apparence
          et le halo réglés sur place ; « Paramètres » pour le reste ; « Se déconnecter » en rouge, en bas. Sur du verre. */}
      {ouvert && place && createPortal((() => {
        const tout = (groupes.find(([titre]) => titre === "Compte")?.[1] || []).filter(([k]) => k !== "apparence");
        const compte = tout.filter(([k]) => k !== "mails");
        const mails = tout.find(([k]) => k === "mails");
        const enTantQuePossible = user.gere_les_acces && !user.incarne_par;
        // Les entrées rangées dans « Autre » ; seule, Paramètres reste à sa place (un mandataire n'a qu'elle).
        const dansAutre = [
          mails && { cle: "mails", mot: "Mails", Icone: Mail, faire: () => aller(mails[2], mails[3]) },
          enTantQuePossible && { cle: "en-tant-que", mot: "Se connecter en tant que…", Icone: UserRoundSearch, faire: () => { setOuvert(false); setEnTantQue(true); } },
          { cle: "parametres", mot: "Paramètres", Icone: Settings, faire: () => aller("Personnalisation", null) },
        ].filter(Boolean);
        const rond = (Icone) => <span className="k-carte-profil-icone"><Icone className="h-4 w-4" strokeWidth={1.7} /></span>;
        return (
          // La carte de la maquette de Jules (4 déc. 2026, Klocka-carte-profil.html : « voici la card profil que je veux ») :
          // la photo de 48 px revient avec le nom en DM Sans ; chaque entrée a son icône dans un rond ; « Couleur » (la teinte
          // du halo, halo_teinte) prend la place de l'interrupteur Halo ; le micro quitte la carte (il est dans l'en-tête).
          <div ref={carte} role="menu" aria-label="Profil" onMouseEnter={entrer} onMouseLeave={sortir}
            className="k-carte-profil fixed z-[9000] max-w-[calc(100vw-32px)]" style={{ top: place.top, right: place.right }}>
            <div className="flex items-center gap-3.5 px-3 py-3.5">
              <Avatar user={user} taille={48} />
              <div className="min-w-0">
                <p className="m-0 truncate font-titre text-[18px] font-medium leading-[22px] tracking-[-0.01em] text-encre">{user.full_name || user.email}</p>
                <p className="m-0 mt-0.5 truncate text-[13px] leading-[18px] text-ardoise">{vue === "mandataire" ? "K Partners · Mandataire" : "Klocka · Équipe"}</p>
              </div>
            </div>
            <div className="k-carte-profil-trait" />
            {compte.map(([k, mot, page, section]) => {
              const Icone = ICONES[k] || CircleUser;
              // Feedback : le survol ouvre le champ à sa gauche, hors de la carte (3 déc. 2026) ; il se replie dès que la
              // souris s'en va, sauf vers la gauche (le temps d'y arriver) ou quand une remarque est en cours. Le clic mène
              // à la page Feedback (25 nov. 2026, Jules).
              if (k === "feedback" || k === "notes") return (
                <div key={k} className="sm:relative" onMouseEnter={() => { clearTimeout(replier.current); setCote(k); }}
                  onMouseLeave={(e) => {
                    clearTimeout(replier.current);
                    if (k === "feedback" && brouillon.trim()) return;
                    const versLeChamp = e.clientX <= e.currentTarget.getBoundingClientRect().left + 1;
                    replier.current = setTimeout(() => setCote((c) => (c === k ? null : c)), versLeChamp ? 400 : 120);
                  }}>
                  <button type="button" role="menuitem" onClick={() => (page ? aller(page, section) : setCote((c) => (c === k ? null : k)))} aria-expanded={cote === k} className="k-carte-profil-ligne">{rond(Icone)}{mot}</button>
                  {cote === k && (k === "feedback"
                    ? <ChampFeedback user={user} texte={brouillon} setTexte={setBrouillon} onEnvoye={() => setOuvert(false)} />
                    : <ChampNote />)}
                </div>
              );
              return (
                <button key={k} type="button" role="menuitem" onClick={() => aller(page, section)} className="k-carte-profil-ligne">{rond(Icone)}{k === "profil" ? "Mon profil" : mot}</button>
              );
            })}
            {/* Les coûts de l'IA (3 déc. 2026, Jules : « accessible directement sur la carte du profil ») : les super admins seuls. */}
            {user.gere_les_acces && !user.incarne_par && (
              <button type="button" role="menuitem" onMouseEnter={() => prechargerAuSurvol("CoutsIA")} onClick={() => aller("CoutsIA", null)} className="k-carte-profil-ligne">{rond(Coins)}Coûts IA</button>
            )}
            {/* « Autre » : Mails, Se connecter en tant que (super admins, hors d'un onglet déjà « en tant que ») et Paramètres
                (3 déc. 2026, Jules). */}
            {dansAutre.length === 1 ? (
              <button type="button" role="menuitem" onClick={dansAutre[0].faire} className="k-carte-profil-ligne">{rond(Settings)}Paramètres</button>
            ) : (
              // Au clic seulement (4 déc. 2026, Jules : « Autre ne doit pas s'ouvrir lorsqu'on passe dessus »).
              <div>
                <button type="button" role="menuitem" onClick={() => setAutre((x) => !x)} aria-expanded={autre} className="k-carte-profil-ligne">
                  {rond(Ellipsis)}<span className="flex-1">Autre</span>
                  <ChevronDown className={`h-4 w-4 flex-none text-ardoise transition-transform duration-200 ${autre ? "rotate-180" : ""}`} strokeWidth={2} />
                </button>
                {autre && dansAutre.map(({ cle, mot, Icone, faire }) => (
                  <button key={cle} type="button" role="menuitem" onClick={faire} className="k-carte-profil-ligne pl-6">{rond(Icone)}{mot}</button>
                ))}
              </div>
            )}
            <div className="k-carte-profil-trait" />
            {/* L'apparence et la couleur du halo, réglées sur place : elles s'appliquent et s'enregistrent comme dans les Paramètres. */}
            <div className="flex items-center justify-between gap-3 px-3 py-1.5">
              <span className="text-[15px] text-encre">Apparence</span>
              <div role="radiogroup" aria-label="Apparence" className="k-carte-profil-seg">
                {[["sombre", "Sombre"], ["clair", "Clair"], ["appareil", "Auto"]].map(([v, mot]) => (
                  <button key={v} type="button" role="radio" aria-checked={prefs.mode === v} onClick={() => changer({ mode: v })}>{mot}</button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2.5 px-3 pb-1.5 pt-2">
              <span className="mr-auto text-[15px] text-encre">Couleur</span>
              <div role="radiogroup" aria-label="Couleur du halo" className="flex items-center gap-1.5">
                {OPTIONS.halo_teinte.map(([v, mot]) => (
                  <button key={v} type="button" role="radio" aria-checked={prefs.halo_teinte === v} aria-label={mot} title={mot} data-teinte={v}
                    onClick={() => changer({ halo_teinte: v })} className="k-carte-profil-pastille"><span /></button>
                ))}
              </div>
            </div>
            {onDeconnexion && (
              <>
                <div className="k-carte-profil-trait" />
                <button type="button" role="menuitem" onClick={onDeconnexion} className="k-carte-profil-ligne k-carte-profil-ligne--neg">{rond(LogOut)}Se déconnecter</button>
              </>
            )}
          </div>
        );
      })(), document.body)}
    </div>
  );
}
