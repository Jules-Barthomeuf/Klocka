#!/usr/bin/env node
// L'explorateur du terrain d'entraînement (16 déc. 2026, Jules : « un assistant qui apprend l'app en essayant ; aucune
// règle propre au prix, au loyer ou à un écran »). Il ouvre une page du terrain comme un utilisateur, découvre seul ses
// vues (étapes, onglets, panneaux) en cliquant, puis essaie chaque champ : relève tout, modifie, enregistre, relit après
// rechargement, compare, restaure, vérifie la restauration, à l'écran et dans la base du terrain. La carte en sort
// générée (.entrainement/carte/<nom>.json et .md), jamais écrite à la main.
//
//   node scripts/entrainement/explorer.mjs dossier            (le terrain doit tourner : terrain.mjs serveur)
//   node scripts/entrainement/explorer.mjs dossier --vues     découvre les vues seulement, sans rien modifier
//
// Garde-fous, quels que soient l'écran et le bouton :
//   - le navigateur ne joint que cette machine ; le serveur du terrain, lui, ne sort pas (garde.mjs) ;
//   - aucun DELETE ne part ; pendant la découverte des vues, aucune écriture ne part (POST, PUT, PATCH coupés) ;
//   - un bouton dont le nom dit envoyer, supprimer, valider, archiver (et leurs voisins) n'est jamais cliqué ;
//   - une boîte de confirmation est toujours refusée.
/* global document, window, sessionStorage, localStorage, HTMLInputElement -- code passé au navigateur par Playwright */
import { chromium } from '../../node_modules/playwright-core/index.mjs';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DEPOT = path.resolve(new URL('../..', import.meta.url).pathname);
const T = path.join(DEPOT, '.entrainement');
const PAGE = 'http://localhost:5174';
const nom = process.argv[2] || 'dossier';
const vuesSeules = process.argv.includes('--vues');
const SORTIE = path.join(T, 'carte');
fs.mkdirSync(SORTIE, { recursive: true });

// Les mots des boutons qui agissent pour de bon : jamais cliqués, sur aucun écran.
export const INTERDIT = /envoy|supprim|valid|archiv|abandon|retir|signe|signer|yousign|publi|restaur|assign|dupliq|connect|efface|vider|rejet|refus|confirm|cl[oô]tur|mettre en vente|mettre en ligne|partag|lien public|pr[ée]sentation|voir comme|import|d[ée]pos|ajout|cr[ée]e|nouveau|nouvelle|g[ée]n[ée]r|lancer|relancer|analyser|r[ée]dig|pr[ée]par|t[ée]l[ée]charg|export|copier|dicter|micro|appel|rejouer|d[ée]lier|lier|quitter|d[ée]connex|mauvaise|bonne r[ée]ponse|suivant|pr[ée]c[ée]dent|annuler|r[ée]tablir|tout voir|fermer les/i;
// Les écritures qui ne sont que de la lecture (ouvrir un dossier, un battement de présence, un journal) : ignorées dans
// le relevé des enregistrements.
const BRUIT = /\/(ouvert|vue|pouls|journal|erreur-ecran|abonnement|liens-auto|record-equipe|conversations)(\b|\/|$)/;

const db = new Database(path.join(T, 'data', 'klocka.db'), { readonly: true, fileMustExist: true });
const meta = (cle) => { const r = db.prepare('select value from meta where key = ?').get(cle); if (!r) return null; try { return JSON.parse(r.value); } catch { return r.value; } };
const ligne = (entite, champ, valeur) => db.prepare(`select data from records where entity = ? and json_extract(data, '$.${champ}') = ?`).get(entite, valeur);
const dealId = (() => { try { return meta('terrain_deal_id'); } catch { return null; } })() || db.prepare("select json_extract(data,'$.deal_id') d from records where entity='Deal' and json_extract(data,'$.terrain') = 1").get()?.d;
const deal = () => JSON.parse(ligne('Deal', 'deal_id', dealId).data);
const projet = () => { const p = deal().projet_id; const r = p ? db.prepare("select data from records where entity='Project' and id = ?").get(p) : null; return r ? JSON.parse(r.data) : null; };
const RACINES = { dossier: `/Dossiers?deal_id=${dealId}`, projet: () => `/AdminProjets?id=${deal().projet_id}` };
const racine = typeof RACINES[nom] === 'function' ? RACINES[nom]() : RACINES[nom];

