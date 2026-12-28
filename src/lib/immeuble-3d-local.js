// L'intérieur du local, au rez-de-chaussée de l'immeuble en 3D (23 déc. 2026, Jules : « je veux pouvoir cliquer à
// l'intérieur du local », « je te dis la surface et tu l'arranges comme tu veux », « copie la déco et ce que tu peux voir »).
// L'agencement est inventé : la surface donne la pièce, l'activité donne les meubles (boutique, restaurant, café, bureau,
// local vide). Les couleurs, le sol, la lumière et la liste des meubles viennent de l'intérieur lu sur les photos par
// Claude Code (fiche `interieur`), sinon de l'activité de la fiche du bien. Rien n'est à l'échelle d'un plan : c'est une
// image du lieu, pas un relevé.

import * as T from "three";
import { rayon, revetement } from "./immeuble-3d-matieres";

const PAR_ACTIVITE = {
  boutique: { elements: ["etageres", "comptoir", "presentoir", "tapis", "plantes"], sol: "parquet", mobilier: 0xc9a37a, accent: 0x2f4a3f, murs: 0xf2ede4 },
  restaurant: { elements: ["bar", "cuisine", "tables", "banquette", "plantes"], sol: "carrelage", mobilier: 0x7a5134, accent: 0x8a2f2a, murs: 0xeee4d6 },
  cafe: { elements: ["bar", "tables", "banquette", "plantes"], sol: "carrelage", mobilier: 0x6b4a32, accent: 0x2f4d5a, murs: 0xece3d3 },
  bureau: { elements: ["bureaux", "salle_reunion", "canape", "plantes"], sol: "moquette", mobilier: 0xe9e6e0, accent: 0x3b4f6b, murs: 0xf3f2ef },
  vide: { elements: ["cartons"], sol: "beton", mobilier: 0xb79a72, accent: 0x777777, murs: 0xe6e3de },
};
const SOL_COULEUR = { parquet: 0xb98a5e, carrelage: 0xe4dfd6, beton: 0xb8b4ad, moquette: 0x6b6f75, tomettes: 0xb0583a };
const FER = 0x1d2023, PLANTE = 0x4f7a3e, POT = 0xb86a45, ECRAN = 0x15181b, CARTON = 0xb79a72, INOX = 0xc3c7cb;

const teinte = (v, d) => (typeof v === "number" ? v : typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : d);

/**
 * Meubler le local dans `groupe`. `outils` : pave, poser, mat, tex du moteur ; `cadre` : la largeur et la profondeur de
 * l'immeuble, l'épaisseur des murs, le haut du plancher et la hauteur sous plafond du rez-de-chaussée.
 * Rend la boîte du local, son centre et ses lumières (allumées seulement quand on est dedans).
 */
