import React, { useEffect, useRef, useState } from "react";
import { ScanFace, Trash2 } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { Switch } from "@/components/ui/switch";
import { Onglets } from "@/components/ui/kit";
import { GROUPES_CAMERA, RACCOURCIS_DEFAUT, catalogueCamera, lettresPropres, lettresUtiles, raccourciDe } from "@/lib/commandes-camera";
import { ESSAIS, EXEMPLES_PAR_MOT, MAX_EXEMPLES, MIN_EXEMPLES, MIN_IMAGES, bilanEssais, exempleAGarder, reconnaitre, rogner } from "@/lib/lecture-levres";
import { TRACES_PAR_LETTRE, creerSuiviLettres, normaliserTrace, reconnaitreLettre } from "@/lib/lettres-air";
import { ajusterRegard, estimerRegard, precisionRegard } from "@/lib/regard-ecran";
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
// Les 9 points du réglage du regard (fractions de la fenêtre).
const POINTS_REGARD = [0.08, 0.5, 0.92].flatMap((y) => [0.06, 0.5, 0.94].map((x) => ({ x, y })));
const enPixels = (precision) => Math.round((precision * Math.hypot(window.innerWidth, window.innerHeight)) / Math.SQRT2);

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
  // { genre: "apprendre", cle, file } | { genre: "essai", cle } | { genre: "lettre", lettre } | { genre: "regard", i, echantillons, prise } | null
  const [mode, setMode] = useState(null);
  const [dernier, setDernier] = useState(null);
  const [lettresLues, setLettresLues] = useState("");
  const [suivreRegard, setSuivreRegard] = useState(false);
  const capteur = useRef(null);
  const cadre = useRef(null);
  const trace = useRef(null);
  const rond = useRef(null);
  const suivi = useRef(creerSuiviLettres());
  const vus = useRef(0);
  const lues = useRef("");
  const etat = useRef({});
  etat.current = { mode, onglet, suivreRegard };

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
        const el = rond.current;
        const modele = lireLevres().regard?.modele;
        if (!el) return;
        if (!etat.current.suivreRegard || !f || !modele) { el.style.opacity = "0"; return; }
        const p = estimerRegard(modele, f);
        el.style.opacity = "1";
        el.style.transform = `translate(${p.x * window.innerWidth - 14}px, ${p.y * window.innerHeight - 14}px)`;
      },
      surMain: (m) => surMain(m),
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
    debut: () => { capteur.current?.commencer(); setLit(true); },
    annule: () => { capteur.current?.annuler(); setLit(false); },
    fin: () => {
      setLit(false);
      const { images } = capteur.current?.finir() || { images: [] };
      const d = lireLevres();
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

  // --- Les lettres : l'index levé seul --------------------------------------------------------------------------------
  const repartir = () => { suivi.current.vider(); vus.current = 0; lues.current = ""; setLettresLues(""); };
  function surMain(m) {
    const s = suivi.current;
    const { traits } = s.pousser(m.vue ? m : { t: m.t, x: 0, y: 0, crayon: false });
    dessinerTrace(s.enCours.length ? s.enCours : traits[traits.length - 1] || []);
    if (traits.length <= vus.current) return;
    const nouveau = traits[traits.length - 1];
    vus.current = traits.length;
    const { mode: md, onglet: og } = etat.current;
    const d = lireLevres();
    if (md?.genre === "lettre") {
      const liste = [...(d.lettres[md.lettre] || []), normaliserTrace(nouveau)].slice(-8);
      const apres = ecrireLevres({ lettres: { ...d.lettres, [md.lettre]: liste } });
      setDernier({ texte: `Tracé ${liste.length} de « ${md.lettre} » gardé.`, ok: true });
      if (liste.length >= TRACES_PAR_LETTRE) {
        const suivante = lettresUtiles(apres.raccourcis || RACCOURCIS_DEFAUT).find((l) => (apres.lettres[l]?.length || 0) < TRACES_PAR_LETTRE);
        setMode(suivante ? { genre: "lettre", lettre: suivante } : null);
      }
      repartir();
      return;
    }
    // Hors de l'onglet des lettres, la main ne dit rien (on bouge les mains en parlant).
    if (og !== "lettres") { repartir(); return; }
    const l = reconnaitreLettre(nouveau, d.lettres);
    if (!l.lettre) { setDernier({ texte: `Lettre pas comprise (${l.raison}).`, ok: false }); repartir(); return; }
    const tout = lues.current + l.lettre;
    const r = raccourciDe(tout, d.raccourcis || RACCOURCIS_DEFAUT);
    if (r.etat === "attendre") { lues.current = tout; setLettresLues(tout); setDernier(null); return; }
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

  // --- Le regard : 9 points, Espace sur chacun ------------------------------------------------------------------------
  useEffect(() => {
    if (mode?.genre !== "regard") return undefined;
    const prendre = () => {
      if (mode.prise) return;
      setMode({ ...mode, prise: true });
      capteur.current?.commencer();
      setTimeout(() => {
        const { regards } = capteur.current?.finir() || { regards: [] };
        const p = POINTS_REGARD[mode.i];
        const echantillons = [...mode.echantillons, ...regards.map((f) => ({ f, x: p.x, y: p.y }))];
        if (mode.i + 1 < POINTS_REGARD.length) { setMode({ genre: "regard", i: mode.i + 1, echantillons }); return; }
        const modele = ajusterRegard(echantillons);
        setMode(null);
        if (!modele) { setDernier({ texte: "Réglage raté : visage pas assez vu. Recommencez face à la caméra.", ok: false }); return; }
        const precision = precisionRegard(echantillons);
        ecrireLevres({ regard: { modele, precision, le: Date.now() } });
        setSuivreRegard(true);
        setDernier({ texte: `Regard réglé${precision ? `, à environ ${enPixels(precision)} px près` : ""}. Le rond suit votre regard.`, ok: true });
      }, 800);
    };
    const touche = (e) => {
      if (e.key === " ") { e.preventDefault(); prendre(); }
      if (e.key === "Escape") setMode(null);
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [mode]);

  // --- Ce que dit la carte de la caméra -------------------------------------------------------------------------------
  const consigne = camera !== "prete" ? null
    : mode?.genre === "apprendre" ? <>Tenez <b>Ctrl</b> et dites « {motDe(mode.cle)} » sans le son. {Math.min(appris(mode.cle), EXEMPLES_PAR_MOT)} / {EXEMPLES_PAR_MOT}</>
      : mode?.genre === "essai" ? <>Essai {donnees.essais.length + 1} / {ESSAIS} : tenez <b>Ctrl</b> et dites « {motDe(mode.cle)} » sans le son.</>
        : mode?.genre === "lettre" ? <>Levez l'index seul et dessinez « {mode.lettre} » d'un seul trait, puis baissez la main. {Math.min(traces(mode.lettre), TRACES_PAR_LETTRE)} / {TRACES_PAR_LETTRE}</>
          : onglet === "lettres" ? <>Dessinez des lettres, l'index levé seul : la page dit le raccourci lu.</>
            : <>Tenez <b>Ctrl</b> et dites un mot appris sans le son : la page dit ce qu'elle a lu.</>;
  const lettresPretes = raccourcis.some((r) => lettresPropres(r.lettres).split("").every((l) => traces(l) >= 2));

  return (
    <div className="min-h-screen px-5 py-5 text-encre md:p-8">
      <div className="mx-auto max-w-[1100px]">
        <header className="mb-8 max-w-[680px]">
          <h1 className="k-titre-page m-0 text-encre">Lèvres</h1>
          <p className="m-0 mt-2 text-[15px] leading-[1.6] text-ardoise">
            Piloter Klocka en silence. Ctrl tenue, dites un mot sans le son : Klocka le lit sur vos lèvres, parmi les mots
            qui ont du sens sur l'écran. Regardez une ligne et dites « Ouvre ». Ou dessinez des lettres dans l'air, l'index
            levé : M puis N ouvre MyNotary. La caméra est lue dans ce navigateur, rien n'est envoyé.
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
                {lit ? "Je lis vos lèvres…" : visage ? "Visage vu" : "Pas de visage : mettez-vous face à la caméra"}
              </p>
            )}
            {consigne && <p className="m-0 mt-4 text-[15px] leading-[1.5] text-encre">{consigne}</p>}
            {lettresLues && <p className="m-0 mt-2 text-[18px] tracking-[.3em] text-encre">{lettresLues}</p>}
            {dernier && <p className={`m-0 mt-2 text-[14px] ${dernier.ok ? "text-menthe" : "text-alerte"}`}>{dernier.texte}</p>}
            {mode && mode.genre !== "regard" && (
              <button type="button" onClick={() => setMode(null)} className="mt-3 h-9 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-menthe hover:text-encre">Arrêter</button>
            )}
            <div className="mt-5 space-y-3 border-t border-trait pt-4 text-[14px]">
              <Interrupteur titre="Lèvres dans toute l'app" detail="Ctrl tenue sur n'importe quelle page fait le mot lu." valeur={donnees.actif} possible={apprisAssez.length >= 2} onChange={(v) => ecrireLevres({ actif: v })} />
              <Interrupteur titre="Lettres dans l'air dans toute l'app" detail="La caméra reste allumée tant que Klocka est à l'écran." valeur={donnees.lettresActif} possible={lettresPretes} onChange={(v) => ecrireLevres({ lettresActif: v })} />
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
                    Pour « Ouvre » : regardez une ligne, une carte ou un onglet, et dites « Ouvre ». Une webcam ne voit le regard
                    qu'à quelques centimètres près : visez de grandes cibles. Rien de ce qui efface, envoie ou signe n'est ouvert
                    au regard. Le réglage : neuf points, regardez chacun et appuyez sur Espace. Gardez la tête comme quand vous
                    travaillez ; refaites-le si vous changez de place.
                  </p>
                  <p className="m-0 mt-3 text-[14px] text-encre">
                    {donnees.regard?.modele ? `Réglé le ${new Date(donnees.regard.le).toLocaleDateString("fr-FR")}${donnees.regard.precision ? `, à environ ${enPixels(donnees.regard.precision)} px près` : ""}.` : "Pas encore réglé."}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button type="button" disabled={camera !== "prete"} onClick={() => { setSuivreRegard(false); setMode({ genre: "regard", i: 0, echantillons: [] }); }} className="h-10 rounded-full bg-menthe px-5 text-[14px] font-medium text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">
                      {donnees.regard?.modele ? "Refaire le réglage" : "Régler le regard"}
                    </button>
                    {donnees.regard?.modele && (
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
                    <p className="m-0 mt-1 px-1 text-[13.5px] text-ardoise">Chaque lettre des raccourcis, trois fois, d'un seul trait, l'index levé seul. Baissez la main, ou arrêtez-vous un instant, entre deux lettres.</p>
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
      <div ref={rond} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[101] h-7 w-7 rounded-full border-2 border-menthe bg-menthe/20 opacity-0" />
      {mode?.genre === "regard" && (
        <div className="fixed inset-0 z-[100] bg-fond">
          <p className="absolute inset-x-0 top-[30%] m-0 text-center text-[15px] text-ardoise">Regardez le point qui brille et appuyez sur Espace. {mode.i + 1} / {POINTS_REGARD.length} · Échap pour arrêter</p>
          {POINTS_REGARD.map((p, i) => (
            <span key={i} className={`absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full ${i === mode.i ? (mode.prise ? "bg-menthe" : "animate-pulse bg-menthe") : i < mode.i ? "bg-menthe/30" : "bg-encre/[0.12]"}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} />
          ))}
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
