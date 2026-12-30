// L'immeuble de l'onglet Copropriété d'un projet (29 déc. 2026, Jules : « on a le bâtiment à gauche en 3D et à droite les
// AG avec leurs résolutions »). La façade est dessinée en code d'après une description (Project.copro_3d.immeuble, docs/recette-copro-3d.md) ;
// derrière la vitrine et les fenêtres, ce sont les maquettes de la visite virtuelle (visite-3d-moteur.js), le vrai local.
// Chaque résolution montre sa zone : un volume teinté, son nom, la caméra qui s'y tourne ; pour une zone intérieure
// (cave, colonne d'eau, hall), les murs s'effacent. On ne redessine que si quelque chose bouge.
//
// Axes de la description, ceux de la visite : x vers le fond (la rue est en x négatif), y le long de la rue, z la hauteur.
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { boutique, couverture, gardeCorps, persiennes, vitre } from "./immeuble-3d-matieres";

const PIERRE = 0xd9caa4, FER = 0x24272c, BOIS_BLANC = 0xe9e7e0, ZONE = 0xe8664f, ZINC = 0x8b939a, TUYAU = 0x3f8fd0;
const P = (x, y, z) => new T.Vector3(x, z, y);

/** Les pavés de la rue, effacés vers le bord : pas d'horizon dur. */
function paves(cote, rayon) {
  const c = document.createElement("canvas");
  c.width = c.height = cote;
  const g = c.getContext("2d");
  const n = 92, l = cote / n;
  for (let j = 0; j < n * 1.6; j++) for (let i = -1; i < n; i++) {
    const v = 92 + ((i * 73 + j * 151) % 47);
    g.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
    g.fillRect(i * l + (j % 2 ? l / 2 : 0) + 1, (j * l) / 1.6 + 1, l - 2, l / 1.6 - 2);
  }
  g.globalCompositeOperation = "destination-in";
  const d = g.createRadialGradient(cote / 2, cote / 2, cote * 0.2, cote / 2, cote / 2, cote / 2);
  d.addColorStop(0, "rgba(0,0,0,1)");
  d.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = d;
  g.fillRect(0, 0, cote, cote);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData = { rayon };
  return t;
}