export function meublerLocal(groupe, { pave, poser, mat, tex }, { W, D, MUR, y0, H }, local, r) {
  const act = PAR_ACTIVITE[local.activite] ? local.activite : "boutique";
  const base = PAR_ACTIVITE[act];
  const elements = new Set(local.elements?.length ? local.elements : base.elements);
  const solType = local.sol || base.sol;

  // La pièce : la surface dite, dans l'emprise de l'immeuble ; plus large que profonde si elle est petite.
  const wi = W - 2 * MUR - 0.2, dm = D - 2 * MUR - 0.2;
  const s = Math.max(12, local.surface || Math.min(wi * dm, 90));
  let w = wi, d = dm;
  if (s < wi * dm * 0.95) {
    // Une pièce un peu plus profonde que large, comme la plupart des boutiques ; elle s'étale si l'immeuble est étroit.
    d = Math.min(dm, Math.max(4.5, Math.sqrt(s * 1.25)));
    w = Math.min(wi, s / d);
    if (w >= wi) d = Math.min(dm, s / w);
  }
  const x0 = -w / 2, x1 = w / 2, z1 = -MUR - 0.02, z0 = z1 - d;
  const hp = H - 0.3;

  const M = {
    murs: mat(teinte(local.murs, base.murs), { roughness: 0.92 }),
    // Les cloisons de côté se coupent avec la façade quand on est dedans : elles cacheraient ce qui est contre elles.
    cloison: mat(teinte(local.murs, base.murs), { roughness: 0.92 }),
    plinthe: mat(0x3a3836, { roughness: 0.6 }),
    sol: mat(teinte(local.sol_couleur, SOL_COULEUR[solType]), { map: tex(revetement(solType), 2), roughness: solType === "beton" || solType === "carrelage" ? 0.45 : 0.8 }, 2),
    bois: mat(teinte(local.mobilier, base.mobilier), { roughness: 0.6 }),
    accent: mat(teinte(local.accent, base.accent), { roughness: 0.85 }),
    fer: mat(FER, { roughness: 0.4, metalness: 0.7 }),
    abat: mat(FER, { roughness: 0.4, metalness: 0.7, side: T.DoubleSide }),
    inox: mat(INOX, { roughness: 0.25, metalness: 0.85 }),
    ecran: mat(ECRAN, { roughness: 0.2, metalness: 0.3 }),
    plante: mat(PLANTE, { roughness: 0.9, flatShading: true }),
    pot: mat(POT, { roughness: 0.8 }),
    carton: mat(CARTON, { roughness: 0.95 }),
    verre: mat(0xdfeaf0, { transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2, depthWrite: false }),
    miroir: mat(0xffffff, { roughness: 0.02, metalness: 1 }),
    produits: mat(0xffffff, { map: tex(rayon()), alphaTest: 0.5, side: T.DoubleSide, roughness: 0.6 }),
    lampe: mat(local.eclairage === "froid" ? 0xf2f6ff : 0xffe2b8, { emissive: local.eclairage === "froid" ? 0xf2f6ff : 0xffd29a, emissiveIntensity: 1.6 }),
    boites: [0xd9a441, 0xb5483b, 0x3f6f8f, 0xe8e2d4, 0x6e8b4e].map((c) => mat(c, { roughness: 0.6 })),
    cfroid: mat(0xffffff, { emissive: 0xe8f2ff, emissiveIntensity: 0.6, roughness: 0.2 }),
  };
  const P = (m, x, y, z, l, h, p, o) => pave(groupe, "lot", m, x, y0 + y, z, l, h, p, o);

  // Le sol, les cloisons du local (sauf la façade), les plinthes.
  P(M.sol, 0, 0, (z0 + z1) / 2, w, 0.02, d, { ombre: false });
  M.cloison.userData.coupe = true;
  P(M.cloison, x0 - 0.06, 0, (z0 + z1) / 2, 0.12, hp, d + 0.12);
  P(M.cloison, x1 + 0.06, 0, (z0 + z1) / 2, 0.12, hp, d + 0.12);
  P(M.murs, 0, 0, z0 - 0.06, w + 0.24, hp, 0.12);
  P(M.plinthe, x0 + 0.01, 0, (z0 + z1) / 2, 0.02, 0.1, d);
  P(M.plinthe, x1 - 0.01, 0, (z0 + z1) / 2, 0.02, 0.1, d);
  P(M.plinthe, 0, 0, z0 + 0.01, w, 0.1, 0.02);

  // --- Les zones : le fond, les murs de côté, le milieu, l'entrée laissée libre --------------------------------------
  let gauche = 0.35, droite = 0.35, fond = 0.5;
  const entree = 1.4;
  let fondLibreX0 = x0, fondLibreX1 = x1;

  const etagere = (xc, zc, long, tourne) => {
    // Un meuble à étagères contre un mur : montants, cinq tablettes, des produits sur chacune.
    const n = Math.max(1, Math.round(long / 1.0));
    const lm = long / n, hh = 2.3, pr = 0.42;
    for (let k = 0; k < n; k++) {
      const c = -long / 2 + lm * (k + 0.5);
      const [x, z] = tourne ? [xc, zc + c] : [xc + c, zc];
      const [l, p] = tourne ? [pr, lm] : [lm, pr];
      for (const e of [-1, 1]) {
        if (tourne) P(M.bois, x, 0, z + e * (lm / 2 - 0.02), pr, hh, 0.04);
        else P(M.bois, x + e * (lm / 2 - 0.02), 0, z, 0.04, hh, pr);
      }
      for (let t = 0; t < 5; t++) {
        const y = 0.12 + t * 0.48;
        P(M.bois, x, y, z, l, 0.03, p);
        if (t < 4) {
          if (tourne) P(M.produits, x, y + 0.03, z, 0.02, 0.32, lm - 0.1, { ombre: false, long: 1 });
          else P(M.produits, x, y + 0.03, z, lm - 0.1, 0.32, 0.02, { ombre: false, long: 1 });
        }
      }
    }
  };

  // Le fond : bar, comptoir, vitrine réfrigérée, cuisine.
  const auFond = ["bar", "comptoir", "vitrine_refrigeree", "cuisine"].filter((e) => elements.has(e));
  if (auFond.length) {
    let x = x0 + 0.6;
    const place = (w - 1.2) / auFond.length;
    for (const e of auFond) {
      const long = Math.min(place - 0.4, e === "comptoir" ? 2.4 : 5.5);
      const xc = x + long / 2, zc = z0 + 1.2;
      if (e === "bar" || e === "comptoir") {
        const hb = e === "bar" ? 1.1 : 0.95;
        P(M.accent, xc, 0, zc, long, hb - 0.05, 0.55);
        P(M.bois, xc, hb - 0.05, zc + 0.03, long + 0.1, 0.05, 0.68);
        if (e === "bar") {
          // Le tabouret devant, les bouteilles au mur derrière.
          for (let k = 0; k < Math.floor(long / 0.75); k++) {
            const t = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.06, 14), M.accent);
            t.position.set(xc - long / 2 + 0.4 + k * 0.75, y0 + 0.78, zc + 0.75);
            poser(groupe, "lot", t);
            P(M.fer, t.position.x, 0, zc + 0.75, 0.05, 0.75, 0.05);
          }
          for (const y of [1.3, 1.75]) {
            P(M.bois, xc, y, z0 + 0.15, long, 0.04, 0.26);
            P(M.produits, xc, y + 0.04, z0 + 0.15, long - 0.1, 0.3, 0.02, { ombre: false, long: 1 });
          }
        } else {
          P(M.ecran, xc + long / 2 - 0.45, hb, zc, 0.36, 0.28, 0.06);
        }
      } else if (e === "vitrine_refrigeree") {
        P(M.inox, xc, 0, zc, long, 0.85, 0.8);
        P(M.cfroid, xc, 0.85, zc, long - 0.1, 0.12, 0.7, { ombre: false });
        P(M.verre, xc, 0.97, zc + 0.1, long, 0.45, 0.5, { ombre: false });
        P(M.produits, xc, 0.88, zc, long - 0.2, 0.2, 0.02, { ombre: false, long: 1 });
      } else if (e === "cuisine") {
        P(M.inox, xc, 0, z0 + 0.4, long, 0.9, 0.7);
        P(M.inox, xc, 1.9, z0 + 0.35, Math.min(long, 2.2), 0.5, 0.65);
        P(M.murs, xc, 0, z0 + 1.5, long, 1.2, 0.1);
        P(M.inox, xc, 1.2, z0 + 1.5, long, 0.04, 0.35);
      }
      x += place;
    }
    fond = elements.has("bar") ? 2.4 : 2.1;
  }

  // Les côtés : étagères, banquette, miroir ; le coin du fond : cabine ou salle de réunion.
  if (elements.has("banquette")) {
    const long = d - fond - entree;
    if (long > 1.2) {
      const zc = z0 + fond + long / 2;
      P(M.accent, x0 + 0.3, 0, zc, 0.6, 0.45, long);
      P(M.accent, x0 + 0.07, 0.45, zc, 0.14, 0.55, long);
      gauche = 1.0;
    }
  }
  if (elements.has("etageres")) {
    const long = d - (auFond.length ? fond - 0.4 : 0.6) - entree;
    if (long > 1) {
      if (gauche < 0.5) { etagere(x0 + 0.23, z1 - entree - long / 2, long, true); gauche = 1.1; }
      etagere(x1 - 0.23, z1 - entree - long / 2, long, true);
      droite = 1.1;
      if (!auFond.length) { etagere(0, z0 + 0.23, w - 1.0, false); fond = 1.2; }
    }
  }
  if (elements.has("miroir")) {
    P(M.miroir, x1 - 0.03, 0.4, z1 - entree - 0.8, 0.02, 1.9, 0.9, { ombre: false });
  }
  if (elements.has("cabine")) {
    const zc = z0 + (auFond.length ? fond : 0.2) + 0.6;
    P(M.accent, x1 - 0.6, 0, zc, 1.2, 2.2, 0.04);
    P(M.fer, x1 - 0.6, 2.2, zc - 0.6, 1.2, 0.04, 1.2);
    droite = Math.max(droite, 1.4);
  }
  let reunion = false;
  if (elements.has("salle_reunion") && w > 7 && d > 6) {
    // Une salle vitrée dans le coin du fond, à droite : table, chaises, cloisons de verre.
    const lr = Math.min(4, w * 0.4), pr = Math.min(3.4, d * 0.4);
    const xc = x1 - lr / 2, zc = z0 + pr / 2;
    P(M.verre, xc, 0, z0 + pr, lr, hp - 0.4, 0.03, { ombre: false });
    P(M.verre, x1 - lr, 0, zc, 0.03, hp - 0.4, pr, { ombre: false });
    P(M.fer, xc, hp - 0.4, z0 + pr, lr, 0.05, 0.05);
    P(M.bois, xc, 0.72, zc, lr * 0.55, 0.04, pr * 0.4);
    P(M.fer, xc, 0, zc, 0.1, 0.72, 0.1);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) P(M.accent, xc - lr * 0.2 + k * lr * 0.2, 0, zc + s * pr * 0.32, 0.45, 0.46, 0.45);
    fondLibreX1 = x1 - lr - 0.3;
    reunion = true;
  }
  if (elements.has("canape")) {
    const zc = z1 - entree - 0.6;
    P(M.accent, x0 + 1.3, 0, zc, 2.0, 0.42, 0.85);
    P(M.accent, x0 + 1.3, 0.42, zc - 0.32, 2.0, 0.45, 0.2);
    for (const s of [-1, 1]) P(M.accent, x0 + 1.3 + s * 0.95, 0.42, zc, 0.12, 0.22, 0.85);
    P(M.bois, x0 + 1.3, 0, zc + 0.95, 0.9, 0.4, 0.5);
  }

  // --- Le milieu ---------------------------------------------------------------------------------------------------
  const cx0 = Math.max(x0 + gauche, fondLibreX0 + gauche), cx1 = Math.min(x1 - droite, reunion ? fondLibreX1 : x1 - droite);
  const cz0 = z0 + fond + 0.3, cz1 = z1 - entree;
  const lc = cx1 - cx0, pc = cz1 - cz0;
  if (elements.has("tapis") && lc > 2 && pc > 2) P(M.accent, (cx0 + cx1) / 2, 0.02, (cz0 + cz1) / 2, Math.min(lc - 0.4, 3.6), 0.01, Math.min(pc - 0.4, 2.6), { ombre: false });
  if (lc > 1.4 && pc > 1.4) {
    if (elements.has("tables")) {
      const nx = Math.max(1, Math.floor(lc / 2.0)), nz = Math.max(1, Math.floor(pc / 2.0));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = cx0 + (lc / nx) * (i + 0.5), z = cz0 + (pc / nz) * (j + 0.5);
        P(M.bois, x, 0.72, z, 0.75, 0.04, 0.75);
        P(M.fer, x, 0, z, 0.07, 0.72, 0.07);
        P(M.fer, x, 0, z, 0.45, 0.02, 0.45);
        for (const [dx, dz] of [[0, 0.62], [0, -0.62], ...(r() < 0.5 ? [[0.62, 0], [-0.62, 0]] : [])]) {
          P(M.accent, x + dx, 0.44, z + dz, 0.42, 0.05, 0.42);
          const dos = dz ? [0.42, 0.45, 0.05] : [0.05, 0.45, 0.42];
          P(M.accent, x + dx + Math.sign(dx) * 0.19, 0.49, z + dz + Math.sign(dz) * 0.19, ...dos);
          P(M.fer, x + dx, 0, z + dz, 0.04, 0.44, 0.04);
        }
      }
    } else if (elements.has("bureaux")) {
      const nx = Math.max(1, Math.floor(lc / 3.2)), nz = Math.max(1, Math.floor(pc / 3.0));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = cx0 + (lc / nx) * (i + 0.5), z = cz0 + (pc / nz) * (j + 0.5);
        for (const [dx, dz] of [[-0.72, -0.36], [0.72, -0.36], [-0.72, 0.36], [0.72, 0.36]]) {
          P(M.bois, x + dx, 0.72, z + dz, 1.4, 0.035, 0.7);
          for (const e of [-1, 1]) P(M.fer, x + dx + e * 0.66, 0, z + dz, 0.05, 0.72, 0.6);
          P(M.ecran, x + dx, 0.76, z + dz - Math.sign(dz) * 0.22, 0.6, 0.36, 0.03);
          P(M.accent, x + dx, 0.45, z + dz + Math.sign(dz) * 0.65, 0.5, 0.08, 0.5);
          P(M.accent, x + dx, 0.53, z + dz + Math.sign(dz) * 0.88, 0.5, 0.55, 0.06);
          P(M.fer, x + dx, 0, z + dz + Math.sign(dz) * 0.65, 0.05, 0.45, 0.05);
        }
      }
    } else if (elements.has("presentoir")) {
      const n = Math.max(1, Math.min(4, Math.floor((lc * pc) / 6)));
      for (let k = 0; k < n; k++) {
        const x = cx0 + (lc / n) * (k + 0.5), z = (cz0 + cz1) / 2 + (k % 2 ? 0.4 : -0.4);
        P(M.bois, x, 0, z, Math.min(1.6, lc / n - 0.5), 0.85, 0.8);
        const lt = Math.min(1.6, lc / n - 0.5);
        for (let q = 0; q < 10; q++) {
          const b = 0.12 + r() * 0.12;
          P(M.boites[Math.floor(r() * M.boites.length)], x - lt / 2 + 0.15 + r() * (lt - 0.3), 0.85, z - 0.25 + r() * 0.5, b, 0.08 + r() * 0.22, b);
        }
      }
    }
  }
  if (elements.has("cartons")) {
    for (let k = 0; k < 7; k++) {
      const l = 0.4 + r() * 0.4;
      P(M.carton, x0 + 0.8 + r() * (w - 1.6), 0, z0 + 0.6 + r() * Math.max(0.5, d * 0.4), l, l * 0.8, l, {});
    }
  }
  if (elements.has("plantes")) {
    const coins = [[x0 + 0.45, z1 - 0.5], [x1 - 0.45, z1 - 0.5], [x0 + 0.45, z0 + 0.5]];
    for (const [x, z] of coins) {
      const pot = new T.Mesh(new T.CylinderGeometry(0.22, 0.17, 0.45, 12), M.pot);
      pot.position.set(x, y0 + 0.225, z);
      poser(groupe, "lot", pot);
      for (let k = 0; k < 3; k++) {
        const f = new T.Mesh(new T.IcosahedronGeometry(0.28 + r() * 0.12, 0), M.plante);
        f.position.set(x + (r() - 0.5) * 0.3, y0 + 0.75 + k * 0.28, z + (r() - 0.5) * 0.3);
        poser(groupe, "lot", f);
      }
    }
  }

  // --- La lumière : suspensions au-dessus du milieu, et deux ou trois lampes ----------------------------------------
  const lumieres = [];
  const nl = Math.max(1, Math.min(6, Math.round((w * d) / 14)));
  const cols = Math.max(1, Math.round(Math.sqrt(nl * (w / d))));
  const rangs = Math.max(1, Math.ceil(nl / cols));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rangs; j++) {
    const x = x0 + (w / cols) * (i + 0.5), z = z0 + (d / rangs) * (j + 0.5);
    P(M.fer, x, hp - 0.9, z, 0.015, 0.9, 0.015, { ombre: false });
    const abat = new T.Mesh(new T.CylinderGeometry(0.09, 0.26, 0.24, 18, 1, true), M.abat);
    abat.position.set(x, y0 + hp - 1.0, z);
    poser(groupe, "lot", abat, false);
    const ampoule = new T.Mesh(new T.SphereGeometry(0.06, 10, 8), M.lampe);
    ampoule.position.set(x, y0 + hp - 1.08, z);
    poser(groupe, "lot", ampoule, false);
  }
  const nlum = Math.min(3, Math.max(1, Math.round(w / 6)));
  for (let k = 0; k < nlum; k++) {
    const l = new T.PointLight(local.eclairage === "froid" ? 0xf0f4ff : 0xffd8a8, 9, Math.max(w, d) * 1.1, 1.6);
    l.position.set(x0 + (w / nlum) * (k + 0.5), y0 + hp - 0.6, (z0 + z1) / 2);
    groupe.add(l);
    lumieres.push(l);
  }

  return { boite: { x0, x1, z0, z1, w, d }, centre: new T.Vector3(0, y0 + 1.0, (z0 + z1) / 2), lumieres, surface: Math.round(w * d), activite: act };
}
