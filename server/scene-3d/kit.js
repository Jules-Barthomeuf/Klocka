/* global window, document, requestAnimationFrame */
// Le kit des immeubles 3D de l'onglet Copropriété (29 déc. 2026, Jules : « je veux faire pareil que sur claude.ai, mais dans
// la plateforme »). Claude écrit librement la scène de CHAQUE immeuble d'après ses photos (une page index.html, voir
// docs/recette-copro-3d.md) ; ce kit donne ce qui doit être pareil partout : la lumière du jour et les ombres, le ciel, le
// sol, des matières réalistes, la caméra, les zones des résolutions et le dialogue avec la page du projet.
//
// La scène tourne dans un cadre isolé (sandbox allow-scripts) : elle ne voit ni la session ni la page autour. Elle
// reçoit { klocka: 'choisir', id } et envoie { klocka: 'pret', zones } puis { klocka: 'zone', id } au clic.
//
// Repères : mètres, y vers le haut, le sol en y = 0 ; la rue le long de x, la façade sur rue tournée vers +z.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Sky } from "three/addons/objects/Sky.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export { THREE };

// --- Des toiles dessinées en code : enduit, pierre, brique, ardoise, tuiles, zinc, pavés, bois --------------------------
const hasard = (graine = 7) => { let a = graine >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const gris = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
function toile(cote, dessin) {
  const c = document.createElement("canvas");
  c.width = c.height = cote;
  dessin(c.getContext("2d"), cote);
  return c;
}
function grain(x, l, r, n, ecart, taille = 2) {
  for (let i = 0; i < n; i++) { x.fillStyle = gris(128 + (r() - 0.5) * ecart * 2, 0.08 + r() * 0.1); x.fillRect(r() * l, r() * l, taille * (0.5 + r()), taille * (0.5 + r())); }
}
const DESSINS = {
  // Chaque toile couvre `metres` mètres de côté ; elle est claire, la couleur la teinte.
  enduit: { metres: 3, d: (x, l, r) => { x.fillStyle = gris(232); x.fillRect(0, 0, l, l); grain(x, l, r, 9000, 40, 3); for (let i = 0; i < 40; i++) { x.fillStyle = gris(200, 0.05 + r() * 0.06); x.beginPath(); x.arc(r() * l, r() * l, 20 + r() * 90, 0, 7); x.fill(); } } },
  pierre: { metres: 2.4, d: (x, l, r) => { x.fillStyle = gris(225); x.fillRect(0, 0, l, l); const h = l / 6; for (let j = 0; j < 6; j++) { let u = -r() * 120; while (u < l) { const w = 90 + r() * 110; x.fillStyle = gris(205 + r() * 40); x.fillRect(u + 2, j * h + 2, w - 4, h - 4); u += w; } } grain(x, l, r, 6000, 50, 2); } },
  brique: { metres: 1.2, d: (x, l, r) => { x.fillStyle = gris(185); x.fillRect(0, 0, l, l); const h = l / 16, w = l / 5.5; for (let j = 0; j < 16; j++) for (let i = -1; i < 7; i++) { x.fillStyle = gris(150 + r() * 70); x.fillRect(i * w + (j % 2 ? w / 2 : 0) + 3, j * h + 3, w - 6, h - 6); } grain(x, l, r, 3000, 40, 2); } },
  ardoise: { metres: 2, d: (x, l, r) => { x.fillStyle = gris(120); x.fillRect(0, 0, l, l); const h = l / 10, w = l / 8; for (let j = 0; j < 10; j++) for (let i = -1; i < 9; i++) { x.fillStyle = gris(185 + r() * 55); x.fillRect(i * w + (j % 2 ? w / 2 : 0) + 2, j * h, w - 3, h - 3); x.fillStyle = gris(90, 0.35); x.fillRect(i * w + (j % 2 ? w / 2 : 0), j * h + h - 4, w, 3); } } },
  tuiles: { metres: 2, d: (x, l, r) => { x.fillStyle = gris(150); x.fillRect(0, 0, l, l); const h = l / 9, w = l / 9; for (let j = 0; j < 9; j++) for (let i = 0; i < 10; i++) { const g = x.createLinearGradient(i * w, 0, i * w + w, 0); const v = 180 + r() * 60; g.addColorStop(0, gris(v - 50)); g.addColorStop(0.5, gris(v)); g.addColorStop(1, gris(v - 60)); x.fillStyle = g; x.fillRect(i * w + 1, j * h, w - 2, h - 2); } } },
  zinc: { metres: 2, d: (x, l, r) => { x.fillStyle = gris(215); x.fillRect(0, 0, l, l); for (let i = 0; i < 6; i++) { x.fillStyle = gris(150, 0.7); x.fillRect((i * l) / 6, 0, 3, l); } grain(x, l, r, 2000, 25, 4); } },
  paves: { metres: 3, d: (x, l, r) => { x.fillStyle = gris(110); x.fillRect(0, 0, l, l); const n = 20, c = l / n; for (let j = 0; j < n * 1.5; j++) for (let i = -1; i < n; i++) { x.fillStyle = gris(160 + r() * 70); x.fillRect(i * c + (j % 2 ? c / 2 : 0) + 2, (j * c) / 1.5 + 2, c - 4, c / 1.5 - 4); } } },
  trottoir: { metres: 2, d: (x, l, r) => { x.fillStyle = gris(215); x.fillRect(0, 0, l, l); grain(x, l, r, 5000, 30, 2); x.fillStyle = gris(160, 0.6); for (let i = 0; i < 4; i++) { x.fillRect((i * l) / 4, 0, 2, l); x.fillRect(0, (i * l) / 4, l, 2); } } },
  bois: { metres: 1, d: (x, l, r) => { x.fillStyle = gris(210); x.fillRect(0, 0, l, l); for (let i = 0; i < 160; i++) { x.fillStyle = gris(150 + r() * 60, 0.25); x.fillRect(0, r() * l, l, 1 + r() * 3); } } },
};
const toiles = {};
function toileDe(nom) {
  if (!toiles[nom]) { const r = hasard(nom.length * 97 + 13); toiles[nom] = toile(1024, (x, l) => DESSINS[nom].d(x, l, r)); }
  return toiles[nom];
}

// --- Le montage ------------------------------------------------------------------------------------------------------------
/**
 * monter({ vue, ombres }) : renderer, ciel, lumière, sol, caméra. `vue` { position: [x,y,z], cible: [x,y,z] } : la vue de départ.
 * `ombres` : la demi-largeur couverte par les ombres du soleil (25 m par défaut, à agrandir pour un grand immeuble).
 */
export function monter({ vue = { position: [-14, 9, 26], cible: [0, 6, 0] }, ombres = 25, soleil: dirSoleil = [-0.55, 0.75, 0.6] } = {}) {
  document.body.style.margin = "0";
  document.body.style.overflow = "hidden";
  const rendu = new THREE.WebGLRenderer({ antialias: true });
  rendu.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  rendu.setSize(window.innerWidth, window.innerHeight);
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = THREE.PCFShadowMap;
  rendu.toneMapping = THREE.ACESFilmicToneMapping;
  rendu.toneMappingExposure = 0.95;
  Object.assign(rendu.domElement.style, { display: "block", touchAction: "none" });
  document.body.appendChild(rendu.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(rendu);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const versSoleil = new THREE.Vector3(...dirSoleil).normalize();
  const ciel = new Sky();
  ciel.scale.setScalar(4000);
  Object.assign(ciel.material.uniforms.rayleigh, { value: 1.2 });
  ciel.material.uniforms.mieCoefficient.value = 0.004;
  ciel.material.uniforms.sunPosition.value.copy(versSoleil);
  if (ciel.material.uniforms.showSunDisc) ciel.material.uniforms.showSunDisc.value = false;
  ciel.userData.kit = true;
  scene.add(ciel);
  scene.fog = new THREE.Fog(0xdfe6ec, 90, 260);

  const soleil = new THREE.DirectionalLight(0xfff1dc, 2.8);
  soleil.position.copy(versSoleil).multiplyScalar(60);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(4096, 4096);
  Object.assign(soleil.shadow.camera, { left: -ombres, right: ombres, top: ombres, bottom: -ombres, near: 1, far: 160 });
  soleil.shadow.bias = -0.0004;
  soleil.shadow.normalBias = 0.03;
  soleil.shadow.radius = 3;
  scene.add(soleil, soleil.target, new THREE.HemisphereLight(0xdfe9f5, 0x8a8070, 0.55));

  // Le sol : de l'asphalte clair au loin, que la brume efface. La scène pose sa rue, ses trottoirs et ses pavés dessus.
  const sol = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshStandardMaterial({ color: 0x8d8b86, roughness: 1 }));
  sol.rotation.x = -Math.PI / 2;
  sol.position.y = -0.01;
  sol.receiveShadow = true;
  sol.userData.kit = true;
  scene.add(sol);

  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.1, 3000);
  // Les vues sont réglées pour un cadre de 16/10 (l'aperçu) ; plus étroit (la page du projet, un téléphone), la caméra
  // recule d'autant pour garder tout ce que la vue montrait.
  const REF = 1.58;
  const recul = (v) => {
    const k = Math.min(2.2, Math.max(1, REF / camera.aspect)), c = new THREE.Vector3(...v.cible);
    return new THREE.Vector3(...v.position).sub(c).multiplyScalar(k).add(c);
  };
  camera.position.copy(recul(vue));
  const ctl = new OrbitControls(camera, rendu.domElement);
  ctl.target.set(...vue.cible);
  Object.assign(ctl, { enableDamping: true, dampingFactor: 0.09, maxPolarAngle: 1.56, minDistance: 3, maxDistance: 160, enablePan: true, screenSpacePanning: true });
  let sale = true;
  ctl.addEventListener("change", () => { sale = true; });

  // --- Les matières ----------------------------------------------------------------------------------------------------
  const cacheMat = new Map();
  /**
   * matiere(nom, couleur, options) : 'enduit', 'pierre', 'brique', 'ardoise', 'tuiles', 'zinc', 'paves', 'trottoir', 'bois'
   * (texturés), 'verre' (vitre qui reflète le ciel), 'metal', 'peint' (uni satiné), 'uni' (mat). Les UV sont recalées en
   * mètres par `uvMetres(geometrie)` ; sans elles, une toile couvre toute la face.
   */
  function matiere(nom, couleur = 0xffffff, o = {}) {
    const k = `${nom}|${couleur}|${JSON.stringify(o)}`;
    if (cacheMat.has(k)) return cacheMat.get(k);
    let m;
    if (nom === "verre") m = new THREE.MeshPhysicalMaterial({ color: couleur === 0xffffff ? 0x22303a : couleur, roughness: 0.04, metalness: 0.0, reflectivity: 0.9, clearcoat: 1, envMapIntensity: 1.6, ...o });
    else if (nom === "metal") m = new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.35, metalness: 0.8, ...o });
    else if (nom === "peint") m = new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.45, ...o });
    else if (nom === "uni" || !DESSINS[nom]) m = new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.9, ...o });
    else {
      const t = new THREE.CanvasTexture(toileDe(nom));
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = rendu.capabilities.getMaxAnisotropy();
      t.repeat.setScalar(1 / DESSINS[nom].metres);
      const b = new THREE.CanvasTexture(toileDe(nom));
      b.wrapS = b.wrapT = THREE.RepeatWrapping;
      b.repeat.copy(t.repeat);
      m = new THREE.MeshStandardMaterial({ color: couleur, map: t, bumpMap: b, bumpScale: nom === "enduit" ? 0.6 : 1.4, roughness: nom === "zinc" ? 0.5 : 0.92, metalness: nom === "zinc" ? 0.45 : 0, ...o });
    }
    cacheMat.set(k, m);
    return m;
  }
  /** Des UV en mètres sur chaque face d'une géométrie (boîtes, extrusions) : les toiles gardent leur échelle. */
  function uvMetres(g) {
    const g2 = g.index ? g.toNonIndexed() : g;
    const p = g2.attributes.position, n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      for (let j = 0; j < 3; j++) {
        const v = [a, b, c][j];
        const [u, w] = ax >= ay && ax >= az ? [v.z, v.y] : ay >= az ? [v.x, v.z] : [v.x, v.y];
        uv[(i + j) * 2] = u; uv[(i + j) * 2 + 1] = w;
      }
    }
    g2.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return g2;
  }
  /** Une photo du dossier de la scène (assets/…), en texture : façade redressée, enseigne, devanture. */
  const chargeur = new THREE.TextureLoader();
  const enAttente = [];
  function photo(url, { repete = false } = {}) {
    const t = chargeur.load(url, () => { sale = true; rendu.shadowMap.needsUpdate = true; });
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = rendu.capabilities.getMaxAnisotropy();
    if (repete) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    enAttente.push(new Promise((ok) => { const v = () => (t.image && t.image.complete !== false ? ok() : setTimeout(v, 60)); v(); }));
    return t;
  }
  /**
   * La vraie façade : une photo, même prise de biais, redressée sur un rectangle. `coins` : les 4 coins de la façade sur
   * l'image, en fractions de sa largeur et de sa hauteur (x vers la droite, y vers le bas), dans l'ordre haut gauche,
   * haut droit, bas droit, bas gauche. Renvoie un plan de `largeur` x `hauteur` mètres, face à +z, son bas en y = 0 et
   * centré en x = 0 : à placer (position, rotation). Il reçoit la lumière et les ombres comme un mur.
   */
  function facadePhoto({ url, coins, largeur, hauteur, rugosite = 0.85 }) {
    const t = photo(url);
    // L'homographie qui envoie le carré (u, v) du plan sur les coins de la photo (en UV de texture : y vers le haut).
    const dst = [coins[3], coins[2], coins[1], coins[0]].map(([x, y]) => [x, 1 - y]); // (0,0) (1,0) (1,1) (0,1)
    const src = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = src[i], [x, y] = dst[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
    }
    for (let c = 0; c < 8; c++) { // Gauss, pivot partiel
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    const h = b.map((x, i) => x / A[i][i]);
    const H = new THREE.Matrix3().set(h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1);
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: rugosite });
    m.onBeforeCompile = (s) => {
      s.uniforms.uH = { value: H };
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform mat3 uH;")
        .replace("#include <map_fragment>", "vec3 kq = uH * vec3(vMapUv, 1.0);\nvec4 sampledDiffuseColor = texture2D(map, kq.xy / kq.z);\ndiffuseColor *= sampledDiffuseColor;");
    };
    m.customProgramCacheKey = () => `facade-${h.map((x) => x.toFixed(5)).join(",")}`;
    const o = new THREE.Mesh(new THREE.PlaneGeometry(largeur, hauteur), m);
    o.geometry.translate(0, hauteur / 2, 0);
    o.receiveShadow = true;
    scene.add(o);
    return o;
  }
  /**
   * La maquette cuite par scripts/copro-3d/fabriquer.py (Blender, Cycles) : la lumière est déjà dans ses textures, la page
   * n'a rien à calculer. Renvoie { scene, batiment, sol }.
   */
  async function maquette(url) {
    const g = await new GLTFLoader().loadAsync(url);
    const r = { scene: g.scene, batiment: null, sol: null };
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (/^verre/.test(o.name)) {
        // Le verre n'est pas cuit : un vrai vitrage, qui reflète le ciel selon l'angle.
        // Un peu transparent : on voit la pièce ou le magasin derrière, cuits avec la maquette.
        o.material = new THREE.MeshPhysicalMaterial({ color: o.material?.color || 0x111518, roughness: 0.06, metalness: 0.1, clearcoat: 1, envMapIntensity: 1.3, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false });
        o.renderOrder = 2;
        return;
      }
      const map = o.material?.map || null;
      if (map) { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = rendu.capabilities.getMaxAnisotropy(); }
      // La texture porte déjà la courbe de tons de Blender : pas de seconde courbe ici.
      o.material = new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : o.material?.color, side: THREE.DoubleSide, toneMapped: false });
      if (/^sol/.test(o.name)) r.sol = o; else if (/^batiment/.test(o.name)) r.batiment = o;
    });
    scene.add(g.scene);
    // Ce que le kit dessine pour une scène écrite à la main s'efface : la maquette porte sa propre lumière et son sol.
    soleil.visible = false; soleil.castShadow = false;
    sol.material.color.set(0x8f8d88);
    sale = true;
    return r;
  }
  /** Une boîte de (x0,y0,z0) à (x1,y1,z1), UV en mètres, ombres portées et reçues. */
  function boite(x0, x1, y0, y1, z0, z1, m, parent = scene) {
    const o = new THREE.Mesh(uvMetres(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0)), m);
    o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  /** Ombres portées et reçues pour tout un groupe (le ciel et le sol du kit exceptés). */
  function ombrer(o) { o.traverse((x) => { if (x.isMesh && !x.userData.kit) { x.castShadow = !x.material?.transparent; x.receiveShadow = true; } }); return o; }

  // --- Les zones des résolutions -------------------------------------------------------------------------------------------
  const ZONE = 0xf2a03d;
  const zones = new Map();
  const matTeinte = new THREE.MeshBasicMaterial({ color: ZONE, transparent: true, opacity: 0.16, depthWrite: false, depthTest: false, toneMapped: false });
  const matTrait = new THREE.LineBasicMaterial({ color: ZONE, transparent: true, opacity: 1, depthTest: false, toneMapped: false });
  const etiquette = document.createElement("div");
  Object.assign(etiquette.style, { position: "fixed", left: "0", top: "0", padding: "7px 14px", borderRadius: "999px", background: "rgba(255,255,255,.94)", color: "#111", font: "500 14px/1.2 system-ui, -apple-system, sans-serif", boxShadow: "0 6px 20px rgba(0,0,0,.25)", pointerEvents: "none", visibility: "hidden", whiteSpace: "nowrap" });
  document.body.appendChild(etiquette);
  /**
   * zone({ id, nom, objets, boites, vue, cacher }) : une partie visée par une résolution.
   * `objets` : des maillages de la scène (contour et teinte suivent leur forme) ; `boites` : [[x0,x1,y0,y1,z0,z1]] si la partie
   * n'existe pas en objet (une colonne dans un mur, une cave) ; `vue` { position, cible } ; `cacher` : les objets à rendre
   * transparents quand on la regarde (les murs devant une cave, un hall, une colonne).
   */
  function zone({ id, nom, objets = [], boites = [], vue, cacher = [] }) {
    const g = new THREE.Group(), boiteZ = new THREE.Box3(), cibles = [];
    for (const o of objets) {
      o.updateWorldMatrix(true, true);
      o.traverse((x) => {
        if (!x.isMesh) return;
        const t = new THREE.Mesh(x.geometry, matTeinte), l = new THREE.LineSegments(new THREE.EdgesGeometry(x.geometry, 25), matTrait);
        for (const y of [t, l]) { y.matrixAutoUpdate = false; y.matrix.copy(x.matrixWorld); y.renderOrder = 10; g.add(y); }
        boiteZ.expandByObject(x);
        cibles.push(x);
      });
    }
    for (const [x0, x1, y0, y1, z0, z1] of boites) {
      const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      const t = new THREE.Mesh(geo, matTeinte), l = new THREE.LineSegments(new THREE.EdgesGeometry(geo), matTrait);
      for (const y of [t, l]) { y.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); y.renderOrder = 10; g.add(y); }
      boiteZ.expandByPoint(new THREE.Vector3(x0, y0, z0)).expandByPoint(new THREE.Vector3(x1, y1, z1));
      cibles.push(t);
    }
    g.visible = false;
    scene.add(g);
    const centre = boiteZ.getCenter(new THREE.Vector3());
    zones.set(id, { id, nom, groupe: g, boite: boiteZ, cibles, vue, cacher, ancre: new THREE.Vector3(centre.x, boiteZ.max.y, centre.z) });
  }

  // --- La caméra vole vers une zone ; les murs devant s'effacent ------------------------------------------------------------
  const depart = { position: [...vue.position], cible: [...vue.cible] };
  const calme = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let vol = null, choisie = null, effaces = [];
  const voler = (v) => { vol = { t: calme ? 1 : 0, p0: camera.position.clone(), c0: ctl.target.clone(), p1: recul(v), c1: new THREE.Vector3(...v.cible) }; sale = true; };
  function effacer(objets) {
    for (const e of effaces) { e.m.transparent = e.t; e.m.opacity = e.o; e.m.depthWrite = e.d; e.m.needsUpdate = true; }
    effaces = [];
    const vus = new Set();
    for (const o of objets) o.traverse((x) => {
      if (!x.isMesh) return;
      for (const m of [].concat(x.material)) {
        if (vus.has(m)) continue;
        vus.add(m);
        effaces.push({ m, t: m.transparent, o: m.opacity, d: m.depthWrite });
        Object.assign(m, { transparent: true, opacity: 0.12, depthWrite: false });
        m.needsUpdate = true;
      }
    });
  }
  function choisir(id) {
    if (choisie) choisie.groupe.visible = false;
    choisie = zones.get(id) || null;
    if (choisie) choisie.groupe.visible = true;
    effacer(choisie?.cacher || []);
    voler(choisie?.vue || depart);
  }

  // Un clic sans glisser : la plus petite zone sous le doigt.
  const rayon = new THREE.Raycaster(), souris = new THREE.Vector2(), taille = new THREE.Vector3();
  let appui = null, touche = false;
  rendu.domElement.addEventListener("pointerdown", (e) => { appui = [e.clientX, e.clientY]; vol = null; touche = true; });
  rendu.domElement.addEventListener("pointerup", (e) => {
    if (!appui || Math.hypot(e.clientX - appui[0], e.clientY - appui[1]) > 5) return;
    souris.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    rayon.setFromCamera(souris, camera);
    const touchees = [...zones.values()].filter((z) => rayon.intersectObjects(z.cibles, false).length || (z.cibles.length === 0 && rayon.ray.intersectsBox(z.boite)))
      .map((z) => ({ id: z.id, v: z.boite.getSize(taille).x * taille.y * taille.z })).sort((a, b) => a.v - b.v);
    if (touchees.length) window.parent.postMessage({ klocka: "zone", id: touchees[0].id }, "*");
  });
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || e.data?.klocka !== "choisir") return;
    choisir(e.data.id || null);
  });
  window.addEventListener("resize", () => {
    rendu.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    if (!touche) { camera.position.copy(recul(choisie?.vue || depart)); ctl.target.set(...(choisie?.vue || depart).cible); }
    camera.updateProjectionMatrix();
    sale = true;
  });

  const q = new THREE.Vector3();
  function placerEtiquette() {
    if (!choisie) { etiquette.style.visibility = "hidden"; return; }
    etiquette.textContent = choisie.nom;
    q.copy(choisie.ancre).project(camera);
    const w = window.innerWidth, h = window.innerHeight, m = etiquette.offsetWidth / 2 + 10;
    const x = Math.min(w - m, Math.max(m, ((q.x + 1) / 2) * w)), y = Math.min(h - 30, Math.max(30, ((1 - q.y) / 2) * h - 22));
    etiquette.style.visibility = q.z < 1 ? "visible" : "hidden";
    etiquette.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
  }
  const animations = [];
  function image() {
    requestAnimationFrame(image);
    if (vol) {
      vol.t = Math.min(1, vol.t + 0.02);
      const s = vol.t * vol.t * (3 - 2 * vol.t);
      camera.position.lerpVectors(vol.p0, vol.p1, s);
      ctl.target.lerpVectors(vol.c0, vol.c1, s);
      if (vol.t >= 1) vol = null;
      sale = true;
    }
    for (const f of animations) if (f() !== false) sale = true;
    ctl.update();
    if (!sale) return;
    sale = false;
    rendu.render(scene, camera);
    placerEtiquette();
  }

  /** La scène est construite : on rend, puis on prévient la page du projet (après les photos chargées). */
  async function pret() {
    rendu.shadowMap.needsUpdate = true;
    await Promise.race([Promise.all(enAttente), new Promise((ok) => setTimeout(ok, 8000))]);
    image();
    window.parent.postMessage({ klocka: "pret", zones: [...zones.values()].map((z) => ({ id: z.id, nom: z.nom })) }, "*");
  }

  return {
    THREE, scene, camera, rendu, controles: ctl, soleil,
    matiere, uvMetres, photo, facadePhoto, maquette, boite, ombrer, zone, pret,
    /** Une fonction appelée à chaque image (renvoyer false quand rien ne bouge). */
    animer: (f) => animations.push(f),
    rafraichir: () => { sale = true; },
  };
}