export function monterCopro(el, { immeuble: I, etiquette = null, onZone = () => {}, onPret = () => {} }) {
  const rendu = new T.WebGLRenderer({ antialias: true, alpha: true });
  rendu.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = T.PCFShadowMap;
  rendu.shadowMap.autoUpdate = false;
  rendu.toneMapping = T.ACESFilmicToneMapping;
  rendu.toneMappingExposure = 1.0;
  Object.assign(rendu.domElement.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  el.prepend(rendu.domElement);

  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(rendu);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const PORTEE = Math.max(20, (I.y1 - I.y0) * 0.75 + 10), MILIEU = (I.y0 + I.y1) / 2;
  const soleil = new T.DirectionalLight(0xfff1dc, 2.6);
  soleil.position.set(-22 * (PORTEE / 20), 26 * (PORTEE / 20), MILIEU - 15 * (PORTEE / 20));
  soleil.target.position.set(6, 3, MILIEU);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  Object.assign(soleil.shadow.camera, { left: -PORTEE, right: PORTEE, top: PORTEE, bottom: -PORTEE, near: 1, far: 60 + PORTEE * 2 });
  soleil.shadow.bias = -0.0005;
  soleil.shadow.normalBias = 0.03;
  scene.add(soleil, soleil.target, new T.HemisphereLight(0xe6edf5, 0x7c7468, 0.5));

  const jetables = [env];
  const texture = (t) => { jetables.push(t); return t; };
  // Trois familles de matières s'effacent ensemble : l'enveloppe (murs, toit), les voisins, le sol.
  const familles = { enveloppe: [], voisins: [], sol: [], fixe: [] };
  const mat = (famille, couleur, o = {}) => {
    const m = new T.MeshStandardMaterial({ color: couleur, roughness: 0.9, ...o });
    m.userData.plein = o.opacity ?? 1;
    familles[famille].push(m);
    jetables.push(m);
    return m;
  };
  const tuile = texture(couverture(I.toit?.type || "ardoise"));
  tuile.wrapS = tuile.wrapT = T.RepeatWrapping;
  tuile.repeat.set(0.45, 0.45);
  const lames = texture(persiennes());
  const M = {
    facade: mat("enveloppe", I.facade), pierre: mat("enveloppe", PIERRE), toit: mat("enveloppe", I.toit?.couleur ?? 0x59616b, { map: tuile, side: T.DoubleSide }),
    zinc: mat("enveloppe", ZINC, { roughness: 0.45, metalness: 0.5 }), blanc: mat("enveloppe", BOIS_BLANC, { roughness: 0.6 }),
    fer: mat("enveloppe", FER, { roughness: 0.5, metalness: 0.3 }), volet: mat("enveloppe", I.volets ?? 0xa79f86, { map: lames }), grille: mat("enveloppe", FER, { alphaMap: texture(gardeCorps()), alphaTest: 0.45, side: T.DoubleSide, metalness: 0.4 }),
    porte: mat("enveloppe", I.porte?.couleur ?? 0x8f2230, { roughness: 0.5 }), brique: mat("enveloppe", 0x9a6a55),
    vitreNoire: mat("enveloppe", 0xffffff, { map: texture(vitre(false)), roughness: 0.1, metalness: 0.4 }),
    verre: mat("enveloppe", 0xcfe0ea, { transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.1, depthWrite: false }),
    voisin: mat("voisins", 0xb3aa9c), voisinToit: mat("voisins", 0x6b6c70), tuyau: mat("fixe", TUYAU, { roughness: 0.4 }),
    table: mat("fixe", 0x2a3046, { roughness: 0.5 }), chaise: mat("fixe", 0xb5642e, { roughness: 0.6 }),
  };
  const immeuble = new T.Group();
  scene.add(immeuble);
  const poser = (geo, m, ombre = true) => {
    const o = new T.Mesh(geo, m);
    jetables.push(geo);
    o.castShadow = ombre && !m.transparent;
    o.receiveShadow = true;
    immeuble.add(o);
    return o;
  };
  /** Un pavé de (x0,y0,z0) à (x1,y1,z1), dans les axes de la description. */
  const pave = (x0, x1, y0, y1, z0, z1, m, ombre = true) => {
    const o = poser(new T.BoxGeometry(x1 - x0, z1 - z0, y1 - y0), m, ombre);
    o.position.set((x0 + x1) / 2, (z0 + z1) / 2, (y0 + y1) / 2);
    return o;
  };
  /** Une forme dessinée dans le plan de la façade (y, z), épaisse vers la rue depuis x. */
  const plaque = (forme, x, ep, m) => {
    const g = new T.ExtrudeGeometry(forme, { depth: ep, bevelEnabled: false, curveSegments: 20 });
    // Le dessin est en (y, z) ; l'épaisseur va vers la rue (x négatif).
    g.applyMatrix4(new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(0, 1, 0), new T.Vector3(-1, 0, 0)));
    g.translate(x, 0, 0);
    return poser(g, m);
  };
  const rect = (y0, y1, z0, z1) => { const s = new T.Path(); s.moveTo(y0, z0); s.lineTo(y1, z0); s.lineTo(y1, z1); s.lineTo(y0, z1); s.closePath(); return s; };
  const arche = (Forme, y0, y1, z0, zh) => { const r = (y1 - y0) / 2, s = new Forme(); s.moveTo(y0, z0); s.lineTo(y1, z0); s.lineTo(y1, zh - r); s.absarc((y0 + y1) / 2, zh - r, r, 0, Math.PI, false); s.lineTo(y0, z0); return s; };

  // --- La façade sur rue ------------------------------------------------------------------------------------------
  const { y0: Y0, y1: Y1, profondeur: D, egout: H, faitage: HF } = I;
  const XR = -0.3, E = 0.32, XF = XR - E; // le nu intérieur de la façade, son épaisseur, son nu extérieur
  const mur = new T.Shape([new T.Vector2(Y0, 0), new T.Vector2(Y1, 0), new T.Vector2(Y1, H), new T.Vector2(Y0, H)]);
  // La vitrine et la porte sont facultatives ; `vitrines` quand il y en a plusieurs.
  const vitrines = I.vitrines || (I.vitrine ? [I.vitrine] : []), Po = I.porte || null;
  for (const V of vitrines) mur.holes.push(rect(V.y0, V.y1, 0.02, V.z1));
  if (Po) mur.holes.push(Po.arc === false ? rect(Po.y0, Po.y1, 0.02, Po.z1) : arche(T.Path, Po.y0, Po.y1, 0.02, Po.z1));
  for (const f of I.fenetres) mur.holes.push(rect(f.y0, f.y1, f.z0, f.z1));
  plaque(mur, XR, E, M.facade);

  const barres = (y0, y1, z0, z1, x, m, { vantaux = 2, traverses = 3, e = 0.05 } = {}) => {
    pave(x - 0.05, x, y0, y0 + e, z0, z1, m); pave(x - 0.05, x, y1 - e, y1, z0, z1, m);
    pave(x - 0.05, x, y0, y1, z0, z0 + e, m); pave(x - 0.05, x, y0, y1, z1 - e, z1, m);
    for (let i = 1; i < vantaux; i++) { const y = y0 + ((y1 - y0) * i) / vantaux; pave(x - 0.05, x, y - 0.035, y + 0.035, z0, z1, m); }
    for (let i = 1; i < traverses; i++) { const z = z0 + ((z1 - z0) * i) / traverses; pave(x - 0.04, x, y0, y1, z - 0.015, z + 0.015, m, false); }
  };
  for (const f of I.fenetres) {
    pave(XF + 0.15, XF + 0.16, f.y0, f.y1, f.z0, f.z1, f.etage === 1 && I.maquettes ? M.verre : M.vitreNoire, false);
    barres(f.y0, f.y1, f.z0, f.z1, XF + 0.15, M.blanc, { traverses: f.etage === 1 ? 3 : 2 });
    pave(XF - 0.12, XF + 0.12, f.y0 - 0.16, f.y1 + 0.16, f.z0 - 0.13, f.z0, M.pierre);
    pave(XF - 0.04, XF + 0.02, f.y0 - 0.12, f.y1 + 0.12, f.z1, f.z1 + 0.14, M.pierre);
    for (const y of [f.y0 - 0.12, f.y1]) pave(XF - 0.03, XF + 0.02, y, y + 0.12, f.z0, f.z1, M.pierre);
    // Les volets ouverts, un peu décollés du mur.
    const lv = Math.min(0.42, (f.y1 - f.y0) / 2);
    if (f.balcon) {
      pave(XF - f.balcon, XF, f.y0 - 0.3, f.y1 + 0.3, f.z0 - 0.16, f.z0 - 0.02, M.pierre);
      for (const [x0, x1, y0, y1] of [[XF - f.balcon, XF - f.balcon + 0.02, f.y0 - 0.3, f.y1 + 0.3], [XF - f.balcon, XF, f.y0 - 0.3, f.y0 - 0.28], [XF - f.balcon, XF, f.y1 + 0.28, f.y1 + 0.3]]) pave(x0, x1, y0, y1, f.z0 - 0.02, f.z0 + 0.95, M.grille);
    }
    if (I.volets != null) for (const s of [-1, 1]) {
      const v = pave(-0.02, 0.02, -lv / 2, lv / 2, f.z0 + 0.02, f.z1 - 0.02, M.volet);
      v.position.x = XF - 0.09; v.position.z = s < 0 ? f.y0 - 0.14 - lv / 2 : f.y1 + 0.14 + lv / 2;
      v.rotation.y = s * 0.16;
    }
  }

  // --- La devanture : un cadre noir, un bandeau, la grande vitre et la porte du restaurant --------------------------
  // Sans maquette de la visite derrière, la vitre montre une boutique dessinée au lieu du vide.
  const VITRE = I.maquettes ? M.verre : mat("enveloppe", 0xffffff, { map: texture(boutique()), roughness: 0.1, metalness: 0.3 });
  for (const V of vitrines) {
    const porte = V.porte ?? V.y1 - Math.min(1.1, (V.y1 - V.y0) * 0.35);
    pave(XF - 0.1, XR, V.y0 - 0.2, V.y1 + 0.12, V.z1, V.z1 + 0.42, M.fer);
    pave(XF - 0.24, XR, V.y0 - 0.26, V.y1 + 0.2, V.z1 + 0.42, V.z1 + 0.52, M.blanc);
    pave(XF - 0.06, XR, V.y0 - 0.16, V.y0, 0, V.z1, M.fer);
    pave(XF - 0.06, XR, V.y1, V.y1 + 0.1, 0, V.z1, M.fer);
    pave(XF - 0.02, XR, V.y0, porte, 0, 0.28, M.pierre);
    pave(XF + 0.1, XF + 0.11, V.y0, porte - 0.14, 0.28, V.z1, VITRE, false);
    barres(V.y0, porte - 0.14, 0.28, V.z1, XF + 0.1, M.fer, { vantaux: 3, traverses: 1 });
    pave(XF - 0.02, XF + 0.1, V.y0, V.y1, V.z1 - 0.62, V.z1 - 0.57, M.fer);
    pave(XF - 0.06, XR, porte - 0.14, porte + 0.06, 0, V.z1, M.fer);
    pave(XF + 0.1, XF + 0.11, porte + 0.06, V.y1, 0.05, V.z1, VITRE, false);
    barres(porte + 0.06, V.y1, 0.02, V.z1, XF + 0.1, M.fer, { vantaux: 1, traverses: 1 });
    // L'enseigne en drapeau.
    if (V.enseigne === false) continue;
    pave(XF - 0.85, XF - 0.15, V.y0 - 0.34, V.y0 - 0.28, V.z1 - 0.1, V.z1 + 0.75, M.porte);
    pave(XF - 0.8, XF - 0.2, V.y0 - 0.35, V.y0 - 0.27, V.z1 - 0.05, V.z1 + 0.7, M.blanc);
  }

  // --- La porte sur rue de l'immeuble : pierre harpée, arc, vantaux ----------------------------------------------------
  if (Po) {
    const droite = Po.arc === false;
    const forme = (F, ...m) => (droite ? (() => { const [y0, y1, z0, z1] = m, q = new F(); q.moveTo(y0, z0); q.lineTo(y1, z0); q.lineTo(y1, z1); q.lineTo(y0, z1); q.closePath(); return q; })() : arche(F, ...m));
    const cadre = forme(T.Shape, Po.y0 - 0.24, Po.y1 + 0.24, 0, Po.z1 + 0.24);
    cadre.holes.push(forme(T.Path, Po.y0, Po.y1, 0.01, Po.z1));
    plaque(cadre, XF, 0.09, M.pierre);
    for (let i = 0; i < 5; i += 2) for (const [a, b] of [[Po.y0 - 0.3, Po.y0 - 0.02], [Po.y1 + 0.02, Po.y1 + 0.3]]) pave(XF - 0.13, XF, a, b, 0.05 + i * 0.36, 0.38 + i * 0.36, M.pierre);
    pave(XF - 0.2, XF, (Po.y0 + Po.y1) / 2 - 0.12, (Po.y0 + Po.y1) / 2 + 0.12, Po.z1 - 0.02, Po.z1 + 0.32, M.pierre);
    const zi = Po.z1 - (droite ? 0.45 : (Po.y1 - Po.y0) / 2); // la naissance de l'arc
    pave(XF + 0.14, XF + 0.2, Po.y0, Po.y1, 0.02, zi, M.porte);
    plaque(forme(T.Shape, Po.y0, Po.y1, zi, Po.z1), XF + 0.2, 0.02, M.vitreNoire);
    pave(XF + 0.1, XF + 0.2, Po.y0, Po.y1, zi - 0.05, zi + 0.05, M.pierre);
    const my = (Po.y0 + Po.y1) / 2;
    for (const [a, b] of [[Po.y0 + 0.07, my - 0.05], [my + 0.05, Po.y1 - 0.07]]) for (const [c, d] of [[0.16, 0.75], [0.87, zi - 0.16]]) pave(XF + 0.11, XF + 0.14, a, b, c, d, M.porte);
  }

  // --- Les autres murs, les planchers, le toit, l'annexe ----------------------------------------------------------------
  const terrasse = I.toit?.type === "terrasse";
  const pignon = (y, ep) => {
    const s = new T.Shape([new T.Vector2(XR, 0), new T.Vector2(D, 0), new T.Vector2(D, H), ...(terrasse ? [] : [new T.Vector2((D + XF) / 2, HF - 0.12)]), new T.Vector2(XR, H)]);
    const g = new T.ExtrudeGeometry(s, { depth: ep, bevelEnabled: false });
    g.translate(0, 0, y);
    poser(g, M.facade);
  };
  pignon(Y0, 0.24); pignon(Y1 - 0.24, 0.24);
  pave(D - 0.25, D, Y0, Y1, I.annexe ? I.annexe.h : 0, H, M.facade);
  for (const z of I.planchers || []) pave(XR, D - 0.25, Y0 + 0.24, Y1 - 0.24, z, z + 0.12, M.blanc);
  for (const [y0, y1, z0, z1] of I.fenetres_cour || []) {
    pave(D, D + 0.02, y0, y1, z0, z1, M.vitreNoire, false);
    barres(y0, y1, z0, z1, D + 0.07, M.blanc, { traverses: 2 });
    pave(D, D + 0.12, y0 - 0.1, y1 + 0.1, z0 - 0.1, z0, M.pierre);
  }
  pave(XF - 0.12, XF, Y0, Y1, H - 0.32, H - 0.1, M.pierre);
  const pan = (xb, zb, xh, zh) => {
    const dx = xh - xb, dz = zh - zb, long = Math.hypot(dx, dz), g = new T.BoxGeometry(long, 0.12, Y1 - Y0 + 0.3), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * (Y1 - Y0), uv.getX(i) * long);
    const o = poser(g, M.toit);
    o.position.set((xb + xh) / 2, (zb + zh) / 2 + 0.06, (Y0 + Y1) / 2);
    o.rotation.z = Math.atan2(dz, dx);
  };
  const xf = (D + XF) / 2, pente = (HF - H) / (xf - XF);
  if (terrasse) {
    pave(XF + 0.02, D - 0.02, Y0 + 0.02, Y1 - 0.02, H + 0.01, H + 0.1, M.toit);
    for (const [x0, x1, y0, y1] of [[XF, XF + 0.25, Y0, Y1], [D - 0.25, D, Y0, Y1], [XF, D, Y0, Y0 + 0.25], [XF, D, Y1 - 0.25, Y1]]) { pave(x0, x1, y0, y1, H, H + 0.6, M.facade); pave(x0 - 0.04, x1 + 0.04, y0 - 0.04, y1 + 0.04, H + 0.6, H + 0.66, M.zinc); }
  } else {
    pan(XF - 0.45, H - 0.45 * pente, xf, HF); pan(D + 0.35, H - 0.35 * pente, xf, HF);
    pave(xf - 0.12, xf + 0.12, Y0 - 0.15, Y1 + 0.15, HF + 0.04, HF + 0.18, M.zinc);
  }
  const gouttiere = (x, z) => { const o = poser(new T.CylinderGeometry(0.09, 0.09, Y1 - Y0 + 0.3, 12), M.zinc); o.rotation.x = Math.PI / 2; o.position.set(x, z, (Y0 + Y1) / 2); };
  if (!terrasse) gouttiere(XF - 0.5, H - 0.5 * pente + 0.02); if (!terrasse) gouttiere(D + 0.4, H - 0.4 * pente + 0.02);
  const descente = (x, y, z0, z1, r, m) => { const o = poser(new T.CylinderGeometry(r, r, z1 - z0, 14), m); o.position.set(x, (z0 + z1) / 2, y); return o; };
  descente(XF - 0.08, Y0 + 0.1, 0, H - 0.2, 0.05, M.zinc);
  for (const [x, y] of I.cheminees || []) { pave(x - 0.35, x + 0.35, y - 0.5, y + 0.5, H, HF + 0.75, M.brique); pave(x - 0.42, x + 0.42, y - 0.57, y + 0.57, HF + 0.75, HF + 0.85, M.pierre); for (const d of [-0.25, 0.25]) descente(x, y + d, HF + 0.85, HF + 1.15, 0.1, M.brique); }
  if (I.annexe) {
    const { x1, h } = I.annexe;
    for (const [a, b] of [[Y0, Y0 + 0.24], [Y1 - 0.24, Y1]]) pave(D, x1, a, b, 0, h, M.facade);
    pave(x1 - 0.24, x1, Y0, Y1, 0, h, M.facade);
    pave(D - 0.05, x1 + 0.15, Y0 - 0.05, Y1 + 0.05, h, h + 0.16, M.zinc);
  }
  if (I.conduit) { descente(I.conduit.x, I.conduit.y, I.conduit.z0, I.conduit.z1, 0.17, M.zinc); descente(I.conduit.x, I.conduit.y, I.conduit.z1, I.conduit.z1 + 0.12, 0.25, M.zinc); }
  const tuyaux = (I.colonnes || []).map((c) => descente(c.x, c.y, c.z0, c.z1, 0.1, M.tuyau));
  tuyaux.forEach((t) => { t.visible = false; t.castShadow = false; });

  // --- Les voisins, en volumes simples, et la rue --------------------------------------------------------------------------
  for (const v of I.voisins || []) {
    pave(XF, v.x1, v.y0, v.y1, 0, v.h, M.voisin);
    const s = new T.Shape([new T.Vector2(XF - 0.3, v.h), new T.Vector2(v.x1 + 0.3, v.h), new T.Vector2((XF + v.x1) / 2, v.h + 2.4)]);
    const g = new T.ExtrudeGeometry(s, { depth: v.y1 - v.y0, bevelEnabled: false });
    g.translate(0, 0, v.y0);
    poser(g, M.voisinToit);
  }
  const RAYON = Math.max(30, (Y1 - Y0) * 1.3 + 16);
  const pavage = texture(paves(2048, RAYON));
  const rue = new T.Mesh(new T.PlaneGeometry(RAYON * 2, RAYON * 2), mat("sol", 0xffffff, { map: pavage, transparent: true, depthWrite: false }));
  rue.rotation.x = -Math.PI / 2;
  rue.position.set(4, -0.02, (Y0 + Y1) / 2);
  rue.receiveShadow = true;
  rue.renderOrder = -1;
  scene.add(rue);
  for (const [x, y] of I.terrasse || []) {
    pave(x - 0.35, x + 0.35, y - 0.35, y + 0.35, 0.71, 0.75, M.table); descente(x, y, 0, 0.71, 0.03, M.table);
    for (const s of [-1, 1]) { pave(x - 0.2, x + 0.2, y + s * 0.65 - 0.2, y + s * 0.65 + 0.2, 0.42, 0.46, M.chaise); pave(x - 0.2, x + 0.2, y + s * 0.85 - 0.02, y + s * 0.85 + 0.02, 0.46, 0.88, M.chaise); for (const a of [-0.17, 0.17]) for (const b of [-0.17, 0.17]) descente(x + a, y + s * 0.65 + b, 0, 0.42, 0.015, M.table); }
  }

  // --- Le local, derrière les vitres : les maquettes de la visite, sur leurs propres couleurs --------------------------------
  let fini = false, sale = true;
  const maquettes = {};
  function maquette(n) {
    if (maquettes[n]) return maquettes[n];
    return (maquettes[n] = (async () => {
      const lire = (u) => fetch(`${I.maquettes.dossier}${u}`, { credentials: "same-origin" }).then((r) => { if (!r.ok) throw new Error(u); return r; });
      const [j, img] = await Promise.all([lire(`m/${n}.json`).then((r) => r.json()), lire(`m/${n}.jpg`).then((r) => r.blob()).then((b) => createImageBitmap(b, { imageOrientation: "flipY" }))]);
      if (fini) return null;
      const D8 = (k, F) => new F(Uint8Array.from(atob(j[k]), (c) => c.charCodeAt(0)).buffer);
      const e = j.e || 2000, o = j.o ?? 10;
      const pos = (k) => new T.BufferAttribute(Float32Array.from(D8(k, Uint16Array), (x) => x / e - o), 3);
      const a = new T.BufferGeometry(), b = new T.BufferGeometry();
      a.setAttribute("position", pos("p")); a.setAttribute("uv", new T.BufferAttribute(D8("u", Uint16Array), 2, true));
      b.setAttribute("position", pos("q")); b.setIndex(new T.BufferAttribute(D8("i", Uint32Array), 1));
      b.setAttribute("color", new T.BufferAttribute(Float32Array.from(D8("c", Uint8Array), (x) => (x / 255) ** 2.2), 3));
      const t = texture(new T.Texture(img));
      t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
      const m1 = new T.MeshBasicMaterial({ map: t, side: T.DoubleSide, toneMapped: false }), m2 = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false });
      jetables.push(a, b, m1, m2);
      const g = new T.Group();
      g.add(new T.Mesh(a, m1), new T.Mesh(b, m2));
      scene.add(g);
      sale = true;
      return g;
    })().catch(() => { maquettes[n] = null; return null; }));
  }
  if (I.maquettes) Promise.all((I.maquettes.visibles || []).map(maquette)).then(() => !fini && onPret());
  else onPret();

  // --- Les zones ------------------------------------------------------------------------------------------------------------
  const zones = {};
  const matZone = new T.MeshBasicMaterial({ color: ZONE, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
  const matVue = new T.MeshBasicMaterial({ color: ZONE, transparent: true, opacity: 0.12, depthWrite: false, depthTest: false, toneMapped: false });
  const matTrait = new T.LineBasicMaterial({ color: ZONE, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false });
  jetables.push(matZone, matVue, matTrait);
  for (const z of I.zones || []) {
    const g = new T.Group(), boite = new T.Box3();
    for (const [x0, x1, y0, y1, z0, z1] of z.boites) {
      const geo = new T.BoxGeometry(x1 - x0, z1 - z0, y1 - y0);
      // Un toit à deux pans : le haut du pavé se resserre sur le faîtage.
      if (z.pans) { const s = geo.attributes.position; for (let i = 0; i < s.count; i++) if (s.getY(i) > 0) s.setX(i, 0); }
      const traits = new T.EdgesGeometry(geo);
      jetables.push(geo, traits);
      const trio = [new T.Mesh(geo, matZone), new T.Mesh(geo, matVue), new T.LineSegments(traits, matTrait)];
      trio.forEach((o, i) => { o.position.set((x0 + x1) / 2, (z0 + z1) / 2, (y0 + y1) / 2); o.renderOrder = 5 + i; g.add(o); });
      boite.expandByPoint(P(x0, y0, z0)); boite.expandByPoint(P(x1, y1, z1));
    }
    g.visible = false;
    scene.add(g);
    zones[z.id] = { ...z, groupe: g, boite, ancre: z.ancre ? P(...z.ancre) : boite.getCenter(new T.Vector3()) };
  }

  // --- La caméra : on tourne à la main, elle vole vers une zone -----------------------------------------------------------------
  const camera = new T.PerspectiveCamera(34, 1, 0.1, 300);
  const ctl = new OrbitControls(camera, rendu.domElement);
  ctl.enableDamping = true; ctl.dampingFactor = 0.09; ctl.maxPolarAngle = 1.62; ctl.minDistance = 5; ctl.maxDistance = Math.max(60, PORTEE * 3.5); ctl.enablePan = false;
  ctl.addEventListener("change", () => { sale = true; });
  const calme = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // Une vue : a, l'angle autour de l'immeuble (0 : en face, depuis la rue ; positif : vers la porte), b la hauteur, r le recul, c le centre.
  const position = ({ a, b, r, c }) => { const k = camera.aspect < 1.1 ? Math.min(1.7, 1.1 / camera.aspect) : 1; return P(c[0] - r * k * Math.cos(a) * Math.cos(b), c[1] + r * k * Math.sin(a) * Math.cos(b), c[2] + r * k * Math.sin(b)); };
  let vol = null, choisie = null, fondu = { enveloppe: 1, voisins: 1, sol: 1 }, but = { ...fondu };
  const voler = (vue) => {
    vol = { t: calme ? 1 : 0, p0: camera.position.clone(), c0: ctl.target.clone(), p1: position(vue), c1: P(...vue.c) };
  };
  const appliquerFondu = () => {
    for (const f of Object.keys(fondu)) for (const m of familles[f]) {
      const o = m.userData.plein * fondu[f], t = f === "sol" || o < 0.999;
      if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
      m.opacity = o;
      m.depthWrite = f !== "sol" && o > 0.6;
    }
  };
  function choisir(id) {
    const z = id ? zones[id] : null;
    if (choisie) choisie.groupe.visible = false;
    choisie = z;
    if (z) z.groupe.visible = true;
    but = { enveloppe: z?.dedans ? 0.16 : 1, voisins: z ? 0.14 : 1, sol: z?.sous_sol ? 0.25 : 1 };
    tuyaux.forEach((t) => { t.visible = !!z?.dedans; });
    if (z?.maquette) maquette(z.maquette);
    for (const [n, p] of Object.entries(maquettes)) if (!(I.maquettes.visibles || []).includes(n)) p?.then((g) => { if (g) g.visible = choisie?.maquette === n; sale = true; });
    voler(z?.vue || I.vue);
    sale = true;
  }

  // Un clic sans glisser : la plus petite zone sous le doigt.
  const rayon = new T.Raycaster(), souris = new T.Vector2(), touche = new T.Vector3(), taille3 = new T.Vector3();
  let depart = null;
  const bas = (e) => { depart = [e.clientX, e.clientY]; vol = null; };
  const haut = (e) => {
    if (!depart || Math.hypot(e.clientX - depart[0], e.clientY - depart[1]) > 5) return;
    const c = rendu.domElement.getBoundingClientRect();
    souris.set(((e.clientX - c.left) / c.width) * 2 - 1, 1 - ((e.clientY - c.top) / c.height) * 2);
    rayon.setFromCamera(souris, camera);
    const vues = Object.values(zones).filter((z) => !z.dedans && z.id !== "immeuble" && rayon.ray.intersectBox(z.boite, touche))
      .map((z) => { z.boite.getSize(taille3); return { id: z.id, v: taille3.x * taille3.y * taille3.z }; }).sort((x, y) => x.v - y.v);
    if (vues.length) onZone(vues.map((z) => z.id));
  };
  rendu.domElement.addEventListener("pointerdown", bas);
  rendu.domElement.addEventListener("pointerup", haut);

  const q = new T.Vector3();
  const placerEtiquette = () => {
    if (!etiquette) return;
    if (!choisie) { etiquette.style.visibility = "hidden"; return; }
    q.copy(choisie.ancre).project(camera);
    const w = el.clientWidth, h = el.clientHeight, m = etiquette.offsetWidth / 2 + 10;
    const x = Math.min(w - m, Math.max(m, ((q.x + 1) / 2) * w)), y = Math.min(h - 30, Math.max(30, ((1 - q.y) / 2) * h));
    etiquette.style.visibility = q.z < 1 ? "" : "hidden";
    etiquette.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
  };
  let premiere = true, raf = 0;
  const mesurer = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    rendu.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (premiere) { premiere = false; camera.position.copy(position(I.vue)); ctl.target.copy(P(...I.vue.c)); }
    sale = true;
  };
  const ro = new ResizeObserver(mesurer);
  ro.observe(el);
  mesurer();
  rendu.shadowMap.needsUpdate = true;
  function image() {
    if (fini) return;
    raf = requestAnimationFrame(image);
    if (vol) {
      vol.t = Math.min(1, vol.t + 0.022);
      const s = vol.t * vol.t * (3 - 2 * vol.t);
      camera.position.lerpVectors(vol.p0, vol.p1, s);
      ctl.target.lerpVectors(vol.c0, vol.c1, s);
      if (vol.t >= 1) vol = null;
      sale = true;
    }
    for (const f of Object.keys(fondu)) if (Math.abs(fondu[f] - but[f]) > 0.004) { fondu[f] = calme ? but[f] : fondu[f] + (but[f] - fondu[f]) * 0.12; sale = true; } else fondu[f] = but[f];
    ctl.update();
    if (!sale) return;
    sale = false;
    appliquerFondu();
    rendu.render(scene, camera);
    placerEtiquette();
  }
  image();

  return {
    choisir,
    detruire() {
      fini = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      rendu.domElement.removeEventListener("pointerdown", bas);
      rendu.domElement.removeEventListener("pointerup", haut);
      ctl.dispose();
      jetables.forEach((x) => x.dispose());
      pmrem.dispose();
      soleil.dispose();
      rendu.dispose();
      rendu.domElement.remove();
    },
  };
}
