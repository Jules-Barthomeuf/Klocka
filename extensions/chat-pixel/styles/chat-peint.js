// Le chat de Jules repeint d'après ses photos (20 déc. 2026) : la photo ne sert que de modèle (forme, pose,
// couleurs). Le chat est refait au pinceau : une sous-couche lissée, puis des milliers de coups de pinceau qui
// suivent le sens du poil (lu dans la photo), le bord en touffes, et les yeux, le nez et les moustaches redessinés.
// Styles : "peinture" (touches fines, le plus fidèle), "dessin" (poils longs et fins, peinture numérique),
// "illustration" (aplats et grosses touches, comme le dessin D), "illustration-100" (l'illustration en pixel art,
// 100 cases de haut pour le chat assis).
(function (racine) {
  "use strict";

  const POSES = { assis: 0.8, miaou: 0.6, couche: 0.92, allonge: 0.5, dort: 0.46 };
  const RATIO = 1.6;
  const SUITE = { assis: [["couche", 3], ["allonge", 3], ["dort", 1], ["assis", 2]], couche: [["assis", 2], ["allonge", 2], ["dort", 2]], allonge: [["assis", 2], ["dort", 3], ["couche", 1]], dort: [["assis", 2], ["couche", 1], ["dort", 1]] };
  // Dans chaque photo détourée : les yeux (centres), leur taille, la paupière, la pupille, le nez.
  const VISAGE = {
    assis: { yeux: [[50, 94], [108, 95]], w: 21, h: 16, paup: 0.12, rond: true, nez: [75, 136] },
    couche: { yeux: [[242, 97], [305, 100]], w: 24, h: 13, paup: 0.42, rond: false, nez: [275, 142] },
    allonge: { yeux: [[432, 85], [489, 85]], w: 22, h: 12, paup: 0.45, rond: false, nez: [469, 125] },
    miaou: { yeux: [[593, 100], [663, 103]], w: 28, h: 13, paup: 0.72, rond: false, nez: [622, 142], bouche: [620, 177, 36, 26] },
  };
  const STYLES = {
    peinture: { lumiere: 112, flou: 0.8, base: 2, pas: 1.7, long: [3, 7], larg: [0.7, 1.3], alpha: [0.6, 0.95], couleurs: 0, varia: 0.08, contraste: 1.05 },
    dessin: { lumiere: 118, flou: 1.5, base: 3.5, pas: 2.2, long: [7, 15], larg: [0.5, 0.95], alpha: [0.55, 0.9], couleurs: 0, varia: 0.13, contraste: 1.15 },
    illustration: { lumiere: 122, flou: 3, base: 3.5, pas: 3.2, long: [7, 14], larg: [1.5, 2.6], alpha: [0.8, 0.97], couleurs: 13, varia: 0.12, contraste: 1.1, ombre: true },
  };
  STYLES["illustration-100"] = Object.assign({}, STYLES.illustration, { pixel: { rangs: 125, couleurs: 24 } });

  const lisse = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a == null ? 1 : a})`;

  function hasard(graine) {
    let s = graine >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function tirer(liste) {
    const total = liste.reduce((s, [, p]) => s + p, 0);
    let r = Math.random() * total;
    for (const [v, p] of liste) { r -= p; if (r <= 0) return v; }
    return liste[0][0];
  }
  const charger = (url) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
  const toile = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

  // Flou en boîte, séparable, sur des valeurs prémultipliées par l'alpha (pas de halo sombre au bord).
  function flou(src, W, H, r) {
    r = Math.max(0, Math.round(r));
    const n = W * H;
    let a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const al = src[i * 4 + 3] / 255;
      a[i * 4] = src[i * 4] * al; a[i * 4 + 1] = src[i * 4 + 1] * al; a[i * 4 + 2] = src[i * 4 + 2] * al; a[i * 4 + 3] = al;
    }
    if (r > 0) {
      const b = new Float32Array(n * 4);
      for (let passe = 0; passe < 2; passe++) {
        for (let y = 0; y < H; y++) {
          for (let c = 0; c < 4; c++) {
            let s = 0;
            for (let k = -r; k <= r; k++) s += a[(y * W + Math.min(W - 1, Math.max(0, k))) * 4 + c];
            for (let x = 0; x < W; x++) {
              b[(y * W + x) * 4 + c] = s / (2 * r + 1);
              s += a[(y * W + Math.min(W - 1, x + r + 1)) * 4 + c] - a[(y * W + Math.max(0, x - r)) * 4 + c];
            }
          }
        }
        for (let x = 0; x < W; x++) {
          for (let c = 0; c < 4; c++) {
            let s = 0;
            for (let k = -r; k <= r; k++) s += b[(Math.min(H - 1, Math.max(0, k)) * W + x) * 4 + c];
            for (let y = 0; y < H; y++) {
              a[(y * W + x) * 4 + c] = s / (2 * r + 1);
              s += b[(Math.min(H - 1, y + r + 1) * W + x) * 4 + c] - b[(Math.max(0, y - r) * W + x) * 4 + c];
            }
          }
        }
      }
    }
    return a; // prémultiplié : couleur = a[i]/a[i+3]
  }
  function couleur(P, W, x, y) {
    const i = ((y | 0) * W + (x | 0)) * 4, al = P[i + 3] || 1e-6;
    return [P[i] / al, P[i + 1] / al, P[i + 2] / al];
  }

  function palette(P, n, k, extra) {
    const pts = [];
    for (let i = 0; i < n; i += 3) if (P[i * 4 + 3] > 0.5) pts.push([P[i * 4] / P[i * 4 + 3], P[i * 4 + 1] / P[i * 4 + 3], P[i * 4 + 2] / P[i * 4 + 3]]);
    pts.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
    let c = [];
    for (let i = 0; i < k; i++) c.push(pts[Math.floor((i + 0.5) / k * pts.length)].slice());
    for (let it = 0; it < 8; it++) {
      const s = c.map(() => [0, 0, 0, 0]);
      for (const p of pts) {
        let b = 0, bd = 1e9;
        for (let j = 0; j < k; j++) { const d = (p[0] - c[j][0]) ** 2 + (p[1] - c[j][1]) ** 2 + (p[2] - c[j][2]) ** 2; if (d < bd) { bd = d; b = j; } }
        s[b][0] += p[0]; s[b][1] += p[1]; s[b][2] += p[2]; s[b][3]++;
      }
      c = c.map((v, j) => (s[j][3] ? [s[j][0] / s[j][3], s[j][1] / s[j][3], s[j][2] / s[j][3]] : v));
    }
    if (extra) c = c.concat(extra);
    const nb = c.length;
    return (q) => {
      let b = 0, bd = 1e9;
      for (let j = 0; j < nb; j++) { const d = (q[0] - c[j][0]) ** 2 + (q[1] - c[j][1]) ** 2 + (q[2] - c[j][2]) ** 2; if (d < bd) { bd = d; b = j; } }
      return c[b];
    };
  }

  // ---- repeindre une pose ----
  function peindre(img, h, cfg, f, graine) {
    const R = hasard(graine);
    const w = Math.round(img.width * h / img.height);
    const pad = Math.round(16 * f);
    const W = w + pad * 2, H = h + pad * 2;
    const src = toile(W, H);
    const sg = src.getContext("2d");
    sg.imageSmoothingQuality = "high";
    sg.drawImage(img, pad, pad, w, h);
    const A = sg.getImageData(0, 0, W, H).data;
    // même lumière pour toutes les poses : exposition et balance ramenées à un gris taupe moyen
    {
      let r = 0, v = 0, b = 0, n = 0;
      for (let i = 0; i < W * H; i++) if (A[i * 4 + 3] > 200) { r += A[i * 4]; v += A[i * 4 + 1]; b += A[i * 4 + 2]; n++; }
      if (n) {
        const cible = [cfg.lumiere * 1.04, cfg.lumiere, cfg.lumiere * 0.95];
        // une courbe (gamma) par couleur : le moyen va au gris visé, les clairs ne brûlent pas
        const gam = [r / n, v / n, b / n].map((m, c) => Math.max(0.45, Math.min(1.6, Math.log(cible[c] / 255) / Math.log(Math.max(8, m) / 255))));
        const lut = gam.map((gm) => { const l = new Uint8ClampedArray(256); for (let x = 0; x < 256; x++) l[x] = 255 * Math.pow(x / 255, gm); return l; });
        for (let i = 0; i < W * H; i++) { A[i * 4] = lut[0][A[i * 4]]; A[i * 4 + 1] = lut[1][A[i * 4 + 1]]; A[i * 4 + 2] = lut[2][A[i * 4 + 2]]; }
      }
    }
    const fin = flou(A, W, H, cfg.flou * f);
    const base = flou(A, W, H, cfg.base * f);
    const q = cfg.couleurs ? palette(base, W * H, cfg.couleurs) : null;

    // le sens du poil : tenseur de structure sur la luminance lissée
    const L = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) { const al = base[i * 4 + 3] || 1e-6; L[i] = (base[i * 4] * 0.3 + base[i * 4 + 1] * 0.59 + base[i * 4 + 2] * 0.11) / al * Math.min(1, base[i * 4 + 3] * 1.5); }
    const T = new Uint8ClampedArray(W * H * 4);
    const J = new Float32Array(W * H * 3);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = L[i + 1 - W] + 2 * L[i + 1] + L[i + 1 + W] - L[i - 1 - W] - 2 * L[i - 1] - L[i - 1 + W];
      const gy = L[i + W - 1] + 2 * L[i + W] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - W] - L[i - W + 1];
      J[i * 3] = gx * gx; J[i * 3 + 1] = gy * gy; J[i * 3 + 2] = gx * gy;
    }
    // lisser le tenseur (on passe par le flou en boîte, 3 canaux ramenés dans 0..255)
    let mx = 1e-6;
    for (let i = 0; i < J.length; i++) mx = Math.max(mx, Math.abs(J[i]));
    for (let i = 0; i < W * H; i++) { T[i * 4] = Math.sqrt(J[i * 3] / mx) * 255; T[i * 4 + 1] = Math.sqrt(J[i * 3 + 1] / mx) * 255; T[i * 4 + 2] = 127.5 + Math.sign(J[i * 3 + 2]) * Math.sqrt(Math.abs(J[i * 3 + 2]) / mx) * 127.5; T[i * 4 + 3] = 255; }
    const Ts = flou(T, W, H, 4 * f);
    const sens = (x, y) => {
      const i = ((y | 0) * W + (x | 0)) * 4;
      const jxx = (Ts[i] / 255) ** 2, jyy = (Ts[i + 1] / 255) ** 2, s = (Ts[i + 2] - 127.5) / 127.5, jxy = Math.sign(s) * s * s;
      const th = 0.5 * Math.atan2(2 * jxy, jxx - jyy) + Math.PI / 2; // le long des bords, donc le long des poils
      let dx = Math.cos(th), dy = Math.sin(th);
      if (dy < 0) { dx = -dx; dy = -dy; } // le poil tombe
      const force = Math.min(1, (jxx + jyy) * 6);
      // là où rien ne se lit, il tombe vers le bas
      dx = dx * force; dy = dy * force + (1 - force);
      const l = Math.hypot(dx, dy) || 1;
      return [dx / l, dy / l];
    };

    const out = toile(W, H);
    const g = out.getContext("2d");
    // ombre portée douce (illustration)
    if (cfg.ombre) {
      const m = toile(W, H);
      const mg = m.getContext("2d");
      mg.drawImage(src, 0, 0);
      mg.globalCompositeOperation = "source-in";
      mg.fillStyle = "rgb(40,32,32)"; mg.fillRect(0, 0, W, H);
      g.save(); g.shadowColor = "rgba(25,18,18,0.45)"; g.shadowBlur = 5 * f; g.shadowOffsetY = 2 * f; g.drawImage(m, 0, 0); g.restore();
    }
    // sous-couche : la couleur lissée (en aplats pour l'illustration), dans la silhouette
    const sous = g.createImageData(W, H);
    const d = sous.data;
    for (let i = 0; i < W * H; i++) {
      const al = A[i * 4 + 3];
      if (al < 20) continue;
      let c = [base[i * 4] / (base[i * 4 + 3] || 1e-6), base[i * 4 + 1] / (base[i * 4 + 3] || 1e-6), base[i * 4 + 2] / (base[i * 4 + 3] || 1e-6)];
      if (q) c = q(c);
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = al;
    }
    const sc = toile(W, H);
    sc.getContext("2d").putImageData(sous, 0, 0);
    g.drawImage(sc, 0, 0);

    // les coups de pinceau, du bas vers le haut : le poil du dessus recouvre celui du dessous
    g.lineCap = "round";
    const pas = cfg.pas * f;
    for (let y = H - 1; y >= 0; y -= pas) {
      for (let x = 0; x < W; x += pas) {
        const px = x + (R() - 0.5) * pas, py = y + (R() - 0.5) * pas;
        if (px < 1 || py < 1 || px >= W - 1 || py >= H - 1) continue;
        const i = ((py | 0) * W + (px | 0)) * 4;
        if (A[i + 3] < 128) continue;
        let [dx, dy] = sens(px, py);
        // au bord, les touffes partent vers l'extérieur
        const ab = base[i + 3];
        if (ab < 0.92) {
          const gx = base[i + 4 + 3] - base[i - 4 + 3], gy = base[i + W * 4 + 3] - base[i - W * 4 + 3];
          const l = Math.hypot(gx, gy) || 1;
          const k = 0.45 * lisse(0.92, 0.55, ab);
          dx = dx * (1 - k) - (gx / l) * k; dy = dy * (1 - k) - (gy / l) * k;
          const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
        }
        const a = (R() - 0.5) * 0.35;
        const ca = Math.cos(a), sa = Math.sin(a);
        [dx, dy] = [dx * ca - dy * sa, dx * sa + dy * ca];
        let c = q ? q(couleur(base, W, px, py)) : couleur(fin, W, px, py);
        const lum = (1 + (R() - 0.5) * 2 * cfg.varia);
        const moy = (c[0] + c[1] + c[2]) / 3;
        c = [(moy + (c[0] - moy) * 1.05 + (c[0] - 128) * (cfg.contraste - 1)) * lum, (moy + (c[1] - moy) * 1.05 + (c[1] - 128) * (cfg.contraste - 1)) * lum, (moy + (c[2] - moy) * 1.05 + (c[2] - 128) * (cfg.contraste - 1)) * lum];
        const Lg = (cfg.long[0] + R() * (cfg.long[1] - cfg.long[0])) * f * (0.4 + 0.6 * lisse(0.6, 0.97, ab));
        const cb = (R() - 0.5) * Lg * 0.3;
        g.strokeStyle = rgba(c, cfg.alpha[0] + R() * (cfg.alpha[1] - cfg.alpha[0]));
        g.lineWidth = (cfg.larg[0] + R() * (cfg.larg[1] - cfg.larg[0])) * f;
        g.beginPath();
        g.moveTo(px - dx * Lg * 0.25, py - dy * Lg * 0.25);
        g.quadraticCurveTo(px + dx * Lg * 0.3 - dy * cb, py + dy * Lg * 0.3 + dx * cb, px + dx * Lg * 0.75, py + dy * Lg * 0.75);
        g.stroke();
      }
    }
    return { toile: out, pad, k: h / img.height, fin, W };
  }

  // ---- les yeux, le nez, les moustaches, redessinés ----
  function visage(g, P, v, ox, oy, s, ferme, cfg) {
    const kk = P.k * s;
    const X = (x) => ox + (P.pad + x * P.k) * s, Y = (y) => oy + (P.pad + y * P.k) * s;
    const w = v.w * kk, h = v.h * kk;
    for (const [ex0, ey0] of v.yeux) {
      const ex = X(ex0), ey = Y(ey0);
      const pris = couleur(P.fin, P.W, P.pad + ex0 * P.k, P.pad + ey0 * P.k);
      const iris = mix(pris, [196, 212, 132], 0.6);
      const paupiere = couleur(P.fin, P.W, P.pad + ex0 * P.k, P.pad + (ey0 - v.h * 1.1) * P.k);
      const amande = () => {
        g.beginPath();
        g.moveTo(ex - w / 2, ey);
        g.quadraticCurveTo(ex, ey - h * 1.05, ex + w / 2, ey - h * 0.05);
        g.quadraticCurveTo(ex, ey + h * 1.0, ex - w / 2, ey);
        g.closePath();
      };
      const fe = ferme ? 1 : v.paup;
      if (fe < 1) {
        g.save();
        amande(); g.clip();
        const gi = g.createRadialGradient(ex, ey, 0.5, ex, ey, w / 2);
        gi.addColorStop(0, rgba(mix(iris, [250, 248, 210], 0.35)));
        gi.addColorStop(0.7, rgba(iris));
        gi.addColorStop(1, rgba(mix(iris, [60, 70, 30], 0.45)));
        g.fillStyle = gi; g.fillRect(ex - w, ey - h, w * 2, h * 2);
        g.fillStyle = "rgb(18,18,20)";
        g.beginPath();
        if (v.rond) g.ellipse(ex, ey + h * 0.02, w * 0.22, h * 0.36, 0, 0, Math.PI * 2);
        else g.ellipse(ex, ey + h * 0.05, w * 0.07, h * 0.5, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.92)";
        g.beginPath(); g.arc(ex - w * 0.14, ey - h * 0.18 + fe * h * 0.4, Math.max(0.8, w * 0.07), 0, Math.PI * 2); g.fill();
        // paupière
        const haut = ey - h * 0.55, bas = ey + h * 0.5, yl = haut + (bas - haut) * fe;
        g.fillStyle = rgba(paupiere);
        g.fillRect(ex - w, haut - h, w * 2, yl - haut + h);
        g.strokeStyle = "rgba(20,16,16,0.95)"; g.lineWidth = Math.max(1, h * 0.12);
        g.beginPath(); g.moveTo(ex - w / 2, yl + h * 0.06); g.quadraticCurveTo(ex, yl - h * 0.1, ex + w / 2, yl); g.stroke();
        g.restore();
        g.strokeStyle = "rgba(20,16,16,0.9)"; g.lineWidth = Math.max(1, h * 0.1);
        amande(); g.stroke();
      } else {
        g.save(); amande(); g.clip(); g.fillStyle = rgba(paupiere); g.fillRect(ex - w, ey - h, w * 2, h * 2); g.restore();
        g.strokeStyle = "rgba(20,16,16,0.95)"; g.lineWidth = Math.max(1, h * 0.12);
        g.beginPath(); g.moveTo(ex - w / 2, ey + h * 0.05); g.quadraticCurveTo(ex, ey + h * 0.3, ex + w / 2, ey); g.stroke();
      }
    }
    // nez
    const nx = X(v.nez[0]), ny = Y(v.nez[1]);
    const rose = mix(couleur(P.fin, P.W, P.pad + v.nez[0] * P.k, P.pad + v.nez[1] * P.k), [205, 128, 128], 0.55);
    const nw = w * 0.42;
    g.fillStyle = rgba(rose);
    g.beginPath(); g.moveTo(nx - nw, ny - nw * 0.55); g.quadraticCurveTo(nx, ny - nw * 0.85, nx + nw, ny - nw * 0.55); g.quadraticCurveTo(nx + nw * 0.3, ny + nw * 0.35, nx, ny + nw * 0.55); g.quadraticCurveTo(nx - nw * 0.3, ny + nw * 0.35, nx - nw, ny - nw * 0.55); g.fill();
    g.strokeStyle = "rgba(60,30,30,0.6)"; g.lineWidth = Math.max(0.6, nw * 0.12); g.stroke();
    // la bouche ouverte du miaou
    if (v.bouche) {
      const [bx0, by0, bw0, bh0] = v.bouche;
      const bx = X(bx0), by = Y(by0), bw = bw0 * kk / 2, bh = bh0 * kk / 2;
      g.fillStyle = "rgb(92,34,40)";
      g.beginPath(); g.moveTo(bx - bw, by - bh * 0.6); g.quadraticCurveTo(bx, by - bh * 1.1, bx + bw, by - bh * 0.6); g.quadraticCurveTo(bx + bw * 0.8, by + bh, bx, by + bh); g.quadraticCurveTo(bx - bw * 0.8, by + bh, bx - bw, by - bh * 0.6); g.fill();
      g.fillStyle = "rgb(200,110,116)";
      g.beginPath(); g.ellipse(bx, by + bh * 0.5, bw * 0.55, bh * 0.4, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgb(246,242,236)";
      for (const sn of [-1, 1]) { g.beginPath(); g.moveTo(bx + sn * bw * 0.75, by - bh * 0.55); g.lineTo(bx + sn * bw * 0.45, by - bh * 0.6); g.lineTo(bx + sn * bw * 0.6, by + bh * 0.05); g.fill(); }
      g.strokeStyle = "rgba(30,16,18,0.8)"; g.lineWidth = Math.max(0.8, bh * 0.1);
      g.beginPath(); g.moveTo(bx - bw, by - bh * 0.6); g.quadraticCurveTo(bx, by - bh * 1.1, bx + bw, by - bh * 0.6); g.quadraticCurveTo(bx + bw * 0.8, by + bh, bx, by + bh); g.quadraticCurveTo(bx - bw * 0.8, by + bh, bx - bw, by - bh * 0.6); g.stroke();
    }
    // moustaches
    g.lineCap = "round";
    for (const sn of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const y0 = ny + nw * (0.9 + i * 0.35);
        g.strokeStyle = `rgba(250,248,244,${(cfg.couleurs ? 0.85 : 0.7) - i * 0.12})`;
        g.lineWidth = Math.max(0.5, w * 0.03);
        g.beginPath(); g.moveTo(nx + sn * nw * 1.2, y0);
        g.quadraticCurveTo(nx + sn * w * 1.6, y0 - w * 0.25 + i * w * 0.12, nx + sn * w * (2.9 - i * 0.2), y0 + w * (0.15 + i * 0.3)); g.stroke();
      }
    }
  }

  // ---- pixel art d'une scène ----
  function pixeliser(scene, rangs, couleurs) {
    const k = scene.height / rangs;
    const cols = Math.round(scene.width / k);
    let cur = scene;
    while (cur.height / 2 > rangs) { const c = toile(Math.round(cur.width / 2), Math.round(cur.height / 2)); c.getContext("2d").drawImage(cur, 0, 0, c.width, c.height); cur = c; }
    const p = toile(cols, rangs);
    const g = p.getContext("2d");
    g.drawImage(cur, 0, 0, cols, rangs);
    const im = g.getImageData(0, 0, cols, rangs);
    const d = im.data;
    const P = flou(d, cols, rangs, 0);
    // les yeux, le nez et les moustaches gardent leurs couleurs
    const q = palette(P, cols * rangs, couleurs, [[196, 212, 132], [150, 165, 90], [18, 18, 20], [205, 128, 128], [245, 243, 238]]);
    const plein = new Uint8Array(cols * rangs);
    for (let i = 0; i < cols * rangs; i++) {
      if (d[i * 4 + 3] < 128) { d[i * 4 + 3] = 0; continue; }
      plein[i] = 1;
      const c = q([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    for (let y = 0; y < rangs; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (plein[i]) continue;
      const v = (xx, yy) => xx >= 0 && yy >= 0 && xx < cols && yy < rangs && plein[yy * cols + xx];
      if (v(x - 1, y) || v(x + 1, y) || v(x, y - 1) || v(x, y + 1)) { d[i * 4] = 38; d[i * 4 + 1] = 31; d[i * 4 + 2] = 33; d[i * 4 + 3] = 255; }
    }
    g.putImageData(im, 0, 0);
    return p;
  }

  // Une pose peinte sert à tous les chats du même style dans la page (grand aperçu et petits).
  const CACHE = new Map();
  const PIX = new Map();

  // ---- un chat vivant dans une toile ----
  function creer(cible, style, o) {
    o = o || {};
    const cfg = STYLES[style] || STYLES.peinture;
    const pixel = cfg.pixel ? { rangs: cfg.pixel.rangs, k: o.k || 3, couleurs: cfg.pixel.couleurs } : null;
    const HP = pixel ? 400 : 600; // hauteur de la scène peinte
    const f = HP / 400;
    const WP = Math.round(HP * RATIO);
    if (pixel) { cible.height = pixel.rangs * pixel.k; cible.width = Math.round(pixel.rangs * RATIO) * pixel.k; }
    else { cible.width = WP; cible.height = HP; }
    const g = cible.getContext("2d");
    const peint = {};
    let pret = false, pose = "assis", avant = null, fondu = 1, t = 0, prochaine = 6 + Math.random() * 5, miaouFin = 0, clin = 0, prochainClin = 2;
    const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");

    function place(p) {
      const P = peint[p];
      const s = 1;
      const w = P.toile.width * s, h = P.toile.height * s;
      return { x: WP - w - HP * 0.01, y: HP - h + P.pad * 0.6 - HP * 0.015, w, h, s };
    }
    function scene(p, alpha, ferme, souffle) {
      const P = peint[p], q = place(p);
      return (gg) => {
        gg.globalAlpha = alpha;
        const h = q.h * souffle;
        gg.drawImage(P.toile, q.x, q.y + q.h - h, q.w, h);
        if (VISAGE[p]) {
          gg.save();
          gg.translate(0, (q.y + q.h) * (1 - souffle));
          gg.scale(1, souffle);
          visage(gg, P, VISAGE[p], q.x, q.y, q.s, ferme, cfg);
          gg.restore();
        }
        gg.globalAlpha = 1;
      };
    }
    function ombre(gg, p) {
      const q = place(p);
      const cx = q.x + q.w * 0.55, cy = HP - HP * 0.03;
      const gr = gg.createRadialGradient(cx, cy, 1, cx, cy, q.w * 0.5);
      gr.addColorStop(0, "rgba(20,14,14,0.26)"); gr.addColorStop(1, "rgba(20,14,14,0)");
      gg.fillStyle = gr;
      gg.beginPath(); gg.ellipse(cx, cy, q.w * 0.5, HP * 0.035, 0, 0, Math.PI * 2); gg.fill();
    }
    function versionPixel(p, ferme) {
      const cle = style + p + (ferme ? "-f" : "");
      if (PIX.has(cle)) return PIX.get(cle);
      const sc = toile(WP, HP);
      scene(p, 1, ferme, 1)(sc.getContext("2d"));
      const r = pixeliser(sc, pixel.rangs, pixel.couleurs);
      PIX.set(cle, r);
      return r;
    }
    function image() {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cible.width, cible.height);
      if (!pret) return;
      const ferme = t < clin;
      if (pixel) {
        g.imageSmoothingEnabled = false;
        g.drawImage(versionPixel(pose, ferme), 0, 0, cible.width, cible.height);
        return;
      }
      const souffle = 1 + Math.sin(t * (pose === "dort" ? 1.3 : 2.2)) * (calme && calme.matches ? 0 : 0.01);
      ombre(g, pose);
      if (avant && fondu < 1) scene(avant, 1 - fondu, false, 1)(g);
      scene(pose, fondu, ferme, souffle)(g);
    }
    function changer(p) { if (p !== pose) { avant = pose; pose = p; fondu = 0; } }

    Promise.all(Object.keys(POSES).map((p) => charger(o.images[p]).then((img) => [p, img]))).then(async (liste) => {
      let n = 0;
      for (const [p, img] of liste) {
        const cle = style + "|" + p;
        if (!CACHE.has(cle)) CACHE.set(cle, peindre(img, Math.round(HP * POSES[p]), cfg, f, 101 + n));
        n++;
        peint[p] = CACHE.get(cle);
        if (p === "assis") { pret = true; image(); }
        await new Promise((r) => setTimeout(r, 0)); // laisser respirer la page entre deux poses
      }
    }).catch(() => {});

    let minuterie = 0;
    const tic = () => {
      t += 0.05;
      fondu = Math.min(1, fondu + 0.2);
      if (t > prochainClin) { clin = t + 0.18; prochainClin = t + 2.5 + Math.random() * 4; }
      if (miaouFin && t > miaouFin) { miaouFin = 0; changer("assis"); prochaine = t + 6 + Math.random() * 6; }
      if (!miaouFin && t > prochaine && Object.keys(peint).length === 5) { changer(tirer(SUITE[pose] || SUITE.assis)); prochaine = t + (pose === "dort" ? 10 : 6) + Math.random() * 6; }
      image();
    };
    const lancer = () => { if (!minuterie && !(calme && calme.matches)) minuterie = setInterval(tic, 50); };
    const stop = () => { clearInterval(minuterie); minuterie = 0; };
    const surChange = () => (calme.matches ? stop() : lancer());
    if (calme && calme.addEventListener) calme.addEventListener("change", surChange);
    const surClic = () => { if (!peint.miaou) return; changer("miaou"); miaouFin = t + 1.8; if (!minuterie) { fondu = 1; image(); } };
    cible.addEventListener("click", surClic);
    lancer();
    return {
      stop() {
        stop();
        cible.removeEventListener("click", surClic);
        if (calme && calme.removeEventListener) calme.removeEventListener("change", surChange);
      },
      // pour les essais : forcer une pose
      pose(p) { changer(p); fondu = 1; image(); },
    };
  }

  racine.ChatPeint = { creer };
})(typeof globalThis !== "undefined" ? globalThis : this);
