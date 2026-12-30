// Les images plaquées dans une visite 3D (enseignes, affiches, couvertures, cartons, écrans, façades d'appareils), dessinées
// en HTML et photographiées par le Chrome du Mac : gratuit, local, aucune image prise ailleurs. Voir atelier.py.
//   node scripts/visite-3d/images.mjs <dossier de sortie> [signes.json]
// signes.json : { "<nom>": { "w": px, "h": px, "html": "…" } }, les enseignes propres au local. Les planches (livres, cartons,
// petits, electro, ecrans, drapeaux) servent à toutes les visites ; planches.json dit leur découpe [colonnes, lignes].
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright-core';

const [sortie, fSignes] = process.argv.slice(2);
if (!sortie) { console.log('Usage : images.mjs <dossier de sortie> [signes.json]'); process.exit(1); }
fs.mkdirSync(sortie, { recursive: true });
let g = 11;
const al = () => { g = (g * 16807) % 2147483647; return g / 2147483647; };
const un = (t) => t[Math.floor(al() * t.length)];
const TONS = ['#b3262c', '#1d3f72', '#e0a526', '#1b1c20', '#2f7d5b', '#6a3d8f', '#d8602a', '#e9e4d8', '#3a8fb0', '#8d1f4a', '#c9c2b4', '#0f2e3d'];

