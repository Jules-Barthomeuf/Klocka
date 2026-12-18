import React, { useEffect, useRef, useState } from "react";
import { ScanFace, Trash2 } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { Switch } from "@/components/ui/switch";
import { Onglets } from "@/components/ui/kit";
import { GROUPES_CAMERA, RACCOURCIS_DEFAUT, catalogueCamera, lettresPropres, lettresUtiles, raccourciDe } from "@/lib/commandes-camera";
import { ESSAIS, EXEMPLES_PAR_MOT, MAX_EXEMPLES, MIN_EXEMPLES, MIN_IMAGES, bilanEssais, exempleAGarder, reconnaitre, rogner } from "@/lib/lecture-levres";
import { TRACES_PAR_LETTRE, estUneLettre, normaliserTrace, reconnaitreLettre } from "@/lib/lettres-air";
import { DECALAGE_MS, POINTS_VERIF, REGARD_VERSION, ajusterRegard, creerFiltreRegard, rayonDuRegard, arrondirEchantillon, ecartPx, espacer, estimerRegard, regardRegle, trajetRegard } from "@/lib/regard-ecran";
import { creerCapteur, ecrireLevres, lireLevres, useCtrlTenue } from "@/lib/levres-camera";

// La page Lèvres (18 déc. 2026, Jules : « comme parler, sauf qu'il n'y a pas le son », puis « plus de commandes, des
// phrases toutes faites », « le regard », « dessiner un M et un N dans l'air »). On y apprend tout à la caméra, on
// l'essaie, et on allume la lecture dans toute l'app. Hors du menu : /Levres. Tout reste dans ce navigateur.

const ONGLETS = [
  { cle: "mots", titre: "Mots" },
  { cle: "phrases", titre: "Phrases" },
  { cle: "regard", titre: "Regard" },
  { cle: "lettres", titre: "Lettres dans l'air" },
  { cle: "essais", titre: "Essais" },
];
// Le réglage du regard : un point glisse le long de lignes (regard-ecran.js), puis 5 points de vérification.
const VERIF_MS = 1400; // chaque point de vérification ; les 650 premières ms ne comptent pas (l'œil s'y pose)

export default function Levres() {
  const user = useUser();
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return <Page />;
}

