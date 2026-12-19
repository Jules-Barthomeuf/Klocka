import React, { useMemo, useState } from "react";

/*
 * La vue d'ensemble du Cerveau, au dessin isométrique de la maquette de Jules (19 déc. 2026 : « je veux exactement que tu
 * fasses comme sur la capture d'écran »).
 *   - Klocka au centre : un cube sur trois plateaux, dans un halo.
 *   - L'équipe en hexagone autour (Paul en haut, Maxime et Coralie de chaque côté, Jules et Nora dessous), chacun un pion
 *     sur un plateau ; « Leçons » en bas (faits validés du Cerveau et règles des assistants).
 *   - Autour de chacun, ce qu'il a fait : ses derniers projets (une boutique ; store rouge et boîte sombre quand le projet
 *     est en transaction), les clients à qui ils ont été présentés (pion blanc sur un socle rond, relié au projet), son
 *     agence la plus fréquente (une épingle) et sa dernière fiche (une feuille, reliée à l'agence).
 *   - Les traits suivent les deux axes de la grille, avec un coude arrondi. Pointillé jaune : une présentation dont la
 *     date est estimée (pas encore confirmée par le journal).
 *   - Qui est en ligne : la bulle de ce qu'il regarde (« Analyse K-Way Quimper ») et une lumière qui file de Klocka à lui.
 * Pur dessin : les données viennent de CarteCerveau (/api/dashboard-equipe/cerveau et le direct de la Ruche).
 */

const pervenche = (a) => `rgb(var(--k-pervenche-rgb) / ${a})`;
const encre = (a) => `rgb(var(--k-encre-rgb) / ${a})`;
const fond = (a = 1) => `rgb(var(--k-fond-rgb) / ${a})`;
const teinte = (role, a = 1) => `rgb(var(--k-${role}-rgb) / ${a})`;

