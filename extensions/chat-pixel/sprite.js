// Le chat en pixels, dessiné par le code pose par pose, d'après les photos du vrai chat (20 déc. 2026, Jules) :
// gris à poils longs, rayures foncées sur les flancs et le front, collerette et joues claires, yeux vert-jaune
// sous une paupière lourde (le regard blasé), nez rose, queue touffue annelée au bout foncé.
//
// Chaque pose pose des formes (ovales, traits, triangles) sur une petite grille ; le contour sombre, les traits
// entre les pattes et le corps, les ombres et les reflets se calculent ensuite. Rien n'est une image : une pose
// se règle en changeant un chiffre.
(function (racine) {
  "use strict";

  const W = 48;
  const H = 40;
  const SOL = 37; // dernière rangée des pattes

  const PALETTE = {
    o: "#2b2427", // contour
    l: "#4d4445", // trait intérieur, paupière
    b: "#857d7a", // pelage
    B: "#6d6562", // pelage dans l'ombre
    H: "#9e9693", // pelage au soleil
    s: "#5b5251", // rayures
    c: "#bdb1a5", // collerette, joues
    C: "#dbd0c4", // museau, poils clairs
    i: "#c99792", // creux de l'oreille
    n: "#d68e8c", // nez
    e: "#c8d86c", // yeux
    p: "#1e2127", // pupille
    d: "#3e3536", // bout de la queue
    m: "#a3434d", // bouche ouverte
    t: "#f4f0e9", // dents
    w: "#e4ddd4", // moustaches
  };
  const RGB = {};
  for (const [k, hex] of Object.entries(PALETTE)) {
    RGB[k] = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function bruit(a, b, s) {
    let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(s | 0, 1013904223);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // La grille : une lettre de la palette par case, et la pièce qui l'a posée (pour les traits intérieurs).
  function Toile() {
    this.lab = new Array(W * H).fill(null);
    this.z = new Int16Array(W * H).fill(-1);
    this.contour = [];
    this.n = -1;
    this.apres = [];
  }
  Toile.prototype.piece = function (contour) {
    this.n++;
    this.contour[this.n] = !!contour;
  };
  Toile.prototype.pose = function (x, y, l) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const v = typeof l === "function" ? l(x, y) : l;
    if (!v) return;
    const k = y * W + x;
    this.lab[k] = v;
    this.z[k] = this.n;
  };
  // Un détail (oeil, nez, rayure) : change la couleur sans changer la pièce.
  Toile.prototype.marque = function (x, y, l) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const k = y * W + x;
    if (this.lab[k] === null) this.z[k] = this.n;
    this.lab[k] = l;
  };
  Toile.prototype.lit = function (x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    return this.lab[y * W + x];
  };

  // Ovale, avec des touffes de poils en pointe sur le bord (flou) et une inclinaison (angle).
  function ovale(T, cx, cy, rx, ry, l, o) {
    o = o || {};
    const fl = o.flou || 0;
    const a = o.angle || 0;
    const ca = Math.cos(a), sa = Math.sin(a);
    const g = o.graine || 1;
    const nb = o.touffes || Math.max(8, Math.round((rx + ry) * 1.5));
    const R = Math.max(rx, ry) * (1 + fl) + 1;
    for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) {
      for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
        const px = x + 0.5 - cx, py = y + 0.5 - cy;
        const u = (px * ca + py * sa) / rx, v = (-px * sa + py * ca) / ry;
        let lim = 1;
        if (fl) {
          const tour = ((Math.atan2(v, u) / (2 * Math.PI)) + 1) % 1 * nb;
          const i = Math.floor(tour), f = tour - i;
          lim = 1 + fl * (0.35 + 0.65 * bruit(i, 3, g)) * (1 - Math.abs(f - 0.5) * 2);
        }
        if (u * u + v * v <= lim * lim) T.pose(x, y, l);
      }
    }
  }

  function trait(T, x1, y1, x2, y2, r, l) {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
    for (let y = Math.floor(Math.min(y1, y2) - r - 1); y <= Math.ceil(Math.max(y1, y2) + r + 1); y++) {
      for (let x = Math.floor(Math.min(x1, x2) - r - 1); x <= Math.ceil(Math.max(x1, x2) + r + 1); x++) {
        const px = x + 0.5, py = y + 0.5;
        const k = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / L2));
        const ex = px - (x1 + k * dx), ey = py - (y1 + k * dy);
        if (ex * ex + ey * ey <= r * r) T.pose(x, y, l);
      }
    }
  }

  function tri(T, ax, ay, bx, by, cx, cy, l) {
    const s = (x1, y1, x2, y2, px, py) => (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
    for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.ceil(Math.max(ay, by, cy)); y++) {
      for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.ceil(Math.max(ax, bx, cx)); x++) {
        const px = x + 0.5, py = y + 0.5;
        const d1 = s(ax, ay, bx, by, px, py), d2 = s(bx, by, cx, cy, px, py), d3 = s(cx, cy, ax, ay, px, py);
        const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
        if (!(neg && pos)) T.pose(x, y, l);
      }
    }
  }

  // La queue : une suite de segments qui se courbe, ondule vers le bout, annelée, le bout foncé.
  function queue(T, x, y, ang, o) {
    const n = o.n || 7, seg = o.seg || 2.1, r = o.r || 2.2, fin = o.fin || 0.72;
    for (let i = 0; i < n; i++) {
      ang += (o.courbe || 0) + (o.ondule || 0) * Math.sin((o.phase || 0) + i * 0.7) * (i / n);
      const nx = x + Math.cos(ang) * seg, ny = y + Math.sin(ang) * seg;
      const ri = r * (1 - (1 - fin) * i / Math.max(1, n - 1));
      const l = i >= n - 2 ? "d" : (i % 3 === 2 ? "s" : "b");
      trait(T, x, y, nx, ny, ri, l);
      x = nx; y = ny;
    }
  }

  // Pelages
  const flanc = (cy, ry) => (x, y) => {
    const dy = y + 0.5 - cy;
    const v = Math.floor(x + Math.sin(y * 0.55) * 1.4);
    if (((v % 5) + 5) % 5 === 0 && bruit(x, y, 5) > 0.18) return "s";
    if (dy < -ry + 2.2 && bruit(x, y, 9) > 0.55) return "s";
    return "b";
  };
  const face = (cx) => (x, y) => {
    const dx = Math.abs(x + 0.5 - cx);
    if (dx > 4.5) {
      const v = Math.floor(y * 0.9 + dx * 0.7);
      if (v % 4 === 0 && bruit(x, y, 21) > 0.2) return "s";
    }
    return "b";
  };
  const collerette = (x, y) => (bruit(x, y, 31) > 0.93 ? "C" : "c");

  function oeil(T, x, y, e) {
    const r = Math.max(-1, Math.min(1, e.regard || 0));
    if (e.yeux === "fermes") {
      T.marque(x, y + 1, "l"); T.marque(x + 1, y + 1, "l"); T.marque(x + 2, y + 1, "l");
      return;
    }
    if (e.yeux === "heureux") {
      T.marque(x, y + 1, "l"); T.marque(x + 1, y, "l"); T.marque(x + 2, y + 1, "l");
      return;
    }
    for (let i = 0; i < 3; i++) {
      T.marque(x + i, y - 1, "l"); // la paupière lourde
      T.marque(x + i, y, "e");
      T.marque(x + i, y + 1, "e");
    }
    T.marque(x + 1 + r, y, "p");
    T.marque(x + 1 + r, y + 1, "p");
    if (e.yeux === "plisses") for (let i = 0; i < 3; i++) T.marque(x + i, y, "l");
  }

  // La tête de face (ou de trois quarts avec decal), la collerette des joues, le front rayé.
  function tete(T, cx, cy, e, o) {
    o = o || {};
    const d = o.decal || 0;
    const tw = e.oreille ? 1 : 0;
    T.piece(true);
    tri(T, cx - 6.9 + d * 0.5, cy - 2.2, cx - 1.4 + d, cy - 5.3, cx - 5.9 + d, cy - 10.4, "b");
    tri(T, cx + 6.9, cy - 2.2, cx + 1.4 + d, cy - 5.3, cx + 5.9 + d * 0.5 + tw, cy - 10.4 + tw, "b");
    tri(T, cx - 5.6 + d * 0.5, cy - 4.2, cx - 3.0 + d, cy - 5.4, cx - 5.5 + d, cy - 8.6, "i");
    tri(T, cx + 5.6, cy - 4.2, cx + 3.0 + d, cy - 5.4, cx + 5.5 + d * 0.5 + tw, cy - 8.6 + tw, "i");
    ovale(T, cx - 4.4, cy + 3.1, 3.6, 2.9, collerette, { flou: 0.5, graine: 11, touffes: 7 });
    ovale(T, cx + 4.4, cy + 3.1, 3.6, 2.9, collerette, { flou: 0.5, graine: 12, touffes: 7 });
    ovale(T, cx, cy, 7, 6.1, "b", { flou: 0.1, graine: 13 });

    const ex = cx + d;
    for (const [x, y0, y1] of [[ex - 1, cy - 6, cy - 4], [ex, cy - 6, cy - 4], [ex - 3, cy - 5, cy - 4], [ex + 2, cy - 5, cy - 4]]) {
      for (let y = y0; y <= y1; y++) if (T.lit(x, y)) T.marque(x, y, "s");
    }
    ovale(T, ex, cy + 2.5, 2.6, 1.7, "C");
    oeil(T, ex - 5, cy - 2, e);
    oeil(T, ex + 2, cy - 2, e);
    T.marque(ex - 1, cy + 1, "n");
    T.marque(ex, cy + 1, "n");
    if (e.bouche === "ouverte") {
      T.marque(ex - 1, cy + 2, "m"); T.marque(ex, cy + 2, "m");
      T.marque(ex - 2, cy + 3, "t"); T.marque(ex - 1, cy + 3, "m"); T.marque(ex, cy + 3, "m"); T.marque(ex + 1, cy + 3, "t");
      T.marque(ex - 1, cy + 4, "m"); T.marque(ex, cy + 4, "m");
    } else {
      T.marque(ex - 2, cy + 2, "l");
      T.marque(ex + 1, cy + 2, "l");
    }
    // moustaches (de face seulement) : posées après le contour, seulement dans le vide
    if (!d) for (const [x, y] of [[-8, 2], [-9, 1], [-10, 1], [-8, 3], [-9, 4], [-10, 4]]) {
      T.apres.push([ex - 1 + x, cy + y, "w"]);
      T.apres.push([ex - x, cy + y, "w"]);
    }
  }

  function jambe(T, x, y0, pas, l) {
    const dx = pas[0], yb = SOL + 1 + pas[1];
    trait(T, x, y0, x + dx, yb - 1.4, 1.55, l);
    ovale(T, x + dx + 0.5, yb - 0.75, 2.0, 1.05, l);
  }

  function patteAvant(T, x0, y, x1, l) {
    trait(T, x0, y, x1 - 1, y, 1.45, l);
    ovale(T, x1 - 0.4, y + 0.1, 1.9, 1.35, l);
    ovale(T, x1 + 0.7, y + 0.1, 0.8, 1.0, "c");
  }

  // ---- Les poses (tournées vers la droite ; le miroir se fait à l'affichage) ----

  function assis(T, e) {
    const cx = 24;
    T.piece(false);
    queue(T, 29, 35.6, 0.05, { n: 7, seg: 2.1, r: 2.2, courbe: -0.27, ondule: 0.4 * (e.queue == null ? 1 : e.queue), phase: e.t * 2.2 });
    T.piece(false);
    ovale(T, cx, 33, 10.5, 4.8, face(cx), { flou: 0.22, graine: 3 });
    ovale(T, cx, 27.5, 8, 8.5, face(cx), { flou: 0.28, graine: 4 });
    T.piece(true);
    jambe(T, cx - 3.4, 28, [-0.5, 0], "b");
    T.piece(true);
    jambe(T, cx + 2.4, 28, [0.5, 0], "b");
    T.piece(false);
    ovale(T, cx, 25, 5.4, 6.4, collerette, { flou: 0.35, graine: 5 });
    tete(T, cx, 14 + (e.hoche || 0), e);
    return { ombre: [cx + 2, 13] };
  }

  function debout(T, e) {
    const PAS = [[-2.5, 0], [0, -1], [2.5, 0], [0, 0]];
    const f = e.pas || 0;
    const P = (k) => PAS[((k % 4) + 4) % 4];
    const bob = f % 2 === 1 ? -1 : 0;
    T.piece(true);
    jambe(T, 18, 27 + bob, P(f + 2), "B");
    T.piece(true);
    jambe(T, 28.5, 27 + bob, P(f), "B");
    T.piece(false);
    queue(T, 11.5, 23 + bob, -2.55, { n: 8, seg: 2.1, r: 2.3, courbe: 0.19, ondule: 0.35, phase: e.t * 2.4 });
    T.piece(false);
    ovale(T, 14.8, 25.8 + bob, 5.4, 5.8, flanc(25.8, 5.8), { flou: 0.28, graine: 6 });
    ovale(T, 22, 25 + bob, 11, 5.8, flanc(25, 5.8), { flou: 0.28, graine: 7 });
    T.piece(true);
    jambe(T, 15.5, 27 + bob, P(f), "b");
    T.piece(true);
    jambe(T, 31, 27 + bob, P(f + 2), "b");
    T.piece(false);
    ovale(T, 31, 22.4 + bob, 4.2, 5, collerette, { flou: 0.35, graine: 8 });
    tete(T, 34, 14 + bob, e, { decal: 1 });
    return { ombre: [23, 15] };
  }

  function couche(T, e, allonge) {
    const s = e.souffle ? 0.4 : 0;
    const ext = allonge ? 5 : 0;
    T.piece(false);
    queue(T, 10, 34, Math.PI - 0.12, { n: 5, seg: 2, r: 2.1, courbe: 0.04, ondule: 0.2, phase: e.t * 1.4 });
    T.piece(true);
    patteAvant(T, 30, 34.6, 38 + ext, "B");
    T.piece(false);
    ovale(T, 12.5, 30.6 - s, 6, 6.2 + s, flanc(30.6, 6.2), { flou: 0.28, graine: 9 });
    ovale(T, 20.5, 31.3 - s, 12.5, 6.2 + s, flanc(31.3, 6.2), { flou: 0.28, graine: 10 });
    T.piece(false);
    ovale(T, 31.5, 29.6, 4.4, 4.8, collerette, { flou: 0.3, graine: 14 });
    T.piece(true);
    patteAvant(T, 29, 36.3, 40 + ext, "b");
    tete(T, 34, 22, e, { decal: 1 });
    return { ombre: [22 + ext / 2, 16 + ext / 2] };
  }

  function etire(T, e) {
    T.piece(true);
    jambe(T, 12.5, 24, [0, 0], "B");
    T.piece(true);
    trait(T, 27, 32, 35.5, 35.3, 1.45, "B");
    ovale(T, 36.4, 35.6, 1.9, 1.3, "B");
    T.piece(false);
    queue(T, 8.5, 19.5, -1.75, { n: 8, seg: 2.1, r: 2.3, courbe: 0.13, ondule: 0.55, phase: e.t * 3 });
    T.piece(false);
    ovale(T, 11.8, 22.8, 5.4, 5.4, flanc(22.8, 5.4), { flou: 0.28, graine: 15 });
    ovale(T, 18.5, 25.5, 11, 5.4, flanc(25.5, 5.4), { flou: 0.28, graine: 16, angle: 0.3 });
    T.piece(true);
    jambe(T, 15, 25, [0.5, 0], "b");
    T.piece(true);
    trait(T, 28, 33.2, 37.5, 36.3, 1.5, "b");
    ovale(T, 38.6, 36.4, 2, 1.2, "b");
    T.piece(false);
    ovale(T, 29.8, 30.4, 3.8, 4.2, collerette, { flou: 0.35, graine: 17 });
    tete(T, 33, 26.5, e, { decal: 1 });
    return { ombre: [24, 16] };
  }

  function dort(T, e) {
    const s = e.souffle ? 0.5 : 0;
    T.piece(false);
    ovale(T, 13.5, 29.2 - s, 6.8, 6.6 + s, flanc(29.2, 6.6), { flou: 0.28, graine: 18 });
    ovale(T, 21.5, 31 - s / 2, 13, 6.7 + s / 2, flanc(31, 6.7), { flou: 0.28, graine: 19 });
    tete(T, 31, 29.5, e, { decal: 1 });
    T.piece(true);
    queue(T, 9.8, 35, 0.06, { n: 11, seg: 2.15, r: 2.15, courbe: -0.01, ondule: 0.05, phase: e.t, fin: 0.8 });
    return { ombre: [22, 15] };
  }

  const POSES = {
    assis,
    debout,
    couche: (T, e) => couche(T, e, false),
    allonge: (T, e) => couche(T, e, true),
    etire,
    dort: (T, e) => dort(T, Object.assign({}, e, { yeux: "fermes" })),
  };

  // Rend une pose : RGBA (W x H) et le masque des cases du chat (pour ne cliquer que sur lui).
  function dessiner(pose, etat) {
    const e = Object.assign({ t: 0, regard: 0, yeux: "ouverts", bouche: "fermee", pas: 0, oreille: 0, souffle: 0 }, etat || {});
    const T = new Toile();
    const info = (POSES[pose] || assis)(T, e) || {};
    const { lab, z } = T;
    const fin = new Array(W * H).fill(null);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = y * W + x;
        const l = lab[k];
        if (l === null) {
          if (T.lit(x - 1, y) || T.lit(x + 1, y) || T.lit(x, y - 1) || T.lit(x, y + 1)) fin[k] = "o";
          continue;
        }
        let v = l;
        // trait intérieur : la case touche une pièce posée devant elle et qui a un contour
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const kn = ny * W + nx;
          if (lab[kn] !== null && z[kn] > z[k] && T.contour[z[kn]]) { v = "l"; break; }
        }
        if (v === "b") {
          if (!T.lit(x, y + 1)) v = "B";
          else if (!T.lit(x, y - 1)) v = "H";
        }
        fin[k] = v;
      }
    }
    for (const [x, y, l] of T.apres) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (fin[y * W + x] === null) fin[y * W + x] = l;
    }
    const rgba = new Uint8ClampedArray(W * H * 4);
    const masque = new Uint8Array(W * H);
    const [ox, orx] = info.ombre || [24, 13];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = y * W + x;
        const l = fin[k];
        if (l) {
          const c = RGB[l];
          rgba[k * 4] = c[0]; rgba[k * 4 + 1] = c[1]; rgba[k * 4 + 2] = c[2]; rgba[k * 4 + 3] = 255;
          if (l !== "w") masque[k] = 1;
        } else {
          const u = (x + 0.5 - ox) / orx, v = (y + 0.5 - (SOL + 1.6)) / 1.5;
          if (u * u + v * v <= 1) rgba[k * 4 + 3] = 46;
        }
      }
    }
    return { w: W, h: H, rgba, masque };
  }

  // Un petit coeur en pixels pour les caresses.
  const COEUR = [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."];

  racine.ChatPixel = { W, H, dessiner, PALETTE, COEUR, poses: Object.keys(POSES) };
})(typeof globalThis !== "undefined" ? globalThis : this);