function Page() {
  const [donnees, setDonnees] = useState(lireLevres);
  const [onglet, setOnglet] = useState("mots");
  const [camera, setCamera] = useState("arret"); // arret | chargement | prete | erreur
  const [erreur, setErreur] = useState("");
  const [visage, setVisage] = useState(false);
  const [lit, setLit] = useState(false); // Ctrl tenue
  // { genre: "apprendre", cle, file } | { genre: "essai", cle } | { genre: "lettre", lettre } | { genre: "regard", phase: pret | suivre | verif } | null
  const [mode, setMode] = useState(null);
  const [dernier, setDernier] = useState(null);
  const [lettresLues, setLettresLues] = useState("");
  const [suivreRegard, setSuivreRegard] = useState(false);
  const capteur = useRef(null);
  const cadre = useRef(null);
  const trace = useRef(null);
  const rond = useRef(null);
  const lues = useRef("");
  const etat = useRef({});
  etat.current = { mode, onglet, suivreRegard };
  const reglage = useRef(null); // le réglage du regard en cours : { t0, trajet, ech, verif, vus, perdus }
  const pointReglage = useRef(null);
  const barreReglage = useRef(null);
  const modeleRegard = useRef(null); // relu quand le réglage change, pas à chaque image
  const filtreRegard = useRef(null);
  const modele = regardRegle(donnees.regard) ? donnees.regard.modele : null;
  if (modele !== modeleRegard.current) { modeleRegard.current = modele; filtreRegard.current = creerFiltreRegard({ rayon: rayonDuRegard(donnees.regard) }); }

  useEffect(() => {
    const relire = () => setDonnees(lireLevres());
    window.addEventListener("klocka-levres", relire);
    return () => window.removeEventListener("klocka-levres", relire);
  }, []);

  const catalogue = catalogueCamera(donnees.phrases);
  const motDe = (cle) => catalogue.find((c) => c.cle === cle)?.mot || cle;
  const appris = (cle) => donnees.exemples[cle]?.length || 0;
  const raccourcis = donnees.raccourcis || RACCOURCIS_DEFAUT;
  const traces = (l) => donnees.lettres[l]?.length || 0;
  const apprisAssez = catalogue.filter((c) => appris(c.cle) >= MIN_EXEMPLES).map((c) => c.cle);
  const auHasard = (sauf) => {
    const l = apprisAssez.filter((k) => k !== sauf);
    return l.length ? l[Math.floor(Math.random() * l.length)] : sauf;
  };

  // --- La caméra ------------------------------------------------------------------------------------------------------
  const allumer = async () => {
    if (capteur.current?.ouvert) return;
    setCamera("chargement"); setErreur("");
    const c = creerCapteur({
      toujours: true,
      mains: true,
      surVisage: setVisage,
      surRegard: (f) => {
        // Pendant le réglage : chaque image est comparée au point d'il y a DECALAGE_MS.
        const r = reglage.current;
        if (r) {
          if (!f) { r.perdus += 1; return; }
          r.vus += 1;
          const ms = performance.now() - r.t0 - DECALAGE_MS;
          const p = r.trajet.position(ms);
          if (p) { if (p.garder) r.ech.push({ f, x: p.x, y: p.y }); return; }
          const k = ms - r.trajet.duree;
          const i = Math.floor(k / VERIF_MS);
          if (i < POINTS_VERIF.length && k - i * VERIF_MS >= 650) r.verif.push({ f, ...POINTS_VERIF[i] });
          return;
        }
        const el = rond.current;
        const modele = modeleRegard.current;
        if (!el) return;
        if (!etat.current.suivreRegard || !f || !modele) { el.style.opacity = "0"; return; }
        const p = filtreRegard.current.pousser(estimerRegard(modele, f), performance.now(), window.innerWidth, window.innerHeight);
        el.style.opacity = "1";
        el.style.transform = `translate(${p.x * window.innerWidth - 14}px, ${p.y * window.innerHeight - 14}px)`;
      },
      surMain: (tr) => dessinerTrace(tr),
    });
    try {
      await c.ouvrir();
      capteur.current = c;
      const v = c.video;
      v.className = "block h-full w-full object-cover";
      v.style.transform = "scaleX(-1)"; // comme un miroir
      cadre.current?.replaceChildren(v);
      setCamera("prete");
    } catch (e) {
      c.fermer();
      setCamera("erreur");
      setErreur(/Permission|NotAllowed/i.test(`${e?.name} ${e?.message}`) ? "La caméra est refusée : autorisez-la pour ce site dans le navigateur." : "La caméra ou la lecture du visage ne s'ouvre pas.");
    }
  };
  useEffect(() => () => capteur.current?.fermer(), []);

  // --- Les lèvres : Ctrl tenue ----------------------------------------------------------------------------------------
  useCtrlTenue({
    actif: camera === "prete" && mode?.genre !== "regard",
    debut: () => { capteur.current?.commencer(); dessinerTrace([]); setLit(true); },
    annule: () => { capteur.current?.annuler(); setLit(false); },
    fin: () => {
      setLit(false);
      const { images, trace: tr } = capteur.current?.finir() || { images: [], trace: [] };
      const d = lireLevres();
      // Les lettres : Ctrl tenue, on trace lentement, on lâche (Jules, même jour).
      if (mode?.genre === "lettre") {
        if (!estUneLettre(tr)) { setDernier({ texte: "Pas de tracé vu : tracez lentement, en grand, l'index face à la caméra.", ok: false }); return; }
        const liste = [...(d.lettres[mode.lettre] || []), normaliserTrace(tr)].slice(-8);
        const apres = ecrireLevres({ lettres: { ...d.lettres, [mode.lettre]: liste } });
        setDernier({ texte: `Tracé ${liste.length} de « ${mode.lettre} » gardé.`, ok: true });
        if (liste.length >= TRACES_PAR_LETTRE) {
          const suivante = lettresUtiles(apres.raccourcis || RACCOURCIS_DEFAUT).find((l) => (apres.lettres[l]?.length || 0) < TRACES_PAR_LETTRE);
          setMode(suivante ? { genre: "lettre", lettre: suivante } : null);
        }
        return;
      }
      if (!mode && estUneLettre(tr)) { lireLettre(tr, d); return; }
      if (!images.length) { setDernier({ texte: "Pas de visage vu : mettez-vous face à la caméra.", ok: false }); return; }
      if (mode?.genre === "apprendre") {
        if (rogner(images).length < MIN_IMAGES) { setDernier({ texte: "Trop court : tenez Ctrl pendant tout le mot.", ok: false }); return; }
        const liste = [...(d.exemples[mode.cle] || []), exempleAGarder(images)].slice(-MAX_EXEMPLES);
        const apres = ecrireLevres({ exemples: { ...d.exemples, [mode.cle]: liste } });
        setDernier({ texte: `Exemple ${liste.length} de « ${motDe(mode.cle)} » gardé.`, ok: true });
        if (liste.length >= EXEMPLES_PAR_MOT) {
          const suivant = (mode.file || []).find((k) => (apres.exemples[k]?.length || 0) < EXEMPLES_PAR_MOT);
          setMode(suivant ? { genre: "apprendre", cle: suivant, file: mode.file } : null);
        }
        return;
      }
      const r = reconnaitre(images, d.exemples);
      if (mode?.genre === "essai") {
        const essais = [...d.essais, { attendu: mode.cle, reconnu: r.cle, raison: r.raison || null, distance: r.distance ?? null, t: Date.now() }];
        ecrireLevres({ essais });
        setDernier({ texte: r.cle === mode.cle ? `Bien lu : ${motDe(r.cle)}.` : r.cle ? `Lu « ${motDe(r.cle)} » au lieu de « ${motDe(mode.cle)} ».` : `Pas compris (${r.raison}).`, ok: r.cle === mode.cle });
        setMode(essais.length >= ESSAIS ? null : { genre: "essai", cle: auHasard(mode.cle) });
        return;
      }
      setDernier(r.cle ? { texte: `Lu : ${motDe(r.cle)}.`, ok: true } : { texte: `Pas compris (${r.raison}).`, ok: false });
    },
  });

  // --- Les lettres : essayées hors apprentissage ------------------------------------------------------------------------
  const repartir = () => { lues.current = ""; setLettresLues(""); };
  function lireLettre(tr, d) {
    const l = reconnaitreLettre(tr, d.lettres);
    if (!l.lettre) { setDernier({ texte: `Lettre pas comprise (${l.raison}).`, ok: false }); repartir(); return; }
    const tout = lues.current + l.lettre;
    const r = raccourciDe(tout, d.raccourcis || RACCOURCIS_DEFAUT);
    if (r.etat === "attendre") { lues.current = tout; setLettresLues(tout); setDernier({ texte: `${tout.split("").join(" ")}… Ctrl pour la lettre suivante.`, ok: true }); return; }
    setDernier(r.etat === "exact" ? { texte: `${tout.split("").join(" ")} : ${motDe(r.cle)}.`, ok: true } : { texte: `${tout.split("").join(" ")} : aucun raccourci.`, ok: false });
    repartir();
  }
  function dessinerTrace(points) {
    const el = trace.current;
    if (!el) return;
    if (!points.length) { el.setAttribute("points", ""); return; }
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const t = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY, 0.05);
    el.setAttribute("points", points.map((p) => `${10 + ((p.x - minX) / t) * 80},${10 + ((p.y - minY) / t) * 80}`).join(" "));
  }

  // --- Le regard : suivre le point le long des lignes, puis 5 points de vérification ---------------------------------
  useEffect(() => {
    if (mode?.genre !== "regard") return undefined;
    let raf = null;
    const arreter = () => { cancelAnimationFrame(raf); reglage.current = null; capteur.current?.annuler(); };
    const finir = () => {
      const r = reglage.current;
      arreter();
      setMode(null);
      const total = r.vus + r.perdus;
      if (!total || r.perdus / total > 0.3) { setDernier({ texte: "Réglage raté : visage perdu trop souvent. Restez face à la caméra, bien éclairé, et recommencez.", ok: false }); return; }
      const modele = ajusterRegard(espacer(r.ech));
      if (!modele) { setDernier({ texte: "Réglage raté : visage pas assez vu. Recommencez face à la caméra.", ok: false }); return; }
      // L'écart est mesuré sur les 5 points jamais appris ; puis ils rejoignent le réglage.
      const ecart = ecartPx(modele, r.verif, r.largeur, r.hauteur);
      const echantillons = espacer([...r.ech, ...r.verif]).map(arrondirEchantillon);
      ecrireLevres({ regard: { version: REGARD_VERSION, modele: ajusterRegard(echantillons) || modele, echantillons, clics: [], ecartPx: ecart, le: Date.now() } });
      setSuivreRegard(true);
      setDernier({ texte: `Regard réglé${ecart ? `, à environ ${Math.round(ecart)} px près` : ""}. Le rond suit votre regard.`, ok: true });
    };
    const tour = () => {
      const r = reglage.current;
      if (!r) return;
      const t = performance.now() - r.t0;
      let p = r.trajet.position(t);
      if (!p) {
        const i = Math.floor((t - r.trajet.duree) / VERIF_MS);
        if (i >= POINTS_VERIF.length) { finir(); return; }
        p = POINTS_VERIF[i];
        if (!r.verifie) { r.verifie = true; setMode((m) => (m ? { ...m, phase: "verif" } : m)); }
      }
      const el = pointReglage.current;
      if (el) { el.style.left = `${p.x * 100}%`; el.style.top = `${p.y * 100}%`; }
      if (barreReglage.current) barreReglage.current.style.width = `${Math.min(100, (t / (r.trajet.duree + POINTS_VERIF.length * VERIF_MS)) * 100)}%`;
      raf = requestAnimationFrame(tour);
    };
    const touche = (e) => {
      if (e.key === "Escape") { arreter(); setMode(null); return; }
      if (e.key !== " " || reglage.current) return;
      e.preventDefault();
      reglage.current = { t0: performance.now(), trajet: trajetRegard(window.innerWidth, window.innerHeight), ech: [], verif: [], vus: 0, perdus: 0, largeur: window.innerWidth, hauteur: window.innerHeight };
      capteur.current?.commencer({ main: false }); // toutes les images du visage, pas la main
      setSuivreRegard(false);
      setMode((m) => (m ? { ...m, phase: "suivre" } : m));
      raf = requestAnimationFrame(tour);
    };
    window.addEventListener("keydown", touche);
    return () => { window.removeEventListener("keydown", touche); arreter(); };
  }, [mode?.genre]);

  // --- Ce que dit la carte de la caméra -------------------------------------------------------------------------------
  const consigne = camera !== "prete" ? null
    : mode?.genre === "apprendre" ? <>Tenez <b>Ctrl</b> et dites « {motDe(mode.cle)} » sans le son. {Math.min(appris(mode.cle), EXEMPLES_PAR_MOT)} / {EXEMPLES_PAR_MOT}</>
      : mode?.genre === "essai" ? <>Essai {donnees.essais.length + 1} / {ESSAIS} : tenez <b>Ctrl</b> et dites « {motDe(mode.cle)} » sans le son.</>
        : mode?.genre === "lettre" ? <>Tenez <b>Ctrl</b>, tracez « {mode.lettre} » lentement avec l'index d'un seul trait, puis lâchez. {Math.min(traces(mode.lettre), TRACES_PAR_LETTRE)} / {TRACES_PAR_LETTRE}</>
          : onglet === "lettres" ? <>Tenez <b>Ctrl</b>, tracez une lettre, lâchez ; puis la suivante. La page dit le raccourci lu.</>
            : <>Tenez <b>Ctrl</b> et dites un mot appris sans le son : la page dit ce qu'elle a lu.</>;
  const regle = regardRegle(donnees.regard);
  const lettresPretes = raccourcis.some((r) => lettresPropres(r.lettres).split("").every((l) => traces(l) >= 2));

  return (
    <div className="min-h-screen px-5 py-5 text-encre md:p-8">
      <div className="mx-auto max-w-[1100px]">
        <header className="mb-8 max-w-[680px]">
          <h1 className="k-titre-page m-0 text-encre">Lèvres</h1>
          <p className="m-0 mt-2 text-[15px] leading-[1.6] text-ardoise">
            Piloter Klocka en silence. Ctrl tenue, dites un mot sans le son : Klocka le lit sur vos lèvres, parmi les mots
            qui ont du sens sur l'écran. Regardez un bouton et appuyez sur Ctrl : il est cliqué. Ou dessinez des lettres dans l'air, l'index
            levé, Ctrl tenue : M puis N ouvre MyNotary. La caméra est lue dans ce navigateur, rien n'est envoyé.
          </p>
        </header>

        <div className="grid gap-6 md:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
          <section className="k-card self-start p-5 md:sticky md:top-5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[18px] bg-ctl">
              <div ref={cadre} className="absolute inset-0" />
              {camera !== "prete" && (
                <div className="absolute inset-0 grid place-items-center p-6 text-center">
                  {camera === "chargement" ? <p className="m-0 text-[14px] text-ardoise">La caméra, le visage et la main s'ouvrent…</p> : (
                    <div>
                      {erreur && <p className="m-0 mb-3 text-[14px] text-alerte">{erreur}</p>}
                      <button type="button" onClick={allumer} className="h-10 rounded-full bg-menthe px-5 text-[14px] font-medium text-sur-menthe hover:bg-menthe-survol">Allumer la caméra</button>
                    </div>
                  )}
                </div>
              )}
              {lit && <div className="absolute inset-0 rounded-[18px] ring-4 ring-inset ring-menthe" />}
              {camera === "prete" && (
                <svg viewBox="0 0 100 100" aria-hidden className="absolute bottom-2 right-2 h-16 w-16 rounded-[12px] bg-fond/60">
                  <polyline ref={trace} fill="none" stroke="rgb(var(--k-menthe-rgb))" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" points="" />
                </svg>
              )}
            </div>
            {camera === "prete" && (
              <p className="m-0 mt-3 flex items-center gap-2 text-[13.5px] text-ardoise">
                <span className={`h-2 w-2 rounded-full ${visage ? "bg-menthe" : "bg-alerte"}`} />
                {lit ? (mode?.genre === "lettre" || onglet === "lettres" ? "Je suis votre doigt…" : "Je lis vos lèvres…") : visage ? "Visage vu" : "Pas de visage : mettez-vous face à la caméra"}
              </p>
            )}
            {consigne && <p className="m-0 mt-4 text-[15px] leading-[1.5] text-encre">{consigne}</p>}
            {lettresLues && <p className="m-0 mt-2 text-[18px] tracking-[.3em] text-encre">{lettresLues}</p>}
            {dernier && <p className={`m-0 mt-2 text-[14px] ${dernier.ok ? "text-menthe" : "text-alerte"}`}>{dernier.texte}</p>}
            {mode && mode.genre !== "regard" && (
              <button type="button" onClick={() => setMode(null)} className="mt-3 h-9 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-menthe hover:text-encre">Arrêter</button>
            )}
            <div className="mt-5 space-y-3 border-t border-trait pt-4 text-[14px]">
              <Interrupteur titre="Ctrl clique ce que je regarde" detail="Sur n'importe quelle page : Ctrl tenue, ce que vous regardez s'entoure, un geste de tête ajuste, lâchez. La caméra reste allumée." valeur={donnees.regardActif} possible={regle} onChange={(v) => ecrireLevres({ regardActif: v })} />
              <Interrupteur titre="Lèvres dans toute l'app" detail="Ctrl tenue sur n'importe quelle page fait le mot lu." valeur={donnees.actif} possible={apprisAssez.length >= 2} onChange={(v) => ecrireLevres({ actif: v })} />
              <Interrupteur titre="Lettres dans l'air dans toute l'app" detail="Ctrl tenue sur n'importe quelle page, tracez puis lâchez." valeur={donnees.lettresActif} possible={lettresPretes} onChange={(v) => ecrireLevres({ lettresActif: v })} />
            </div>
          </section>

          <div>
            <Onglets taille="page" items={ONGLETS} valeur={onglet} onChange={(o) => { setOnglet(o); setDernier(null); repartir(); }} />
            <div className="mt-6">
              {onglet === "mots" && GROUPES_CAMERA.filter((g) => g.cle !== "phrases" && g.cle !== "perso").map((g) => (
                <Groupe key={g.cle} groupe={g} commandes={catalogue.filter((c) => c.groupe === g.cle)} appris={appris} mode={mode} setMode={setMode} setDernier={setDernier} prete={camera === "prete"} />
              ))}
              {onglet === "phrases" && (
                <>
                  {GROUPES_CAMERA.filter((g) => g.cle === "phrases" || g.cle === "perso").map((g) => (
                    <Groupe key={g.cle} groupe={g} commandes={catalogue.filter((c) => c.groupe === g.cle)} appris={appris} mode={mode} setMode={setMode} setDernier={setDernier} prete={camera === "prete"} perso={g.cle === "perso"} />
                  ))}
                  <AjouterPhrase />
                </>
              )}
              {onglet === "regard" && (
                <section className="k-card p-5">
                  <h2 className="m-0 font-titre text-[19px] font-normal text-encre">Le regard</h2>
                  <p className="m-0 mt-1 text-[13.5px] leading-[1.55] text-ardoise">
                    Regardez un bouton, une ligne ou un onglet et tenez Ctrl : ce que vous regardez s'entoure. S'il est à côté,
                    bougez un tout petit peu la tête vers la bonne cible (comme pour la montrer du nez) : le contour la suit.
                    Lâchez, c'est cliqué. Plus sûr encore : en tenant Ctrl, les éléments autour de votre regard reçoivent une
                    lettre ; tapez-la, c'est celui-là qui est cliqué. Les yeux approchent, la tête ou la lettre finit : une webcam ne voit le regard qu'à un ou deux
                    centimètres près, la tête bien plus finement. Rien de ce qui efface, envoie ou signe n'est
                    cliqué au regard. Le réglage : un point glisse le long de lignes sur tout l'écran, suivez-le des yeux sans
                    bouger la tête (environ 40 secondes), puis regardez 5 points qui disent l'écart vrai. Ensuite, chaque clic de
                    souris l'affine (on regarde ce qu'on clique). Refaites-le si vous changez de place ou de lumière.
                  </p>
                  <p className="m-0 mt-3 text-[14px] text-encre">
                    {regle ? `Réglé le ${new Date(donnees.regard.le).toLocaleDateString("fr-FR")}${donnees.regard.ecartPx ? `, à environ ${Math.round(donnees.regard.ecartPx)} px près` : ""}${donnees.regard.clics?.length ? `, affiné par ${donnees.regard.clics.length} clics` : ""}.` : donnees.regard?.modele ? "Le réglage a changé de méthode : refaites-le." : "Pas encore réglé."}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button type="button" disabled={camera !== "prete"} onClick={() => setMode({ genre: "regard", phase: "pret" })} className="h-10 rounded-full bg-menthe px-5 text-[14px] font-medium text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">
                      {regle ? "Refaire le réglage" : "Régler le regard"}
                    </button>
                    {regle && (
                      <label className="flex items-center gap-2 text-[14px] text-craie">
                        <Switch checked={suivreRegard} onCheckedChange={setSuivreRegard} aria-label="Montrer où je regarde" /> Montrer où je regarde
                      </label>
                    )}
                  </div>
                </section>
              )}
              {onglet === "lettres" && (
                <>
                  <section>
                    <h2 className="m-0 px-1 font-titre text-[19px] font-normal text-encre">Vos lettres</h2>
                    <p className="m-0 mt-1 px-1 text-[13.5px] text-ardoise">Chaque lettre des raccourcis, trois fois : Ctrl tenue, tracez lentement avec l'index d'un seul trait, lâchez. Une lettre par appui.</p>
                    <ul className="m-0 mt-3 list-none border-y border-trait p-0">
                      {lettresUtiles(raccourcis).map((l) => (
                        <Ligne key={l} titre={l} n={traces(l)} objectif={TRACES_PAR_LETTRE} enCours={mode?.genre === "lettre" && mode.lettre === l} prete={camera === "prete"}
                          onApprendre={() => { setMode(mode?.genre === "lettre" && mode.lettre === l ? null : { genre: "lettre", lettre: l }); setDernier(null); repartir(); }}
                          onEffacer={() => { const { [l]: _, ...reste } = lireLevres().lettres; ecrireLevres({ lettres: reste }); }}
                        />
                      ))}
                    </ul>
                  </section>
                  <Raccourcis raccourcis={raccourcis} catalogue={catalogue} />
                </>
              )}
              {onglet === "essais" && (
                <Essais donnees={donnees} mode={mode} setMode={setMode} setDernier={setDernier} prete={camera === "prete"} assez={apprisAssez.length >= 2} auHasard={auHasard} />
              )}
            </div>
          </div>
        </div>
        <p className="mt-8 flex items-center gap-2 text-[12.5px] text-brume"><ScanFace className="h-4 w-4" /> Les exemples, le réglage du regard et les lettres restent dans ce navigateur.</p>
      </div>

      {/* Le rond du regard, et le réglage en plein écran. */}
      <div ref={rond} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[101] h-7 w-7 rounded-full border-2 border-menthe bg-menthe/20 opacity-0 transition-transform duration-150 ease-out" />
      {mode?.genre === "regard" && (
        <div className="fixed inset-0 z-[100] bg-fond">
          <div className="absolute inset-x-0 top-0 h-1 bg-ctl"><div ref={barreReglage} className="h-full w-0 bg-menthe" /></div>
          {mode.phase !== "verif" && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full">
              {trajetRegard(1, 1).chemins.map((c, k) => (
                <polyline key={k} points={c.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" className="text-encre/10" />
              ))}
            </svg>
          )}
          {mode.phase === "pret" ? (
            <p className="absolute inset-x-0 top-[14%] m-0 px-6 text-center text-[15px] leading-[1.6] text-ardoise">
              Suivez le point des yeux, sans bouger la tête : il glisse le long des lignes, puis s'arrête sur 5 points.<br />
              Environ 40 secondes. <b className="text-encre">Espace</b> pour commencer · Échap pour arrêter
            </p>
          ) : (
            <p className="absolute inset-x-0 bottom-[2%] m-0 text-center text-[13px] text-brume">{mode.phase === "verif" ? "Regardez le point fixe" : "Suivez le point"} · Échap pour arrêter</p>
          )}
          <span ref={pointReglage} className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-menthe ring-4 ring-menthe/25" style={{ left: "5%", top: "5%" }} />
        </div>
      )}
    </div>
  );
}

