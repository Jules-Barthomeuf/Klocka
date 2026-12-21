// Rend les poses du chat en PNG (planche d'aperçu) et fabrique les icônes de l'extension, sans dépendance.
//   node extensions/chat-pixel/outils/apercu.mjs [dossier-de-sortie-de-la-planche]
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.join(ici, "..");
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(racine, "sprite.js"), "utf8"), ctx);
const CP = ctx.ChatPixel;

const TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloc(type, data) {
  const t = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const brut = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(brut, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc("IHDR", ihdr), bloc("IDAT", zlib.deflateSync(brut)), bloc("IEND", Buffer.alloc(0))]);
}

function image(w, h, fond) {
  const d = new Uint8ClampedArray(w * h * 4);
  if (fond) for (let i = 0; i < w * h; i++) d.set(fond, i * 4);
  return { w, h, d };
}
function colle(img, sp, ox, oy, k, sx = 0, sy = 0, sw = sp.w, sh = sp.h) {
  for (let y = 0; y < sh * k; y++) {
    for (let x = 0; x < sw * k; x++) {
      const s = ((sy + Math.floor(y / k)) * sp.w + sx + Math.floor(x / k)) * 4;
      const a = sp.rgba[s + 3] / 255;
      if (!a) continue;
      const t = ((oy + y) * img.w + ox + x) * 4;
      for (let c = 0; c < 3; c++) img.d[t + c] = img.d[t + c] * (1 - a) + sp.rgba[s + c] * a;
      img.d[t + 3] = Math.max(img.d[t + 3], sp.rgba[s + 3]);
    }
  }
}

// Planche : chaque pose, sur fond clair et sur fond sombre.
const sortie = process.argv[2];
if (sortie) {
  const poses = [
    ["assis", {}], ["assis", { regard: -1 }], ["assis", { yeux: "plisses", bouche: "ouverte" }], ["assis", { yeux: "heureux" }],
    ["debout", { pas: 0 }], ["debout", { pas: 1 }], ["debout", { pas: 2 }], ["debout", { pas: 3 }],
    ["couche", {}], ["allonge", {}], ["etire", { yeux: "plisses", bouche: "ouverte" }], ["dort", { t: 3 }],
  ];
  const k = 5, cols = 4, cw = CP.W * k + 10, ch = CP.H * k + 10;
  for (const [nom, fond] of [["clair", [245, 244, 240, 255]], ["sombre", [32, 33, 38, 255]]]) {
    const img = image(cols * cw, Math.ceil(poses.length / cols) * ch, fond);
    poses.forEach(([p, e], i) => colle(img, CP.dessiner(p, e), (i % cols) * cw + 5, Math.floor(i / cols) * ch + 5, k));
    fs.writeFileSync(path.join(sortie, `planche-${nom}.png`), png(img.w, img.h, img.d));
  }
}

// Icônes : la tête du chat assis.
const tete = CP.dessiner("assis", {});
const cadre = { x: 13, y: 2, w: 22, h: 22 };
fs.mkdirSync(path.join(racine, "images"), { recursive: true });
for (const taille of [16, 32, 48, 128]) {
  const img = image(taille, taille, null);
  const k = Math.max(1, Math.floor(taille / cadre.w));
  const vu = Math.min(cadre.w, Math.floor(taille / k));
  const off = Math.floor((taille - vu * k) / 2);
  const sx = cadre.x + Math.floor((cadre.w - vu) / 2);
  colle(img, tete, off, off, k, sx, cadre.y + Math.floor((cadre.h - vu) / 2), vu, vu);
  fs.writeFileSync(path.join(racine, "images", `chat-${taille}.png`), png(taille, taille, img.d));
}
console.log("ok");
