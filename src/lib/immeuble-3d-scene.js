// Le moteur de l'immeuble en 3D (22 déc. 2026, Jules, d'après son prototype « Analyse experte du dossier »).
//
// Un immeuble dessiné en code, sans fichier de modèle : la fiche de quelques Ko (étages, travées, couleurs, toit,
// vitrine, voisins) suffit, écrite par Claude Code d'après les captures Google Earth, sinon l'immeuble type. Jules : « pas
// un truc aussi bien, plus léger » que le modèle de 30 Mo de la Place Nationale.
// 23 déc. : « l'immeuble est pas réaliste ». Les matières sont dessinées (immeuble-3d-matieres.js) : pierre de taille,
// refends, ardoise, vitres qui reflètent, fenêtres à croisillons, garde-corps en fer, corniche moulurée, cheminées,
// trottoir et chaussée, arbres, lumière d'une pièce (RoomEnvironment). Les morceaux d'une même matière sont fondus en
// un seul maillage par étage et par partie : la scène reste légère.
// Chaque morceau porte sa partie (facade, toit, cave, cana, asc, parties_communes, lot) : un clic la renvoie, la partie
// choisie s'éclaire. « Ouvrir » écarte les étages ; les colonnes d'eau, l'ascenseur et l'escalier se voient entre eux.
// Chargé à la demande par l'onglet Copropriété (import dynamique) : three ne pèse sur aucune autre page.
// Unités : mètres. La façade sur rue est en z = 0, l'immeuble s'étend vers z négatif.

import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { JL } from "@/design/jetons";
import { meublerLocal } from "./immeuble-3d-local";
import { boutique, couverture, gardeCorps, hasard, persiennes, pierre, refends, sol as dessinSol, vitre } from "./immeuble-3d-matieres";

// Les couleurs de l'immeuble type sont des matériaux, pas des couleurs d'interface : des nombres, comme three les lit.
const TYPE = {
  etages: 6, travees: 4, largeur_m: 12, profondeur_m: 11, facade: 0xe6dcc6, volets: null, parement: "pierre", garde_corps: true,
  toit: { type: "ardoise", couleur: 0x5b6470, mansarde: true }, vitrine: { couleur: 0x23352d, store: null },
  corniche: true, balcons: [], balcons_filants: [2, 5],
  voisins: [{ cote: "gauche", etages: 5, couleur: 0xd9ccb2, toit: "ardoise" }, { cote: "droite", etages: 6, couleur: 0xe8e0cf, toit: "zinc" }],
};
const VERRE_SOIR = 0xffc27a, BETON = 0x8a8680, METAL = 0x9aa1a8, CAVE = 0x6f6a62, MENUISERIE = 0xefebe3, FER = 0x1d2023;
const BRIQUE = 0xa8644a, POT = 0xb86a45, TRONC = 0x5d5044, FEUILLES = 0x60794a;
const H_RDC = 4.2, H_ETAGE = 3.05, H_CAVE = 2.6, MUR = 0.4;

const teinte = (v, defaut) => (typeof v === "number" ? v : typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : defaut);

/** La fiche lue, complétée par l'immeuble type pour ce qui manque. */
export function ficheComplete(f) {
  const s = f || {};
  return {
    etages: s.etages || TYPE.etages, travees: s.travees || TYPE.travees,
    largeur: s.largeur_m || TYPE.largeur_m, profondeur: s.profondeur_m || TYPE.profondeur_m,
    facade: teinte(s.facade, TYPE.facade), volets: s.volets ? teinte(s.volets, null) : f ? null : TYPE.volets,
    parement: s.parement || (f ? "enduit" : TYPE.parement),
    rdc: s.rdc || "vitrine",
    garde_corps: f ? !!s.garde_corps : TYPE.garde_corps,
    toit: { type: s.toit?.type || TYPE.toit.type, couleur: teinte(s.toit?.couleur, TYPE.toit.couleur), mansarde: f ? !!s.toit?.mansarde : TYPE.toit.mansarde },
    vitrine: { couleur: teinte(s.vitrine?.couleur, TYPE.vitrine.couleur), store: s.vitrine?.store ? teinte(s.vitrine.store, null) : null },
    corniche: f ? !!s.corniche : TYPE.corniche,
    balcons: f ? s.balcons || [] : TYPE.balcons,
    balcons_filants: f ? s.balcons_filants || [] : TYPE.balcons_filants,
    voisins: (f ? s.voisins || [] : TYPE.voisins).map((v) => ({ ...v, couleur: teinte(v.couleur, TYPE.facade) })),
  };
}

/**
 * Monter la scène dans `el`. `calque` : un élément posé sur la scène, dont les enfants `[data-partie]` sont des
 * étiquettes que le moteur place sur leur partie après chaque image. `onPick(partie)` au clic d'un morceau.
 */