// --- La base : ce qui a changé entre deux relevés, chemin par chemin ---------------------------------------------------
const HORODATAGES = /(^|\.)(updated_date|maj_[a-z_]*|[a-z_]*_le|le|suivi|derniere_vue|vu_par|consultations|lu_par|ouvert_par)(\.|$)/;
function aplatir(o, pre = '', out = {}) {
  if (o && typeof o === 'object' && !Array.isArray(o)) { for (const [k, v] of Object.entries(o)) aplatir(v, pre ? `${pre}.${k}` : k, out); return out; }
  if (Array.isArray(o) && o.length && o.every((x) => x && typeof x === 'object')) { o.forEach((v, i) => aplatir(v, `${pre}[${i}]`, out)); return out; }
  out[pre] = JSON.stringify(o);
  return out;
}
const releveBase = () => ({ ...aplatir(deal(), 'dossier'), ...aplatir(projet() || {}, 'projet') });
function ecartsBase(a, b) {
  const cles = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...cles].filter((k) => a[k] !== b[k] && !HORODATAGES.test(k)).map((k) => ({ chemin: k, avant: a[k] ?? null, apres: b[k] ?? null }));
}

// --- Le navigateur -------------------------------------------------------------------------------------------------------
const navigateur = await chromium.launch();
const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fr-FR' });
await ctx.addCookies([{ name: 'klocka_session', value: fs.readFileSync(path.join(T, 'jeton.txt'), 'utf8').trim(), domain: 'localhost', path: '/' }]);
// Chaque ouverture repart du même écran : rien de la visite d'avant (dernière vue, onglet choisi) ne reste.
await ctx.addInitScript(() => { try { sessionStorage.clear(); localStorage.clear(); } catch { /* rien */ } });
await ctx.addInitScript(() => { window.WebSocket = class { constructor() { setTimeout(() => this.onerror?.(new Event('error')), 10); } send() {} close() {} }; });
let ecrituresPermises = false;
const ecritures = [];
await ctx.route('**/*', (r) => {
  const q = r.request();
  const u = new URL(q.url());
  if (!['localhost', '127.0.0.1'].includes(u.hostname) && !/^(data|blob):/.test(q.url())) return r.abort();
  const m = q.method();
  if (m === 'DELETE') return r.abort();
  if (u.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH'].includes(m)) {
    // Le bruit (présence, « dernière vue », dossier ouvert) ne part jamais : il changerait l'écran d'ouverture.
    if (BRUIT.test(u.pathname)) return r.abort();
    if (!ecrituresPermises) return r.abort();
    ecritures.push(`${m} ${u.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')}`);
  }
  return r.continue();
});
const page = await ctx.newPage();
// Quitter la page pour la recharger : oui. Toute autre confirmation : non.
page.on('dialog', (d) => (d.type() === 'beforeunload' ? d.accept() : d.dismiss()).catch(() => {}));
const erreursPage = [];
page.on('pageerror', (e) => erreursPage.push(e.message));

const attendre = (ms) => page.waitForTimeout(ms);
async function calme() { await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); await attendre(350); }

/** Ferme ce qui recouvre la page (une fenêtre d'accueil, une nouveauté) par sa croix. */
async function degager() {
  for (let i = 0; i < 4; i += 1) {
    const ferme = await page.evaluate(() => {
      const d = [...document.querySelectorAll('[role=dialog], [aria-modal=true]')].find((x) => x.getBoundingClientRect().width > 0);
      if (!d) return 'rien';
      const b = [...d.querySelectorAll('button')].find((x) => /^(fermer|close|×|✕)$/i.test((x.getAttribute('aria-label') || x.innerText || '').trim()) || /fermer/i.test(x.getAttribute('aria-label') || ''));
      if (b) { b.click(); return true; }
      return false;
    });
    if (ferme === 'rien') return;
    if (!ferme) { await page.keyboard.press('Escape').catch(() => {}); return; }
    await attendre(300);
  }
}