function Interrupteur({ titre, detail, valeur, possible, onChange }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span>
        <span className="block text-encre">{titre}</span>
        <span className="block text-[12.5px] text-ardoise">{possible || valeur ? detail : "Apprenez d'abord, ci-contre."}</span>
      </span>
      <Switch checked={valeur} disabled={!possible && !valeur} onCheckedChange={onChange} aria-label={titre} />
    </label>
  );
}

function Ligne({ titre, detail, n, objectif, enCours, prete, onApprendre, onEffacer, effacable = false }) {
  return (
    <li className={`flex items-center gap-4 border-t border-trait px-2 py-3.5 first:border-t-0 ${enCours ? "bg-menthe/[0.05]" : ""}`}>
      <div className="min-w-0 flex-1">
        <span className="block truncate text-[15px] text-encre">{titre}</span>
        {detail && <span className="block truncate text-[12.5px] text-ardoise">{detail}</span>}
        <span className="mt-1.5 flex h-[5px] w-[120px] gap-1">
          {Array.from({ length: objectif }, (_, i) => <span key={i} className={`flex-1 rounded-full ${i < n ? "bg-menthe" : "bg-encre/[0.12]"}`} />)}
        </span>
      </div>
      <span className="text-[13px] tabular-nums text-ardoise">{n}</span>
      <button type="button" disabled={!prete} onClick={onApprendre} className="h-9 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-menthe hover:text-encre disabled:opacity-40">
        {enCours ? "Arrêter" : n ? "Ajouter" : "Apprendre"}
      </button>
      <button type="button" aria-label={`Effacer : ${titre}`} title="Effacer" disabled={!n && !effacable} onClick={onEffacer} className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre disabled:opacity-30" style={{ background: "transparent" }}>
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

function Groupe({ groupe, commandes, appris, mode, setMode, setDernier, prete, perso = false }) {
  if (!commandes.length && !perso) return null;
  const file = commandes.map((c) => c.cle);
  const reste = file.filter((k) => appris(k) < EXEMPLES_PAR_MOT);
  const effacer = (cle) => {
    const d = lireLevres();
    const { [cle]: _, ...exemples } = d.exemples;
    // Une phrase à soi s'efface avec ses exemples ; un mot de Klocka perd seulement ses exemples.
    ecrireLevres(perso ? { exemples, phrases: d.phrases.filter((p) => `perso-${p.id}` !== cle) } : { exemples });
  };
  return (
    <section className="mb-8">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h2 className="m-0 font-titre text-[19px] font-normal text-encre">{groupe.titre}</h2>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">{groupe.detail}</p>
        </div>
        {reste.length > 0 && (
          <button type="button" disabled={!prete} onClick={() => { setMode({ genre: "apprendre", cle: reste[0], file }); setDernier(null); }} className="h-9 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-menthe hover:text-encre disabled:opacity-40">
            Apprendre tout le groupe
          </button>
        )}
      </div>
      {commandes.length ? (
        <ul className="m-0 mt-3 list-none border-y border-trait p-0">
          {commandes.map((c) => {
            const enCours = mode?.genre === "apprendre" && mode.cle === c.cle;
            return (
              <Ligne key={c.cle} titre={c.mot} detail={c.aide} n={appris(c.cle)} objectif={EXEMPLES_PAR_MOT} enCours={enCours} prete={prete} effacable={perso}
                onApprendre={() => { setMode(enCours ? null : { genre: "apprendre", cle: c.cle, file: [c.cle] }); setDernier(null); }}
                onEffacer={() => effacer(c.cle)}
              />
            );
          })}
        </ul>
      ) : <p className="m-0 mt-3 px-1 text-[14px] text-ardoise">Aucune phrase à vous pour l'instant.</p>}
    </section>
  );
}

function AjouterPhrase() {
  const [texte, setTexte] = useState("");
  const ajouter = (e) => {
    e.preventDefault();
    const t = texte.trim();
    if (!t) return;
    const d = lireLevres();
    ecrireLevres({ phrases: [...d.phrases, { id: Date.now().toString(36), texte: t }] });
    setTexte("");
  };
  return (
    <form onSubmit={ajouter} className="flex flex-wrap items-center gap-3 px-1">
      <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ouvre le dossier du KFC, Mets le loyer à 30 000…" aria-label="Nouvelle phrase"
        className="h-10 min-w-[260px] flex-1 rounded-full border border-trait bg-transparent px-4 text-[16px] text-encre outline-none placeholder:text-brume focus:border-menthe md:text-[14px]" />
      <button type="submit" disabled={!texte.trim()} className="h-10 rounded-full bg-menthe px-5 text-[14px] font-medium text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">Ajouter la phrase</button>
      <p className="m-0 w-full text-[12.5px] text-ardoise">Dite sans le son, elle est passée à la voix comme si vous l'aviez dite : tout ce que la voix sait faire, la phrase le fait.</p>
    </form>
  );
}

function Raccourcis({ raccourcis, catalogue }) {
  const [lettres, setLettres] = useState("");
  const [cle, setCle] = useState("");
  const l = lettresPropres(lettres);
  const ajouter = (e) => {
    e.preventDefault();
    if (!l || !cle) return;
    ecrireLevres({ raccourcis: [...raccourcis.filter((r) => lettresPropres(r.lettres) !== l), { lettres: l, cle }] });
    setLettres(""); setCle("");
  };
  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h2 className="m-0 font-titre text-[19px] font-normal text-encre">Les raccourcis</h2>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">Les lettres dessinées, et ce qu'elles ouvrent.</p>
        </div>
        <button type="button" onClick={() => ecrireLevres({ raccourcis: null })} className="h-9 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-menthe hover:text-encre">Remettre ceux de Klocka</button>
      </div>
      <ul className="m-0 mt-3 list-none border-y border-trait p-0">
        {raccourcis.map((r) => (
          <li key={r.lettres} className="flex items-center gap-4 border-t border-trait px-2 py-3 first:border-t-0">
            <span className="w-20 text-[15px] tracking-[.3em] text-encre">{lettresPropres(r.lettres)}</span>
            <span className="min-w-0 flex-1 truncate text-[14px] text-craie">{catalogue.find((c) => c.cle === r.cle)?.mot || "Commande retirée"}</span>
            <button type="button" aria-label={`Retirer le raccourci ${r.lettres}`} title="Retirer" onClick={() => ecrireLevres({ raccourcis: raccourcis.filter((x) => x !== r) })} className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}>
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={ajouter} className="mt-4 flex flex-wrap items-center gap-3 px-1">
        <input value={lettres} onChange={(e) => setLettres(e.target.value)} placeholder="Lettres" aria-label="Lettres du raccourci" maxLength={4}
          className="h-10 w-28 rounded-full border border-trait bg-transparent px-4 text-[16px] uppercase tracking-[.2em] text-encre outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-brume focus:border-menthe md:text-[14px]" />
        <select value={cle} onChange={(e) => setCle(e.target.value)} aria-label="Ce que le raccourci ouvre"
          className="h-10 min-w-[220px] flex-1 rounded-full border border-trait bg-transparent px-4 text-[16px] text-encre outline-none focus:border-menthe md:text-[14px]">
          <option value="">Ce qu'il ouvre…</option>
          {catalogue.map((c) => <option key={c.cle} value={c.cle}>{c.mot}</option>)}
        </select>
        <button type="submit" disabled={!l || !cle} className="h-10 rounded-full bg-menthe px-5 text-[14px] font-medium text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">Ajouter</button>
        {l && raccourciDe(l, raccourcis).etat === "exact" && <p className="m-0 w-full text-[12.5px] text-ardoise">Ces lettres ont déjà un raccourci : il sera remplacé.</p>}
      </form>
    </section>
  );
}

function Essais({ donnees, mode, setMode, setDernier, prete, assez, auHasard }) {
  const bilan = bilanEssais(donnees.essais);
  return (
    <section className="k-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 font-titre text-[19px] font-normal text-encre">Vingt essais</h2>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">Un mot appris au hasard, parmi tous : plus dur qu'en vrai, où seuls les mots de l'écran comptent. On continue si 18 sont bien lus et aucun pris pour un autre.</p>
        </div>
        <button type="button" disabled={!prete || !assez}
          onClick={() => { if (mode?.genre === "essai") { setMode(null); return; } ecrireLevres({ essais: [] }); setMode({ genre: "essai", cle: auHasard() }); setDernier(null); }}
          className="h-10 rounded-full bg-menthe px-5 text-[14px] font-medium text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">
          {mode?.genre === "essai" ? "Arrêter" : "Lancer vingt essais"}
        </button>
      </div>
      {!assez && <p className="m-0 mt-3 text-[13.5px] text-ardoise">Apprenez d'abord au moins deux mots.</p>}
      {bilan.total > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[["Bien lus", `${bilan.bons} / ${bilan.total}`], ["Pas compris", bilan.rates], ["Pris pour un autre", bilan.faux]].map(([t, v]) => (
            <div key={t} className="rounded-[14px] bg-ctl px-4 py-3">
              <div className="text-[22px] tabular-nums text-encre">{v}</div>
              <div className="text-[12.5px] text-ardoise">{t}</div>
            </div>
          ))}
        </div>
      )}
      {bilan.total >= ESSAIS && mode?.genre !== "essai" && (
        <p className={`m-0 mt-3 text-[14px] ${bilan.reussi ? "text-menthe" : "text-alerte"}`}>
          {bilan.reussi ? "Réussi : la lecture tient." : "Pas encore : ajoutez des exemples aux mots qui ratent, puis relancez."}
        </p>
      )}
    </section>
  );
}
