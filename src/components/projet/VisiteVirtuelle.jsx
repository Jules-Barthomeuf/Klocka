import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { J } from "@/design/jetons";
import { Carte, TitreCarte } from "./Cartes";
import { fichierVisite, liensDe, visiteMontree } from "@/lib/visite-3d-liens";

// L'afficheur de la visite virtuelle d'un projet (28 déc. 2026, Jules), au dessin de sa « Visite du local Nancy » : la
// pièce à 360° (glisser pour tourner), les pastilles pour passer à la pièce voisine ou monter l'escalier, les pièces en
// pilules en bas, le plan en haut à droite avec le cône du regard, « Maquette 3D » pour faire tourner les niveaux,
// « Photo réelle » pour comparer. Sous la scène, les surfaces du plan et ce qu'il faut vérifier sur place. Tout vient de
// visite.json et des images de son dossier (server/visite-3d.js) ; le moteur est src/lib/visite-3d-moteur.js.

const m2 = (n) => `${Number(n).toFixed(2).replace(".", ",")} m²`;
const webgl = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };

// Les boutons de la visite sur le fond Basalte (28 déc. 2026, demande sur « Nancy 3D » : « le bouton Entrée et les autres,
// la couleur du fond en basalte ») : la pièce choisie et les flèches des escaliers, `.k-fond-basalte` (src/index.css).
function Pilule({ actif = false, children, ...p }) {
  return (
    <button type="button" {...p} aria-pressed={actif}
      className={`h-9 flex-none rounded-full px-4 text-[13.5px] transition-colors ${actif ? "k-fond-basalte" : "bg-surface-pleine/90 text-encre hover:bg-relief"}`}>
      {children}
    </button>
  );
}

