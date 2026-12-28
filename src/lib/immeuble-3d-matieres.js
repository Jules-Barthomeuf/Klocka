// Les matières de l'immeuble en 3D, dessinées en code sur des toiles (23 déc. 2026, Jules : « l'immeuble est pas
// réaliste ») : pierre de taille, refends du rez-de-chaussée, ardoise, zinc, tuiles, vitres, garde-corps, persiennes,
// trottoir et chaussée. Aucune image à charger : quelques toiles de 256 à 1024 px, faites une fois à l'ouverture.
// Les toiles sont en gris clair : la couleur de la fiche (façade, toit) les teinte.

import * as T from "three";

// Un hasard toujours le même : l'immeuble ne change pas d'une ouverture à l'autre.
export const hasard = (graine = 7) => {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const gris = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

function toile(l, h, dessin) {
  const c = document.createElement("canvas");
  c.width = l;
  c.height = h;
  dessin(c.getContext("2d"), l, h);
  return c;
}

function texture(c, { repete = true, couleur = true } = {}) {
  const t = new T.CanvasTexture(c);
  if (repete) t.wrapS = t.wrapT = T.RepeatWrapping;
  if (couleur) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Le grain : des points clairs et sombres, pour que rien ne soit plat.
function grain(x, l, h, r, n, force) {
  for (let i = 0; i < n; i++) {
    const v = r() < 0.5 ? 0 : 255;
    x.fillStyle = gris(v, r() * force);
    x.fillRect(r() * l, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

/** La pierre de taille : assises de 50 cm, joints fins, chaque bloc un peu différent, quelques coulures. Tuile de 3 m. */
export function pierre() {
  const r = hasard(11);
  return texture(toile(512, 512, (x, l, h) => {
    x.fillStyle = gris(238);
    x.fillRect(0, 0, l, h);
    const assise = h / 6;
    for (let i = 0; i < 6; i++) {
      let px = -r() * 120;
      while (px < l) {
        const lb = 130 + r() * 110;
        x.fillStyle = gris(226 + r() * 24);
        x.fillRect(px, i * assise, lb, assise);
        x.fillStyle = gris(150, 0.55);
        x.fillRect(px, i * assise, 1.5, assise);
        px += lb;
      }
      x.fillStyle = gris(160, 0.6);
      x.fillRect(0, i * assise, l, 1.5);
      x.fillStyle = gris(255, 0.5);
      x.fillRect(0, i * assise + 1.5, l, 1);
    }
    grain(x, l, h, r, 9000, 0.12);
    // Les coulures sous les appuis : la pierre se salit en traînées verticales.
    for (let i = 0; i < 14; i++) {
      const gx = r() * l, gy = r() * h, gl = 8 + r() * 26;
      const d = x.createLinearGradient(0, gy, 0, gy + 140);
      d.addColorStop(0, gris(90, 0.09));
      d.addColorStop(1, gris(90, 0));
      x.fillStyle = d;
      x.fillRect(gx, gy, gl, 140);
    }
  }));
}

/** Les refends du rez-de-chaussée : de larges rainures horizontales tous les 45 cm. Tuile de 3 m. */
export function refends() {
  const r = hasard(23);
  return texture(toile(512, 512, (x, l, h) => {
    x.fillStyle = gris(232);
    x.fillRect(0, 0, l, h);
    const pas = h / 6.6;
    for (let y = 0; y < h; y += pas) {
      x.fillStyle = gris(222 + r() * 20);
      x.fillRect(0, y, l, pas);
      x.fillStyle = gris(120, 0.75);
      x.fillRect(0, y, l, 5);
      x.fillStyle = gris(255, 0.6);
      x.fillRect(0, y + 5, l, 2);
    }
    grain(x, l, h, r, 9000, 0.12);
  }));
}

/** La couverture : ardoise, zinc, tuiles ou terrasse. Les rangs vont le long du faîtage. Tuile de 2 m. */
export function couverture(type) {
  const r = hasard(31);
  const t = texture(toile(512, 512, (x, l, h) => {
    if (type === "zinc") {
      x.fillStyle = gris(225);
      x.fillRect(0, 0, l, h);
      for (let px = 0; px < l; px += l / 4) {
        x.fillStyle = gris(215 + r() * 25);
        x.fillRect(px, 0, l / 4, h);
        x.fillStyle = gris(255, 0.9);
        x.fillRect(px, 0, 4, h);
        x.fillStyle = gris(110, 0.6);
        x.fillRect(px + 4, 0, 3, h);
      }
      grain(x, l, h, r, 4000, 0.08);
    } else if (type === "tuiles") {
      x.fillStyle = gris(235);
      x.fillRect(0, 0, l, h);
      const lt = l / 10, ht = h / 5;
      for (let j = 0; j < 5; j++) for (let i = 0; i < 10; i++) {
        const v = 215 + r() * 40;
        const d = x.createLinearGradient(i * lt, 0, (i + 1) * lt, 0);
        d.addColorStop(0, gris(v * 0.62));
        d.addColorStop(0.5, gris(v));
        d.addColorStop(1, gris(v * 0.62));
        x.fillStyle = d;
        x.fillRect(i * lt, j * ht, lt, ht);
        x.fillStyle = gris(60, 0.45);
        x.fillRect(i * lt, (j + 1) * ht - 5, lt, 5);
      }
      grain(x, l, h, r, 5000, 0.1);
    } else if (type === "terrasse") {
      x.fillStyle = gris(200);
      x.fillRect(0, 0, l, h);
      grain(x, l, h, r, 30000, 0.35);
    } else {
      // L'ardoise : petits rectangles décalés d'un rang à l'autre, joints sombres.
      x.fillStyle = gris(70);
      x.fillRect(0, 0, l, h);
      const ha = h / 10, la = l / 7;
      for (let j = 0; j < 10; j++) for (let i = -1; i < 8; i++) {
        const dx = j % 2 ? la / 2 : 0;
        x.fillStyle = gris(205 + r() * 45);
        x.fillRect(i * la + dx + 1.5, j * ha + 1.5, la - 3, ha - 2);
        x.fillStyle = gris(255, 0.18);
        x.fillRect(i * la + dx + 1.5, j * ha + 1.5, la - 3, 2);
      }
      grain(x, l, h, r, 6000, 0.1);
    }
  }));
  // Les rangs de la couverture vont le long de l'immeuble : sur les pans, la toile est tournée d'un quart.
  t.center.set(0.5, 0.5);
  t.rotation = Math.PI / 2;
  return t;
}

/** Une vitre : le ciel s'y reflète en haut, la pièce est sombre derrière, parfois un rideau. Une toile par vitre. */
export function vitre(rideau = false) {
  const r = hasard(rideau ? 41 : 43);
  return texture(toile(128, 256, (x, l, h) => {
    const d = x.createLinearGradient(0, 0, 0, h);
    d.addColorStop(0, rgb(178, 196, 214));
    d.addColorStop(0.45, rgb(96, 112, 128));
    d.addColorStop(1, rgb(38, 44, 52));
    x.fillStyle = d;
    x.fillRect(0, 0, l, h);
    // Le reflet en biais.
    x.fillStyle = gris(255, 0.12);
    x.beginPath();
    x.moveTo(l * 0.15, 0);
    x.lineTo(l * 0.55, 0);
    x.lineTo(l * 0.05, h * 0.7);
    x.lineTo(-l * 0.35, h * 0.7);
    x.fill();
    if (rideau) {
      for (const cote of [0, 1]) {
        const lr = l * (0.18 + r() * 0.1);
        const g = x.createLinearGradient(cote ? l - lr : 0, 0, cote ? l : lr, 0);
        for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, rgb(226, 216, 196, k % 2 ? 0.55 : 0.75));
        x.fillStyle = g;
        x.fillRect(cote ? l - lr : 0, h * 0.04, lr, h * 0.96);
      }
    }
  }), { repete: false });
}

/** L'intérieur d'une boutique, vu par la vitrine : fond clair, étagères, comptoir. */
export function boutique() {
  const r = hasard(53);
  return texture(toile(512, 256, (x, l, h) => {
    const d = x.createLinearGradient(0, 0, 0, h);
    d.addColorStop(0, rgb(120, 122, 120));
    d.addColorStop(1, rgb(60, 58, 54));
    x.fillStyle = d;
    x.fillRect(0, 0, l, h);
    for (let k = 0; k < 4; k++) {
      const y = h * (0.18 + k * 0.17);
      x.fillStyle = rgb(196, 176, 140, 0.7);
      x.fillRect(l * 0.05, y, l * 0.9, 4);
      for (let i = 0; i < 40; i++) {
        x.fillStyle = rgb(120 + r() * 120, 100 + r() * 100, 80 + r() * 90, 0.75);
        const lb = 5 + r() * 9;
        x.fillRect(l * 0.05 + r() * l * 0.88, y - 6 - r() * 16, lb, 22);
      }
    }
    x.fillStyle = rgb(70, 52, 38, 0.9);
    x.fillRect(l * 0.55, h * 0.72, l * 0.35, h * 0.28);
    x.fillStyle = gris(255, 0.14);
    x.beginPath();
    x.moveTo(l * 0.1, 0);
    x.lineTo(l * 0.3, 0);
    x.lineTo(l * 0.1, h);
    x.lineTo(-l * 0.1, h);
    x.fill();
  }), { repete: false });
}

/** Le garde-corps en fer forgé : lisses, barreaux, un rang d'anneaux. La toile est transparente entre les fers. */
export function gardeCorps() {
  return texture(toile(512, 128, (x, l, h) => {
    x.clearRect(0, 0, l, h);
    x.fillStyle = gris(255);
    x.fillRect(0, 0, l, 9);
    x.fillRect(0, h - 8, l, 8);
    x.fillRect(0, h * 0.72, l, 4);
    for (let px = 4; px < l; px += 16) x.fillRect(px, 0, 3, h);
    x.strokeStyle = gris(255);
    x.lineWidth = 3;
    for (let px = 12; px < l; px += 32) {
      x.beginPath();
      x.arc(px, h * 0.36, 9, 0, Math.PI * 2);
      x.stroke();
    }
  }), { couleur: false });
}

/** Les persiennes d'un volet : des lames horizontales. */
export function persiennes() {
  return texture(toile(64, 256, (x, l, h) => {
    x.fillStyle = gris(235);
    x.fillRect(0, 0, l, h);
    for (let y = 0; y < h; y += 8) {
      x.fillStyle = gris(150, 0.7);
      x.fillRect(4, y + 5, l - 8, 3);
    }
    x.fillStyle = gris(200);
    x.fillRect(0, 0, 4, h);
    x.fillRect(l - 4, 0, 4, h);
  }), { repete: false });
}

/**
 * Le sol de la rue, sur un carré de `cote` mètres centré en (0, centreZ) : trottoir en dalles, bordure, chaussée,
 * passage piéton, et un fondu vers le transparent sur les bords. L'emprise de l'immeuble reste vide : la cave est dessous.
 */
export function sol({ cote, centreZ, emprise, rue }) {
  const r = hasard(61);
  const px = 1536, m = px / cote;
  const X = (x) => (x + cote / 2) * m, Z = (z) => (z - centreZ + cote / 2) * m;
  return texture(toile(px, px, (x, l, h) => {
    // Le trottoir : des dalles de 60 cm.
    x.fillStyle = rgb(178, 172, 162);
    x.fillRect(0, 0, l, h);
    const dalle = 0.6 * m;
    for (let a = 0; a < l; a += dalle) for (let b = 0; b < h; b += dalle) {
      x.fillStyle = gris(165 + r() * 25, 0.35);
      x.fillRect(a + 1, b + 1, dalle - 2, dalle - 2);
    }
    grain(x, l, h, r, 40000, 0.1);
    // La chaussée, la bordure en granit, le caniveau.
    x.fillStyle = rgb(62, 63, 66);
    x.fillRect(0, Z(rue.z0), l, (rue.z1 - rue.z0) * m);
    for (let i = 0; i < 60000; i++) {
      x.fillStyle = gris(r() < 0.5 ? 30 : 120, r() * 0.25);
      x.fillRect(r() * l, Z(rue.z0) + r() * (rue.z1 - rue.z0) * m, 2, 2);
    }
    x.fillStyle = rgb(150, 148, 144);
    x.fillRect(0, Z(rue.z0) - 0.22 * m, l, 0.22 * m);
    x.fillStyle = rgb(48, 48, 50);
    x.fillRect(0, Z(rue.z0), l, 0.35 * m);
    // La ligne du milieu, en tirets, et un passage piéton.
    const zm = Z((rue.z0 + rue.z1) / 2);
    x.fillStyle = gris(225, 0.85);
    for (let a = 0; a < l; a += 6 * m) x.fillRect(a, zm - 0.07 * m, 3 * m, 0.14 * m);
    for (let k = 0; k < 7; k++) x.fillRect(X(rue.passage) + k * 0.9 * m, Z(rue.z0 + 0.6), 0.5 * m, (rue.z1 - rue.z0 - 1.2) * m);
    // L'ombre portée au pied des façades, très douce.
    const d = x.createLinearGradient(0, Z(0), 0, Z(0) + 0.8 * m);
    d.addColorStop(0, gris(40, 0.35));
    d.addColorStop(1, gris(40, 0));
    x.fillStyle = d;
    x.fillRect(0, Z(0), l, 0.8 * m);
    // Le trou de la cave.
    x.clearRect(X(emprise.x0), Z(emprise.z0), (emprise.x1 - emprise.x0) * m, (emprise.z1 - emprise.z0) * m);
    // Le fondu sur les bords : le sol s'arrête sans bord net.
    x.globalCompositeOperation = "destination-in";
    const f = x.createRadialGradient(X(0), Z(-6), cote * 0.22 * m, X(0), Z(-6), cote * 0.5 * m);
    f.addColorStop(0, gris(0, 1));
    f.addColorStop(1, gris(0, 0));
    x.fillStyle = f;
    x.fillRect(0, 0, l, h);
    x.globalCompositeOperation = "source-over";
  }), { repete: false });
}

/**
 * Le sol du local (23 déc. 2026) : parquet en lames, carrelage, béton ciré, moquette, tomettes. Toile claire, teintée
 * par la couleur lue sur les photos. Tuile de 2 m.
 */
export function revetement(type) {
  const r = hasard(71);
  return texture(toile(512, 512, (x, l, h) => {
    x.fillStyle = gris(235);
    x.fillRect(0, 0, l, h);
    if (type === "parquet") {
      // Lames de 16 cm sur 1 à 1,6 m, décalées, avec leur veinage.
      const ll = l / 12.5;
      for (let i = 0; i < 13; i++) {
        let y = -r() * 200;
        while (y < h) {
          const lg = 250 + r() * 160;
          x.fillStyle = gris(200 + r() * 50);
          x.fillRect(i * ll, y, ll, lg);
          for (let k = 0; k < 5; k++) {
            x.fillStyle = gris(120, 0.08 + r() * 0.08);
            x.fillRect(i * ll + r() * ll, y, 1 + r() * 2, lg);
          }
          x.fillStyle = gris(90, 0.55);
          x.fillRect(i * ll, y, ll, 2);
          y += lg;
        }
        x.fillStyle = gris(90, 0.5);
        x.fillRect(i * ll, 0, 1.5, h);
      }
    } else if (type === "carrelage" || type === "tomettes") {
      const n = type === "tomettes" ? 12 : 4;
      const c = l / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        x.fillStyle = gris(type === "tomettes" ? 190 + r() * 60 : 228 + r() * 20);
        x.fillRect(i * c + 2, j * c + 2, c - 4, c - 4);
      }
      x.fillStyle = gris(150, 0.9);
      for (let i = 0; i <= n; i++) { x.fillRect(i * c - 2, 0, 4, h); x.fillRect(0, i * c - 2, l, 4); }
      grain(x, l, h, r, 5000, 0.06);
    } else if (type === "moquette") {
      grain(x, l, h, r, 60000, 0.12);
    } else {
      // Le béton ciré : des nuages doux, quelques joints de dalle.
      for (let i = 0; i < 60; i++) {
        const g = x.createRadialGradient(r() * l, r() * h, 0, r() * l, r() * h, 40 + r() * 120);
        const v = r() < 0.5 ? 200 : 255;
        g.addColorStop(0, gris(v, 0.12));
        g.addColorStop(1, gris(v, 0));
        x.fillStyle = g;
        x.fillRect(0, 0, l, h);
      }
      grain(x, l, h, r, 12000, 0.06);
      x.fillStyle = gris(140, 0.5);
      x.fillRect(0, h / 2, l, 2);
      x.fillRect(l / 2, 0, 2, h);
    }
  }));
}

/** Les rangées de produits sur une étagère : des boîtes et des flacons de couleurs, vus de face. Toile de 1 m. */
export function rayon() {
  const r = hasard(83);
  return texture(toile(256, 64, (x, l, h) => {
    x.clearRect(0, 0, l, h);
    let px = 2;
    while (px < l - 6) {
      const lb = 6 + r() * 16, hb = 18 + r() * 42;
      x.fillStyle = rgb(60 + r() * 190, 60 + r() * 170, 60 + r() * 170);
      x.fillRect(px, h - hb, lb, hb);
      x.fillStyle = gris(255, 0.25);
      x.fillRect(px + 1, h - hb + 3, lb - 2, 3);
      px += lb + 1 + r() * 3;
    }
  }), { repete: true });
}