async function ouvrir() {
  for (let essai = 0; ; essai += 1) {
    try { await page.goto('about:blank'); await page.goto(PAGE + racine, { waitUntil: 'domcontentloaded' }); break; } catch (e) { if (essai >= 3) throw e; await attendre(800); }
  }
  await calme(); await attendre(900); await degager();
}

// Ce qui se lit dans le navigateur : les boutons de navigation, les champs, le texte de la vue.
const OUTILS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > -5000; };
  const txt = (e) => (e.getAttribute('aria-label') || e.innerText || e.title || '').replace(/\\s+/g, ' ').trim();
  const horsPage = (e) => !!e.closest('[data-voix], nav a, header nav, [role=dialog] [aria-label*="assistant" i]');
  // Le chat : un bloc qui porte une zone de saisie et un bouton Envoyer ou Dicter.
  const dansChat = (e) => { for (let p = e, i = 0; p && i < 6; i += 1, p = p.parentElement) { if ([...p.querySelectorAll('button')].some((b) => /^(envoyer|dicter)/i.test(txt(b)))) return true; } return false; };
  const libelleDe = (el) => {
    const propre = el.getAttribute('aria-label') || '';
    if (propre && !/^modifier\\b/i.test(propre) && !/^cliquer/i.test(propre)) return propre;
    for (let p = el.parentElement, i = 0; p && i < 5; i += 1, p = p.parentElement) {
      const cands = [...p.querySelectorAll('label, span, p, div, dt, th, td, h3, h4, legend, strong')]
        .filter((x) => x !== el && !x.contains(el) && !el.contains(x) && x.children.length <= 2 && vis(x))
        .map((x) => (x.innerText || '').replace(/\\s+/g, ' ').trim())
        .filter((t) => t.length >= 2 && t.length <= 60 && /[a-zA-Zéèà]/.test(t) && !/^[\\d\\s.,€%+−-]+$/.test(t));
      if (cands.length) return cands[0];
    }
    return (propre || '').replace(/^modifier\\s*/i, '') || el.getAttribute('placeholder') || el.name || '?';
  };
  const parent = (el) => { const c = []; for (let p = el; p && p !== document.body; p = p.parentElement) { const i = p.parentElement ? [...p.parentElement.children].indexOf(p) : 0; c.unshift(p.tagName + i); } return c.join('>'); };
  return {
    navigation() {
      return [...document.querySelectorAll('button, [role=tab]')].map((b, i) => [b, i]).filter(([b]) => vis(b) && !b.disabled && !horsPage(b) && !dansChat(b))
        .map(([b, i]) => ({ texte: txt(b), role: b.getAttribute('role') || '', exp: b.getAttribute('aria-expanded'), i }))
        .filter((b) => b.texte && b.texte.length <= 40 && !/^modifier\\b|cliquer pour modifier/i.test(b.texte));
    },
    champs() {
      const out = [];
      const vus = new Set();
      const ajouter = (el, genre) => { if (vus.has(el) || !vis(el) || horsPage(el) || dansChat(el)) return; vus.add(el); out.push({ genre, libelle: libelleDe(el), valeur: genre === 'saisie' || genre === 'curseur' || genre === 'liste' ? el.value : txt(el) === (el.getAttribute('aria-label') || '') ? (el.innerText || '').trim() : (el.innerText || '').trim(), verrouille: !!(el.disabled || el.readOnly || el.getAttribute('aria-disabled') === 'true'), titre: el.getAttribute('title') || el.getAttribute('aria-label') || '', indice: el.getAttribute('placeholder') || '', type: el.type || '', cle: parent(el) }); };
      document.querySelectorAll('input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=search]), textarea').forEach((e) => { if (!/recherch|search|message|demand/i.test(e.placeholder || '')) ajouter(e, 'saisie'); });
      document.querySelectorAll('select').forEach((e) => ajouter(e, 'liste'));
      document.querySelectorAll('input[type=range]').forEach((e) => ajouter(e, 'curseur'));
      document.querySelectorAll('[role=switch], input[type=checkbox]').forEach((e) => ajouter(e, 'bascule'));
      document.querySelectorAll('button, [role=button], [data-editable]').forEach((e) => { const t = (e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || ''); if (/^\\s*(modifier|cliquer pour modifier)|\\bmodifier\\b/i.test(t)) ajouter(e, 'au clic'); });
      document.querySelectorAll('[contenteditable=true]').forEach((e) => ajouter(e, 'texte'));
      return out;
    },
    // Ce qui dit où l'on est : l'adresse et les contrôles marqués actifs (étape, onglet, panneau ouvert).
    cleVue() {
      const actifs = [...document.querySelectorAll('button, [role=tab], a, [role=button]')].filter((e) => vis(e) && !horsPage(e) && !dansChat(e) && (
        (e.getAttribute('aria-current') && e.getAttribute('aria-current') !== 'false') || e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true' || e.getAttribute('data-state') === 'active' || e.getAttribute('aria-expanded') === 'true'))
        .map((e) => txt(e).slice(0, 40)).sort();
      return location.pathname + location.search + ' | ' + actifs.join(' · ');
    },
    texte() {
      const main = document.querySelector('main') || document.body;
      return (main.innerText || '').split('\\n').map((l) => l.replace(/\\s+/g, ' ').trim()).filter(Boolean);
    },
  };
})()`;
const outils = (methode, ...args) => page.evaluate(([src, m, a]) => (0, eval)(src)[m](...a), [OUTILS, methode, args]);

/** Clique le bouton de navigation n° i parmi ceux qui portent ce texte (dans l'ordre de la page). */
async function cliquerNav(pas) {
  const n = await page.evaluate(([src, p]) => {
    const o = (0, eval)(src);
    const cands = o.navigation().filter((b) => b.texte === p.texte);
    const cible = cands[Math.min(p.rang, cands.length - 1)];
    if (!cible) return false;
    const el = [...document.querySelectorAll('button, [role=tab]')][cible.i];
    el.scrollIntoView({ block: 'center' });
    // Un panneau déjà ouvert le reste : recliquer le refermerait.
    if (el.getAttribute('aria-expanded') !== 'true') el.click();
    return true;
  }, [OUTILS, pas]);
  if (n) { await calme(); await attendre(300); }
  return n;
}
async function allerA(chemin) { await ouvrir(); for (const pas of chemin) if (!(await cliquerNav(pas))) return false; return true; }

// --- 1. Les vues : on clique tout ce qui navigue, sans rien écrire --------------------------------------------------------
async function decouvrir() {
  ecrituresPermises = false;
  await ouvrir();
  // Le sujet exploré : son identifiant doit rester dans l'adresse (le dossier seul, pas la page projet où il mène).
  const sujet = dealId;
  const dansSujet = () => page.url().includes(sujet);
  const vues = [];
  const cles = new Set();
  const ajouterVue = async (chemin) => {
    const cle = await outils('cleVue');
    if (cles.has(cle)) return false;
    cles.add(cle);
    if (!dansSujet()) return true; // vue hors du sujet : connue, pas gardée, mais on part d'elle pour en trouver d'autres
    vues.push({ chemin, nom: chemin.map((p) => p.texte).join(' › ') || "À l'ouverture", cle });
    process.stdout.write(`  vue : ${vues.at(-1).nom}  [${cle.split(' | ')[1]}]\n`);
    return true;
  };
  const aExplorer = [[]];
  await ajouterVue([]);
  const essayes = new Set();
  while (aExplorer.length && vues.length < 40) {
    const chemin = aExplorer.shift();
    if (chemin.length >= 3) continue;
    await allerA(chemin);
    const boutons = (await outils('navigation')).filter((b) => !INTERDIT.test(b.texte) && !/\.(pdf|docx?|xlsx?|pptx?|png|jpe?g|webp)$/i.test(b.texte) && !/^(voir |options|plus d'actions|ia$|twenty)/i.test(b.texte)
      // Un bouton qui porte un chiffre choisit une valeur (une année, un taux) : c'est un champ, pas une vue.
      && !/\d/.test(b.texte));
    const rangs = {};
    let ici = await outils('cleVue');
    for (const b of boutons) {
      const rang = (rangs[b.texte] = (rangs[b.texte] ?? -1) + 1);
      const cleB = `${b.texte}#${rang}`;
      if (essayes.has(cleB)) continue;
      essayes.add(cleB);
      if ((await outils('cleVue')) !== ici) { await allerA(chemin); }
      const pas = { texte: b.texte, rang };
      if (!(await cliquerNav(pas))) continue;
      await degager();
      const apres = await outils('cleVue');
      if (apres === ici) continue;
      const nouveau = await ajouterVue([...chemin, pas]);
      if (nouveau) aExplorer.push([...chemin, pas]);
      await allerA(chemin);
      ici = await outils('cleVue');
    }
  }
  return vues;
}

