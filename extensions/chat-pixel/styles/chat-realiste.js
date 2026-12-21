// Le chat de Jules, dessiné poil par poil (20 déc. 2026) : assis de face, comme sur la photo aux gamelles.
// Gris taupe à poils longs, rayures tabby (M sur le front, traits au coin des yeux, flancs, pattes, anneaux de la
// queue), collerette et joues claires, yeux vert-jaune sous une paupière lourde, nez rose, bout de queue foncé.
//
// Un seul dessin, plusieurs rendus : "illustration" (pleine définition), "pixel-fin" et "pixel" (le même dessin
// réduit, ramené à une palette et cerné, pour l'effet pixel art). Le corps est peint une fois ; la queue, les yeux et
// la bouche à chaque image.
(function (racine) {
  "use strict";

  const C = {
    base: [120, 111, 107], fonce: [76, 68, 66], noir: [50, 44, 44], clair: [176, 166, 157], creme: [216, 206, 194],
    taupe: [150, 138, 128], rose: [214, 160, 156], nez: [198, 128, 126], iris: [205, 214, 104], irisF: [140, 152, 58],
    pupille: [20, 20, 22], blanc: [246, 243, 238], ombre: [0, 0, 0],
  };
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

  // ---- le corps (fixe) ----
  function corps(ctx, R) {
    // ombre au sol
    const g = ctx.createRadialGradient(104, 191, 2, 104, 191, 70);
    g.addColorStop(0, "rgba(20,14,14,0.28)");
    g.addColorStop(1, "rgba(20,14,14,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(104, 191, 72, 9, 0, 0, Math.PI * 2); ctx.fill();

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
          let c = mix(C.base, C.clair, 0.25);
          const bord = Math.abs(x - px) / 9;
          if (bord > 0.3) c = mix(c, C.fonce, lisse(0.5, 0.9, Math.sin(y / 3.6)) * 0.7 * lisse(0.3, 0.8, bord));
          if (y > 182) c = mix(c, C.creme, 0.45);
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

    // joues (la collerette autour du visage)
    for (const [jx, sens] of [[72, -1], [128, 1]]) {
      partie(ctx, R, ovale(jx, 80, 19, 15, {
        couleur: (x, y) => mix(C.clair, C.base, lisse(70, 95, Math.abs(x - 100)) * 0.5),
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
        // sourcils clairs au-dessus des yeux
        return c;
      },
      flux: (x, y) => (y > 70 ? vers(x - 100, 2) : vers(x - 100, y - 78)),
      densite: 1.1, long: [3, 7], larg: 1.1, ombre: 7,
    }));
  }

  // ---- la queue (bouge) ----
  function queue(ctx, R, t, amp) {
    const pts = [];
    let x = 128, y = 182, a = 0.05;
    const n = 16;
    for (let i = 0; i <= n; i++) {
      pts.push([x, y]);
      a += -0.13 + Math.sin(t * 2.1 - i * 0.35) * 0.06 * amp * (i / n);
      x += Math.cos(a) * 5; y += Math.sin(a) * 5;
    }
    const r = (i) => 12 - (i / n) * 4;
    // fond
    ctx.save();
    ctx.shadowColor = "rgba(30,20,20,0.25)"; ctx.shadowBlur = 5;
    for (let i = 0; i <= n; i++) {
      const c = i > n - 3 ? C.noir : (Math.sin(i * 1.15) > 0.3 ? C.fonce : C.base);
      ctx.fillStyle = rgba(c);
      ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], r(i) * 0.85, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // poils le long de la queue, écartés vers le bout
    ctx.lineCap = "round";
    for (let k = 0; k < 700; k++) {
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
      let c = u > n - 3.2 ? C.noir : mix(C.base, C.fonce, lisse(0.1, 0.6, Math.sin(u * 1.15)));
      c = fois(mix(c, C.taupe, 0.2), 0.85 + R() * 0.3 - cote * 0.08);
      ctx.strokeStyle = rgba(c, 0.6 + R() * 0.4); ctx.lineWidth = 1 + R() * 0.8;
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy); ctx.lineTo(px + ox + ux * L, py + oy + uy * L); ctx.stroke();
    }
  }

  // ---- les yeux, le nez, la bouche, les moustaches (bougent) ----
  function visage(ctx, e) {
    for (const sens of [-1, 1]) {
      const ex = 100 + sens * 15.5, ey = 59, w = 9.5, h = 6.4;
      const amande = (c) => {
        c.moveTo(ex - w, ey + sens * 0 + 0.6);
        c.quadraticCurveTo(ex, ey - h * 1.25, ex + w, ey - 0.6 * sens * 0 - 0.4);
        c.quadraticCurveTo(ex, ey + h * 1.2, ex - w, ey + 0.6);
        c.closePath();
      };
      const ferme = e.clin ? 1 : e.plisse ? 0.75 : 0.3; // la paupière lourde, le regard blasé
      if (ferme < 1) {
        ctx.save();
        ctx.beginPath(); amande(ctx); ctx.clip();
        const gi = ctx.createRadialGradient(ex - 1, ey - 1, 0.5, ex, ey, w);
        gi.addColorStop(0, rgba(mix(C.iris, C.blanc, 0.25)));
        gi.addColorStop(0.55, rgba(C.iris));
        gi.addColorStop(1, rgba(C.irisF));
        ctx.fillStyle = gi; ctx.fillRect(ex - w, ey - h * 1.5, w * 2, h * 3);
        const px = ex + (e.regard || 0) * 3.2;
        ctx.fillStyle = rgba(C.pupille);
        ctx.beginPath(); ctx.ellipse(px, ey + 0.5, 1.9, 5.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath(); ctx.arc(px - 2.8, ey - 1 + ferme * 2.5, 1.1, 0, Math.PI * 2); ctx.fill();
        // paupière
        const haut = ey - h * 1.25, bas = ey + h * 1.2;
        const yl = haut + (bas - haut) * ferme;
        ctx.fillStyle = rgba(mix(C.base, C.taupe, 0.3));
        ctx.fillRect(ex - w - 1, haut - 2, w * 2 + 2, yl - haut + 2);
        ctx.strokeStyle = rgba(C.noir, 0.9); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(ex - w, yl + 0.2); ctx.quadraticCurveTo(ex, yl - 1.2, ex + w, yl); ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = rgba(C.noir, 0.95); ctx.lineWidth = 1.3;
        ctx.beginPath(); amande(ctx); ctx.stroke();
      } else {
        ctx.strokeStyle = rgba(C.noir, 0.95); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(ex - w, ey + 1); ctx.quadraticCurveTo(ex, ey + 3.2, ex + w, ey + 0.5); ctx.stroke();
      }
    }
    // nez
    const gn = ctx.createLinearGradient(100, 70, 100, 78);
    gn.addColorStop(0, rgba(mix(C.rose, C.blanc, 0.15))); gn.addColorStop(1, rgba(C.nez));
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
  }

  // ---- pixel art : réduire, ramener à une palette, cerner ----
  function palette(n) {
    const base = [C.noir, C.fonce, mix(C.fonce, C.base, 0.5), C.base, mix(C.base, C.taupe, 0.5), C.taupe, C.clair, C.creme,
      C.rose, C.nez, C.iris, C.irisF, C.pupille, C.blanc, [120, 50, 56], mix(C.base, C.clair, 0.5)];
    if (n <= base.length) return base.slice(0, n);
    const plus = [];
    for (let i = 0; i < base.length - 1; i++) plus.push(mix(base[i], base[i + 1], 0.5));
    return base.concat(plus).slice(0, n);
  }
  function pixeliser(src, dst, cote, o) {
    // réduction en plusieurs passes (moyenne propre), puis palette et contour
    let cur = src;
    while (cur.width / 2 > cote) {
      const c = document.createElement("canvas");
      c.width = Math.round(cur.width / 2); c.height = Math.round(cur.height / 2);
      c.getContext("2d").drawImage(cur, 0, 0, c.width, c.height);
      cur = c;
    }
    const petit = document.createElement("canvas");
    petit.width = cote; petit.height = cote;
    const pc = petit.getContext("2d");
    pc.drawImage(cur, 0, 0, cote, cote);
    const img = pc.getImageData(0, 0, cote, cote);
    const d = img.data, pal = o.palette;
    const plein = new Uint8Array(cote * cote);
    for (let i = 0; i < cote * cote; i++) {
      const a = d[i * 4 + 3];
      if (a < 120) { d[i * 4 + 3] = 0; continue; }
      // ombre au sol : gardée transparente et douce
      plein[i] = 1;
      let best = 0, bd = 1e9;
      for (let k = 0; k < pal.length; k++) {
        const p = pal[k];
        const dd = (d[i * 4] - p[0]) ** 2 + (d[i * 4 + 1] - p[1]) ** 2 + (d[i * 4 + 2] - p[2]) ** 2;
        if (dd < bd) { bd = dd; best = k; }
      }
      d[i * 4] = pal[best][0]; d[i * 4 + 1] = pal[best][1]; d[i * 4 + 2] = pal[best][2]; d[i * 4 + 3] = 255;
    }
    if (o.contour) {
      for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) {
        const i = y * cote + x;
        if (plein[i]) continue;
        const v = (xx, yy) => xx >= 0 && yy >= 0 && xx < cote && yy < cote && plein[yy * cote + xx];
        if (v(x - 1, y) || v(x + 1, y) || v(x, y - 1) || v(x, y + 1)) { d[i * 4] = 43; d[i * 4 + 1] = 36; d[i * 4 + 2] = 39; d[i * 4 + 3] = 255; }
      }
    }
    if (o.yeux) o.yeux(d, cote);
    pc.putImageData(img, 0, 0);
    const g = dst.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, dst.width, dst.height);
    g.drawImage(petit, 0, 0, dst.width, dst.height);
  }

  // ---- un chat vivant dans une toile ----
  // style : "illustration" | "pixel-fin" | "pixel"
  // Le chat pixel actuel de l'extension (sprite.js), pour comparer.
  function creerActuel(toile, o) {
    const CP = racine.ChatPixel;
    const K = (o && o.k) || 6;
    toile.width = CP.W * K; toile.height = CP.H * K;
    const petit = document.createElement("canvas");
    petit.width = CP.W; petit.height = CP.H;
    const g = toile.getContext("2d");
    let t = 0, clin = 0, prochain = 2, miaou = 0;
    const image = () => {
      const e = { t, yeux: t < clin ? "fermes" : "ouverts" };
      if (t < miaou) { e.yeux = "plisses"; e.bouche = "ouverte"; }
      const img = CP.dessiner("assis", e);
      petit.getContext("2d").putImageData(new ImageData(img.rgba, CP.W, CP.H), 0, 0);
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, toile.width, toile.height);
      g.drawImage(petit, 0, 0, toile.width, toile.height);
    };
    return animer(toile, image, (dt) => {
      t += dt;
      if (t > prochain) { clin = t + 0.16; prochain = t + 2.5 + Math.random() * 4; }
    }, () => { miaou = t + 1.1; });
  }

  function animer(toile, image, avance, clic) {
    let minuterie = 0;
    const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
    const tic = () => { avance(0.1); image(); };
    const lancer = () => { if (!minuterie && !(calme && calme.matches)) minuterie = setInterval(tic, 100); };
    const stop = () => { clearInterval(minuterie); minuterie = 0; };
    const surChange = () => (calme.matches ? stop() : lancer());
    if (calme && calme.addEventListener) calme.addEventListener("change", surChange);
    const surClic = () => { clic(); if (!minuterie) image(); };
    toile.addEventListener("click", surClic);
    image();
    lancer();
    return {
      stop() {
        stop();
        toile.removeEventListener("click", surClic);
        if (calme && calme.removeEventListener) calme.removeEventListener("change", surChange);
      },
    };
  }

  // o.k : taille d'une case à l'écran, pour un aperçu net à une autre taille
  function creer(toile, style, o) {
    if (style === "actuel") return creerActuel(toile, o);
    const RES = 2; // la peinture se fait à 400 x 400
    const peint = document.createElement("canvas");
    peint.width = peint.height = 200 * RES;
    const fixe = document.createElement("canvas");
    fixe.width = fixe.height = 200 * RES;
    const fc = fixe.getContext("2d");
    fc.scale(RES, RES);
    corps(fc, hasard(7));
    const pc = peint.getContext("2d");
    const reglage = { "pixel-fin": { cote: 96, k: 4, palette: palette(28), contour: true }, pixel: { cote: 64, k: 6, palette: palette(18), contour: true } }[style];
    if (reglage && o && o.k) reglage.k = o.k;
    toile.width = toile.height = reglage ? reglage.cote * reglage.k : 400;
    let t = 0, clin = 0, prochain = 2, miaou = 0, regard = 0, regardFin = 0;
    // en pixel, les yeux sont repeints case par case : réduits, ils se perdraient
    if (reglage) reglage.yeux = (d, cote) => {
      const pose = (x, y, c) => { if (x < 0 || y < 0 || x >= cote || y >= cote) return; const i = (y * cote + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
      const ew = Math.max(3, Math.round(cote * 0.08)), eh = Math.max(2, Math.round(ew * 0.55));
      for (const sens of [-1, 1]) {
        const cx = (100 + sens * 15.5) * cote / 200, cy = 59.5 * cote / 200;
        const x0 = Math.round(cx - ew / 2), y0 = Math.round(cy - eh / 2);
        if (t < clin) { for (let i = 0; i < ew; i++) pose(x0 + i, y0 + eh - 1, C.noir); continue; }
        for (let i = 0; i < ew; i++) pose(x0 + i, y0 - 1, C.noir);
        for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) pose(x0 + i, y0 + j, j === 0 && t < miaou ? C.noir : (j === eh - 1 ? C.irisF : C.iris));
        const pw = cote > 80 ? 2 : 1;
        const pcx = Math.round(x0 + (ew - pw) / 2 + regard * Math.max(1, Math.floor(ew / 4)));
        for (let j = t < miaou ? 1 : 0; j < eh; j++) for (let k = 0; k < pw; k++) pose(pcx + k, y0 + j, C.pupille);
        pose(x0 - 1, y0, C.noir); pose(x0 + ew, y0, C.noir);
      }
    };

    function image() {
      pc.setTransform(1, 0, 0, 1, 0, 0);
      pc.clearRect(0, 0, peint.width, peint.height);
      pc.setTransform(RES, 0, 0, RES, 0, 0);
      queue(pc, hasard(11), t, 1);
      pc.setTransform(1, 0, 0, 1, 0, 0);
      pc.drawImage(fixe, 0, 0);
      pc.setTransform(RES, 0, 0, RES, 0, 0);
      visage(pc, { clin: t < clin, plisse: t < miaou, miaou: t < miaou, regard });
      if (reglage) pixeliser(peint, toile, reglage.cote, reglage);
      else {
        const g = toile.getContext("2d");
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = "high";
        g.clearRect(0, 0, toile.width, toile.height);
        g.drawImage(peint, 0, 0, toile.width, toile.height);
      }
    }
    return animer(toile, image, (dt) => {
      t += dt;
      if (t > prochain) { clin = t + 0.16; prochain = t + 2.5 + Math.random() * 4; }
      if (t > regardFin) { regard = Math.random() < 0.6 ? 0 : (Math.random() < 0.5 ? -1 : 1); regardFin = t + 1.5 + Math.random() * 3; }
    }, () => { miaou = t + 1.1; });
  }

  racine.ChatRealiste = { creer };
})(typeof globalThis !== "undefined" ? globalThis : this);