// `partie` : « scene » la visite seule, « dessous » les surfaces et ce qu'il faut vérifier, sinon les deux. L'onglet
// Visite pose la barre des onglets entre les deux (28 déc. 2026, Jules) ; visite.json n'est lu qu'une fois.
// `maj` : la date de la dernière retouche (chat), pour relire visite.json seul ; les images non retouchées restent en cache.
export default function VisiteVirtuelle({ dossier, maj = null, partie = "tout" }) {
  const { data: brut, isError } = useQuery({
    queryKey: ["visite-json", dossier, maj],
    queryFn: () => fetch(`${dossier}visite.json${maj ? `?m=${encodeURIComponent(maj)}` : ""}`, { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
    staleTime: Infinity,
    placeholderData: (avant) => avant,
  });
  // Après une retouche, la scène repart de la pièce où l'on était, pas du départ.
  const derniere = useRef(null);
  const V = useMemo(() => {
    const m = visiteMontree(brut);
    return m && derniere.current && m.pieces.some((p) => p.id === derniere.current) ? { ...m, depart: derniere.current } : m;
  }, [brut]);
  if (isError) return partie === "dessous" ? null : <Carte className="p-6 text-[14px] text-ardoise">La visite n'a pas pu être chargée.</Carte>;
  if (!V) return partie === "dessous" ? null : <div className="grid h-[460px] place-items-center rounded-bloc bg-relief"><Loader2 className="h-5 w-5 animate-spin text-ardoise" /></div>;
  if (partie === "scene") return <Scene V={V} dossier={dossier} onPiece={(id) => { derniere.current = id; }} />;
  if (partie === "dessous") return <Sous V={V} />;
  return (
    <div className="space-y-5">
      <Scene V={V} dossier={dossier} onPiece={(id) => { derniere.current = id; }} />
      <Sous V={V} />
    </div>
  );
}

function Scene({ V, dossier, onPiece = () => {} }) {
  const toile = useRef(null), moteur = useRef(null), cone = useRef(null), elements = useRef([]);
  const niveaux = V.niveaux || [];
  const ensemble = niveaux.length > 1 ? niveaux.length : -1;
  const avecMaquette = niveaux.some((n) => n.maquette);
  const pieces = useMemo(() => Object.fromEntries(V.pieces.map((p) => [p.id, p])), [V]);
  const [cur, setCur] = useState(pieces[V.depart] ? V.depart : V.pieces[0].id);
  const [mode, setMode] = useState("v");
  const [lvl, setLvl] = useState(ensemble >= 0 ? ensemble : 0);
  const [message, setMessage] = useState("Chargement");
  const [photo, setPhoto] = useState(null); // l'indice dans la liste des photos de la pièce, ou null
  const [sans3D] = useState(() => !webgl());
  const v = pieces[cur];

  // Les pastilles : les voisines de la pièce en visite, les pièces du niveau dans la maquette.
  const pastilles = useMemo(() => (mode === "m"
    ? V.pieces.filter((p) => lvl !== ensemble && !p.hors_plan && p.niveau === lvl).map((p) => ({ id: p.id, p: [p.x, p.y, p.sol + 0.1], nom: p.nom, sens: "u" }))
    : liensDe(V, cur)), [V, mode, lvl, cur, ensemble]);
  const liste = useRef([]);
  liste.current = pastilles.map((p, i) => ({ ...p, el: elements.current[i] }));

  useEffect(() => {
    if (sans3D || !toile.current) return undefined;
    const m = moteur.current = (async () => (await import("@/lib/visite-3d-moteur")).creerVisite(toile.current, V, dossier, {
      onMessage: setMessage, onPiece: (id) => { setCur(id); onPiece(id); }, cone: () => cone.current, pastilles: () => liste.current,
    }))();
    return () => { m.then((x) => x.detruire()).catch(() => {}); moteur.current = null; };
  }, [V, dossier, sans3D]);
  useEffect(() => { moteur.current?.then((x) => x.redessiner()); }, [pastilles]);

  const aller = (id, direction) => { setPhoto(null); moteur.current?.then((x) => x.aller(id, direction)); };
  const choisirMode = (m) => { setMode(m); moteur.current?.then((x) => x.choisirMode(m)); };
  const montrer = (i) => { setLvl(i); moteur.current?.then((x) => x.montrer(i)); };
  const photosPiece = (v?.photos || []).map((i) => V.photos?.[i]).filter(Boolean);
  const vraie = photo != null ? photosPiece[photo % photosPiece.length] : null;
  const pieceNiveau = V.pieces.filter((p) => p.niveau === v.niveau && !p.hors_plan);

  if (sans3D) {
    const p = V.photos?.[0];
    return (
      <Carte className="p-6 text-[14px] text-ardoise">
        La 3D n'est pas disponible dans ce navigateur.{p && <img src={fichierVisite(V, dossier, p.src)} alt={p.legende || ""} className="mt-4 w-full rounded-[12px]" />}
      </Carte>
    );
  }
  return (
    <div className="relative h-[min(78vh,820px)] min-h-[460px] select-none overflow-hidden rounded-bloc bg-relief max-md:h-[78vh]">
      <canvas ref={toile} tabIndex={0} aria-label="Vue à 360 degrés, flèches du clavier pour tourner" className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing" />
      <div className="pointer-events-none absolute inset-0">
        {pastilles.map((h, i) => (
          <button key={`${mode}-${h.id}-${i}`} ref={(el) => { elements.current[i] = el; }} type="button"
            onClick={() => { if (mode === "m") { choisirMode("v"); aller(h.id); } else aller(h.id, 1); }}
            // `scale: none` : la pression générale des boutons (scale .98, index.css) s'appliquait avant la translation du
            // moteur et tirait la pastille vers le coin haut gauche ; la pression se fait sur le rond seul (28 déc. 2026).
            style={{ visibility: "hidden", scale: "none", textShadow: "0 1px 6px rgba(0,0,0,.8)" }}
            className="group pointer-events-auto absolute left-0 top-0 grid justify-items-center gap-1 text-[13.5px] font-medium text-encre will-change-transform">
            <i className={`grid place-items-center rounded-full k-fond-basalte border-2 border-encre shadow-lg transition-transform group-hover:scale-110 group-active:scale-95 ${mode === "m" ? "h-10 w-10" : "h-12 w-12"}`}>
              {h.sens === "d" ? <ArrowDown className="h-5 w-5" strokeWidth={2.6} /> : <ArrowUp className="h-5 w-5" strokeWidth={2.6} />}
            </i>
            {h.nom}
          </button>
        ))}
      </div>

      <div className="pointer-events-none absolute left-3 right-3 top-3 flex flex-wrap gap-2 [&>*]:pointer-events-auto">
        <Pilule actif={mode === "v"} onClick={() => choisirMode("v")}>Visite</Pilule>
        {avecMaquette && <Pilule actif={mode === "m"} onClick={() => choisirMode("m")}>Maquette 3D</Pilule>}
        {mode === "v" && photosPiece.length > 0 && <Pilule onClick={() => setPhoto(0)}>Photo réelle</Pilule>}
      </div>

      {mode === "v" && niveaux[v.niveau]?.plan && (
        <div className="absolute right-3 top-3 w-[min(300px,40vw)] rounded-[12px] bg-surface-pleine/95 p-2 max-md:top-14 max-md:w-[46vw]">
          <p className="m-0 mb-0.5 text-[12.5px] font-medium text-encre">{niveaux[v.niveau].nom}{niveaux[v.niveau].indicatif ? " (indicatif)" : ""}</p>
          <svg viewBox={V.plan_vue || "0 0 20 8"} role="img" aria-label="Position sur le plan" className="block w-full">
            <path d={niveaux[v.niveau].plan} fill="none" stroke={J.encre} strokeWidth=".2" strokeDasharray={niveaux[v.niveau].indicatif ? ".5 .3" : undefined} />
            <g ref={cone}><path d="M0 0L2.6-1.7A3.1 3.1 0 0 1 2.6 1.7Z" fill={J.menthe} opacity=".4" /></g>
            {pieceNiveau.map((p) => (
              <circle key={p.id} cx={p.x} cy={p.y} r={p.id === cur ? 0.42 : 0.32} fill={p.id === cur ? J.menthe : J["surface-pleine"]} stroke={J.menthe} strokeWidth=".12"
                style={{ cursor: "pointer" }} onClick={() => aller(p.id)}><title>{p.nom}</title></circle>
            ))}
          </svg>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-[68px] left-3 max-w-[60%] rounded-[10px] bg-fond/70 px-3.5 py-2 backdrop-blur max-md:max-w-[80%]">
        <b className="block text-[28px] font-medium leading-tight tracking-[-0.01em] text-encre max-md:text-[22px]">{mode === "m" ? (lvl === ensemble ? "Tous les niveaux" : niveaux[lvl]?.nom) : v.nom}</b>
        <span className="text-[13.5px] text-craie">{mode === "m" ? (lvl === ensemble ? "Glissez pour tourner, choisissez un niveau" : "Glissez pour tourner, choisissez un point pour entrer") : v.sous}</span>
      </div>

      <nav aria-label="Pièces" className="absolute inset-x-0 bottom-0 flex gap-2 overflow-x-auto p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {mode === "m"
          ? [...niveaux.map((n, i) => [i, n.nom]), ...(ensemble >= 0 ? [[ensemble, "Ensemble"]] : [])].map(([i, nom]) => <Pilule key={i} actif={i === lvl} onClick={() => montrer(i)}>{nom}</Pilule>)
          : V.pieces.map((p) => <Pilule key={p.id} actif={p.id === cur} onClick={() => aller(p.id)}>{p.nom}</Pilule>)}
      </nav>

      {message && <div role="status" className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fond/80 px-4 py-2 text-[13.5px] text-encre">{message}</div>}

      {vraie && (
        <div className="absolute inset-0 z-10 grid grid-rows-[auto_minmax(0,1fr)_auto] gap-2.5 bg-fond/95 p-3">
          <div className="flex items-center justify-between gap-2">
            <span>{photosPiece.length > 1 && <Pilule onClick={() => setPhoto((n) => n + 1)}>Photo suivante</Pilule>}</span>
            <Pilule onClick={() => setPhoto(null)}>Revenir à la visite</Pilule>
          </div>
          <img src={fichierVisite(V, dossier, vraie.src)} alt={vraie.legende || ""} className="h-full w-full object-contain" />
          <p className="m-0 text-center text-[14px] text-craie">Photo réelle : {vraie.legende}</p>
        </div>
      )}
    </div>
  );
}

function Sous({ V }) {
  const s = V.surfaces;
  const a = V.a_verifier;
  const max = Math.max(1, ...((s?.niveaux || []).flatMap((n) => n.lignes.map((l) => l[1]))));
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {s && (
        <Carte className="p-6 max-md:p-5">
          <TitreCarte titre="Surfaces du plan" sous={s.note} />
          {s.total ? <div className="mt-3 text-[28px] font-medium tabular-nums text-encre">{m2(s.total)}</div> : null}
          {(s.niveaux || []).map((n) => (
            <div key={n.nom} className="mt-5">
              <div className="mb-1 text-[14px] font-medium text-encre">{n.nom}, {m2(n.lignes.reduce((t, l) => t + l[1], 0))}</div>
              {n.lignes.map(([nom, val]) => (
                <div key={nom} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-1.5 text-[14px]">
                  <span className="text-craie">{nom}</span>
                  <span className="font-medium tabular-nums text-encre">{m2(val)}</span>
                  <i className="col-span-2 block h-1.5 rounded-full bg-relief"><i className="block h-full rounded-full bg-menthe" style={{ width: `${(val / max) * 100}%` }} /></i>
                </div>
              ))}
            </div>
          ))}
        </Carte>
      )}
      {a?.points?.length > 0 && (
        <Carte className="p-6 max-md:p-5">
          <TitreCarte titre="À vérifier sur place" sous={a.intro} />
          <div className="mt-3 flex flex-col">
            {a.points.map((p, i) => (
              <div key={p.titre} className={`py-3 ${i ? "border-t border-trait" : ""}`}>
                <div className="text-[14px] font-medium text-encre">{p.titre}</div>
                <div className="text-[14px] text-craie">{p.texte}</div>
              </div>
            ))}
          </div>
        </Carte>
      )}
    </div>
  );
}