// --- 2. Les champs : modifier, enregistrer, relire, comparer, restaurer --------------------------------------------------
/** Une valeur voisine, du même genre : un nombre bouge d'un pas, un texte reçoit un mot. */
function voisine(brut, champ) {
  const s = String(brut ?? '');
  const n = Number(s.replace(/[\s\u00a0\u202f€%]/g, '').replace(',', '.'));
  if (champ.type === 'date' || /^\d{4}-\d{2}-\d{2}$/.test(s)) return '2031-01-15';
  if (s.trim() !== '' && Number.isFinite(n)) {
    const pas = Math.abs(n) >= 1000 ? Math.round(Math.abs(n) * 0.05 / 100) * 100 || 100 : Math.abs(n) >= 20 ? 1 : 0.5;
    return String(+(n + pas).toFixed(2));
  }
  return s.trim() ? `${s} (essai)` : '12';
}

/** Ouvre le champ s'il s'ouvre au clic, et rend l'élément où l'on écrit (ou null). */
async function editeur(champ) {
  const h = await page.evaluateHandle(([src, cle, genre]) => {
    const o = (0, eval)(src);
    void o;
    const parCle = (c) => {
      const tous = [...document.querySelectorAll('input, textarea, select, button, [role=button], [role=switch], [data-editable], [contenteditable=true]')];
      return tous.find((e) => { const ch = []; for (let p = e; p && p !== document.body; p = p.parentElement) { const i = p.parentElement ? [...p.parentElement.children].indexOf(p) : 0; ch.unshift(p.tagName + i); } return ch.join('>') === c; }) || null;
    };
    const el = parCle(cle);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    if (genre !== 'au clic') return el;
    el.click();
    return 'clic';
  }, [OUTILS, champ.cle, champ.genre]);
  const v = await h.jsonValue().catch(() => null);
  if (v === null) return null;
  if (v === 'clic') {
    await attendre(250);
    const f = await page.evaluateHandle(() => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) ? a : a?.isContentEditable ? a : null; });
    return (await f.jsonValue().catch(() => null)) === null && !(await f.asElement()) ? null : f.asElement();
  }
  return h.asElement();
}

