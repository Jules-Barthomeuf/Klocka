// Le chat de Jules en illustration (le style D), poil par poil, d'après ses photos (20 déc. 2026) :
// gris taupe à poils longs, rayures tabby, collerette et joues claires, yeux ronds vert-jaune, nez rose,
// queue touffue annelée au bout foncé. Plusieurs poses : assis, miaou, couché, allongé pattes tendues,
// endormi en boule, en marche. Chaque pose est peinte une fois ; la queue, les pattes qui marchent, les yeux et
// la bouche le sont à chaque image.
(function (racine) {
  "use strict";

  // Deux robes (20 déc. 2026, Jules) : Vénus, grise tigrée à poils longs ; Mouchka, noire et blanche (liste blanche
  // sur le front, museau, poitrail et pieds blancs, bout de queue blanc, nez noir, yeux vert pâle).
  const ROBES = {
    venus: {
      base: [120, 111, 107], fonce: [76, 68, 66], noir: [50, 44, 44], clair: [176, 166, 157], creme: [216, 206, 194],
      taupe: [150, 138, 128], rose: [214, 160, 156], nez: [198, 128, 126], nezH: [216, 172, 168], iris: [205, 214, 104],
      irisF: [140, 152, 58], pupille: [20, 20, 22], blanc: [246, 243, 238], ombre: [0, 0, 0],
      bout: [50, 44, 44], patteClair: 0.25, chaussette: [182, 0.45], ventre: 0.45, smoking: false,
    },
    mouchka: {
      base: [54, 53, 58], fonce: [40, 39, 44], noir: [24, 23, 26], clair: [226, 225, 221], creme: [244, 243, 239],
      taupe: [62, 61, 67], rose: [168, 122, 124], nez: [26, 25, 28], nezH: [84, 82, 88], iris: [182, 218, 160],
      irisF: [112, 156, 104], pupille: [16, 16, 18], blanc: [246, 243, 238], ombre: [0, 0, 0],
      bout: [236, 235, 231], patteClair: 0.04, chaussette: [174, 0.96], ventre: 0.12, smoking: true,
    },
  };
  const C = Object.assign({}, ROBES.venus);
  const porter = (robe) => Object.assign(C, ROBES[robe] || ROBES.venus);
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const fois = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a == null ? 1 : a})`;
  const lisse = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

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

  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }

  // ---- une partie du corps : un fond, puis des poils ----
  // p : { trace(ctx), dedans(x,y), boite:[x0,y0,x1,y1], couleur(x,y), flux(x,y)->[dx,dy], densite, long:[a,b], larg }
  function partie(ctx, R, p) {
    if (p.ombre) {
      ctx.save();
      ctx.shadowColor = "rgba(30,20,20,0.35)";
      ctx.shadowBlur = p.ombre;
      ctx.shadowOffsetY = p.ombre * 0.35;
      ctx.fillStyle = rgba(p.couleur(p.cx, p.cy));
      ctx.beginPath(); p.trace(ctx); ctx.fill();
      ctx.restore();
    }
    // fond : la couleur moyenne, éclairée d'en haut à gauche
    const g = ctx.createRadialGradient(p.cx - p.rx * 0.35, p.cy - p.ry * 0.45, 1, p.cx, p.cy, Math.max(p.rx, p.ry) * 1.2);
    const c0 = p.couleur(p.cx, p.cy);
    g.addColorStop(0, rgba(fois(c0, 1.12)));
    g.addColorStop(1, rgba(fois(c0, 0.78)));
    ctx.fillStyle = g;
    ctx.beginPath(); p.trace(ctx); ctx.fill();
    // poils
    const [x0, y0, x1, y1] = p.boite;
    const n = Math.round((x1 - x0) * (y1 - y0) * p.densite);
    ctx.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0);
      const d = p.dedans(x, y);
      if (d > 1) continue;
      let [fx, fy] = p.flux(x, y);
      const a = (R() - 0.5) * 0.5;
      const ca = Math.cos(a), sa = Math.sin(a);
      [fx, fy] = [fx * ca - fy * sa, fx * sa + fy * ca];
      const L = p.long[0] + R() * (p.long[1] - p.long[0]) * (0.6 + 0.6 * d);
      const lum = 1 + 0.2 * (-(x - p.cx) / p.rx * 0.45 - (y - p.cy) / p.ry * 0.7) + (R() - 0.5) * 0.22;
      const col = fois(p.couleur(x, y), Math.max(0.55, Math.min(1.35, lum)));
      const courbe = (R() - 0.5) * L * 0.35;
      ctx.strokeStyle = rgba(col, 0.55 + R() * 0.4);
      ctx.lineWidth = p.larg * (0.6 + R() * 0.7);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + fx * L * 0.5 - fy * courbe, y + fy * L * 0.5 + fx * courbe, x + fx * L, y + fy * L);
      ctx.stroke();
    }
  }

  function ovale(cx, cy, rx, ry, o) {
    return Object.assign({
      cx, cy, rx, ry,
      trace: (ctx) => ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2),
      dedans: (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2,
      boite: [cx - rx, cy - ry, cx + rx, cy + ry],
    }, o);
  }
  const vers = (dx, dy) => { const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };

  // ---- les couleurs du pelage ----
  function flancs(cx, rx) {
    return (x, y) => {
      const cote = Math.abs(x - cx) / rx;
      let c = C.base;
      if (cote > 0.35) {
        const s = Math.sin((y * 0.9 + Math.abs(x - cx) * 0.55) / 4.2);
        c = mix(c, C.fonce, lisse(0.35, 0.8, s) * lisse(0.35, 0.6, cote));
      }
      return mix(c, C.taupe, 0.25);
    };
  }
  const collerette = (x, y) => mix(C.clair, C.creme, lisse(95, 135, y) * 0.6);

  // Une patte (ou un membre) : un trait épais, poils dans le sens du membre, bout clair.
  function membre(x0, y0, x1, y1, r0, r1, o) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    const proj = (x, y) => Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (L * L)));
    const fonce = o && o.loin ? 0.82 : 1;
    return Object.assign({
      cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: Math.abs(dx) / 2 + r0, ry: Math.abs(dy) / 2 + r0,
      trace: (c) => {
        const n = Math.ceil(L / 2);
        for (let i = 0; i <= n; i++) {
          const t = i / n, px = x0 + dx * t, py = y0 + dy * t, r = r0 + (r1 - r0) * t;
          c.moveTo(px + r, py); c.arc(px, py, r, 0, Math.PI * 2);
        }
      },
      dedans: (x, y) => {
        const t = proj(x, y), px = x0 + dx * t, py = y0 + dy * t;
        return Math.hypot(x - px, y - py) / (r0 + (r1 - r0) * t);
      },
      boite: [Math.min(x0, x1) - r1 - 2, Math.min(y0, y1) - r1 - 2, Math.max(x0, x1) + r1 + 2, Math.max(y0, y1) + r1 + 2],
      couleur: (x, y) => {
        const t = proj(x, y);
        let c = mix(C.base, C.clair, 0.2);
        c = mix(c, C.fonce, lisse(0.5, 0.9, Math.sin(t * L / 3.6)) * 0.55);
        if (t > 0.86) c = mix(c, C.creme, 0.5);
        return fois(c, fonce);
      },
      flux: () => vers(dx, dy), densite: 0.9, long: [3, 8], larg: 1.2, ombre: 4,
    }, o);
  }

  // Un corps vu de côté (tête à droite) : rayures verticales sur le flanc, ventre plus clair.
  function cote(cx, cy, rx, ry) {
    return (x, y) => {
      let c = mix(C.base, C.taupe, 0.25);
      const s = Math.sin(x / 4.2 + Math.sin(y / 7) * 1.6 + Math.sin(x / 23) * 1.5);
      const haut = 1 - lisse(cy - ry * 0.1, cy + ry * 0.75, y);
      c = mix(c, C.fonce, lisse(0.45, 0.9, s) * 0.62 * haut);
      c = mix(c, C.fonce, (1 - lisse(cy - ry, cy - ry * 0.55, y)) * 0.45);
      c = mix(c, C.clair, lisse(cy + ry * 0.35, cy + ry, y) * C.ventre);
      return c;
    };
  }
  const corpsCote = (cx, cy, rx, ry, o) => ovale(cx, cy, rx, ry, Object.assign({
    couleur: cote(cx, cy, rx, ry), flux: (x, y) => vers(-0.9, 0.35 + (y - cy) / ry * 0.6), densite: 0.6, long: [5, 11], larg: 1.5,
  }, o));
  const colleretteEn = (cx, cy, rx, ry) => ovale(cx, cy, rx, ry, {
    couleur: collerette, flux: (x, y) => vers((x - cx) * 0.4 + Math.sin(y * 0.3) * 3, 1), densite: 0.75, long: [6, 13], larg: 1.4,
  });

  // ---- la tête, peinte autour de (100, 60) puis posée en (cx, cy) à l'échelle s ----
  function tete(ctx, R, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-100, -60);
    // joues (la collerette autour du visage)
    for (const [jx, sens] of [[72, -1], [128, 1]]) {
      partie(ctx, R, ovale(jx, 80, 19, 15, {
        couleur: (x, y) => C.smoking
          ? mix(C.base, C.clair, 1 - lisse(13, 22, Math.abs(x - 100) - (y - 78) * 0.35))
          : mix(C.clair, C.base, lisse(70, 95, Math.abs(x - 100)) * 0.5),
        flux: (x, y) => vers(sens * 1, 0.7), densite: 0.85, long: [6, 13], larg: 1.3, ombre: 6,
      }));
    }
    // oreilles
    for (const sens of [-1, 1]) {
      const A = [100 + sens * 34, 50], B = [100 + sens * 25, 6], D = [100 + sens * 6, 36];
      ctx.save();
      ctx.shadowColor = "rgba(30,20,20,0.3)"; ctx.shadowBlur = 4;
      const ge = ctx.createLinearGradient(B[0], B[1], A[0], A[1]);
      ge.addColorStop(0, rgba(C.fonce)); ge.addColorStop(1, rgba(C.base));
      ctx.fillStyle = ge;
      ctx.beginPath(); ctx.moveTo(...A); ctx.quadraticCurveTo(100 + sens * 36, 22, ...B); ctx.quadraticCurveTo(100 + sens * 14, 18, ...D); ctx.closePath(); ctx.fill();
      ctx.restore();
      const gi = ctx.createLinearGradient(100 + sens * 24, 14, 100 + sens * 20, 44);
      gi.addColorStop(0, rgba(C.rose, 0.9)); gi.addColorStop(1, rgba(mix(C.rose, C.base, 0.5), 0.9));
      ctx.fillStyle = gi;
      ctx.beginPath(); ctx.moveTo(100 + sens * 29, 46); ctx.quadraticCurveTo(100 + sens * 30, 24, 100 + sens * 24.5, 13); ctx.quadraticCurveTo(100 + sens * 16, 24, 100 + sens * 12, 38); ctx.closePath(); ctx.fill();
      // poils clairs qui sortent de l'oreille, et la touffe au bout
      ctx.lineCap = "round";
      for (let i = 0; i < 26; i++) {
        const t = R();
        const x = 100 + sens * (14 + t * 13), y = 42 - t * 22 + R() * 6;
        ctx.strokeStyle = rgba(C.creme, 0.5 + R() * 0.4); ctx.lineWidth = 0.6 + R() * 0.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x - sens * 3, y - 6, x - sens * (2 + R() * 4), y - 9 - R() * 6); ctx.stroke();
      }
    }
    // la tête
    const raiesTete = [[100, 30, 100, 48], [93, 33, 95, 50], [107, 33, 105, 50], [85, 38, 90, 51], [115, 38, 110, 51],
      [78, 63, 66, 66], [122, 63, 134, 66], [79, 69, 68, 74], [121, 69, 132, 74]];
    partie(ctx, R, ovale(100, 60, 35, 30, {
      couleur: (x, y) => {
        let c = mix(C.base, C.taupe, 0.3);
        let d = 99;
        for (const s of raiesTete) d = Math.min(d, distSeg(x, y, ...s));
        c = mix(c, C.fonce, 1 - lisse(1.2, 3.4, d));
        // museau et menton clairs
        const m = ((x - 100) / 15) ** 2 + ((y - 80) / 10) ** 2;
        c = mix(c, C.creme, (1 - lisse(0.5, 1.3, m)) * 0.85);
        if (C.smoking) {
          // la liste : fine entre les oreilles, plus large entre les yeux, puis tout le museau
          const w = y < 30 ? -1 : 0.6 + (y - 30) * 0.13;
          const liste = y < 68 ? 1 - lisse(w - 0.7, w + 0.9, Math.abs(x - 100)) : 0;
          const mu = ((x - 100) / 18) ** 2 + ((y - 85) / 17) ** 2;
          c = mix(c, C.creme, Math.max(liste, 1 - lisse(0.7, 1.05, mu)));
        }
        return c;
      },
      flux: (x, y) => (y > 70 ? vers(x - 100, 2) : vers(x - 100, y - 78)),
      densite: 1.1, long: [3, 7], larg: 1.1, ombre: 7,
    }));
    ctx.restore();
  }

  // ---- assis, de face ----
  function corpsAssis(ctx, R) {
    // hanches et corps
    partie(ctx, R, ovale(100, 160, 50, 30, {
      couleur: flancs(100, 50), flux: (x, y) => vers((x - 100) * 0.5, 1), densite: 0.55, long: [5, 11], larg: 1.5,
    }));
    partie(ctx, R, ovale(100, 128, 39, 50, {
      couleur: flancs(100, 39), flux: (x, y) => vers((x - 100) * 0.35, 1), densite: 0.55, long: [5, 11], larg: 1.5,
    }));
    // pattes avant
    for (const px of [86, 114]) {
      const jambe = {
        cx: px, cy: 156, rx: 9, ry: 34,
        trace: (c) => { c.moveTo(px - 6.5, 128); c.lineTo(px + 6.5, 128); c.quadraticCurveTo(px + 7, 165, px + 8.5, 183); c.ellipse(px, 185, 9.5, 6, 0, 0, Math.PI); c.quadraticCurveTo(px - 7, 165, px - 6.5, 128); },
        dedans: (x, y) => (y < 128 || y > 190 ? 2 : Math.abs(x - px) / (y > 180 ? 9.5 : 6.5 + (y - 128) / 30)),
        boite: [px - 11, 124, px + 11, 191],
        couleur: (x, y) => {
          let c = mix(C.base, C.clair, C.patteClair);
          const bord = Math.abs(x - px) / 9;
          if (bord > 0.3) c = mix(c, C.fonce, lisse(0.5, 0.9, Math.sin(y / 3.6)) * 0.7 * lisse(0.3, 0.8, bord));
          if (y > C.chaussette[0]) c = mix(c, C.creme, C.chaussette[1] * lisse(C.chaussette[0], C.chaussette[0] + 3, y));
          return c;
        },
        flux: (x) => vers((x - px) * 0.12, 1), densite: 0.9, long: [3, 8], larg: 1.2, ombre: 5,
      };
      partie(ctx, R, jambe);
      // les doigts
      ctx.strokeStyle = rgba(C.noir, 0.5); ctx.lineWidth = 0.8;
      for (const dx of [-3.5, 0, 3.5]) { ctx.beginPath(); ctx.moveTo(px + dx, 187); ctx.lineTo(px + dx, 190.5); ctx.stroke(); }
    }
    // collerette, qui tombe sur le haut des pattes
    partie(ctx, R, ovale(100, 110, 26, 31, {
      couleur: collerette, flux: (x, y) => vers((x - 100) * 0.4 + Math.sin(y * 0.3) * 3, 1), densite: 0.75, long: [6, 14], larg: 1.4,
    }));
  }

  // ---- la queue : une suite de points qui se courbe et ondule vers le bout ----
  function queue(ctx, R, t, q) {
    const pts = [];
    let x = q.x, y = q.y, a = q.a;
    const n = q.n || 16;
    for (let i = 0; i <= n; i++) {
      pts.push([x, y]);
      a += (typeof q.courbe === "function" ? q.courbe(i) : q.courbe || 0) + Math.sin(t * 2.1 - i * 0.35) * 0.06 * (q.amp == null ? 1 : q.amp) * (i / n);
      x += Math.cos(a) * (q.seg || 5); y += Math.sin(a) * (q.seg || 5);
    }
    const r = (i) => (q.r0 || 12) - (i / n) * ((q.r0 || 12) - (q.r1 || 8));
    // fond
    ctx.save();
    ctx.shadowColor = "rgba(30,20,20,0.25)"; ctx.shadowBlur = 5;
    for (let i = 0; i <= n; i++) {
      const c = i > n - 3 ? C.bout : (Math.sin(i * 1.15) > 0.3 ? C.fonce : C.base);
      ctx.fillStyle = rgba(c);
      ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], r(i) * 0.85, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // poils le long de la queue, écartés vers le bout
    ctx.lineCap = "round";
    for (let k = 0; k < n * 44; k++) {
      const u = R() * n;
      const i = Math.min(n - 1, Math.floor(u)), f = u - i;
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const px = ax + (bx - ax) * f, py = ay + (by - ay) * f;
      const [tx, ty] = vers(bx - ax, by - ay);
      const cote = (R() - 0.5) * 2;
      const ox = -ty * cote * r(u) * 0.9, oy = tx * cote * r(u) * 0.9;
      const L = 5 + R() * 8;
      const dx = tx + -ty * cote * 0.8, dy = ty + tx * cote * 0.8;
      const [ux, uy] = vers(dx, dy);
      let c = u > n - 3.2 ? C.bout : mix(C.base, C.fonce, lisse(0.1, 0.6, Math.sin(u * 1.15)));
      c = fois(u > n - 3.2 ? c : mix(c, C.taupe, 0.2), 0.85 + R() * 0.3 - cote * 0.08);
      ctx.strokeStyle = rgba(c, 0.6 + R() * 0.4); ctx.lineWidth = 1 + R() * 0.8;
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy); ctx.lineTo(px + ox + ux * L, py + oy + uy * L); ctx.stroke();
    }
  }

  // ---- les yeux (ronds), le nez, la bouche, les moustaches, autour de (100, 60) puis posés en (cx, cy) ----
  function visage(ctx, e, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-100, -60);
    for (const sens of [-1, 1]) {
      const ex = 100 + sens * 15.5, ey = 59.5, w = 8.6, h = 7.8;
      const rond = (c) => c.ellipse(ex, ey, w, h, sens * 0.08, 0, Math.PI * 2);
      const ferme = e.clin || e.dort || e.heureux ? 1 : e.plisse ? 0.7 : 0.16;
      if (ferme < 1) {
        ctx.save();
        ctx.beginPath(); rond(ctx); ctx.clip();
        // le regard : { x, y } de -1 à 1 (ou un nombre, à l'horizontale seulement)
        const r = e.regard || 0, gx = typeof r === "number" ? r : r.x || 0, gy = typeof r === "number" ? 0 : r.y || 0;
        const gi = ctx.createRadialGradient(ex - 1.5 + gx * 1.6, ey - 1.5 + gy * 1.2, 0.5, ex + gx * 1.6, ey + gy * 1.2, w);
        gi.addColorStop(0, rgba(mix(C.iris, C.blanc, 0.3)));
        gi.addColorStop(0.6, rgba(C.iris));
        gi.addColorStop(1, rgba(C.irisF));
        ctx.fillStyle = gi; ctx.fillRect(ex - w, ey - h, w * 2, h * 2);
        const px = ex + gx * 3.6, py = ey + 0.3 + gy * 2.6;
        ctx.fillStyle = rgba(C.pupille);
        ctx.beginPath(); ctx.ellipse(px, py, 2.7, 6.2, gx * 0.12, 0, Math.PI * 2); ctx.fill();
        // les reflets bougent à peine : la lumière, elle, ne suit pas la souris
        const rx = ex + gx * 1.2, ry = ey + gy * 0.8;
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.beginPath(); ctx.arc(rx - 3, ry - 2.6 + ferme * 4, 1.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath(); ctx.arc(rx + 2.6, ry + 3, 0.8, 0, Math.PI * 2); ctx.fill();
        // paupière, à peine posée
        const haut = ey - h, yl = haut + h * 2 * ferme;
        ctx.fillStyle = rgba(mix(C.base, C.taupe, 0.3));
        ctx.fillRect(ex - w - 1, haut - 2, w * 2 + 2, yl - haut + 2);
        ctx.strokeStyle = rgba(C.noir, 0.85); ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(ex - w, yl + 0.6); ctx.quadraticCurveTo(ex, yl - 1, ex + w, yl + 0.6); ctx.stroke();
        ctx.restore();
        // le tour de l'œil, sous la paupière seulement
        ctx.save();
        ctx.beginPath(); ctx.rect(ex - w - 3, yl, w * 2 + 6, h * 2 + 4); ctx.clip();
        ctx.strokeStyle = rgba(C.noir, 0.95); ctx.lineWidth = 1.3;
        ctx.beginPath(); rond(ctx); ctx.stroke();
        ctx.restore();
      } else if (e.heureux) {
        ctx.strokeStyle = rgba(C.noir, 0.95); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(ex - w, ey + 2); ctx.quadraticCurveTo(ex, ey - 4.5, ex + w, ey + 2); ctx.stroke();
      } else {
        ctx.strokeStyle = rgba(C.noir, 0.95); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(ex - w, ey + 0.5); ctx.quadraticCurveTo(ex, ey + 4, ex + w, ey + 0.5); ctx.stroke();
      }
    }
    // nez
    const gn = ctx.createLinearGradient(100, 70, 100, 78);
    gn.addColorStop(0, rgba(C.nezH)); gn.addColorStop(1, rgba(C.nez));
    ctx.fillStyle = gn;
    ctx.beginPath(); ctx.moveTo(95, 71.5); ctx.quadraticCurveTo(100, 69.5, 105, 71.5); ctx.quadraticCurveTo(102, 76, 100, 77.5); ctx.quadraticCurveTo(98, 76, 95, 71.5); ctx.fill();
    ctx.strokeStyle = rgba(fois(C.nez, 0.6), 0.8); ctx.lineWidth = 0.7; ctx.stroke();
    // bouche
    ctx.strokeStyle = rgba(C.noir, 0.75); ctx.lineWidth = 1;
    if (e.miaou) {
      ctx.fillStyle = rgba([120, 50, 56]);
      ctx.beginPath(); ctx.moveTo(93.5, 81); ctx.quadraticCurveTo(100, 78.5, 106.5, 81); ctx.quadraticCurveTo(104, 90, 100, 90.5); ctx.quadraticCurveTo(96, 90, 93.5, 81); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba(C.rose); ctx.beginPath(); ctx.ellipse(100, 87.5, 3.2, 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(C.blanc);
      for (const dx of [-5, 5]) { ctx.beginPath(); ctx.moveTo(100 + dx - 1, 80.6); ctx.lineTo(100 + dx + 1, 80.6); ctx.lineTo(100 + dx, 83.5); ctx.fill(); }
    } else {
      ctx.beginPath(); ctx.moveTo(100, 77.5); ctx.lineTo(100, 80.5);
      ctx.quadraticCurveTo(97, 83.5, 94, 81.8); ctx.moveTo(100, 80.5); ctx.quadraticCurveTo(103, 83.5, 106, 81.8); ctx.stroke();
    }
    // moustaches
    ctx.lineCap = "round";
    for (const sens of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const y0 = 78 + i * 2.2;
        ctx.strokeStyle = `rgba(250,248,244,${0.85 - i * 0.12})`; ctx.lineWidth = 0.55;
        ctx.beginPath(); ctx.moveTo(100 + sens * 9, y0);
        ctx.quadraticCurveTo(100 + sens * 30, y0 - 4 + i * 2, 100 + sens * (52 - i * 3), y0 + 2 + i * 4.5); ctx.stroke();
      }
      ctx.strokeStyle = "rgba(250,248,244,0.6)";
      ctx.beginPath(); ctx.moveTo(100 + sens * 12, 50); ctx.quadraticCurveTo(100 + sens * 20, 42, 100 + sens * 26, 40); ctx.stroke();
    }
    ctx.restore();
  }

  // ---- les poses ----
  // Scène de 280 x 200 unités, sol à y = 192. Chaque pose : ombre au sol, ce qui bouge derrière (arriere),
  // le corps peint une fois (fixe), ce qui bouge devant (avant), et où va la tête.
  const W = 280, H = 200, SOL = 192;
  // ---- les pattes : une chaîne d'os (épaule, coude, poignet...) habillée de poils, puis un pied rond ----
  // Les poils sont posés le long de la chaîne, pas dans l'écran : la patte peut bouger sans que son poil grouille.
  function patte(ctx, R, pts, rs, o) {
    o = o || {};
    const f = o.loin ? 0.8 : 1;
    const segs = [];
    let tot = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.01;
      segs.push({ a, b, len, debut: tot, r0: rs[i], r1: rs[i + 1] });
      tot += len;
    }
    const coul = (T) => {
      let c = mix(mix(C.base, C.taupe, 0.3), C.clair, C.patteClair * 0.6);
      c = mix(c, C.fonce, lisse(0.7, 0.95, Math.sin(T / 3 + 1)) * 0.32 * lisse(4, 10, T) * (1 - lisse(tot * 0.7, tot * 0.85, T)));
      c = mix(c, C.creme, C.smoking ? lisse(tot * 0.6, tot * 0.72, T) * 0.96 : lisse(tot * 0.78, tot, T) * 0.5);
      return fois(c, f);
    };
    ctx.save();
    ctx.fillStyle = rgba(fois(coul(tot * 0.5), 0.95));
    ctx.beginPath();
    for (const g of segs) {
      const n = Math.ceil(g.len / 1.5);
      for (let k = 0; k <= n; k++) {
        const u = k / n, x = g.a[0] + (g.b[0] - g.a[0]) * u, y = g.a[1] + (g.b[1] - g.a[1]) * u, r = g.r0 + (g.r1 - g.r0) * u;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.restore();
    let moy = 0;
    for (const r of rs) moy += r / rs.length;
    const n = Math.round(tot * moy * 2.6 * (o.densite || 1));
    ctx.lineCap = "round";
    for (let k = 0; k < n; k++) {
      const T = R() * tot;
      let g = segs[0];
      for (const s of segs) if (T >= s.debut) g = s;
      const u = Math.min(1, (T - g.debut) / g.len);
      const tx = (g.b[0] - g.a[0]) / g.len, ty = (g.b[1] - g.a[1]) / g.len, nx = -ty, ny = tx;
      const r = g.r0 + (g.r1 - g.r0) * u, cote = R() * 2 - 1;
      const x = g.a[0] + (g.b[0] - g.a[0]) * u + nx * cote * r * 0.92, y = g.a[1] + (g.b[1] - g.a[1]) * u + ny * cote * r * 0.92;
      const [dx, dy] = vers(tx + nx * cote * 0.5, ty + ny * cote * 0.5 + 0.15);
      const L = 2.5 + R() * 4 + r * 0.3 * Math.abs(cote);
      const lum = 1 - (nx * cote) * 0.12 - (ny * cote) * 0.2 + (R() - 0.5) * 0.22;
      ctx.strokeStyle = rgba(fois(coul(T), Math.max(0.6, Math.min(1.3, lum))), 0.55 + R() * 0.4);
      ctx.lineWidth = 0.9 + R() * 0.7;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + dx * L * 0.5 + (R() - 0.5), y + dy * L * 0.5 + (R() - 0.5), x + dx * L, y + dy * L);
      ctx.stroke();
    }
  }

  // Un pied vu de côté : rond, clair, deux traits pour les doigts. ang : vers où pointent les doigts.
  function pied(ctx, R, x, y, ang, o) {
    o = o || {};
    const f = o.loin ? 0.8 : 1, rx = (o.taille || 1) * 8.5, ry = (o.taille || 1) * 5.4;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ici = (lx, ly) => [x + lx * ca - ly * sa, y + lx * sa + ly * ca];
    ctx.save();
    if (!o.loin) { ctx.shadowColor = "rgba(30,20,20,0.3)"; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1; }
    ctx.fillStyle = rgba(fois(mix(C.clair, C.taupe, 0.4), 0.92 * f));
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, ang, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.lineCap = "round";
    for (let k = 0; k < 150; k++) {
      const r = Math.sqrt(R()), th = R() * Math.PI * 2;
      const lx = Math.cos(th) * rx * r, ly = Math.sin(th) * ry * r;
      const [px, py] = ici(lx, ly);
      const [dx, dy] = vers(ca + (-sa) * ly / ry * 0.6, sa + ca * ly / ry * 0.6);
      const L = 2 + R() * 3.5;
      const lum = 1 - ly / ry * 0.18 + (R() - 0.5) * 0.2;
      ctx.strokeStyle = rgba(fois(mix(C.clair, C.creme, 0.35 + R() * 0.3), lum * f), 0.6 + R() * 0.35);
      ctx.lineWidth = 0.8 + R() * 0.6;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + dx * L, py + dy * L); ctx.stroke();
    }
    ctx.strokeStyle = rgba(C.noir, 0.35 * f); ctx.lineWidth = 0.7;
    for (const ly of [-1.6, 1.4]) {
      const [a0, a1] = ici(rx * 0.45, ly), [b0, b1] = ici(rx * 0.95, ly * 1.15);
      ctx.beginPath(); ctx.moveTo(a0, a1); ctx.lineTo(b0, b1); ctx.stroke();
    }
  }

  // Deux os entre A et B (longueurs l1, l2) : où tombe l'articulation. sens 1 : derrière (coude), -1 : devant (genou).
  function articulation(A, B, l1, l2, sens) {
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
    const a = Math.atan2(dy, dx);
    const c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const al = Math.acos(c) * sens;
    return [A[0] + Math.cos(a + al) * l1, A[1] + Math.sin(a + al) * l1];
  }

  // Une patte qui marche. Pas latéral : arrière, avant du même côté, puis l'autre côté.
  // ---- la marche, d'après un chat photographié de profil ----
  // Corps long et horizontal, poitrail profond, cou qui monte, tête de profil portée haut, pattes longues.
  // Pas latéral : arrière, avant du même côté, puis l'autre côté ; chaque pied reste posé 60 % du temps.
  const PAS = 0.8; // pas par seconde
  const EPAULE = [186, 100], HANCHE = [82, 102];
  function jambeMarche(ctx, t, avant, loin, decal, bob) {
    const ph = (t * PAS + decal) % 1, S = 20, sol = SOL - 4.5;
    let fx, leve = 0, plie = 0;
    if (ph < 0.6) fx = S - 2 * S * (ph / 0.6);
    else { const u = (ph - 0.6) / 0.4; fx = -S + 2 * S * (0.5 - 0.5 * Math.cos(Math.PI * u)); leve = Math.sin(Math.PI * u) * 9; plie = Math.sin(Math.PI * Math.min(1, u * 1.25)); }
    const R = hasard(avant ? 21 : 22);
    const o = { loin };
    const dx = loin ? 5 : 0, dy = loin ? -3 : 0;
    if (avant) {
      // épaule, coude (en arrière), poignet, pied : la patte avant reste presque droite
      const A = [EPAULE[0] + dx, EPAULE[1] + bob + dy + (loin ? 0 : 6)];
      const W = [EPAULE[0] + 12 + fx + dx, sol - 6.5 - leve + dy];
      const E = articulation(A, W, loin ? 42 : 36, 40, 1);
      const fl = plie * 1.25;
      const P = [W[0] + Math.cos(fl + 0.55) * 6, W[1] + Math.sin(fl + 0.55) * 6];
      patte(ctx, R, [A, E, W, P], [loin ? 10 : 8, 6.2, 4.6, 4.4], o);
      pied(ctx, R, P[0] + Math.cos(fl) * 2.5, P[1], fl + 0.04, Object.assign({ taille: 0.85 }, o));
    } else {
      // hanche, genou (en avant), jarret (en arrière, haut), pied : le métatarse long, presque vertical
      const P = [HANCHE[0] + 8 + fx + dx, sol - leve + dy];
      const beta = 0.15 + 0.55 * (fx / S) + plie * 0.3;
      const K = [P[0] - 3 - Math.sin(beta) * 21, P[1] - Math.cos(beta) * 21];
      const H = [HANCHE[0] + dx, HANCHE[1] + bob + dy + (loin ? 0 : 10)];
      const G = articulation(H, K, loin ? 38 : 33, 35, -1);
      patte(ctx, R, [H, G, K, [P[0] - 3, P[1] - 1.5]], [loin ? 15 : 12, 7.5, 4.8, 4.4], o);
      pied(ctx, R, P[0] + 1.5, P[1], plie * 0.7 + 0.04, Object.assign({ taille: 0.88 }, o));
    }
  }
  const bobMarche = (t) => Math.sin(t * PAS * Math.PI * 4) * 0.9;

  // La tête de profil, tournée vers la droite, autour de (0, 0) (crâne de rayon 19), posée en (cx, cy) à l'échelle s.
  function teteProfil(ctx, R, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s);
    // oreille lointaine, puis oreille proche (on voit son intérieur rose, tourné vers l'avant)
    const oreille = (b0, pointe, b1, c) => {
      const ge = ctx.createLinearGradient(pointe[0], pointe[1], (b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2);
      ge.addColorStop(0, rgba(C.fonce)); ge.addColorStop(1, rgba(c));
      ctx.fillStyle = ge;
      ctx.beginPath(); ctx.moveTo(...b0); ctx.quadraticCurveTo((b0[0] + pointe[0]) / 2 - 2, (b0[1] + pointe[1]) / 2, ...pointe);
      ctx.quadraticCurveTo((b1[0] + pointe[0]) / 2 + 2, (b1[1] + pointe[1]) / 2, ...b1); ctx.closePath(); ctx.fill();
    };
    oreille([3, -14], [12, -36], [15, -8], fois(C.base, 0.8));
    ctx.save(); ctx.shadowColor = "rgba(30,20,20,0.3)"; ctx.shadowBlur = 3;
    oreille([-15, -8], [-6, -37], [4, -15], C.base);
    ctx.restore();
    const gi = ctx.createLinearGradient(-4, -32, -2, -12);
    gi.addColorStop(0, rgba(C.rose, 0.9)); gi.addColorStop(1, rgba(mix(C.rose, C.base, 0.5), 0.9));
    ctx.fillStyle = gi;
    ctx.beginPath(); ctx.moveTo(-8, -12); ctx.quadraticCurveTo(-6, -24, -5, -32); ctx.quadraticCurveTo(0, -24, 2, -14); ctx.closePath(); ctx.fill();
    ctx.lineCap = "round";
    for (let i = 0; i < 18; i++) {
      const u = R(), x = -6 + u * 7, y = -14 - (1 - u) * 14 + R() * 4;
      ctx.strokeStyle = rgba(C.creme, 0.5 + R() * 0.4); ctx.lineWidth = 0.5 + R() * 0.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 2, y - 4, x + 2 + R() * 3, y - 7 - R() * 4); ctx.stroke();
    }
    // la joue et la fraise de poils longs derrière la mâchoire
    partie(ctx, R, ovale(-6, 9, 16, 14, {
      couleur: (x, y) => mix(C.clair, C.base, 0.35), flux: () => vers(-1, 0.8), densite: 0.9, long: [5, 11], larg: 1.2, ombre: 4,
    }));
    // le crâne : rayures du front vers l'arrière, la ligne qui part de l'œil
    const raies = [[2, -17, -10, -9], [8, -16, -4, -5], [-4, -16, -15, -4], [6, 1, -10, 3], [6, 5, -7, 9]];
    partie(ctx, R, ovale(0, -1, 19, 17, {
      couleur: (x, y) => {
        let c = mix(C.base, C.taupe, 0.3);
        let d = 99;
        for (const r of raies) d = Math.min(d, distSeg(x, y, ...r));
        c = mix(c, C.fonce, (1 - lisse(1, 2.8, d)) * 0.85);
        const m = ((x - 15) / 10) ** 2 + ((y - 7) / 8) ** 2;
        return mix(c, C.creme, (1 - lisse(0.5, 1.3, m)) * 0.8);
      },
      flux: (x, y) => vers(-1, y * 0.04 + 0.1), densite: 1.2, long: [2.5, 6], larg: 1, ombre: 5,
    }));
    // museau et menton clairs
    partie(ctx, R, ovale(15.5, 6, 9, 7, {
      couleur: () => mix(C.creme, C.clair, 0.3), flux: (x, y) => vers(-1, 0.3), densite: 1.3, long: [2, 4.5], larg: 0.9,
    }));
    partie(ctx, R, ovale(14, 12.5, 6.5, 4, {
      couleur: () => C.creme, flux: () => vers(-1, 0.5), densite: 1.3, long: [2, 4.5], larg: 0.9,
    }));
    // nez
    const gn = ctx.createLinearGradient(21, -1, 24, 4);
    gn.addColorStop(0, rgba(C.nezH)); gn.addColorStop(1, rgba(C.nez));
    ctx.fillStyle = gn;
    ctx.beginPath(); ctx.moveTo(20.5, -0.5); ctx.quadraticCurveTo(24, -0.5, 25.5, 1.5); ctx.quadraticCurveTo(24.5, 4, 22.5, 4.2); ctx.quadraticCurveTo(20.5, 3, 20.5, -0.5); ctx.fill();
    ctx.restore();
  }

  // L'œil de profil (rond), la bouche, les moustaches : à chaque image.
  function visageProfil(ctx, e, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s);
    const ex = 10.5, ey = -3, w = 3.4, h = 4.3;
    const ferme = e.clin ? 1 : e.plisse ? 0.6 : 0.12;
    if (ferme < 1) {
      ctx.save();
      ctx.beginPath(); ctx.ellipse(ex, ey, w, h, 0.1, 0, Math.PI * 2); ctx.clip();
      const gi = ctx.createRadialGradient(ex + 0.5, ey - 0.8, 0.3, ex, ey, h);
      gi.addColorStop(0, rgba(mix(C.iris, C.blanc, 0.3))); gi.addColorStop(0.6, rgba(C.iris)); gi.addColorStop(1, rgba(C.irisF));
      ctx.fillStyle = gi; ctx.fillRect(ex - w, ey - h, w * 2, h * 2);
      ctx.fillStyle = rgba(C.pupille);
      const r = e.regard || 0, gx = typeof r === "number" ? r : r.x || 0, gy = typeof r === "number" ? 0 : r.y || 0;
      ctx.beginPath(); ctx.ellipse(ex + 1.2 + gx * 0.9, ey + 0.2 + gy * 1.2, 1.15, 3.6, 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath(); ctx.arc(ex + 0.2, ey - 1.8 + ferme * 2.5, 0.8, 0, Math.PI * 2); ctx.fill();
      const yl = ey - h + h * 2 * ferme;
      ctx.fillStyle = rgba(mix(C.base, C.taupe, 0.3));
      ctx.fillRect(ex - w - 1, ey - h - 1, w * 2 + 2, yl - (ey - h) + 1);
      ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.rect(ex - w - 2, yl - 0.3, w * 2 + 4, h * 2 + 3); ctx.clip();
      ctx.strokeStyle = rgba(C.noir, 0.95); ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.ellipse(ex, ey, w, h, 0.1, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = rgba(C.noir, 0.9); ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(ex - w, yl + 0.4); ctx.quadraticCurveTo(ex, yl - 0.8, ex + w + 0.6, yl + 0.6); ctx.stroke();
    } else {
      ctx.strokeStyle = rgba(C.noir, 0.95); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ex - w, ey + 0.5); ctx.quadraticCurveTo(ex, ey + 2.6, ex + w + 0.6, ey + 0.4); ctx.stroke();
    }
    // bouche
    ctx.strokeStyle = rgba(C.noir, 0.7); ctx.lineWidth = 0.8;
    if (e.miaou) {
      ctx.fillStyle = rgba([120, 50, 56]);
      ctx.beginPath(); ctx.moveTo(15.5, 8.5); ctx.lineTo(23.5, 5.5); ctx.quadraticCurveTo(23, 11, 19.5, 13.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba(C.rose); ctx.beginPath(); ctx.ellipse(20, 11.5, 2.2, 1.2, -0.4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(22.8, 4.3); ctx.lineTo(22.3, 7.5); ctx.quadraticCurveTo(19.5, 9.3, 16, 9); ctx.stroke();
    }
    // moustaches, vers l'avant
    ctx.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      ctx.strokeStyle = `rgba(250,248,244,${0.85 - i * 0.1})`; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(17, 5 + i * 1.3);
      ctx.quadraticCurveTo(28, 2 + i * 2, 40 - i, 1 + i * 4.2); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(250,248,244,0.6)";
    ctx.beginPath(); ctx.moveTo(12, -8); ctx.quadraticCurveTo(17, -14, 22, -17); ctx.stroke();
    ctx.restore();
  }

  // Un flanc en plus : la cuisse arrière, qui tourne autour de la hanche.
  const cuisse = (cx, cy, rx, ry) => ovale(cx, cy, rx, ry, {
    couleur: cote(cx, cy, rx, ry), flux: (x, y) => vers(-(y - cy) * 0.8 - 4, (x - cx) * 0.8 + 8), densite: 0.65, long: [5, 11], larg: 1.5, ombre: 4,
  });

  const POSES = {
    assis: {
      ombre: [174, 191, 72],
      arriere: (ctx, t) => queue(ctx, hasard(11), t, { x: 198, y: 182, a: 0.05, courbe: -0.13 }),
      fixe: (ctx, R) => {
        ctx.save(); ctx.translate(70, 0); corpsAssis(ctx, R); ctx.restore();
        tete(ctx, R, 170, 60, 1);
      },
      tete: [170, 60, 1],
    },
    // couché en pain : pattes rentrées, seuls les pieds dépassent
    couche: {
      ombre: [148, 191, 92],
      fixe: (ctx, R) => {
        partie(ctx, R, corpsCote(142, 165, 60, 27));
        partie(ctx, R, cuisse(102, 162, 34, 29));
        pied(ctx, R, 128, 187, 0.05, { taille: 0.95 });
        partie(ctx, R, colleretteEn(186, 160, 27, 31));
        pied(ctx, R, 176, 188, 0.02, { loin: true });
        pied(ctx, R, 196, 188, 0.04);
        tete(ctx, R, 194, 114, 0.92);
      },
      avant: (ctx, t) => queue(ctx, hasard(12), t, { x: 76, y: 178, a: 0.5, courbe: -0.04, n: 11, r0: 10, r1: 7.5, amp: 0.6 }),
      tete: [194, 114, 0.92],
    },
    // allongé en sphinx : les pattes avant posées devant, la patte arrière repliée sur le côté
    allonge: {
      ombre: [148, 191, 104],
      arriere: (ctx, t) => queue(ctx, hasard(13), t, { x: 66, y: 178, a: Math.PI, courbe: 0.06, n: 12, r0: 10, r1: 7.5, amp: 0.8 }),
      fixe: (ctx, R) => {
        patte(ctx, R, [[206, 156], [198, 177], [234, 181]], [9, 7, 5.5], { loin: true });
        pied(ctx, R, 240, 182, 0.06, { loin: true });
        partie(ctx, R, corpsCote(140, 165, 64, 25));
        partie(ctx, R, cuisse(92, 160, 36, 30));
        patte(ctx, R, [[84, 183], [116, 187]], [6.5, 5.5]);
        pied(ctx, R, 121, 187, 0.04);
        partie(ctx, R, colleretteEn(190, 158, 26, 28));
        patte(ctx, R, [[194, 170], [188, 181], [226, 186]], [7.5, 7, 6]);
        pied(ctx, R, 232, 187, 0.04);
        tete(ctx, R, 200, 118, 0.86);
      },
      tete: [200, 118, 0.86],
    },

    dort: {
      ombre: [150, 191, 92],
      fixe: (ctx, R) => {
        partie(ctx, R, corpsCote(144, 160, 70, 32));
        partie(ctx, R, ovale(98, 154, 42, 37, {
          couleur: cote(98, 154, 42, 37), flux: (x, y) => vers(-(y - 154), x - 98 + 12), densite: 0.6, long: [5, 11], larg: 1.5, ombre: 5,
        }));
        queue(ctx, R, 0, { x: 84, y: 182, a: -0.02, courbe: -0.012, n: 17, r0: 10, r1: 8, amp: 0 });
        tete(ctx, R, 198, 158, 0.72);
      },
      tete: [198, 158, 0.72],
      souffle: (t) => [0, 0, 1 + Math.sin(t * 1.6) * 0.014],
      dort: true,
    },
    marche: {
      ombre: [150, 191, 96],
      arriere: (ctx, t) => {
        queue(ctx, hasard(14), t, { x: 66, y: 82, a: 3.25, courbe: (i) => (i < 7 ? -0.2 : 0.1), n: 14, r0: 9.5, r1: 7.5, amp: 0.8 });
        const b = bobMarche(t);
        jambeMarche(ctx, t, false, true, 0.5, b);
        jambeMarche(ctx, t, true, true, 0.75, b);
      },
      fixe: (ctx, R) => {
        // le tronc : dos presque droit, ventre qui remonte vers l'arrière, poitrail profond
        partie(ctx, R, corpsCote(136, 100, 70, 28, { long: [4, 8], flux: (x, y) => vers(-1, 0.15 + (y - 100) / 28 * 0.35) }));
        partie(ctx, R, ovale(186, 108, 26, 29, { couleur: cote(186, 108, 26, 29), flux: () => vers(-1, 0.45), densite: 0.6, long: [5, 10], larg: 1.4 }));
        partie(ctx, R, cuisse(84, 104, 26, 29));
        // le cou qui monte vers la tête
        partie(ctx, R, ovale(212, 90, 21, 19, { couleur: cote(212, 90, 21, 19), flux: () => vers(-1, 0.4), densite: 0.7, long: [5, 10], larg: 1.4 }));
        partie(ctx, R, ovale(220, 104, 9, 14, { couleur: (x, y) => mix(C.clair, C.base, 0.3), flux: () => vers(-0.3, 1), densite: 0.8, long: [5, 10], larg: 1.2 }));
        teteProfil(ctx, R, 238, 84, 1.05);
      },
      avant: (ctx, t) => {
        const b = bobMarche(t);
        jambeMarche(ctx, t, false, false, 0, b);
        jambeMarche(ctx, t, true, false, 0.25, b);
      },
      profil: [238, 84, 1.05],
      souffle: (t) => [0, bobMarche(t), 1],
    },

  };
  POSES.miaou = Object.assign({}, POSES.assis, { miaou: true });
  const ORDRE = [["assis", 7], ["couche", 7], ["allonge", 7], ["dort", 9]];

  const RES = 2;
  const CACHE = {};
  function corpsDe(nom, robe) {
    const cle = nom === "miaou" ? "assis" : nom;
    const k = (robe || "venus") + ":" + cle;
    if (!CACHE[k]) {
      const c = document.createElement("canvas");
      c.width = W * RES; c.height = H * RES;
      const g = c.getContext("2d");
      g.scale(RES, RES);
      POSES[cle].fixe(g, hasard(7));
      CACHE[k] = c;
    }
    return CACHE[k];
  }

  // e : { clin, miaou, heureux (caressé : yeux fermés en arc), regard ({ x, y } de -1 à 1, ou un nombre) }
  function peindre(pc, nom, t, e, robe) {
    porter(robe);
    const P = POSES[nom];
    pc.setTransform(1, 0, 0, 1, 0, 0);
    pc.clearRect(0, 0, pc.canvas.width, pc.canvas.height);
    pc.setTransform(RES, 0, 0, RES, 0, 0);
    const [ox, oy, orx] = P.ombre;
    const g = pc.createRadialGradient(ox, oy, 2, ox, oy, orx);
    g.addColorStop(0, "rgba(20,14,14,0.28)"); g.addColorStop(1, "rgba(20,14,14,0)");
    pc.fillStyle = g;
    pc.beginPath(); pc.ellipse(ox, oy, orx, 9, 0, 0, Math.PI * 2); pc.fill();
    if (P.arriere) P.arriere(pc, t);
    const [dx, dy, sy] = P.souffle ? P.souffle(t) : [0, 0, 1];
    const ty = dy * RES + SOL * RES * (1 - sy);
    pc.setTransform(1, 0, 0, sy, dx * RES, ty);
    pc.drawImage(corpsDe(nom, robe), 0, 0);
    pc.setTransform(RES, 0, 0, RES * sy, dx * RES, ty);
    const miaou = e.miaou || P.miaou;
    const ex = { clin: e.clin, dort: P.dort && !miaou && !e.heureux, heureux: e.heureux && !miaou, plisse: miaou, miaou, regard: e.regard };
    if (P.tete) visage(pc, ex, ...P.tete);
    if (P.profil) visageProfil(pc, ex, ...P.profil);
    pc.setTransform(RES, 0, 0, RES, 0, 0);
    if (P.avant) P.avant(pc, t);
    if (P.dort && !miaou && !e.heureux) {
      // les z qui montent
      pc.fillStyle = "rgba(90,84,92,0.8)";
      for (let i = 0; i < 3; i++) {
        const u = (t * 0.35 + i / 3) % 1;
        pc.globalAlpha = Math.sin(u * Math.PI);
        pc.font = `600 ${8 + u * 9}px Georgia, serif`;
        pc.fillText("z", 222 + u * 26 + Math.sin(u * 6) * 3, 128 - u * 50);
      }
      pc.globalAlpha = 1;
    }
  }

  // ---- un chat vivant dans une toile ----
  // o.pose : une pose fixe (assis, miaou, couche, allonge, dort, marche) ; sans elle, il passe de l'une à l'autre.
  function creer(toile, o) {
    o = o || {};
    toile.width = W * RES; toile.height = H * RES;
    const toiles = [0, 1].map(() => { const c = document.createElement("canvas"); c.width = W * RES; c.height = H * RES; return c.getContext("2d"); });
    let t = 0, clin = 0, prochain = 2, miaou = 0, regard = 0, regardFin = 0;
    let rang = 0, pose = o.pose || ORDRE[0][0], avant = null, fondu = 1, finPose = ORDRE[0][1];
    const g = toile.getContext("2d");

    function image() {
      const e = { clin: t < clin, miaou: t < miaou, regard };
      peindre(toiles[0], pose, t, e, o.robe);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, toile.width, toile.height);
      if (avant && fondu < 1) {
        peindre(toiles[1], avant, t, e, o.robe);
        g.globalAlpha = 1 - fondu; g.drawImage(toiles[1].canvas, 0, 0);
        g.globalAlpha = fondu;
      }
      g.drawImage(toiles[0].canvas, 0, 0);
      g.globalAlpha = 1;
    }
    function changer(nom) { if (nom === pose) return; avant = pose; pose = nom; fondu = 0; }

    let minuterie = 0;
    const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
    const tic = () => {
      t += 0.1;
      if (fondu < 1) fondu = Math.min(1, fondu + 0.2);
      if (t > prochain) { clin = t + 0.16; prochain = t + 2.5 + Math.random() * 4; }
      if (t > regardFin) { regard = Math.random() < 0.6 ? 0 : (Math.random() < 0.5 ? -1 : 1); regardFin = t + 1.5 + Math.random() * 3; }
      if (!o.pose && t > finPose && t > miaou) {
        rang = (rang + 1) % ORDRE.length;
        changer(ORDRE[rang][0]);
        finPose = t + ORDRE[rang][1];
      }
      image();
    };
    const lancer = () => { if (!minuterie && !(calme && calme.matches)) minuterie = setInterval(tic, 100); };
    const stop = () => { clearInterval(minuterie); minuterie = 0; };
    const surChange = () => (calme.matches ? stop() : lancer());
    if (calme && calme.addEventListener) calme.addEventListener("change", surChange);
    const surClic = () => { miaou = t + 1.2; if (!minuterie) image(); };
    toile.addEventListener("click", surClic);
    image();
    lancer();
    return {
      pose: (nom) => { if (POSES[nom]) { o.pose = nom; changer(nom); image(); } },
      stop() {
        stop();
        toile.removeEventListener("click", surClic);
        if (calme && calme.removeEventListener) calme.removeEventListener("change", surChange);
      },
    };
  }

  racine.ChatIllustration = { creer, peindre, W, H, RES, SOL, poses: Object.keys(POSES), robes: Object.keys(ROBES) };
})(typeof globalThis !== "undefined" ? globalThis : this);