// Le nom d'un projet sans son adresse.
const nomCourt = (t) => { const s = String(t || "").split(" - ")[0].trim(); return s.length >= 3 ? s : String(t || "").trim(); };
const court = (t, n = 19) => { const s = String(t || "").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

// Les places de l'équipe, en écran (la grille isométrique : une pente d'un demi).
const PLACES = {
  "paul.dz@klocka.immo": { x: 0, y: -306 },
  "maxime.p@klocka.immo": { x: -340, y: -170 },
  "coralie.g@klocka.immo": { x: 340, y: -170 },
  "jules.b@klocka.immo": { x: -340, y: 170 },
  "nora.l@klocka.immo": { x: 340, y: 170 },
};
const LIBRES = [{ x: 0, y: -306 }, { x: -340, y: -170 }, { x: 340, y: -170 }, { x: -340, y: 170 }, { x: 340, y: 170 }];
const LECONS = { x: 0, y: 306 };
const AUVENTS = ["bleu", "vert", "menthe"];

/** Pure : la part de l'écran où vont les éléments d'une personne (son côté, sa hauteur). */
function dansSaZone(c, p) {
  if (p.x === 0) return p.y < 0 ? c.y <= p.y + 40 && Math.abs(c.x) <= 470 : c.y >= p.y - 40 && Math.abs(c.x) <= 470;
  if (Math.sign(c.x) !== Math.sign(p.x) || Math.abs(c.x) < Math.abs(p.x) - 140) return false;
  return p.y < 0 ? c.y <= p.y + 150 && c.y >= p.y - 330 : c.y >= p.y - 150 && c.y <= p.y + 330;
}

/** Pure : la scène (nœuds placés et liens), à partir de la carte. */
export function scene({ personnes = [], projets = [], fiches = [] }) {
  const equipe = personnes.filter((p) => p.email !== "autres").slice(0, 5);
  const prises = new Set(equipe.map((p) => PLACES[p.email]).filter(Boolean));
  const libres = LIBRES.filter((l) => !prises.has(l));
  const noeuds = [{ id: "klocka", genre: "klocka", x: 0, y: 0, w: 300, h: 200 }, { id: "lecons", genre: "lecons", x: LECONS.x, y: LECONS.y, w: 170, h: 140 }];
  const liens = [];
  for (const p of equipe) {
    const pl = PLACES[p.email] || libres.shift() || { x: 0, y: -400 };
    noeuds.push({ id: `p:${p.email}`, genre: "personne", personne: p, x: pl.x, y: pl.y, w: 200, h: 180, qui: p.email });
    liens.push({ de: "klocka", a: `p:${p.email}`, genre: "equipe", qui: p.email });
  }
  liens.push({ de: "klocka", a: "lecons", genre: "equipe" });

  // Les places libres de la grille, du côté de chaque personne ; chacun pose un élément à son tour.
  const W = 176, H = 128;
  const occupe = (x, y) => noeuds.some((n) => Math.abs(n.x - x) < (n.w + W) / 2 && Math.abs(n.y - y) < (n.h + H) / 2);
  const grille = [];
  for (let a = -12; a <= 12; a += 1) for (let b = -12; b <= 12; b += 1) grille.push({ x: (a - b) * 68, y: (a + b) * 34 });
  const placer = (item, ancre, personne) => {
    let mieux = null;
    for (const c of grille) {
      if (Math.hypot(c.x, c.y * 2) < 330 || !dansSaZone(c, personne) || occupe(c.x, c.y)) continue;
      const d = Math.hypot(c.x - ancre.x, (c.y - ancre.y) * 1.4);
      if (d < 130) continue;
      if (!mieux || d < mieux.d) mieux = { ...c, d };
    }
    if (!mieux) return null;
    const n = { ...item, x: mieux.x, y: mieux.y, w: W, h: H };
    noeuds.push(n);
    return n;
  };

  // Ce que chacun montre : ses quatre derniers projets, deux clients, son agence, sa dernière fiche.
  const files = equipe.map((p) => {
    const pn = noeuds.find((n) => n.id === `p:${p.email}`);
    const etapes = [];
    const poses = [];
    projets.filter((x) => x.qui === p.email).slice(0, 4).forEach((x, i) => etapes.push(() => {
      const n = placer({ id: `pr:${x.id}`, genre: "projet", projet: x, qui: p.email, auvent: x.transaction ? "alerte" : AUVENTS[i % AUVENTS.length], sombre: !!x.transaction }, pn, pn);
      if (n) { liens.push({ de: pn.id, a: n.id, genre: "projet", qui: p.email }); poses.push(n); }
    }));
    const vus = new Set();
    for (let k = 0; k < 2; k += 1) etapes.push(() => {
      for (const pr of poses) for (const c of pr.projet.clients) {
        if (vus.has(c.email)) continue;
        vus.add(c.email);
        const n = placer({ id: `c:${pr.projet.id}:${c.email}`, genre: "client", client: c, projet: pr.projet, qui: p.email }, pr, pn);
        if (n) liens.push({ de: pr.id, a: n.id, genre: c.estimee ? "estime" : "client", qui: p.email });
        return;
      }
    });
    const siennes = fiches.filter((f) => f.qui === p.email);
    const agenceDe = (f) => { const a = f.agence || f.agent; return a && !/^\(essai\)/i.test(a) ? a : null; };
    const parAgence = new Map();
    for (const f of siennes) { const a = agenceDe(f); if (a) parAgence.set(a, (parAgence.get(a) || 0) + 1); }
    const agence = [...parAgence.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    let an = null;
    if (agence) etapes.push(() => { an = placer({ id: `a:${p.email}:${agence}`, genre: "agence", nom: agence, qui: p.email }, pn, pn); if (an) liens.push({ de: pn.id, a: an.id, genre: "agence", qui: p.email }); });
    const derniere = siennes[0];
    if (derniere) etapes.push(() => {
      const ancre = an && agenceDe(derniere) === agence ? an : pn;
      const fn = placer({ id: `f:${derniere.id}`, genre: "fiche", fiche: derniere, qui: p.email }, ancre, pn);
      if (fn) liens.push({ de: ancre.id, a: fn.id, genre: "fiche", qui: p.email });
    });
    return etapes;
  });
  for (let tour = 0; files.some((f) => f.length > tour); tour += 1) for (const f of files) if (f[tour]) f[tour]();

  // Les collaborations : un projet posé, relié aussi à l'autre personne qui y travaille.
  for (const n of noeuds.filter((x) => x.genre === "projet")) {
    for (const e of n.projet.equipe) if (e !== n.qui && noeuds.some((x) => x.id === `p:${e}`)) liens.push({ de: n.id, a: `p:${e}`, genre: "collabore", qui: n.qui, autre: e });
  }
  // Ce qui est dessiné : sa demi-largeur, sa demi-hauteur et son milieu, pour le cadrage.
  const b = noeuds.reduce((m, n) => ({ x0: Math.min(m.x0, n.x - n.w / 2), x1: Math.max(m.x1, n.x + n.w / 2), y0: Math.min(m.y0, n.y - n.h / 2), y1: Math.max(m.y1, n.y + n.h / 2) }), { x0: -300, x1: 300, y0: -300, y1: 300 });
  const ext = { x: (b.x1 - b.x0) / 2, y: (b.y1 - b.y0) / 2, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 };
  return { noeuds, liens, ext };
}

/** Pure : un trait de A à B le long des deux axes de la grille, coude arrondi. */
export function chemin(a, b, r = 18) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const s = (dx + 2 * dy) / 2;
  const t = { x: a.x + s, y: a.y + s / 2 };
  const l1 = Math.hypot(t.x - a.x, t.y - a.y), l2 = Math.hypot(b.x - t.x, b.y - t.y);
  if (l1 < 1 || l2 < 1) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  const k1 = Math.min(r, l1 / 2) / l1, k2 = Math.min(r, l2 / 2) / l2;
  const p1 = { x: t.x - (t.x - a.x) * k1, y: t.y - (t.y - a.y) * k1 };
  const p2 = { x: t.x + (b.x - t.x) * k2, y: t.y + (b.y - t.y) * k2 };
  return `M ${a.x} ${a.y} L ${p1.x} ${p1.y} Q ${t.x} ${t.y} ${p2.x} ${p2.y} L ${b.x} ${b.y}`;
}

// ———————————————————————————————————————— les pièces, dessinées autour de (0, 0) : le milieu du dessus du plateau
function Plateau({ w = 120, e = 12, vif = false, rond = false }) {
  const h = w / 2;
  const dessus = vif ? pervenche(0.3) : pervenche(0.14);
  const bord = vif ? pervenche(0.75) : pervenche(0.32);
  if (rond) {
    return (
      <g>
        <path d={`M ${-w / 2} 0 A ${w / 2} ${h / 2} 0 0 0 ${w / 2} 0 L ${w / 2} ${e} A ${w / 2} ${h / 2} 0 0 1 ${-w / 2} ${e} Z`} fill={fond()} />
        <path d={`M ${-w / 2} 0 A ${w / 2} ${h / 2} 0 0 0 ${w / 2} 0 L ${w / 2} ${e} A ${w / 2} ${h / 2} 0 0 1 ${-w / 2} ${e} Z`} fill={pervenche(0.1)} stroke={pervenche(0.25)} />
        <ellipse cx="0" cy="0" rx={w / 2} ry={h / 2} fill={fond()} />
        <ellipse cx="0" cy="0" rx={w / 2} ry={h / 2} fill={dessus} stroke={bord} />
      </g>
    );
  }
  const haut = `0,${-h / 2} ${w / 2},0 0,${h / 2} ${-w / 2},0`;
  const gauche = `${-w / 2},0 0,${h / 2} 0,${h / 2 + e} ${-w / 2},${e}`;
  const droite = `0,${h / 2} ${w / 2},0 ${w / 2},${e} 0,${h / 2 + e}`;
  return (
    <g>
      {[gauche, droite, haut].map((pts) => <polygon key={pts} points={pts} fill={fond()} />)}
      <polygon points={gauche} fill={pervenche(vif ? 0.2 : 0.1)} stroke={pervenche(0.22)} strokeLinejoin="round" />
      <polygon points={droite} fill={pervenche(vif ? 0.12 : 0.06)} stroke={pervenche(0.22)} strokeLinejoin="round" />
      <polygon points={haut} fill={dessus} stroke={bord} strokeLinejoin="round" />
    </g>
  );
}

function Pion({ s = 1, blanc = false }) {
  const c = blanc ? "url(#cerveau-blanc)" : "url(#cerveau-pion)";
  return (
    <g transform={`scale(${s})`}>
      <ellipse cx="0" cy="-2" rx="15" ry="6" fill={blanc ? encre(0.25) : pervenche(0.35)} />
      <path d="M -13 -3 C -13 -16 -7 -27 0 -27 C 7 -27 13 -16 13 -3 C 6 0 -6 0 -13 -3 Z" fill={c} />
      <circle cx="0" cy="-35" r="9" fill={c} />
    </g>
  );
}

function Boutique({ auvent = "bleu", sombre = false }) {
  const H = 30, L = 24;
  const pt = (t, s) => `${-L + L * t},${-H + (L / 2) * t + s * H}`;
  const face = (t1, t2, s1, s2) => `${pt(t1, s1)} ${pt(t2, s1)} ${pt(t2, s2)} ${pt(t1, s2)}`;
  const dessus = sombre ? encre(0.16) : pervenche(0.6);
  const avant = sombre ? encre(0.09) : pervenche(0.4);
  const cote = sombre ? encre(0.05) : pervenche(0.26);
  return (
    <g transform="translate(0 -6)">
      <polygon points={`${-L},${-H} 0,${-H + L / 2} 0,${L / 2} ${-L},0`} fill={fond()} />
      <polygon points={`0,${-H + L / 2} ${L},${-H} ${L},0 0,${L / 2}`} fill={fond()} />
      <polygon points={`${-L},${-H} 0,${-H + L / 2} 0,${L / 2} ${-L},0`} fill={avant} />
      <polygon points={`0,${-H + L / 2} ${L},${-H} ${L},0 0,${L / 2}`} fill={cote} />
      <polygon points={`0,${-H - L / 2} ${L},${-H} 0,${-H + L / 2} ${-L},${-H}`} fill={fond()} />
      <polygon points={`0,${-H - L / 2} ${L},${-H} 0,${-H + L / 2} ${-L},${-H}`} fill={dessus} stroke={sombre ? encre(0.2) : pervenche(0.8)} strokeWidth="0.8" />
      {[0, 1, 2, 3].map((k) => <polygon key={k} points={face(k / 4, (k + 1) / 4, 0.1, 0.4)} fill={k % 2 ? encre(0.92) : teinte(auvent, 0.95)} />)}
      <polygon points={face(0.15, 0.85, 0.52, 0.86)} fill={sombre ? encre(0.12) : fond(0.55)} />
    </g>
  );
}

function Epingle() {
  return (
    <g transform="translate(0 -4)">
      <ellipse cx="0" cy="0" rx="7" ry="3" fill={fond(0.6)} />
      <path d="M 0 -2 C -9 -14 -14 -22 -14 -30 A 14 14 0 1 1 14 -30 C 14 -22 9 -14 0 -2 Z" fill="url(#cerveau-blanc)" />
      <circle cx="0" cy="-30" r="5.5" fill={fond(0.9)} />
    </g>
  );
}

function Feuille() {
  return (
    <g transform="translate(0 -4)">
      <polygon points="-13,-46 9,-35 9,-3 -13,-14" fill="url(#cerveau-blanc)" />
      <polygon points="-13,-46 -9,-48 13,-37 9,-35" fill={encre(0.6)} />
      {[0, 1, 2, 3].map((k) => <line key={k} x1="-9" y1={-38 + k * 6} x2="5" y2={-31 + k * 6} stroke={pervenche(0.7)} strokeWidth="1.6" />)}
    </g>
  );
}

function Lecons() {
  return (
    <g>
      {[0, 1, 2].map((k) => (
        <g key={k} transform={`translate(0 ${-10 - k * 11})`}>
          <polygon points="-38,0 0,19 0,25 -38,6" fill={pervenche(0.45)} />
          <polygon points="0,19 38,0 38,6 0,25" fill={pervenche(0.3)} />
          <polygon points="0,-19 38,0 0,19 -38,0" fill={k === 2 ? "url(#cerveau-blanc)" : encre(0.85)} stroke={pervenche(0.5)} strokeWidth="0.8" />
        </g>
      ))}
    </g>
  );
}

function Centre() {
  return (
    <g>
      <Plateau w={250} e={10} vif />
      <g transform="translate(0 -14)"><Plateau w={196} e={10} vif /></g>
      <g transform="translate(0 -28)"><Plateau w={142} e={10} vif /></g>
      <g transform="translate(0 -40)">
        <polygon points="-36,-18 0,0 0,40 -36,22" fill={pervenche(0.85)} />
        <polygon points="0,0 36,-18 36,22 0,40" fill={pervenche(0.62)} />
        <polygon points="0,-36 36,-18 0,0 -36,-18" fill="url(#cerveau-blanc)" />
      </g>
    </g>
  );
}

const GENRES_DIRECT = { analyse: "Analyse", dossier: "Projet", projet: "Projet", client: "Client" };

/**
 * La scène : `carte` (personnes, projets, fiches, lecons), `direct` (l'équipe du plateau : en_ligne, sur),
 * et les gestes.
 */
export default function CerveauIso({ plan, carte, direct = [], onPersonne, onProjet, onClient, onFiche, onLecons }) {
  const [survol, setSurvol] = useState(null); // l'adresse de la personne dont on suit le fil
  const parId = useMemo(() => new Map(plan.noeuds.map((n) => [n.id, n])), [plan]);
  const enLigne = useMemo(() => new Map((direct || []).filter((p) => p.en_ligne).map((p) => [String(p.email || "").toLowerCase(), p])), [direct]);
  const bulle = (email) => {
    const d = enLigne.get(email);
    if (!d) return null;
    const s = d.sur?.[0];
    return s ? `${GENRES_DIRECT[s.genre] || "Sur"} ${court(s.nom, 24)}` : "En ligne";
  };
  const eteint = (qui) => survol && qui && qui !== survol;
  const lecons = carte.lecons || { faits: 0, regles: 0 };
  const geste = (n) => () => {
    if (n.genre === "personne") onPersonne(n.personne.email);
    else if (n.genre === "projet") onProjet(n.projet.id);
    else if (n.genre === "client") onClient(n.client, n.projet);
    else if (n.genre === "fiche") onFiche(n.fiche.id);
    else if (n.genre === "agence") onPersonne(n.qui);
    else if (n.genre === "lecons") onLecons();
  };

  const tries = [...plan.noeuds].sort((a, b) => a.y - b.y);
  return (
    <svg className="absolute overflow-visible" style={{ left: 0, top: 0 }} width="1" height="1">
      <defs>
        <linearGradient id="cerveau-pion" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "rgb(var(--k-pervenche-rgb))", stopOpacity: 0.75 }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--k-pervenche-rgb))", stopOpacity: 1 }} />
        </linearGradient>
        <linearGradient id="cerveau-blanc" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "rgb(var(--k-encre-rgb))", stopOpacity: 1 }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--k-pervenche-rgb))", stopOpacity: 0.9 }} />
        </linearGradient>
        <radialGradient id="cerveau-halo">
          <stop offset="0" style={{ stopColor: "rgb(var(--k-pervenche-rgb))", stopOpacity: 0.32 }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--k-pervenche-rgb))", stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      {/* Un fondu seul : un flou découperait les noms à la taille du dessin. */}
      <style>{`@keyframes cerveau-iso { from { opacity: 0; } } .cerveau-iso { animation: cerveau-iso .5s ease both; }`}</style>
      <ellipse cx="0" cy="0" rx="330" ry="200" fill="url(#cerveau-halo)" />
      <polygon points="0,-180 360,0 0,180 -360,0" fill={pervenche(0.035)} stroke={pervenche(0.1)} />

      {/* Les traits, sous les pièces. */}
      {plan.liens.map((l, i) => {
        const a = parId.get(l.de), b = parId.get(l.a);
        if (!a || !b) return null;
        const vivant = l.genre === "equipe" && l.qui && enLigne.has(l.qui);
        const d = chemin(a, b);
        const op = eteint(l.qui) && !(l.autre && l.autre === survol) ? 0.08 : 1;
        const couleur = l.genre === "estime" ? teinte("jaune", 0.85) : l.genre === "collabore" ? pervenche(0.32) : vivant ? encre(0.85) : pervenche(l.genre === "equipe" ? 0.5 : 0.38);
        return (
          <g key={i} style={{ opacity: op, transition: "opacity .3s ease" }}>
            <path d={d} fill="none" stroke={couleur} strokeWidth={vivant ? 2.4 : l.genre === "equipe" ? 1.6 : 1.2} strokeDasharray={l.genre === "estime" ? "6 6" : l.genre === "collabore" ? "2 5" : undefined} strokeLinecap="round" />
            {vivant && (
              <circle r="7" fill={encre(1)} style={{ filter: `drop-shadow(0 0 8px ${pervenche(1)})` }}>
                <animateMotion dur="2.4s" repeatCount="indefinite" path={d} />
              </circle>
            )}
          </g>
        );
      })}

      {/* Les pièces, de l'arrière vers l'avant. */}
      {tries.map((n) => {
        const op = eteint(n.qui) ? 0.18 : 1;
        const cliquable = n.genre !== "klocka";
        const nom = n.genre === "personne" ? n.personne.prenom : n.genre === "projet" ? court(nomCourt(n.projet.titre)) : n.genre === "client" ? court(n.client.nom, 20)
          : n.genre === "agence" ? court(n.nom) : n.genre === "fiche" ? court(n.fiche.locataire?.split(" · ")[0] || n.fiche.rue || "Fiche") : n.genre === "lecons" ? "Leçons" : "Klocka";
        const sous = n.genre === "projet" ? n.projet.ville : n.genre === "fiche" ? n.fiche.ville : n.genre === "lecons" ? `${lecons.faits + lecons.regles} retenues` : null;
        const bas = n.genre === "klocka" ? 46 : n.genre === "personne" ? 60 : n.genre === "lecons" ? 44 : 36;
        const texte = bulle(n.personne?.email);
        return (
          <g key={n.id} data-noeud={n.id} transform={`translate(${n.x} ${n.y})`} style={{ opacity: op, transition: "opacity .3s ease", cursor: cliquable ? "pointer" : "default" }}
            className="cerveau-iso" onClick={cliquable ? geste(n) : undefined}
            onPointerEnter={() => n.qui && setSurvol(n.qui)} onPointerLeave={() => setSurvol(null)}
            role={cliquable ? "button" : undefined} aria-label={cliquable ? nom : undefined}>
            {n.genre === "klocka" && <Centre />}
            {n.genre === "personne" && <><Plateau w={150} e={14} vif={survol === n.qui || !!texte} /><g transform="translate(0 -4)"><Pion s={1.45} /></g></>}
            {n.genre === "lecons" && <><Plateau w={124} e={12} /><Lecons /></>}
            {n.genre === "projet" && <><Plateau w={104} e={10} /><Boutique auvent={n.auvent} sombre={n.sombre} /></>}
            {n.genre === "client" && <><Plateau w={78} e={10} rond /><g transform="translate(0 -2)"><Pion s={0.95} blanc /></g></>}
            {n.genre === "agence" && <><Plateau w={92} e={10} /><Epingle /></>}
            {n.genre === "fiche" && <><Plateau w={84} e={9} /><Feuille /></>}
            <text y={bas + (n.genre === "personne" ? 12 : 4)} textAnchor="middle" fill={encre(1)} stroke={fond(0.9)} strokeWidth="5" paintOrder="stroke" strokeLinejoin="round"
              style={{ fontSize: n.genre === "personne" ? 30 : n.genre === "klocka" ? 32 : 20, fontWeight: 650, letterSpacing: "-0.01em" }}>{nom}</text>
            {sous && <text y={bas + 29} textAnchor="middle" fill={encre(0.55)} stroke={fond(0.9)} strokeWidth="5" paintOrder="stroke" style={{ fontSize: 18 }}>{court(sous, 22)}</text>}
            {texte && (
              <g transform="translate(0 -92)">
                <rect x={-(texte.length * 6.2 + 20)} y="-20" width={texte.length * 12.4 + 40} height="40" rx="11" fill={encre(1)} />
                <polygon points="-8,19 8,19 0,28" fill={encre(1)} />
                <text y="7" textAnchor="middle" fill={fond(1)} style={{ fontSize: 20, fontWeight: 600 }}>{texte}</text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