async function lireEditeur(el) { return el.evaluate((e) => (e.isContentEditable ? e.innerText : e.value)); }
async function ecrireEditeur(el, valeur, champ) {
  if (champ.genre === 'curseur') {
    await el.evaluate((e, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, valeur);
    return;
  }
  if (champ.genre === 'liste') { await el.selectOption(valeur).catch(() => {}); return; }
  await el.click({ clickCount: 3 }).catch(() => {});
  await el.fill(String(valeur)).catch(async () => { await page.keyboard.press('Meta+A'); await page.keyboard.type(String(valeur)); });
  await page.keyboard.press('Enter').catch(() => {});
  await el.evaluate((e) => e.blur?.()).catch(() => {});
}

/** Un bouton Enregistrer visible dans la vue : on le clique (c'est le seul bouton d'action permis, et seulement ici). */
async function enregistrerSiBesoin() {
  const fait = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /^enregistrer$/i.test((x.innerText || '').trim()) && !x.disabled && x.getBoundingClientRect().width > 0);
    if (b) { b.click(); return true; }
    return false;
  });
  if (fait) await calme();
  return fait;
}

const valeurDe = (champs, c) => champs.find((x) => x.cle === c.cle)?.valeur ?? champs.find((x) => x.libelle === c.libelle && x.genre === c.genre)?.valeur ?? null;
const lignesChangees = (a, b) => { const A = new Set(a); const B = new Set(b); return { parties: a.filter((l) => !B.has(l)), venues: b.filter((l) => !A.has(l)) }; };

