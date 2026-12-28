// Le moteur de la visite virtuelle d'un projet (28 déc. 2026, Jules), repris de sa « Visite du local Nancy » faite sur
// claude.ai : des panoramas à 360° par pièce (p/<id>.jpg, et p/<id>-s.jpg, léger, montré d'abord), un fondu qui avance
// d'une pièce à l'autre, et une maquette par niveau (m/<niveau>.json + m/<niveau>.jpg) qu'on fait tourner. Un seul
// moteur pour toutes les visites : ce qu'on y améliore vaut pour toutes. La description vient de visite.json
// (server/visite-3d.js, visiteValide) ; l'interface est dans src/components/projet/VisiteVirtuelle.jsx.
//
// Les couleurs restent celles des images, sans conversion (sortie linéaire, textures sans espace de couleur), comme la
// visite d'origine sous three r128.
import * as THREE from "three";
import { fichierVisite, liensDe } from "./visite-3d-liens";

const RAD = Math.PI / 180;

export function creerVisite(canvas, V, base, { onMessage = () => {}, onPiece = () => {}, cone = () => null, pastilles = () => [] } = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  R.outputColorSpace = THREE.LinearSRGBColorSpace;
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const pieces = Object.fromEntries(V.pieces.map((p) => [p.id, p]));
  const niveaux = V.niveaux || [];
  const M = V.maquette || {};
  const sc = new THREE.Scene(), sm = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(78, 1, 0.05, 200);
  const P = (x, y, z) => new THREE.Vector3(x, z, y);
  const geo = new THREE.SphereGeometry(50, 96, 64);
  geo.scale(1, 1, -1);
  const sphere = () => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthTest: false, opacity: 0 })); sc.add(m); return m; };
  let A = sphere(), B = sphere();
  const cache = {};
  const textures = new Set();
  const calme = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let cur = V.depart, mode = "v", yaw = 0, pit = 0, fov = 78, lvl = niveaux.length > 1 ? niveaux.length : 0, tok = 0, tr = null, sale = true, fini = false, raf = 0;
  const ensemble = niveaux.length > 1 ? niveaux.length : -1; // l'indice de « Ensemble » dans les boutons de la maquette
  const orb = { a: M.depart?.a ?? -2.2, b: M.depart?.b ?? 0.9, r: 25, c: P(0, 0, 0) };

  const mo = (n) => `${(n / 1e6).toFixed(1).replace(".", ",")} Mo`;
  const lire = async (u, suivi) => {
    const r = await fetch(fichierVisite(V, base, u), { credentials: "same-origin" });
    if (!r.ok) throw new Error(u);
    if (!r.body || !suivi) return r.blob();
    const rd = r.body.getReader(), morceaux = [];
    let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; morceaux.push(value); n += value.length; suivi(n); }
    return new Blob(morceaux);
  };
  const texture = (u, suivi) => cache[u] || (cache[u] = lire(u, suivi).then((b) => new Promise((ok, non) => {
    const i = new Image(), o = URL.createObjectURL(b);
    i.onload = () => { const t = new THREE.Texture(i); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; textures.add(t); URL.revokeObjectURL(o); ok(t); };
    i.onerror = non;
    i.src = o;
  })).catch((e) => { delete cache[u]; throw e; }));
  // On garde la pièce et ses voisines ; les autres panoramas quittent la carte graphique.
  const garder = (id) => {
    const utiles = new Set([id, ...liensDe(V, id).map((l) => l.id)].map((k) => `p/${k}.jpg`));
    for (const u of Object.keys(cache)) if (/^p\/[^/]+\.jpg$/.test(u) && !u.endsWith("-s.jpg") && !utiles.has(u)) {
      cache[u].then((t) => { if (A.material.map !== t && B.material.map !== t) { t.dispose(); textures.delete(t); } }).catch(() => {});
      delete cache[u];
    }
  };

  async function aller(id, premier = false, direction) {
    const k = ++tok, v = pieces[id];
    if (!v) return;
    onMessage(`Chargement de : ${v.nom}`);
    try {
      const hd = `p/${id}.jpg`, deja = cache[hd];
      let t = await texture(deja ? hd : `p/${id}-s.jpg`);
      if (k !== tok) return;
      const de = pieces[cur], escalier = de.niveau !== v.niveau;
      cur = id; onPiece(id);
      B.material.map = t; B.material.needsUpdate = true; B.renderOrder = 1; A.renderOrder = 0; B.material.opacity = 0;
      if (premier || escalier || direction === undefined) { yaw = (v.cap || 0) * RAD; pit = (v.inclinaison || 0) * RAD; }
      tr = { t: premier || calme ? 1 : 0, d: escalier || premier || direction === undefined ? null : P(v.x - de.x, v.y - de.y, 0).normalize() };
      sale = true;
      if (!deja) {
        t = await texture(hd, (n) => k === tok && onMessage(`${v.nom} en haute définition, ${mo(n)}`));
        if (k !== tok) return;
        const m = tr ? B : A;
        m.material.map = t; m.material.needsUpdate = true; sale = true;
      }
      onMessage("");
      garder(id);
      liensDe(V, id).forEach((l) => texture(`p/${l.id}-s.jpg`).catch(() => {}));
    } catch { if (k === tok) onMessage("Image non chargée. Vérifiez la connexion, puis choisissez à nouveau la pièce."); }
  }

  // La maquette : un groupe par niveau, chargé à la demande.
  const groupes = [];
  function maquette(i) {
    if (groupes[i]) return groupes[i];
    const nom = niveaux[i]?.maquette;
    if (!nom) return Promise.resolve(null);
    return (groupes[i] = (async () => {
      const j = JSON.parse(await (await lire(`m/${nom}.json`, (n) => mode === "m" && onMessage(`Maquette, ${mo(n)}`))).text());
      const g = new THREE.Group();
      const D = (k, T) => new T(Uint8Array.from(atob(j[k]), (c) => c.charCodeAt(0)).buffer);
      // Positions sur 16 bits : x / e - o ; Nancy (2 000 et 10, une trentaine de mètres) par défaut, les grandes surfaces
      // du fabricant (scripts/visite-3d/fabriquer.py) donnent leur échelle.
      const e = j.e || 2000, o = j.o ?? 10;
      const pos = (k) => new THREE.BufferAttribute(Float32Array.from(D(k, Uint16Array), (x) => x / e - o), 3);
      const s1 = new THREE.BufferGeometry();
      s1.setAttribute("position", pos("p"));
      s1.setAttribute("uv", new THREE.BufferAttribute(D("u", Uint16Array), 2, true));
      const s2 = new THREE.BufferGeometry();
      s2.setAttribute("position", pos("q"));
      s2.setIndex(new THREE.BufferAttribute(D("i", Uint32Array), 1));
      s2.setAttribute("color", new THREE.BufferAttribute(D("c", Uint8Array), 3, true));
      const t = await texture(`m/${nom}.jpg`);
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true;
      g.add(new THREE.Mesh(s1, new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })), new THREE.Mesh(s2, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
      sm.add(g);
      return g;
    })().catch((e) => { groupes[i] = null; throw e; }));
  }
  async function montrer(i) {
    lvl = i;
    const voulus = i === ensemble ? niveaux.map((_, k) => k) : [i];
    onMessage("Chargement de la maquette");
    try {
      const gs = await Promise.all(voulus.map(maquette));
      if (lvl !== i || mode !== "m") return;
      for (let k = 0; k < niveaux.length; k++) { const g = groupes[k] && (await groupes[k]); if (g) g.visible = voulus.includes(k); }
      gs.forEach((g, n) => { if (g) g.position.y = i === ensemble ? (M.decalages?.[voulus[n]] ?? 0) : 0; });
      const c = M.centres?.[i] || [0, 0, 0];
      orb.c = P(c[0], c[1], c[2]);
      orb.r = (M.rayons?.[i] ?? 25) * (cam.aspect < 1 ? 1.55 : 1);
      onMessage("");
    } catch { onMessage("Maquette non chargée. Réessayez."); }
    sale = true;
  }
  function choisirMode(m) { mode = m; if (m === "m") montrer(lvl); else onMessage(""); sale = true; }

  // Les gestes : glisser pour tourner, pincer ou molette pour zoomer, flèches du clavier.
  const points = new Map();
  let pince = 0, elan = 0;
  const zoom = (f) => { if (mode === "m") orb.r = Math.min(60, Math.max(5, orb.r * f)); else fov = Math.min(95, Math.max(35, fov * f)); sale = true; };
  const bas = (e) => { canvas.setPointerCapture(e.pointerId); points.set(e.pointerId, [e.clientX, e.clientY]); pince = 0; elan = 0; };
  const haut = (e) => { points.delete(e.pointerId); pince = 0; };
  const bouge = (e) => {
    const q = points.get(e.pointerId);
    if (!q) return;
    const dx = e.clientX - q[0], dy = e.clientY - q[1];
    points.set(e.pointerId, [e.clientX, e.clientY]);
    if (points.size === 2) { const [a, b] = [...points.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pince) zoom(pince / d); pince = d; return; }
    if (mode === "m") { orb.a += dx * 0.006; orb.b = Math.min(1.5, Math.max(0.12, orb.b + dy * 0.005)); }
    else { const s = (fov * RAD) / canvas.clientHeight; yaw -= dx * s; pit = Math.min(1.45, Math.max(-1.45, pit + dy * s)); elan = -dx * s; }
    sale = true;
  };
  const molette = (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); };
  const touche = (e) => {
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!k) return;
    e.preventDefault();
    if (mode === "m") { orb.a -= k[0] * 0.12; orb.b = Math.min(1.5, Math.max(0.12, orb.b + k[1] * 0.08)); }
    else { yaw += k[0] * 0.12; pit = Math.min(1.45, Math.max(-1.45, pit + k[1] * 0.08)); }
    sale = true;
  };
  canvas.addEventListener("pointerdown", bas);
  canvas.addEventListener("pointerup", haut);
  canvas.addEventListener("pointercancel", haut);
  canvas.addEventListener("pointermove", bouge);
  canvas.addEventListener("wheel", molette, { passive: false });
  canvas.addEventListener("keydown", touche);
  const taille = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; sale = true; };
  const ro = new ResizeObserver(taille);
  ro.observe(canvas);

  const q = new THREE.Vector3();
  function image() {
    if (fini) return;
    raf = requestAnimationFrame(image);
    if (Math.abs(elan) > 2e-4 && !points.size && mode === "v" && !calme) { yaw += elan; elan *= 0.93; sale = true; }
    if (tr) { tr.t = Math.min(1, tr.t + 0.035); sale = true; }
    if (!sale) return;
    sale = false;
    const v = pieces[cur];
    if (mode === "v") {
      cam.fov = cam.aspect < 1 ? Math.min(100, fov * 1.12) : fov;
      const s = tr ? tr.t * tr.t * (3 - 2 * tr.t) : 1;
      if (tr) {
        B.material.opacity = s; A.material.opacity = 1; A.position.set(0, 0, 0);
        if (tr.d) { A.position.copy(tr.d).multiplyScalar(-16 * s); B.position.copy(tr.d).multiplyScalar(12 * (1 - s)); } else B.position.set(0, 0, 0);
        if (tr.t >= 1) { [A, B] = [B, A]; B.material.opacity = 0; A.position.set(0, 0, 0); tr = null; }
      }
      cam.position.set(0, 0, 0);
      q.set(Math.cos(yaw) * Math.cos(pit), Math.sin(pit), Math.sin(yaw) * Math.cos(pit));
      cam.lookAt(q); cam.updateProjectionMatrix(); R.render(sc, cam);
      const c = cone();
      if (c) c.setAttribute("transform", `translate(${v.x} ${v.y}) rotate(${yaw / RAD})`);
    } else {
      cam.fov = 42;
      cam.position.set(orb.c.x + orb.r * Math.cos(orb.a) * Math.cos(orb.b), orb.c.y + orb.r * Math.sin(orb.b), orb.c.z - orb.r * Math.sin(orb.a) * Math.cos(orb.b));
      cam.lookAt(orb.c); cam.updateProjectionMatrix(); R.render(sm, cam);
    }
    // Les pastilles suivent la vue : posées en 3D, projetées à l'écran, cachées derrière soi ou pendant un fondu.
    cam.updateMatrixWorld();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const o of pastilles()) {
      if (!o.el) continue;
      const p = P(...o.p);
      if (mode === "v") p.sub(P(v.x, v.y, v.sol + (v.oeil ?? 1.5)));
      p.applyMatrix4(cam.matrixWorldInverse);
      const devant = p.z < -0.05 && !tr;
      p.applyMatrix4(cam.projectionMatrix);
      const X = ((p.x + 1) / 2) * w, Y = ((1 - p.y) / 2) * h;
      const vu = devant && Math.abs(p.x) < 1.05 && Y > 50 && Y < h - 50;
      o.el.style.visibility = vu ? "" : "hidden";
      if (vu) o.el.style.transform = `translate(${X}px,${Y}px) translate(-50%,-26px)`;
    }
  }
  taille();
  image();
  aller(pieces[V.depart] ? V.depart : V.pieces[0].id, true);

  return {
    aller: (id, direction) => aller(id, false, direction),
    choisirMode,
    montrer,
    redessiner: () => { sale = true; },
    detruire() {
      fini = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", bas);
      canvas.removeEventListener("pointerup", haut);
      canvas.removeEventListener("pointercancel", haut);
      canvas.removeEventListener("pointermove", bouge);
      canvas.removeEventListener("wheel", molette);
      canvas.removeEventListener("keydown", touche);
      for (const t of textures) t.dispose();
      sm.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      geo.dispose(); A.material.dispose(); B.material.dispose();
      R.dispose();
    },
  };
}
