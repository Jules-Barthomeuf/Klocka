// La veille du clone (18 déc. 2026, Jules) : sans IA, toutes les 10 secondes. Chaque ligne écrite réveille Claude Code ouvert
// dans VS Code (outil Monitor) ; tant qu'elle n'écrit rien, rien n'est consommé.
//   FEEDBACK <id> · <auteur> · <remarque>   une remarque nouvelle dans le Feedback en ligne
//   REPONSE <id> · <oui|non|autre> · <texte> Jules a répondu à une proposition dans la plateforme
//   MISE_EN_LIGNE <n>                         13 h ou 20 h (Paris), des corrections faites attendent la mise en ligne
//   MODELE_3D <dealId> · <en ligne|local> · <n> captures · <titre>   l'équipe demande l'immeuble réaliste d'un dossier
//   VISITE_3D <projetId> · <en ligne|local> · <n> photos · <titre>    l'équipe demande la visite virtuelle d'un projet
//   VISITE_3D <projetId> · <en ligne|local> · modification · <titre> · <message>   l'équipe écrit dans le chat de la visite
//   COPRO_3D <projetId> · <en ligne|local> · <n> photos · <titre>     l'équipe demande l'immeuble 3D de l'onglet Copropriété
// Usage : node scripts/veille-clone.mjs   (CLONE_SOURCE=http://localhost:3001 pour lire le Feedback local)
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = Object.fromEntries(fs.readFileSync(path.join(racine, '.env'), 'utf8').split('\n').map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const secret = process.env.KLOCKA_SEED_KEY || env.KLOCKA_SEED_KEY;
if (!secret) { console.log('ERREUR clé KLOCKA_SEED_KEY absente du .env'); process.exit(1); }
const cle = crypto.createHmac('sha256', secret).update('klocka-clone-feedback-v1').digest('hex');
const SOURCE = process.env.CLONE_SOURCE || 'https://klocka-fra.onrender.com';
const LOCAL = process.env.CLONE_LOCAL || 'http://localhost:3001';
const ETAT = path.join(racine, 'server', 'data', 'clone-veille.json');
const HEURES = ['13:00', '20:00'];

const lire = () => { try { return JSON.parse(fs.readFileSync(ETAT, 'utf8')); } catch { return {}; } };
const ecrire = (e) => fs.writeFileSync(ETAT, JSON.stringify(e, null, 2));
const court = (t, n = 220) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const demander = async (url, corps = null) => {
  const r = await fetch(url, corps ? { method: 'POST', headers: { 'x-klocka-clone': cle, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) } : { headers: { 'x-klocka-clone': cle } });
  if (!r.ok) throw new Error(`${r.status}`);
  const j = await r.json();
  return j.data || j;
};
const heureParis = () => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date());
const jourParis = () => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date());

const etat = lire();
etat.depuis ||= new Date().toISOString(); // au premier lancement, seules les remarques à venir
ecrire(etat);
const dites = new Set();
let panneSignalee = false;

for (;;) {
  try {
    const { remarques = [] } = await demander(`${SOURCE}/api/clone/feedbacks?depuis=${encodeURIComponent(etat.depuis)}`);
    for (const r of remarques) {
      // La carte « je regarde » tout de suite dans la plateforme, avant que Claude ait lu (18 déc. 2026, Jules).
      await demander(`${LOCAL}/api/clone/propositions`, { attente: true, remarque_id: r.id, remarque: r.contenu, auteur: r.nom || r.par || null }).catch(() => {});
      console.log(`FEEDBACK ${r.id} · ${r.nom || r.par || 'anonyme'} · ${court(r.contenu)}${r.page ? ` · page ${r.page}` : ''}${r.capture ? ' · capture' : ''}`);
      if (String(r.le) > etat.depuis) etat.depuis = String(r.le);
    }
    if (remarques.length) ecrire(etat);
    panneSignalee = false;
  } catch (e) {
    // La porte n'existe en ligne qu'après une mise en ligne : on le dit une fois, puis on attend.
    if (!panneSignalee) { console.error(`[veille] Feedback en ligne illisible (${e.message})`); panneSignalee = true; }
  }
  try {
    const { propositions = [] } = await demander(`${LOCAL}/api/clone/propositions?reponses=1`);
    for (const p of propositions) {
      const k = `${p.id}|${p.reponse?.le}`;
      if (dites.has(k)) continue;
      dites.add(k);
      console.log(`REPONSE ${p.id} · ${p.reponse?.decision} · ${court(p.reponse?.texte || p.probleme)}`);
    }
    // L'immeuble en 3D (22 déc. 2026, Jules) : une demande de modèle réaliste, en ligne ou en local, dite une fois.
    for (const [ou, base] of [['en ligne', SOURCE], ['local', LOCAL]]) {
      const { demandes = [] } = await demander(`${base}/api/clone/immeuble-3d`).catch(() => ({}));
      for (const d of demandes) {
        const k = `3d|${ou}|${d.deal_id}|${d.le}`;
        if (dites.has(k)) continue;
        dites.add(k);
        console.log(`MODELE_3D ${d.deal_id} · ${ou} · ${d.captures.length} captures · ${court(d.titre || '', 80)}`);
      }
      // La visite virtuelle d'un projet (28 déc. 2026, Jules) : l'onglet Visite, photos déposées puis « Lancer ».
      const { demandes: visites = [] } = await demander(`${base}/api/clone/visites`).catch(() => ({}));
      for (const d of visites) {
        const k = `visite|${ou}|${d.projet_id}|${d.maj || d.le}`;
        if (dites.has(k)) continue;
        dites.add(k);
        if (d.type === 'modification') console.log(`VISITE_3D ${d.projet_id} · ${ou} · modification · ${court(d.titre || '', 60)} · ${court(String(d.note || '').replace(/\s+/g, ' '), 160)}`);
        else console.log(`VISITE_3D ${d.projet_id} · ${ou} · ${d.photos.length} photos · ${court(d.titre || '', 80)}`);
      }
      // L'immeuble 3D de l'onglet Copropriété (29 déc. 2026, Jules) : ses photos à lui, à part de la visite.
      const { demandes: copros = [] } = await demander(`${base}/api/clone/copro-3d`).catch(() => ({}));
      for (const d of copros) {
        const k = `copro|${ou}|${d.projet_id}|${d.le}`;
        if (dites.has(k)) continue;
        dites.add(k);
        console.log(`COPRO_3D ${d.projet_id} · ${ou} · ${d.photos.length} photos · ${court(d.titre || '', 80)}`);
      }
    }
    const h = heureParis();
    const moment = HEURES.find((x) => h >= x && h < `${x.slice(0, 3)}${String(Number(x.slice(3)) + 10).padStart(2, '0')}`);
    const k = `${jourParis()} ${moment}`;
    if (moment && etat.derniere_mise_en_ligne !== k) {
      etat.derniere_mise_en_ligne = k;
      ecrire(etat);
      const { propositions: toutes = [] } = await demander(`${LOCAL}/api/clone/propositions`);
      const pretes = toutes.filter((p) => p.etat === 'fait');
      if (pretes.length) console.log(`MISE_EN_LIGNE ${pretes.length}`);
    }
  } catch { /* le serveur local redémarre : on réessaie à la minute suivante */ }
  await new Promise((r) => setTimeout(r, 10_000)); // toutes les 10 s : une lecture légère, sans IA
}