/** Toutes les vues demandées : un seul rechargement, puis les clics de chacune depuis l'écran courant ; un clic qui
 * ne trouve pas son bouton repart de l'ouverture. */
async function releverVues(vues) {
  const r = {};
  await ouvrir();
  for (const v of vues) {
    let ok = true;
    for (const pas of v.chemin) if (!(await cliquerNav(pas))) { ok = false; break; }
    if (!ok || !v.chemin.length) await allerA(v.chemin);
    r[v.nom] = { lignes: await texteStable(), champs: await outils('champs') };
  }
  return r;
}

/** Le texte de la vue quand il ne bouge plus : deux lectures identiques à 700 ms d'écart (6 s au plus). */
async function texteStable() {
  let avant = await outils('texte');
  for (let i = 0; i < 8; i += 1) {
    await attendre(700);
    const apres = await outils('texte');
    if (apres.join('\n') === avant.join('\n')) return apres;
    avant = apres;
  }
  return avant;
}

async function essayer(vue, champ, vues, reference, volatiles) {
  const res = { libelle: champ.libelle, indice: champ.indice || null, genre: champ.genre, vue: vue.nom, chemin: vue.chemin.map((p) => p.texte), valeur: champ.valeur, verrouille: champ.verrouille, titre: champ.titre };
  if (champ.verrouille) return { ...res, etat: 'verrouillé' };
  // Un sous-panneau entre dans les relevés le temps de son champ.
  if (!vues.some((v) => v.nom === vue.nom)) { reference = { ...reference, ...(await releverVues([vue])) }; vues = [...vues, vue]; }
  ecrituresPermises = true;
  ecritures.length = 0;
  const baseAvant = releveBase();
  await allerA(vue.chemin);
  let el = await editeur(champ);
  if (!el) { ecrituresPermises = false; return { ...res, etat: 'ne s\'ouvre pas' }; }
  const brut = await lireEditeur(el);
  const nouvelle = champ.genre === 'bascule' ? null : voisine(brut, champ);
  if (champ.genre === 'bascule') await el.click(); else await ecrireEditeur(el, nouvelle, champ);
  await calme();
  const ecranTout = (await outils('champs'));
  const affichee = valeurDe(ecranTout, champ);
  const sauve = await enregistrerSiBesoin();
  await attendre(1200); await calme();
  res.ecritures = [...new Set(ecritures)];
  res.essai = { avant: brut, ecrit: nouvelle, affiche: affichee, bouton_enregistrer: sauve };
  // Relire après rechargement : toutes les vues, pour voir ce qui bouge avec lui.
  ecrituresPermises = false;
  const apres = await releverVues(vues);
  const baseApres = releveBase();
  res.base = ecartsBase(baseAvant, baseApres);
  const ici = apres[vue.nom];
  res.apres_rechargement = ici ? valeurDe(ici.champs, champ) : null;
  res.garde = res.base.length > 0 && res.apres_rechargement !== champ.valeur;
  res.force = res.base.some((e) => /forc/i.test(e.chemin));
  res.suit = [];
  for (const v of vues) {
    const d = lignesChangees(reference[v.nom].lignes, apres[v.nom].lignes);
    const parties = d.parties.filter((l) => !volatiles.has(l));
    const venues = d.venues.filter((l) => !volatiles.has(l));
    if (parties.length || venues.length) res.suit.push({ vue: v.nom, avant: parties.slice(0, 12), apres: venues.slice(0, 12) });
  }
  // Restaurer : la même voie, la valeur d'avant ; puis vérifier à l'écran et dans la base.
  ecrituresPermises = true;
  await allerA(vue.chemin);
  el = await editeur(champ);
  if (el) {
    if (champ.genre === 'bascule') await el.click(); else await ecrireEditeur(el, brut, champ);
    await calme(); await enregistrerSiBesoin(); await attendre(1200); await calme();
  }
  ecrituresPermises = false;
  const restes = ecartsBase(baseAvant, releveBase());
  // Le relevé d'après restauration, sur les vues qui avaient bougé : la vérification ; les autres gardent leur référence.
  const touchees = vues.filter((v) => v.nom === vue.nom || res.suit.some((s) => s.vue === v.nom));
  const verif = { ...reference, ...(await releverVues(touchees)) };
  const ecartsEcran = touchees.flatMap((v) => { const d = lignesChangees(reference[v.nom].lignes, verif[v.nom].lignes); return [...d.parties, ...d.venues].filter((l) => !volatiles.has(l)).map((l) => `${v.nom} : ${l}`); });
  res.restauration = { ecran: ecartsEcran.length === 0, ecarts_ecran: ecartsEcran.slice(0, 8), base: restes.length === 0, restes: restes.slice(0, 10) };
  res.reference_suivante = verif;
  res.etat = !el ? 'restauration impossible' : res.garde ? 'modifiable' : res.base.length ? 'enregistré, affichage inchangé' : 'non enregistré';
  return res;
}