function livre() {
  const a = un(TONS), b = un(TONS), clair = ['#e9e4d8', '#c9c2b4', '#e0a526'].includes(a), t = un(['Le dernier été', 'NUIT', 'Atlas', 'Les heures', 'ORAGE', 'Racines', 'L’île', 'VOL. 3', 'VOL. 12', 'Minuit', 'La source', 'SONGES', 'Horizon', 'Cuisine', 'Volcans', 'LIVE']);
  const f = un([
    `<circle cx="50" cy="78" r="${18 + al() * 18}" fill="${b}"/>`,
    `<path d="M0 95 L30 ${50 + al() * 20} L55 88 L78 ${45 + al() * 20} L100 90 V133 H0Z" fill="${b}"/>`,
    `<rect x="12" y="52" width="76" height="52" fill="${b}"/><circle cx="50" cy="78" r="16" fill="${un(TONS)}"/>`,
    Array.from({ length: 6 }, (_, i) => `<rect x="0" y="${50 + i * 10}" width="100" height="5" fill="${b}"/>`).join(''),
    `<ellipse cx="50" cy="72" rx="15" ry="19" fill="${b}"/><path d="M18 120 Q50 75 82 120Z" fill="${b}"/>`]);
  return `<svg viewBox="0 0 100 133" preserveAspectRatio="none" style="width:100%;height:100%;background:${a}">${f}<text x="50" y="27" text-anchor="middle" font-family="${un(['Futura', 'Georgia', 'Avenir Next', 'Arial Black'])}" font-weight="700" font-size="14" fill="${clair ? '#222' : '#fff'}">${t}</text><text x="50" y="126" text-anchor="middle" font-family="Avenir Next" font-size="6.5" fill="${clair ? '#333' : '#ddd'}">${un(['roman', 'bande dessinée', 'édition collector', 'album', 'vinyle', 'poche'])}</text></svg>`;
}
const DESSINS = {
  ventilateur: '<circle cx="50" cy="62" r="24" fill="none" stroke="C" stroke-width="3"/><path d="M50 62 q-4 -20 8 -20 q6 8 -8 20 q20 -4 20 8 q-8 6 -20 -8 q4 20 -8 20 q-6 -8 8 -20 q-20 4 -20 -8 q8 -6 20 8" fill="C"/><path d="M48 86h4v22h12v4H36v-4h12z" fill="C"/>',
  clim: '<rect x="30" y="38" width="40" height="70" rx="5" fill="none" stroke="C" stroke-width="3"/><path d="M36 50h28M36 56h28M36 62h28" stroke="C" stroke-width="3"/><circle cx="50" cy="92" r="4" fill="C"/>',
  aspirateur: '<path d="M62 36 L44 98" stroke="C" stroke-width="4"/><rect x="50" y="44" width="16" height="26" rx="6" fill="C" transform="rotate(16 58 57)"/><rect x="30" y="98" width="30" height="9" rx="3" fill="C"/>',
  cafe: '<path d="M32 40h36v14H46v42h24v12H32z" fill="C"/><path d="M50 66h16v22H50z" fill="none" stroke="C" stroke-width="3"/>',
  portable: '<rect x="26" y="46" width="48" height="34" rx="2" fill="C"/><path d="M18 84h64l4 8H14z" fill="C"/>',
  tele: '<rect x="14" y="46" width="72" height="42" rx="2" fill="C"/><path d="M34 88l-4 10M66 88l4 10" stroke="C" stroke-width="3"/>',
  casque: '<path d="M26 82 V68 a24 24 0 0 1 48 0 V82" fill="none" stroke="C" stroke-width="5"/><rect x="20" y="74" width="13" height="24" rx="5" fill="C"/><rect x="67" y="74" width="13" height="24" rx="5" fill="C"/>',
  telephone: '<rect x="33" y="38" width="34" height="66" rx="5" fill="C"/><rect x="36" y="43" width="28" height="54" fill="#7fb2d9"/>',
};
const dessin = (n, c) => DESSINS[n].replaceAll('"C"', `"${c}"`);
function carton() {
  const [n, nom] = un([['ventilateur', 'Ventilateur'], ['clim', 'Climatiseur mobile'], ['aspirateur', 'Aspirateur balai'], ['cafe', 'Machine à café'], ['portable', 'PC portable 15,6"'], ['tele', 'Téléviseur 4K'], ['clim', 'Rafraîchisseur']]);
  const [f, h, c] = un([['#f3f4f3', '#d8372c', '#3a4248'], ['#f3f4f3', '#d8372c', '#d8372c'], ['#23282f', '#23282f', '#e4e6e8'], ['#c79b66', '#b98a54', '#4a3218'], ['#2360a8', '#1b4c88', '#fff'], ['#eceeed', '#2f7d5b', '#26323a']]);
  const prix = `${un([29, 49, 89, 129, 199, 249, 399, 549])}`;
  return `<svg viewBox="0 0 100 133" preserveAspectRatio="none" style="width:100%;height:100%;background:${f}"><rect width="100" height="20" fill="${h}"/><text x="7" y="14" font-family="Avenir Next" font-weight="800" font-size="9" fill="#fff">${un(['Sélection', 'Confort +', 'Maison', 'Bon plan'])}</text>${dessin(n, c)}<text x="50" y="125" text-anchor="middle" font-family="Avenir Next" font-weight="700" font-size="7" fill="${c}">${nom}</text>${al() < 0.55 ? `<rect x="60" y="24" width="36" height="20" fill="#fff" stroke="#ccc" stroke-width=".5"/><rect x="60" y="24" width="36" height="5" fill="#d8372c"/><text x="78" y="41" text-anchor="middle" font-family="Avenir Next" font-weight="800" font-size="11" fill="#111">${prix}€</text>` : ''}</svg>`;
}
function petit() {
  const n = un(['casque', 'telephone', 'portable', 'casque', 'telephone', 'cafe']), f = un(['#f6f6f4', '#f6f6f4', '#eceeef', '#202328', '#e4572e', '#2f6fae']), sombre = ['#202328', '#e4572e', '#2f6fae'].includes(f);
  return `<svg viewBox="0 0 100 133" preserveAspectRatio="none" style="width:100%;height:100%;background:${f}"><rect x="38" y="6" width="24" height="7" rx="3.5" fill="#0003"/><rect x="0" y="18" width="100" height="10" fill="${un(['#d8372c', '#1b1c20', '#2f7d5b', '#e0a526', '#2f6fae'])}"/>${dessin(n, sombre ? '#fff' : un(['#1b1c20', '#1b1c20', '#5a6068', '#b3262c']))}<path d="M20 118h60M30 124h40" stroke="${sombre ? '#fff9' : '#0006'}" stroke-width="3"/></svg>`;
}
const ELECTRO = {
  lavelinge: (c, s) => `<rect width="100" height="142" fill="${c}"/><rect x="5" y="5" width="28" height="13" rx="1.5" fill="${s}"/><circle cx="48" cy="12" r="6" fill="${s}"/><circle cx="48" cy="12" r="4.4" fill="#d7dadc"/><rect x="60" y="6" width="34" height="11" rx="1" fill="#10151b"/><text x="77" y="14" text-anchor="middle" font-size="7" fill="#7fd6ff" font-family="Menlo">1:28</text><path d="M0 23h100M0 128h100" stroke="#0002"/><circle cx="50" cy="75" r="37" fill="#b6babd"/><circle cx="50" cy="75" r="33" fill="#24282c"/><circle cx="50" cy="75" r="27" fill="url(#v)"/><path d="M30 63 a24 24 0 0 1 22 -14" stroke="#fff8" stroke-width="3" fill="none"/>`,
  microonde: () => `<rect width="100" height="142" fill="#e7e8e8"/><rect y="0" width="100" height="142" fill="#2b2e32"/><rect x="5" y="14" width="66" height="114" rx="3" fill="#0d1013"/><rect x="10" y="26" width="56" height="90" fill="url(#v)"/><rect x="77" y="16" width="18" height="20" fill="#0b2a22"/><circle cx="86" cy="66" r="7" fill="#c9cccf"/><circle cx="86" cy="98" r="7" fill="#c9cccf"/>`,
  four: () => `<rect width="100" height="142" fill="#1b1d20"/><circle cx="18" cy="15" r="6" fill="#c9cccf"/><circle cx="82" cy="15" r="6" fill="#c9cccf"/><rect x="34" y="8" width="32" height="14" fill="#0b1014"/><rect x="10" y="34" width="80" height="5" rx="2" fill="#c9cccf"/><rect x="10" y="48" width="80" height="80" rx="3" fill="url(#v)"/>`,
};
const defs = '<defs><radialGradient id="v" cx=".4" cy=".35"><stop offset="0" stop-color="#5d6b78"/><stop offset=".6" stop-color="#232a31"/><stop offset="1" stop-color="#0e1114"/></radialGradient></defs>';
const electro = (i) => `<svg viewBox="0 0 100 142" preserveAspectRatio="none" style="width:100%;height:100%">${defs}${[() => ELECTRO.lavelinge('#f5f5f3', '#e2e4e5'), () => ELECTRO.lavelinge('#f5f5f3', '#d5d8da'), () => ELECTRO.lavelinge('#3a3d42', '#53575d'), () => ELECTRO.lavelinge('#c9ccce', '#aeb2b5'), ELECTRO.microonde, ELECTRO.four][i % 6]()}</svg>`;
function ecran(i) {
  const [h, m, b, e] = [['#5fa4dc', '#dcebf7', '#2d5676', '#17364e'], ['#f3a45c', '#fbe0b0', '#7a3b4b', '#33203a'], ['#143a63', '#4fa3c7', '#0d2740', '#071626'], ['#79c0e8', '#e5f3e0', '#3f7d45', '#1f4d2b'], ['#1a1030', '#6a3fb0', '#2a1650', '#0d0620'], ['#8ecdf0', '#fff', '#2f8f9e', '#0f5a70']][i % 6];
  const crete = (y, a) => { let d = `M0 100 V${y}`; for (let x = 0; x <= 178; x += 6) d += ` L${x} ${y + Math.sin(x / 19 + i) * a + (al() - 0.5) * a}`; return `${d} V100Z`; };
  return `<svg viewBox="0 0 178 100" preserveAspectRatio="none" style="width:100%;height:100%"><defs><linearGradient id="s${i}" x2="0" y2="1"><stop stop-color="${h}"/><stop offset="1" stop-color="${m}"/></linearGradient></defs><rect width="178" height="100" fill="url(#s${i})"/><circle cx="${40 + i * 17}" cy="24" r="7" fill="#fff8"/><path d="${crete(46, 12)}" fill="${b}" opacity=".6"/><path d="${crete(60, 9)}" fill="${b}"/><path d="${crete(76, 6)}" fill="${e}"/></svg>`;
}
const V = (...c) => `linear-gradient(90deg,${c.map((x, i) => `${x} ${(i * 100) / c.length}% ${((i + 1) * 100) / c.length}%`).join(',')})`;
const H = (...c) => V(...c).replace('90deg', '180deg');
const rond = (c, f) => `radial-gradient(circle closest-side,${c} 58%,transparent 60%),${f}`;
const croix = (c, f) => `linear-gradient(90deg,transparent 30%,${c} 30% 42%,transparent 42%),linear-gradient(180deg,transparent 40%,${c} 40% 60%,transparent 60%),linear-gradient(${f},${f})`;
const DRAPEAUX = [V('#0055a4', '#fff', '#ef4135'), V('#009246', '#fff', '#ce2b37'), H('#000', '#d00', '#ffce00'), H('#aa151b', '#f1bf00', '#f1bf00', '#aa151b'), V('#000', '#fae042', '#ed2939'), H('#ae1c28', '#fff', '#21468b'), rond('#bc002d', 'linear-gradient(#fff,#fff)'), croix('#fecc00', '#006aa7'), croix('#003580', '#fff'), croix('#fff', '#c60c30'), V('#006600', '#ff0000', '#ff0000'), H('#75aadb', '#fff', '#75aadb'), rond('#ffdf00', 'linear-gradient(#009c3b,#009c3b)'), V('#169b62', '#fff', '#ff883e'), H('#ed2939', '#fff', '#ed2939'), V('#ff883e', '#fff', '#009e60')];
const PLANCHES = {
  livres: { c: 10, l: 5, w: 192, h: 256, f: livre }, cartons: { c: 6, l: 4, w: 300, h: 400, f: carton }, petits: { c: 8, l: 4, w: 180, h: 240, f: petit },
  electro: { c: 6, l: 1, w: 320, h: 454, f: electro }, ecrans: { c: 3, l: 2, w: 640, h: 360, f: ecran },
  drapeaux: { c: 8, l: 2, w: 150, h: 100, f: (i) => `<div style="width:100%;height:100%;background:${DRAPEAUX[i]}"></div>` },
};
const nav = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await nav.newPage();
const tirer = async (nom, w, h, html, type) => {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;overflow:hidden;font-family:"Avenir Next",Arial}svg{display:block}</style>${html}`);
  await page.screenshot({ path: path.join(sortie, `${nom}.${type}`), type: type === 'jpg' ? 'jpeg' : 'png', ...(type === 'jpg' ? { quality: 88 } : {}) });
};
const decoupe = {};
for (const [nom, p] of Object.entries(PLANCHES)) {
  const cases = Array.from({ length: p.c * p.l }, (_, i) => `<div style="width:${p.w}px;height:${p.h}px;overflow:hidden">${p.f(i)}</div>`).join('');
  await tirer(nom, p.c * p.w, p.l * p.h, `<div style="display:grid;grid-template-columns:repeat(${p.c},${p.w}px)">${cases}</div>`, 'jpg');
  decoupe[nom] = [p.c, p.l];
}
fs.writeFileSync(path.join(sortie, 'planches.json'), JSON.stringify(decoupe));
const signes = fSignes ? JSON.parse(fs.readFileSync(fSignes, 'utf8')) : {};
for (const [nom, s] of Object.entries(signes)) await tirer(nom, s.w, s.h, s.html, 'jpg');
await nav.close();
console.log(`${Object.keys(decoupe).length} planches, ${Object.keys(signes).length} enseignes dans ${sortie}`);