export function monterImmeuble(el, { fiche = null, local = {}, calque = null, onPick = () => {} } = {}) {
  const F = ficheComplete(fiche);
  const W = F.largeur, D = F.profondeur, N = F.etages;
  const hauteurEtage = (i) => (i === 0 ? H_RDC : H_ETAGE);
  const baseEtage = (i) => (i === 0 ? 0 : H_RDC + (i - 1) * H_ETAGE);
  const hautMurs = baseEtage(N);
  const r = hasard(F.travees * 31 + N);

  const rendu = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  rendu.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = T.PCFSoftShadowMap;
  rendu.toneMapping = T.ACESFilmicToneMapping;
  rendu.toneMappingExposure = 0.92;
  rendu.outputColorSpace = T.SRGBColorSpace;
  // Dans le local, les murs de l'immeuble sont coupés à hauteur d'appui, comme une maquette en coupe.
  rendu.localClippingEnabled = true;
  const coupe = new T.Plane(new T.Vector3(0, -1, 0), 1.35);
  el.prepend(rendu.domElement);
  rendu.domElement.style.display = "block";
  rendu.domElement.style.touchAction = "none";

  const scene = new T.Scene();
  // La lumière d'une pièce claire, pour les reflets des vitres et du zinc : calculée une fois, rien à charger.
  const pmrem = new T.PMREMGenerator(rendu);
  const piece = new RoomEnvironment();
  const env = pmrem.fromScene(piece, 0.04).texture;
  scene.environment = env;
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 500);
  const ctl = new OrbitControls(camera, rendu.domElement);
  ctl.enableDamping = true;
  ctl.dampingFactor = 0.09;
  ctl.maxPolarAngle = 1.52;
  ctl.minDistance = 8;
  ctl.maxDistance = 90;
  ctl.target.set(0, hautMurs * 0.45, -D / 2);
  // Tout l'immeuble dans le cadre, toit et cave compris, vu de trois quarts depuis la rue.
  const recul = Math.max((hautMurs + 6) / 2 / Math.tan((36 / 2) * Math.PI / 180), W * 1.6) * 1.45;
  camera.position.set(recul * 0.55, hautMurs * 0.45 + recul * 0.32, -D / 2 + recul * 0.78);

  const ciel = new T.HemisphereLight(0xdfe8f2, 0x8a7d68, 0.45);
  const soleil = new T.DirectionalLight(0xfff0d8, 2.9);
  soleil.position.set(16, 30, 20);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  const portee = Math.max(28, W / 2 + 20);
  Object.assign(soleil.shadow.camera, { left: -portee, right: portee, top: portee + 2, bottom: -portee, near: 1, far: 140 });
  soleil.shadow.bias = -0.0004;
  soleil.shadow.normalBias = 0.02;
  soleil.target.position.set(0, 0, -D / 2);
  scene.add(ciel, soleil, soleil.target);

  // --- Les matériaux, partagés ---------------------------------------------------------------------------------
  const materiaux = [];
  const textures = [];
  const tex = (t, tuile) => { if (tuile) t.repeat.set(1 / tuile, 1 / tuile); textures.push(t); return t; };
  // `tuile` : la matière se pose en mètres sur le monde (les joints se suivent d'un morceau à l'autre).
  const mat = (couleur, o = {}, tuile = null) => {
    const m = new T.MeshStandardMaterial({ color: couleur, roughness: 0.85, metalness: 0, ...o });
    m.userData.tuile = tuile;
    materiaux.push(m);
    return m;
  };
  const texPierre = F.parement === "enduit" ? null : tex(pierre(), 3);
  const texRefends = tex(refends(), 3);
  const texToit = tex(couverture(F.toit.type), 2);
  const texFer = tex(gardeCorps());
  texFer.repeat.set(1, 1);
  const verres = [tex(vitre(false)), tex(vitre(true))];
  const M = {
    facade: mat(F.parement === "brique" ? BRIQUE : F.facade, { map: texPierre }, 3),
    refends: mat(F.facade, { map: texRefends }, 3),
    corniche: mat(F.facade, { map: texPierre, roughness: 0.8 }, 3),
    verres: verres.map((t) => mat(0xffffff, { map: t, emissiveMap: t, roughness: 0.08, metalness: 0.55 })),
    menuiserie: mat(MENUISERIE, { roughness: 0.55 }),
    fer: mat(FER, { alphaMap: texFer, alphaTest: 0.45, side: T.DoubleSide, roughness: 0.45, metalness: 0.6 }),
    volets: F.volets != null ? mat(F.volets, { map: tex(persiennes()), roughness: 0.7 }) : null,
    toit: mat(F.toit.couleur, { map: texToit, roughness: F.toit.type === "zinc" ? 0.4 : 0.78, metalness: F.toit.type === "zinc" ? 0.45 : 0.05 }, 2),
    zinc: mat(0x9aa3aa, { roughness: 0.38, metalness: 0.55 }),
    peinture: mat(F.vitrine.couleur, { roughness: 0.45 }),
    boutique: mat(0xffffff, { map: tex(boutique()), emissiveMap: textures[textures.length - 1], roughness: 0.06, metalness: 0.4 }),
    store: F.vitrine.store != null ? mat(F.vitrine.store, { side: T.DoubleSide, roughness: 0.9 }) : null,
    beton: mat(BETON), cave: mat(CAVE), metal: mat(METAL, { roughness: 0.4, metalness: 0.6 }), cana: mat(0x4f7da6, { roughness: 0.45, metalness: 0.3 }),
    brique: mat(BRIQUE, { map: texPierre || tex(pierre(), 3) }, 3), pot: mat(POT, { roughness: 0.8 }),
  };
  M.boutique.emissiveMap = M.boutique.map;

  // --- Les morceaux : des pavés, fondus en un maillage par groupe, partie et matière --------------------------------
  const tas = new Map();
  const uvMonde = (geo, cx, cy, cz) => {
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k) + cx, y = pos.getY(k) + cy, z = pos.getZ(k) + cz;
      const nx = nor.getX(k), ny = nor.getY(k);
      if (Math.abs(nx) > 0.5) uv.setXY(k, nx > 0 ? -z : z, y);
      else if (Math.abs(ny) > 0.5) uv.setXY(k, x, z);
      else uv.setXY(k, nor.getZ(k) > 0 ? x : -x, y);
    }
  };
  // Chaque pavé : position du milieu en x et z, du bas en y. `long` : la toile se répète tous les `long` mètres en largeur.
  const pave = (groupe, partie, m, x, y, z, l, h, p, { ombre = true, long = null } = {}) => {
    const geo = new T.BoxGeometry(l, h, p);
    if (m.userData.tuile) uvMonde(geo, x, y + h / 2, z);
    else if (long) {
      // La toile se répète tous les `long` mètres sur la longueur de la face : la largeur, ou la profondeur sur les côtés.
      const uv = geo.attributes.uv, nor = geo.attributes.normal;
      for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * (Math.abs(nor.getX(k)) > 0.5 ? p : l) / long);
    }
    geo.translate(x, y + h / 2, z);
    const cle = `${groupe.uuid}|${partie}|${m.uuid}|${ombre}`;
    if (!tas.has(cle)) tas.set(cle, { groupe, partie, m, ombre, geos: [] });
    tas.get(cle).geos.push(geo);
  };
  const poser = (groupe, partie, mesh, ombre = true) => {
    mesh.castShadow = ombre;
    mesh.receiveShadow = true;
    mesh.userData.partie = partie;
    groupe.add(mesh);
    return mesh;
  };
  const fondre = () => {
    for (const { groupe, partie, m, ombre, geos } of tas.values()) {
      const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos);
      if (geos.length > 1) geos.forEach((g) => g.dispose());
      poser(groupe, partie, new T.Mesh(geo, m), ombre);
    }
    tas.clear();
  };

  const racine = new T.Group();
  scene.add(racine);

  // --- Le sol : trottoir, bordure, chaussée, fondu sur les bords ; l'emprise reste ouverte sur la cave ------------------
  const COTE = 96, CENTRE_Z = -6;
  const texSol = tex(dessinSol({ cote: COTE, centreZ: CENTRE_Z, emprise: { x0: -W / 2, x1: W / 2, z0: -D, z1: 0 }, rue: { z0: 3.4, z1: 15.4, passage: -W / 2 - 9 } }));
  const matSol = mat(0xc9c6c0, { map: texSol, transparent: true, roughness: 0.95 });
  const sol = new T.Mesh(new T.PlaneGeometry(COTE, COTE), matSol);
  sol.rotation.x = -Math.PI / 2;
  sol.position.set(0, 0, CENTRE_Z);
  sol.receiveShadow = true;
  racine.add(sol);

  // --- La cave -----------------------------------------------------------------------------------------------------
  const cave = new T.Group();
  racine.add(cave);
  pave(cave, "cave", M.cave, 0, -H_CAVE, -D / 2, W, H_CAVE - 0.05, D);
  pave(cave, "cave", M.beton, 0, -0.05, -D / 2, W, 0.05, D);
  pave(cave, "cana", M.cana, W / 2 - 1.1, -H_CAVE, -D + 1.1, 0.32, H_CAVE, 0.32);
  pave(cave, "asc", M.metal, -W / 2 + 1.6, -H_CAVE, -D + 1.6, 1.7, H_CAVE, 1.7);

  // --- Une fenêtre : tableau, vitre, châssis à croisillons, chambranle, appui, garde-corps ou allège ----------------
  const pas = W / F.travees;
  const xTravee = (j) => -W / 2 + pas * (j + 0.5);
  const lf = Math.min(1.3, pas * 0.46);
  const fenetre = (g, partie, x, y, h, { haute, garde, i, j, hfRdc = null }) => {
    const allege = haute ? 0.12 : 0.95, hf = hfRdc || (haute ? Math.min(2.45, h - 0.6) : Math.min(1.75, h - 1.3)), zv = -0.3;
    // La vitre, en retrait de 30 cm, et ses tableaux.
    pave(g, partie, M.verres[(i * 7 + j * 3) % 5 === 0 ? 1 : 0], x, y + allege, zv, lf, hf, 0.04, { ombre: false });
    // Le châssis : cadre, montant du milieu, deux petits bois par vantail.
    const e = 0.065;
    for (const [cx, cy, l, hh] of [[x, y + allege, lf, e], [x, y + allege + hf - e, lf, e], [x - lf / 2 + e / 2, y + allege, e, hf], [x + lf / 2 - e / 2, y + allege, e, hf], [x, y + allege, e * 0.8, hf]]) {
      pave(g, partie, M.menuiserie, cx, cy, zv + 0.04, l, hh, 0.07, { ombre: false });
    }
    for (const k of [1, 2]) pave(g, partie, M.menuiserie, x, y + allege + (hf * k) / 3, zv + 0.04, lf - e, 0.035, 0.04, { ombre: false });
    // Le chambranle mouluré et l'appui.
    const c = 0.13;
    pave(g, partie, M.corniche, x - lf / 2 - c / 2, y + allege, 0.03, c, hf + 0.02, 0.07);
    pave(g, partie, M.corniche, x + lf / 2 + c / 2, y + allege, 0.03, c, hf + 0.02, 0.07);
    pave(g, partie, M.corniche, x, y + allege + hf, 0.04, lf + 2 * c + 0.1, 0.16, 0.1);
    pave(g, partie, M.corniche, x, y + allege + hf + 0.16, 0.08, lf + 2 * c + 0.24, 0.07, 0.18);
    pave(g, partie, M.corniche, x, y + allege - 0.09, 0.06, lf + 0.34, 0.09, 0.2);
    if (haute && garde) pave(g, partie, M.fer, x, y + allege, 0.05, lf + 0.06, 1.0, 0.02, { ombre: false, long: 0.9 });
    if (M.volets) {
      const lv = Math.min(lf / 2, (pas - lf) / 2 - c - 0.04);
      if (lv > 0.25) for (const s of [-1, 1]) pave(g, partie, M.volets, x + s * (lf / 2 + c + lv / 2 + 0.02), y + allege, 0.07, lv, hf, 0.04);
    }
  };

  // --- Les étages : chacun son groupe, pour les écarter ------------------------------------------------------------
  const etages = [];
  for (let i = 0; i < N; i++) {
    const g = new T.Group();
    racine.add(g);
    etages.push(g);
    const y = baseEtage(i), h = hauteurEtage(i);
    const partie = i === 0 ? "lot" : "facade";
    // Le plancher, à l'intérieur des murs ; les murs de côté et du fond.
    pave(g, partie, M.beton, 0, y, -D / 2, W - 2 * MUR, 0.22, D - 2 * MUR);
    pave(g, partie, i === 0 ? M.refends : M.facade, -W / 2 + MUR / 2, y, -D / 2 - MUR / 2, MUR, h, D - MUR);
    pave(g, partie, i === 0 ? M.refends : M.facade, W / 2 - MUR / 2, y, -D / 2 - MUR / 2, MUR, h, D - MUR);
    pave(g, partie, M.facade, 0, y, -D + MUR / 2, W - 2 * MUR, h, MUR);
    if (i === 0 && F.rdc === "fenetres") {
      // Le rez-de-chaussée à fenêtres, comme aux étages, et une porte au milieu.
      const porte = Math.floor(F.travees / 2);
      for (let j = 0; j <= F.travees; j++) {
        const x0 = j === 0 ? -W / 2 : xTravee(j - 1) + lf / 2;
        const x1 = j === F.travees ? W / 2 : xTravee(j) - lf / 2;
        if (x1 - x0 > 0.01) pave(g, "lot", M.refends, (x0 + x1) / 2, y, -MUR / 2, x1 - x0, h, MUR);
      }
      for (let j = 0; j < F.travees; j++) {
        const x = xTravee(j);
        if (j === porte) {
          pave(g, "lot", M.peinture, x, y, -0.28, lf, 2.6, 0.08);
          pave(g, "lot", M.refends, x, y + 2.6, -MUR / 2, lf, h - 2.6, MUR);
          pave(g, "lot", M.corniche, x, y + 2.6, 0.04, lf + 0.4, 0.22, 0.12);
          continue;
        }
        pave(g, "lot", M.refends, x, y, -MUR / 2, lf, 0.95, MUR);
        pave(g, "lot", M.refends, x, y + 0.95 + Math.min(1.9, h - 1.6), -MUR / 2, lf, h - 0.95 - Math.min(1.9, h - 1.6), MUR);
        fenetre(g, "lot", x, y, h, { haute: false, garde: false, i, j, hfRdc: Math.min(1.9, h - 1.6) });
      }
    } else if (i === 0) {
      // Le rez-de-chaussée : notre local. Piliers à refends, soubassement, vitrine en trois baies et une porte,
      // bandeau d'enseigne peint, entablement.
      const pil = 0.75, yv = y + 0.4, hv = h - 1.35, lv = W - 2 * pil;
      pave(g, "lot", M.refends, -W / 2 + pil / 2, y, -MUR / 2, pil, h, MUR + 0.04);
      pave(g, "lot", M.refends, W / 2 - pil / 2, y, -MUR / 2, pil, h, MUR + 0.04);
      pave(g, "lot", M.refends, 0, y, -MUR / 2, lv, 0.4, MUR);
      pave(g, "lot", M.boutique, 0, yv, -0.25, lv, hv, 0.04, { ombre: false });
      const baies = Math.max(3, Math.round(lv / 2.6));
      for (let k = 0; k <= baies; k++) pave(g, "lot", M.peinture, -lv / 2 + (lv * k) / baies, yv, -0.2, 0.12, hv, 0.12, { ombre: false });
      pave(g, "lot", M.peinture, 0, yv + hv * 0.78, -0.2, lv, 0.07, 0.1, { ombre: false });
      // La porte, dans la dernière baie : un panneau plein en bas.
      pave(g, "lot", M.peinture, lv / 2 - lv / baies / 2, yv, -0.22, lv / baies - 0.12, 0.9, 0.06, { ombre: false });
      pave(g, "lot", M.peinture, 0, yv + hv, -0.05, lv, h - 0.4 - hv - 0.3, 0.14);
      pave(g, "lot", M.corniche, 0, y + h - 0.3, 0, W + 0.1, 0.3, 0.3);
      pave(g, "lot", M.corniche, 0, y + h - 0.12, 0.08, W + 0.2, 0.12, 0.42);
      if (M.store) {
        const store = new T.Mesh(new T.PlaneGeometry(lv - 0.2, 1.6), M.store);
        store.position.set(0, yv + hv - 0.55, 0.62);
        store.rotation.x = -1.0;
        poser(g, "lot", store);
        pave(g, "lot", M.store, 0, yv + hv - 1.2, 1.05, lv - 0.2, 0.22, 0.02);
      }
    } else {
      // Le mur sur rue en bandes : trumeaux entre les fenêtres, allège dessous, linteau dessus.
      const haute = F.garde_corps || F.balcons_filants.includes(i);
      const allege = haute ? 0.12 : 0.95, hf = haute ? Math.min(2.45, h - 0.6) : Math.min(1.75, h - 1.3);
      for (let j = 0; j <= F.travees; j++) {
        const x0 = j === 0 ? -W / 2 : xTravee(j - 1) + lf / 2;
        const x1 = j === F.travees ? W / 2 : xTravee(j) - lf / 2;
        if (x1 - x0 > 0.01) pave(g, "facade", M.facade, (x0 + x1) / 2, y, -MUR / 2, x1 - x0, h, MUR);
      }
      const filant = F.balcons_filants.includes(i);
      for (let j = 0; j < F.travees; j++) {
        const x = xTravee(j);
        pave(g, "facade", M.facade, x, y, -MUR / 2, lf, allege, MUR);
        pave(g, "facade", M.facade, x, y + allege + hf, -MUR / 2, lf, h - allege - hf, MUR);
        fenetre(g, "facade", x, y, h, { haute, garde: !filant && (F.garde_corps || haute), i, j });
        if (F.balcons.includes(i) && !filant) {
          const lb = Math.min(pas * 0.8, lf + 0.7);
          pave(g, "facade", M.corniche, x, y - 0.02, 0.36, lb, 0.16, 0.72);
          pave(g, "facade", M.fer, x, y + 0.14, 0.7, lb, 1.0, 0.02, { ombre: false, long: 0.9 });
        }
      }
      // Le bandeau entre deux étages, plus fort au-dessus du rez-de-chaussée.
      pave(g, "facade", M.corniche, 0, y, 0.04, W, i === 1 ? 0.34 : 0.16, i === 1 ? 0.2 : 0.1);
      if (filant) {
        // Le balcon filant : dalle moulurée sur consoles, garde-corps en fer sur toute la largeur.
        pave(g, "facade", M.corniche, 0, y + 0.06, 0.42, W - 0.1, 0.16, 0.84);
        pave(g, "facade", M.corniche, 0, y - 0.04, 0.4, W - 0.3, 0.1, 0.7);
        for (let j = 0; j <= F.travees; j++) pave(g, "facade", M.corniche, -W / 2 + pas * j + (j === 0 ? 0.3 : j === F.travees ? -0.3 : 0), y - 0.38, 0.3, 0.16, 0.36, 0.55);
        pave(g, "facade", M.fer, 0, y + 0.22, 0.82, W - 0.14, 1.0, 0.02, { ombre: false, long: 0.9 });
        for (const s of [-1, 1]) pave(g, "facade", M.fer, s * (W / 2 - 0.08), y + 0.22, 0.42, 0.02, 1.0, 0.8, { ombre: false, long: 0.9 });
      }
    }
    // Ce qui traverse l'immeuble, étage par étage : les colonnes d'eau, la gaine de l'ascenseur, l'escalier.
    pave(g, "cana", M.cana, W / 2 - 1.1, y, -D + 1.1, 0.32, h, 0.32);
    pave(g, "cana", M.cana, W / 2 - 1.6, y, -D + 1.1, 0.22, h, 0.22);
    pave(g, "asc", M.metal, -W / 2 + 1.6, y, -D + 1.6, 1.7, h, 1.7);
    pave(g, "parties_communes", M.beton, -W / 2 + 3.6, y + 0.22, -D + 1.9, 2.2, Math.min(1.2, h - 0.22), 2.6);
  }

  // --- Le toit : corniche moulurée, pans, lucarnes à fronton, cheminées sur les murs mitoyens ---------------------
  const toit = new T.Group();
  racine.add(toit);
  if (F.corniche) {
    pave(toit, "toit", M.corniche, 0, hautMurs - 0.05, 0.06, W, 0.2, 0.12);
    pave(toit, "toit", M.corniche, 0, hautMurs + 0.15, -D / 2 + 0.16, W + 0.32, 0.18, D + 0.32);
    pave(toit, "toit", M.corniche, 0, hautMurs + 0.33, -D / 2 + 0.25, W + 0.5, 0.14, D + 0.5);
    for (let k = 0; k < Math.round(W / 0.6); k++) pave(toit, "toit", M.corniche, -W / 2 + 0.3 + k * 0.6, hautMurs + 0.05, 0.16, 0.14, 0.12, 0.2);
  } else {
    pave(toit, "toit", M.facade, 0, hautMurs, -D / 2, W, 0.35, D);
  }
  const hautToit = hautMurs + 0.47;
  if (F.toit.type === "terrasse") {
    pave(toit, "toit", M.toit, 0, hautToit - 0.12, -D / 2, W - 0.2, 0.2, D - 0.2);
    for (const [x, z, l, p] of [[0, 0, W, 0.3], [0, -D, W, 0.3], [-W / 2, -D / 2, 0.3, D], [W / 2, -D / 2, 0.3, D]]) pave(toit, "toit", M.corniche, x, hautToit, z, l, 0.9, p);
    pave(toit, "toit", M.zinc, 0, hautToit + 0.9, 0, W + 0.04, 0.05, 0.36);
    pave(toit, "toit", M.metal, -W / 4, hautToit, -D * 0.6, 2.2, 1.6, 1.6);
  } else {
    const profil = new T.Shape();
    const hT = F.toit.mansarde ? 4.1 : Math.min(4.2, D * 0.38);
    const pts = F.toit.mansarde ? [[0.1, 0], [-0.85, 2.9], [-D / 2, hT], [-D + 0.85, 2.9], [-D - 0.1, 0]] : [[0.45, -0.12], [-D / 2, hT], [-D - 0.45, -0.12]];
    profil.moveTo(pts[0][0], pts[0][1]);
    for (const [a, b] of pts.slice(1)) profil.lineTo(a, b);
    profil.closePath();
    const geo = new T.ExtrudeGeometry(profil, { depth: W, bevelEnabled: false });
    // Deux pans : les bouts sont des pignons, en mur ; une mansarde garde ses bouts couverts.
    const m = new T.Mesh(geo, F.toit.mansarde ? M.toit : [M.facade, M.toit]);
    m.rotation.y = -Math.PI / 2;
    m.position.set(W / 2, hautToit, 0);
    poser(toit, "toit", m);
    if (F.toit.mansarde) {
      // Le brisis rencontre le terrasson sur un ourlet de zinc ; la gouttière court au pied.
      pave(toit, "toit", M.zinc, 0, hautToit + 2.86, -0.85, W + 0.02, 0.08, 0.14);
      pave(toit, "toit", M.zinc, 0, hautToit + 2.86, -D + 0.85, W + 0.02, 0.08, 0.14);
      for (let j = 0; j < F.travees; j++) {
        // La lucarne : jouées de pierre, fenêtre, fronton cintré en zinc.
        const x = xTravee(j), yl = hautToit + 0.25, lfl = Math.min(lf * 0.85, 1.05), hl = 1.75;
        pave(toit, "toit", M.corniche, x, yl, -0.62, lfl + 0.36, hl, 0.9);
        pave(toit, "toit", M.verres[j % 2], x, yl + 0.2, -0.14, lfl, hl - 0.45, 0.04, { ombre: false });
        for (const s of [-1, 1]) pave(toit, "toit", M.menuiserie, x + s * (lfl / 2 - 0.03), yl + 0.2, -0.1, 0.06, hl - 0.45, 0.06, { ombre: false });
        pave(toit, "toit", M.menuiserie, x, yl + 0.2, -0.1, 0.05, hl - 0.45, 0.05, { ombre: false });
        if (F.garde_corps) pave(toit, "toit", M.fer, x, yl + 0.2, -0.06, lfl, 0.55, 0.02, { ombre: false, long: 0.9 });
        const fr = new T.Shape();
        fr.moveTo(-(lfl + 0.5) / 2, 0);
        fr.lineTo((lfl + 0.5) / 2, 0);
        fr.lineTo(0, 0.55);
        fr.closePath();
        const geoF = new T.ExtrudeGeometry(fr, { depth: 1.0, bevelEnabled: false });
        const f = new T.Mesh(geoF, M.zinc);
        f.position.set(x, yl + hl, -1.05);
        poser(toit, "toit", f);
      }
    }
    // Les souches de cheminée, sur les murs mitoyens, avec leurs pots.
    for (const s of [-1, 1]) {
      const xc = s * (W / 2 - 0.45), zc = -D / 2 + (s > 0 ? 0.8 : -0.6);
      pave(toit, "toit", M.brique, xc, hautToit + hT - 1.2, zc, 0.8, 2.2, 2.3);
      pave(toit, "toit", M.corniche, xc, hautToit + hT + 1.0, zc, 0.92, 0.12, 2.42);
      for (let k = 0; k < 4; k++) {
        const pot = new T.Mesh(new T.CylinderGeometry(0.11, 0.14, 0.5, 10), M.pot);
        pot.position.set(xc, hautToit + hT + 1.37, zc - 0.82 + k * 0.55);
        poser(toit, "toit", pot);
      }
    }
  }

  // --- Les voisins : même facture, plus simples ; ils situent l'immeuble --------------------------------------------
  const voisins = new T.Group();
  racine.add(voisins);
  const tresVoisins = [0x2c3a52, 0x5a2a2a, 0x2f3b30];
  F.voisins.forEach((v, n) => {
    const lv = 10, s = v.cote === "gauche" ? -1 : 1, xv = s * (W / 2 + lv / 2 + 0.02);
    const hv = H_RDC + (v.etages - 1) * H_ETAGE;
    const mur = mat(v.couleur, { map: texPierre || tex(pierre(), 3), roughness: 0.9 }, 3);
    const moul = mat(v.couleur, { map: texPierre || tex(pierre(), 3), roughness: 0.85 }, 3);
    const enseigne = mat(tresVoisins[n % 3], { roughness: 0.5 });
    pave(voisins, null, mur, xv, 0, -D / 2 - 0.2, lv, hv, D - 0.4);
    const tv = 3;
    for (let i = 1; i < v.etages; i++) {
      const y = H_RDC + (i - 1) * H_ETAGE;
      pave(voisins, null, moul, xv, y, 0.0, lv, 0.14, 0.12);
      for (let j = 0; j < tv; j++) {
        const x = xv - lv / 2 + (lv / tv) * (j + 0.5), lw = 1.15, hw = 2.2, yw = y + 0.35;
        pave(voisins, null, M.verres[(i + j + n) % 4 === 0 ? 1 : 0], x, yw, 0.005, lw, hw, 0.02, { ombre: false });
        for (const [cx, l] of [[x - lw / 2 - 0.06, 0.12], [x + lw / 2 + 0.06, 0.12], [x, 0.05]]) pave(voisins, null, x === cx ? M.menuiserie : moul, cx, yw, 0.03, l, hw, x === cx ? 0.03 : 0.08);
        pave(voisins, null, moul, x, yw + hw, 0.04, lw + 0.4, 0.18, 0.12);
        pave(voisins, null, M.fer, x, yw, 0.08, lw + 0.1, 0.95, 0.02, { ombre: false, long: 0.9 });
      }
    }
    // Le rez-de-chaussée : une boutique et son enseigne.
    pave(voisins, null, M.boutique, xv, 0.35, 0.005, lv - 1.4, 2.9, 0.02, { ombre: false });
    pave(voisins, null, enseigne, xv, 3.3, 0.02, lv - 1.2, 0.7, 0.1);
    pave(voisins, null, moul, xv, H_RDC - 0.2, 0.06, lv, 0.2, 0.2);
    // La corniche et le toit.
    pave(voisins, null, moul, xv, hv, -D / 2 + 0.1, lv, 0.3, D + 0.2);
    if (v.toit === "terrasse") pave(voisins, null, moul, xv, hv + 0.3, 0, lv, 0.8, 0.25);
    else {
      const pr = new T.Shape();
      const ht = v.toit === "tuiles" ? 2.4 : 3.4;
      pr.moveTo(0.1, 0);
      pr.lineTo(v.toit === "tuiles" ? -D / 2 : -0.8, ht);
      if (v.toit !== "tuiles") pr.lineTo(-D + 0.8, ht);
      pr.lineTo(-D - 0.1, 0);
      pr.closePath();
      const couleurToit = v.toit === "tuiles" ? 0xb4664a : v.toit === "zinc" ? 0x8f979e : 0x5b6470;
      const tt = tex(couverture(v.toit || "ardoise"), 2);
      const mt = mat(couleurToit, { map: tt, roughness: v.toit === "zinc" ? 0.42 : 0.8, metalness: v.toit === "zinc" ? 0.4 : 0.05 });
      const mesh = new T.Mesh(new T.ExtrudeGeometry(pr, { depth: lv, bevelEnabled: false }), mt);
      mesh.rotation.y = -Math.PI / 2;
      mesh.position.set(xv + lv / 2, hv + 0.3, 0);
      poser(voisins, null, mesh);
    }
  });
  // Deux arbres d'alignement, au bord du trottoir.
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 12), z = 2.6;
    const tronc = new T.Mesh(new T.CylinderGeometry(0.16, 0.24, 3.6, 8), mat(TRONC, { roughness: 0.95 }));
    tronc.position.set(x, 1.8, z);
    poser(voisins, null, tronc);
    const feuilles = mat(FEUILLES, { roughness: 0.9, flatShading: true });
    for (let k = 0; k < 5; k++) {
      const geo = new T.IcosahedronGeometry(1.5 + r() * 0.8, 1);
      const p = geo.attributes.position;
      for (let q = 0; q < p.count; q++) p.setXYZ(q, p.getX(q) * (0.85 + r() * 0.3), p.getY(q) * (0.8 + r() * 0.3), p.getZ(q) * (0.85 + r() * 0.3));
      geo.computeVertexNormals();
      const b = new T.Mesh(geo, feuilles);
      b.position.set(x + (r() - 0.5) * 2.2, 4.6 + r() * 1.6, z + (r() - 0.5) * 1.6);
      poser(voisins, null, b);
    }
  }

  // --- Le local, meublé, caché tant qu'on n'y entre pas ------------------------------------------------------------
  const dedansG = new T.Group();
  etages[0].add(dedansG);
  const L = meublerLocal(dedansG, { pave, poser, mat, tex }, { W, D, MUR, y0: 0.22, H: H_RDC - 0.22 }, local || {}, r);
  dedansG.visible = false;

  fondre();

  // --- L'état : ouvert, soir, partie choisie -----------------------------------------------------------------------
  let ouvert = 0, cibleOuvert = 0, soir = false, choisie = null, sale = true, cadre = 0, enVie = true;
  let dedans = false, vol = null, avantDedans = null;
  const accent = new T.Color(JL.menthe);
  const interieures = new Set(["cana", "asc", "parties_communes"]);
  // Une copie d'un matériau, ou de chacun (le toit à pignons en a deux), retouchée par `retouche`.
  const copie = (m, retouche) => {
    const une = (x) => { const c = x.clone(); retouche(c); materiaux.push(c); return c; };
    return Array.isArray(m) ? m.map(une) : une(m);
  };
  const allumer = () => {
    racine.traverse((o) => {
      if (!o.isMesh || o === sol) return;
      const p = o.userData.partie;
      const vise = choisie && p === choisie;
      if (!o.userData.mat0) o.userData.mat0 = o.material;
      if (vise) {
        if (!o.userData.matVise) {
          o.userData.matVise = copie(o.userData.mat0, (m) => { m.emissive = accent; m.emissiveMap = null; m.emissiveIntensity = 0.38; });
        }
        o.material = o.userData.matVise;
      } else {
        o.material = o.userData.mat0;
      }
      // Pour voir l'intérieur, les murs s'effacent quand on choisit une partie cachée dedans.
      const voile = choisie && interieures.has(choisie) && !interieures.has(p) && p && p !== "cave";
      if (voile && !o.userData.matVoile) o.userData.matVoile = copie(o.userData.mat0, (m) => { m.transparent = true; m.opacity = 0.16; m.depthWrite = false; });
      if (voile) o.material = o.userData.matVoile;
    });
    sale = true;
  };
  const poserSoir = () => {
    ciel.intensity = soir ? 0.12 : 0.45;
    soleil.intensity = soir ? 0.3 : 2.9;
    soleil.color.set(soir ? 0x8da2d8 : 0xfff0d8);
    scene.environmentIntensity = soir ? 0.1 : 0.5;
    for (const m of [...M.verres, M.boutique]) {
      m.emissive.set(soir ? VERRE_SOIR : 0x000000);
      m.emissiveIntensity = soir ? (m === M.boutique ? 1.2 : 0.75) : 0;
    }
    sale = true;
  };
  const placerEtages = () => {
    const ecart = ouvert * 2.1;
    etages.forEach((g, i) => { g.position.y = ecart * (i + 1); });
    toit.position.y = ecart * (N + 1.4);
    // La cave remonte au-dessus du trottoir, juste sous le rez-de-chaussée.
    cave.position.y = ecart * 0.95;
    // Ouvert, les voisins s'effacent : ils cacheraient les étages écartés.
    voisins.visible = ouvert < 0.3 && !dedans;
    sale = true;
  };
  // Entrer dans le local : les étages au-dessus, le toit et les voisins s'effacent, la vitrine devient transparente, la
  // caméra vole au-dessus de la pièce, vue en maison de poupée. Sortir remet tout et ramène la caméra.
  const entrer = (oui) => {
    if (oui === dedans) return;
    dedans = oui;
    // Les matériaux de l'immeuble (pas ceux du local) prennent la coupe ; les copies de surlignage aussi.
    const duLocal = new Set();
    dedansG.traverse((o) => { if (o.isMesh) duLocal.add(o.userData.mat0 || o.material); });
    for (const m of materiaux) {
      if ((duLocal.has(m) && !m.userData.coupe) || m === matSol) continue;
      m.clippingPlanes = oui ? [coupe] : null;
      m.needsUpdate = true;
    }
    if (oui) { cibleOuvert = 0; ouvert = 0; placerEtages(); }
    dedansG.visible = oui;
    etages.forEach((g, i) => { if (i > 0) g.visible = !oui; });
    toit.visible = !oui;
    cave.visible = !oui;
    voisins.visible = !oui;
    for (const o of etages[0].children) {
      if (!o.isMesh) continue;
      const m = o.userData.mat0 || o.material;
      if (m === M.boutique || interieures.has(o.userData.partie)) o.visible = !oui;
    }
    ctl.minDistance = oui ? 2 : 8;
    if (oui) {
      avantDedans = { pos: camera.position.clone(), cible: ctl.target.clone() };
      const { w, d } = L.boite;
      const cible = L.centre.clone();
      const m = Math.max(w, d);
      vol = { cible, pos: cible.clone().add(new T.Vector3(m * 0.3 + 1, 4 + m * 0.8, m * 0.6 + 2.5)) };
    } else if (avantDedans) {
      vol = avantDedans;
    }
    sale = true;
  };

  // Les points où se posent les étiquettes, sur l'immeuble tel qu'il est (ouvert ou non).
  const ancre = (partie) => {
    const e = ouvert * 2.1;
    const yHaut = hautMurs + e * N;
    switch (partie) {
      case "facade": return new T.Vector3(-W * 0.18, baseEtage(Math.ceil(N / 2)) + e * Math.ceil(N / 2) + 1.4, 0.4);
      case "toit": return new T.Vector3(0, yHaut + e * 1.4 + (F.toit.type === "terrasse" ? 1.5 : 4.6), -D / 2);
      case "cave": return new T.Vector3(W * 0.22, -1.1 + e * 0.95, 0.1);
      case "cana": return new T.Vector3(W / 2 - 1.1, baseEtage(Math.floor(N / 2)) + e * (Math.floor(N / 2) + 1) + 1.5, -D + 1.1);
      case "asc": return new T.Vector3(-W / 2 + 1.6, baseEtage(Math.max(1, N - 2)) + e * (N - 1) + 1.5, -D + 1.6);
      case "parties_communes": return new T.Vector3(-W / 2 + 3.6, baseEtage(1) + e * 2 + 0.9, -D + 1.9);
      case "lot": return new T.Vector3(W * 0.12, 2.4 + e, 0.6);
      default: return null;
    }
  };
  const v = new T.Vector3();
  const placerEtiquettes = () => {
    if (!calque) return;
    const l = el.clientWidth, h = el.clientHeight;
    if (dedans) { for (const n of calque.querySelectorAll("[data-partie]")) n.style.display = "none"; return; }
    for (const n of calque.querySelectorAll("[data-partie]")) {
      const p = n.dataset.partie;
      const a = ancre(p);
      // Ce qui est dedans ne s'étiquette que l'immeuble ouvert, ou la partie choisie : sinon l'étiquette tombe sur la façade.
      const cachee = (interieures.has(p) || p === "cave") && ouvert < 0.5 && choisie !== p;
      if (!a || cachee) { n.style.display = "none"; continue; }
      v.copy(a).project(camera);
      const x = (v.x + 1) / 2 * l, y = (1 - v.y) / 2 * h;
      const dehors = v.z > 1 || x < 40 || x > l - 40 || y < 24 || y > h - 54;
      n.style.display = dehors ? "none" : "";
      n.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
  };

  // --- La boucle : une image seulement quand quelque chose bouge ---------------------------------------------------
  const taille = () => {
    const l = el.clientWidth || 600, h = el.clientHeight || 420;
    rendu.setSize(l, h, false);
    rendu.domElement.style.width = `${l}px`;
    rendu.domElement.style.height = `${h}px`;
    camera.aspect = l / h;
    camera.updateProjectionMatrix();
    sale = true;
  };
  const obs = new ResizeObserver(taille);
  obs.observe(el);
  taille();
  ctl.addEventListener("change", () => { sale = true; });
  const reduit = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const boucle = () => {
    if (!enVie) return;
    cadre = requestAnimationFrame(boucle);
    if (document.hidden) return;
    if (Math.abs(cibleOuvert - ouvert) > 0.001) {
      const avant = ouvert;
      ouvert = reduit ? cibleOuvert : ouvert + (cibleOuvert - ouvert) * 0.14;
      placerEtages();
      // La caméra suit l'ouverture : elle monte avec le milieu de l'immeuble et recule, le toit reste dans le cadre.
      const monte = (ouvert - avant) * 2.1 * (N + 1.4) / 2;
      ctl.target.y += monte;
      camera.position.y += monte;
      const d = camera.position.clone().sub(ctl.target);
      camera.position.copy(ctl.target).add(d.multiplyScalar((1 + 0.3 * ouvert) / (1 + 0.3 * avant)));
    }
    if (vol) {
      camera.position.lerp(vol.pos, 0.12);
      ctl.target.lerp(vol.cible, 0.12);
      if (camera.position.distanceTo(vol.pos) < 0.02 && ctl.target.distanceTo(vol.cible) < 0.02) vol = null;
      sale = true;
    }
    ctl.update();
    if (!sale) return;
    sale = false;
    rendu.render(scene, camera);
    placerEtiquettes();
  };
  rendu.compile(scene, camera);
  boucle();

  // Un clic sans glisser choisit une partie.
  const lanceur = new T.Raycaster();
  let depart = null;
  const bas = (e) => { depart = [e.clientX, e.clientY]; };
  const haut = (e) => {
    if (!depart || Math.hypot(e.clientX - depart[0], e.clientY - depart[1]) > 5) return;
    const rect = rendu.domElement.getBoundingClientRect();
    lanceur.setFromCamera(new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
    const touche = lanceur.intersectObjects(racine.children, true).find((t) => t.object.userData.partie && t.object.material !== t.object.userData.matVoile);
    onPick(touche ? touche.object.userData.partie : null);
  };
  rendu.domElement.addEventListener("pointerdown", bas);
  rendu.domElement.addEventListener("pointerup", haut);

  allumer();
  poserSoir();
  placerEtages();

  return {
    choisir(partie) { choisie = partie || null; allumer(); },
    ouvrir(oui) { if (!dedans) cibleOuvert = oui ? 1 : 0; sale = true; },
    entrer,
    get dedans() { return dedans; },
    local: { surface: L.surface, activite: L.activite },
    get ouvert() { return cibleOuvert === 1; },
    soir(oui) { soir = !!oui; poserSoir(); },
    zoom(sens) {
      const d = camera.position.clone().sub(ctl.target);
      d.multiplyScalar(sens > 0 ? 0.84 : 1.19);
      const n = Math.min(ctl.maxDistance, Math.max(ctl.minDistance, d.length()));
      camera.position.copy(ctl.target).add(d.setLength(n));
      sale = true;
    },
    redessiner() { sale = true; },
    detruire() {
      enVie = false;
      cancelAnimationFrame(cadre);
      obs.disconnect();
      rendu.domElement.removeEventListener("pointerdown", bas);
      rendu.domElement.removeEventListener("pointerup", haut);
      ctl.dispose();
      racine.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      materiaux.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      env.dispose();
      pmrem.dispose();
      rendu.dispose();
      rendu.domElement.remove();
    },
  };
}