// --- 3. La carte, en JSON puis en français ------------------------------------------------------------------------------
function carteLisible(carte) {
  const L = [`# Carte apprise : ${carte.page}`, '', `Générée le ${carte.le} par scripts/entrainement/explorer.mjs, sur le terrain d'entraînement (base séparée, aucune sortie).`, ''];
  L.push(`## Les vues trouvées (${carte.vues.length})`, '');
  for (const v of carte.vues) L.push(`- ${v.nom || 'À l\'ouverture'}${v.chemin.length ? ` : ${v.chemin.join(' → ')}` : ''}`);
  const groupes = { modifiable: [], 'enregistré, affichage inchangé': [], 'non enregistré': [], verrouillé: [], autres: [] };
  for (const c of carte.champs) (groupes[c.etat] || groupes.autres).push(c);
  const suitTexte = (c) => c.suit.filter((s) => s.vue !== c.vue || s.apres.length > 1).map((s) => `${s.vue} (${s.apres.slice(0, 3).join(' ; ')})`).join(' · ');
  L.push('', `## Champs modifiables (${groupes.modifiable.length})`, '');
  for (const c of groupes.modifiable) {
    L.push(`- **${c.libelle}**${c.indice ? ` (${c.indice})` : ""} — ${c.vue} — chemin : ${c.chemin.length ? c.chemin.join(' → ') : 'visible à l\'ouverture'}${c.genre === 'au clic' ? ' → clic sur la valeur' : ''}`);
    L.push(`  - essai : ${c.essai?.avant ?? '?'} → ${c.essai?.ecrit ?? '?'}, relu ${c.apres_rechargement ?? '?'} ; ${c.force ? 'valeur forcée (remplace un calcul)' : 'valeur saisie'} ; en base : ${c.base.slice(0, 3).map((e) => e.chemin).join(', ') || 'rien'}`);
    const s = suitTexte(c);
    if (s) L.push(`  - change avec lui : ${s}`);
    L.push(`  - restauré : écran ${c.restauration?.ecran ? 'oui' : 'NON'}, base ${c.restauration?.base ? 'oui' : `NON (${c.restauration?.restes.map((e) => e.chemin).slice(0, 3).join(', ')})`}`);
  }
  for (const [titre, cle] of [['Enregistrés mais affichés pareil', 'enregistré, affichage inchangé'], ['Modifiés à l\'écran mais jamais enregistrés', 'non enregistré'], ['Verrouillés', 'verrouillé'], ['Pas testés', 'autres']]) {
    L.push('', `## ${titre} (${groupes[cle].length})`, '');
    for (const c of groupes[cle]) L.push(`- **${c.libelle}** — ${c.vue}${c.etat && cle === 'autres' ? ` : ${c.etat}` : ''}${c.essai ? ` (essai ${c.essai.avant} → ${c.essai.ecrit}, relu ${c.apres_rechargement})` : ''}`);
  }
  const calcules = new Map();
  for (const c of groupes.modifiable) for (const s of c.suit) for (const l of s.apres) if (!carte.champs.some((x) => x.valeur && l.includes(x.valeur))) calcules.set(`${s.vue} : ${l}`, [...(calcules.get(`${s.vue} : ${l}`) || []), c.libelle]);
  L.push('', `## Valeurs calculées vues bouger (${calcules.size})`, '');
  for (const [l, par] of [...calcules].slice(0, 80)) L.push(`- ${l} ← ${[...new Set(par)].join(', ')}`);
  return L.join('\n');
}

