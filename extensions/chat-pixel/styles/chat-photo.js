// Le vrai chat de Jules, d'après ses photos détourées (20 déc. 2026) : assis, couché pattes tendues, allongé,
// endormi, et le miaou. Il change de pose de lui-même, respire, et miaule au clic.
// Styles : "photo" (la photo telle quelle), "autocollant" (bord blanc), "photo-pixel-fin" et "photo-pixel"
// (la photo ramenée à une grille et à une palette tirée de la photo, cernée, pour l'effet pixel art).
(function (racine) {
  "use strict";

  // hauteur du chat dans la scène (part de la hauteur) ; la scène fait 1,6 fois sa hauteur en largeur
  const POSES = { assis: 0.8, miaou: 0.6, couche: 0.92, allonge: 0.5, dort: 0.46 };
  const RATIO = 1.6;
  const SUITE = { assis: [["couche", 3], ["allonge", 3], ["dort", 1], ["assis", 2]], couche: [["assis", 2], ["allonge", 2], ["dort", 2]], allonge: [["assis", 2], ["dort", 3], ["couche", 1]], dort: [["assis", 2], ["couche", 1], ["dort", 1]] };

  function tirer(liste) {
    const total = liste.reduce((s, [, p]) => s + p, 0);
    let r = Math.random() * total;
    for (const [v, p] of liste) { r -= p; if (r <= 0) return v; }
    return liste[0][0];
  }

  function charger(url) {
    return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
  }

  // ---- palette tirée de la photo (k-moyennes) ----
  function palette(px, k) {
    const pts = [];
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) pts.push([px[i], px[i + 1], px[i + 2]]);
    if (!pts.length) return [[0, 0, 0]];
    pts.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
    let c = [];
    for (let i = 0; i < k; i++) c.push(pts[Math.floor((i + 0.5) / k * pts.length)].slice());
    for (let it = 0; it < 10; it++) {
      const s = c.map(() => [0, 0, 0, 0]);
      for (const p of pts) {
        let b = 0, bd = 1e9;
        for (let j = 0; j < c.length; j++) { const d = (p[0] - c[j][0]) ** 2 + (p[1] - c[j][1]) ** 2 + (p[2] - c[j][2]) ** 2; if (d < bd) { bd = d; b = j; } }
        s[b][0] += p[0]; s[b][1] += p[1]; s[b][2] += p[2]; s[b][3]++;
      }
      c = c.map((v, j) => (s[j][3] ? [s[j][0] / s[j][3], s[j][1] / s[j][3], s[j][2] / s[j][3]] : v));
    }
    return c;
  }

  // ---- une photo en pixel art : réduite, palette, contour ----
  function pixeliser(img, h, k) {
    const w = Math.max(1, Math.round(img.width * h / img.height));
    // réduction en plusieurs passes pour une moyenne propre
    let cur = img, cw = img.width, ch = img.height;
    while (cw / 2 > w) {
      const c = document.createElement("canvas");
      c.width = Math.round(cw / 2); c.height = Math.round(ch / 2);
      c.getContext("2d").drawImage(cur, 0, 0, c.width, c.height);
      cur = c; cw = c.width; ch = c.height;
    }
    const p = document.createElement("canvas");
    p.width = w + 2; p.height = h + 2;
    const g = p.getContext("2d");
    g.drawImage(cur, 1, 1, w, h);
    const im = g.getImageData(0, 0, p.width, p.height);
    const d = im.data;
    const pal = palette(d, k);
    const W = p.width, H = p.height;
    const plein = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (d[i * 4 + 3] < 128) { d[i * 4 + 3] = 0; continue; }
      plein[i] = 1;
      let b = 0, bd = 1e9;
      for (let j = 0; j < pal.length; j++) { const q = pal[j]; const dd = (d[i * 4] - q[0]) ** 2 + (d[i * 4 + 1] - q[1]) ** 2 + (d[i * 4 + 2] - q[2]) ** 2; if (dd < bd) { bd = dd; b = j; } }
      d[i * 4] = pal[b][0]; d[i * 4 + 1] = pal[b][1]; d[i * 4 + 2] = pal[b][2]; d[i * 4 + 3] = 255;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (plein[i]) continue;
      const v = (xx, yy) => xx >= 0 && yy >= 0 && xx < W && yy < H && plein[yy * W + xx];
      if (v(x - 1, y) || v(x + 1, y) || v(x, y - 1) || v(x, y + 1)) { d[i * 4] = 40; d[i * 4 + 1] = 33; d[i * 4 + 2] = 35; d[i * 4 + 3] = 255; }
    }
    g.putImageData(im, 0, 0);
    return p;
  }

  // ---- le bord blanc de l'autocollant ----
  function autocollant(img, bord) {
    const c = document.createElement("canvas");
    c.width = img.width + bord * 2; c.height = img.height + bord * 2;
    const g = c.getContext("2d");
    const blanc = document.createElement("canvas");
    blanc.width = img.width; blanc.height = img.height;
    const b = blanc.getContext("2d");
    b.drawImage(img, 0, 0);
    b.globalCompositeOperation = "source-in";
    b.fillStyle = "#ffffff"; b.fillRect(0, 0, img.width, img.height);
    g.save();
    g.shadowColor = "rgba(20,14,14,0.35)"; g.shadowBlur = bord * 1.4; g.shadowOffsetY = bord * 0.5;
    for (let a = 0; a < 24; a++) {
      const an = a / 24 * Math.PI * 2;
      g.drawImage(blanc, bord + Math.cos(an) * bord, bord + Math.sin(an) * bord);
      if (a === 0) { g.shadowColor = "transparent"; }
    }
    g.restore();
    g.drawImage(img, bord, bord);
    return c;
  }

  // ---- un chat vivant dans une toile ----
  // o.images : { assis, miaou, couche, allonge, dort } (adresses) ; o.k : taille d'une case pour les styles pixel
  function creer(toile, style, o) {
    o = o || {};
    const pixel = style === "photo-pixel-fin" ? { h: 112, k: o.k || 4, couleurs: 28 } : style === "photo-pixel" ? { h: 60, k: o.k || 7, couleurs: 16 } : null;
    const H = pixel ? pixel.h * pixel.k : 400;
    const W = Math.round(H * RATIO);
    toile.width = W; toile.height = H;
    const g = toile.getContext("2d");
    const rendus = {};
    let pret = false, pose = "assis", avant = null, fondu = 1, depuis = 0, t = 0, prochaine = 6 + Math.random() * 5, miaouFin = 0;
    const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");

    Promise.all(Object.keys(POSES).map((p) => charger(o.images[p]).then((img) => [p, img]))).then((liste) => {
      for (const [p, img] of liste) {
        if (pixel) rendus[p] = pixeliser(img, Math.round(pixel.h * POSES[p]), pixel.couleurs);
        else if (style === "autocollant") rendus[p] = autocollant(img, Math.round(img.height * 0.035));
        else rendus[p] = img;
      }
      pret = true;
      image();
    }).catch(() => {});

    function place(p) {
      const img = rendus[p];
      if (pixel) {
        const k = pixel.k;
        const w = img.width * k, h = img.height * k;
        return { img, x: W - w - k * 2, y: H - h, w, h };
      }
      const h = H * POSES[p] * (style === "autocollant" ? 1.07 : 1);
      const w = img.width * h / img.height;
      return { img, x: W - w - H * 0.03, y: H - h - H * 0.02, w, h };
    }
    function dessinePose(p, alpha) {
      const q = place(p);
      g.globalAlpha = alpha;
      if (pixel) { g.drawImage(q.img, Math.round(q.x), Math.round(q.y), q.w, q.h); return; }
      // respiration : un souffle léger, plus lent quand il dort
      const s = 1 + Math.sin(t * (p === "dort" ? 1.3 : 2.2)) * (calme && calme.matches ? 0 : 0.012);
      const h = q.h * s;
      g.drawImage(q.img, q.x, q.y + q.h - h, q.w, h);
    }
    function ombre(p) {
      if (pixel || style === "autocollant") return;
      const q = place(p);
      const gr = g.createRadialGradient(q.x + q.w / 2, H - H * 0.025, 1, q.x + q.w / 2, H - H * 0.025, q.w * 0.55);
      gr.addColorStop(0, "rgba(20,14,14,0.28)"); gr.addColorStop(1, "rgba(20,14,14,0)");
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(q.x + q.w / 2, H - H * 0.025, q.w * 0.55, H * 0.035, 0, 0, Math.PI * 2); g.fill();
    }
    function image() {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      if (!pret) return;
      g.imageSmoothingEnabled = !pixel;
      g.imageSmoothingQuality = "high";
      ombre(pose);
      if (avant && fondu < 1 && !pixel) dessinePose(avant, 1 - fondu);
      dessinePose(pose, pixel ? 1 : fondu);
      g.globalAlpha = 1;
    }
    function changer(p) {
      if (p === pose) return;
      avant = pose; pose = p; fondu = 0; depuis = t;
    }
    let minuterie = 0;
    const tic = () => {
      t += 0.05;
      fondu = Math.min(1, fondu + 0.2);
      if (miaouFin && t > miaouFin) { miaouFin = 0; changer("assis"); prochaine = t + 6 + Math.random() * 6; }
      if (!miaouFin && t > prochaine) { changer(tirer(SUITE[pose] || SUITE.assis)); prochaine = t + (pose === "dort" ? 10 : 6) + Math.random() * 6; }
      image();
    };
    const lancer = () => { if (!minuterie && !(calme && calme.matches)) minuterie = setInterval(tic, 50); };
    const stop = () => { clearInterval(minuterie); minuterie = 0; };
    const surChange = () => (calme.matches ? stop() : lancer());
    if (calme && calme.addEventListener) calme.addEventListener("change", surChange);
    const surClic = () => { changer("miaou"); miaouFin = t + 1.8; if (!minuterie) { fondu = 1; image(); } };
    toile.addEventListener("click", surClic);
    lancer();
    return {
      stop() {
        stop();
        toile.removeEventListener("click", surClic);
        if (calme && calme.removeEventListener) calme.removeEventListener("change", surChange);
      },
    };
  }

  racine.ChatPhoto = { creer };
})(typeof globalThis !== "undefined" ? globalThis : this);