console.log(`[explorer] ${nom} : ${PAGE}${racine}`);
const vues = await decouvrir();
const carte = { page: nom, le: new Date().toISOString(), racine, vues: vues.map((v) => ({ nom: v.nom, chemin: v.chemin.map((p) => p.texte), pas: v.chemin })), champs: [] };
if (process.argv.includes('--compter')) {
  const r = await releverVues(vues);
  for (const v of vues) console.log(`  ${v.nom} : ${r[v.nom].champs.length} champ(s) — ${r[v.nom].champs.map((c) => `${c.libelle} [${c.genre}]`).join(' · ').slice(0, 400)}`);
} else if (!vuesSeules) {
  console.log('[explorer] relevé de référence (deux fois, pour écarter ce qui bouge seul)');
  // Les relevés de contrôle : les vues principales (une étape, un onglet) ; leurs sous-panneaux ont leurs champs testés,
  // mais ce qu'ils montrent en plus n'est que graphique.
  const controle = vues.filter((v) => v.chemin.length <= 1);
  const ref1 = await releverVues(controle);
  const ref2 = await releverVues(controle);
  const volatiles = new Set();
  for (const v of controle) { const d = lignesChangees(ref1[v.nom].lignes, ref2[v.nom].lignes); [...d.parties, ...d.venues].forEach((l) => volatiles.add(l)); }
  let reference = ref2;
  const vusChamps = new Set();
  const seulement = process.env.SEULEMENT ? new RegExp(process.env.SEULEMENT, 'i') : null;
  let restants = Number(process.env.MAX) || Infinity;
  for (const v of vues) {
    if (seulement && !seulement.test(v.nom)) continue;
    const champsVue = v.chemin.length <= 1 ? ref2[v.nom].champs : (await releverVues([v]))[v.nom].champs;
    for (const c of champsVue) {
      // Le même libellé, du même genre, déjà essayé (ici ou dans une autre vue) : noté comme visible ici aussi.
      const cle = `${c.libelle}|${c.genre}|${c.indice || ''}`;
      const deja = carte.champs.find((x) => `${x.libelle}|${x.genre}|${x.indice || ''}` === cle);
      if (deja) { if (deja.vue !== v.nom && !(deja.aussi ||= []).includes(v.nom)) deja.aussi.push(v.nom); else (deja.doublons = (deja.doublons || 0) + 1); continue; }
      if (vusChamps.has(cle)) continue;
      vusChamps.add(cle);
      if (restants-- <= 0) break;
      process.stdout.write(`  ${new Date().toTimeString().slice(0, 8)} champ ${carte.champs.length + 1} : ${v.nom} › ${c.libelle} (${c.genre}) … `);
      let r;
      try { r = await essayer(v, c, controle, reference, volatiles); if (r.reference_suivante) { reference = r.reference_suivante; delete r.reference_suivante; } } catch (e) { r = { libelle: c.libelle, genre: c.genre, vue: v.nom, chemin: v.chemin.map((p) => p.texte), etat: `erreur : ${String(e.message).slice(0, 120)}`, suit: [], base: [] }; }
      ecrituresPermises = false;
      carte.champs.push(r);
      process.stdout.write(`${r.etat}\n`);
      fs.writeFileSync(path.join(SORTIE, `${nom}.json`), JSON.stringify(carte, null, 1));
    }
  }
}
carte.erreurs_page = [...new Set(erreursPage)].slice(0, 20);
fs.writeFileSync(path.join(SORTIE, `${nom}.json`), JSON.stringify(carte, null, 1));
fs.writeFileSync(path.join(SORTIE, `${nom}.md`), carteLisible(carte));
console.log(`[explorer] carte : .entrainement/carte/${nom}.md (${carte.vues.length} vues, ${carte.champs.length} champs)`);
await navigateur.close();
db.close();
