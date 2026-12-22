// La voix de Klock (22 déc. 2026, Jules : « Mets Callirrhoe stp et juste moins rapide »). Callirrhoe est une voix de Google
// (Text-to-Speech, Chirp 3 HD) : le serveur lui envoie le texte d'une réponse et renvoie le son au navigateur.
// Payant au-delà du palier gratuit (1 million de caractères par mois, puis 30 $ le million, accord de Jules le 22 déc.) ;
// chaque appel est compté sous « voix de Klock » au prix plein, palier gratuit ignoré, pour ne rien sous-estimer.
// Sans clé ou sans le service ouvert sur le projet Google, la route répond 503 et le navigateur reprend sa propre voix.
// Le « moins rapide » est fait par le navigateur (src/lib/voix-haute.js) : le son de Google arrive à sa vitesse normale.

import crypto from 'node:crypto';

export const VOIX_GOOGLE = { languageCode: 'fr-FR', name: 'fr-FR-Chirp3-HD-Callirrhoe' };
export const MODELE_TTS = 'google-tts-chirp3-hd';
const PRIX_USD_PAR_CARACTERE = 30 / 1_000_000;
// Google refuse plus de 5 000 octets par demande ; le navigateur envoie des morceaux de 600 caractères environ.
export const TEXTE_MAX = 1500;

const cle = () => (process.env.GOOGLE_TTS_CLE || process.env.GOOGLE_MAPS_SERVEUR || '').trim();
export const voixGooglePossible = () => !!cle();

/** Pure : le texte à faire dire, sans espaces en trop et borné. */
export function texteVoix(brut) {
  return String(brut ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXTE_MAX);
}

/** Pure : ce que coûte un texte au prix plein, en dollars. */
export const coutVoix = (texte) => String(texte || '').length * PRIX_USD_PAR_CARACTERE;

// Le même texte redemandé (le haut-parleur sous une réponse, l'essai des réglages) ne se repaie pas : 40 sons gardés.
const CACHE_MAX = 40;
const cache = new Map();
const empreinte = (texte) => crypto.createHash('sha1').update(texte).digest('hex');

/**
 * Le son MP3 d'un texte, en base64. `appeler` remplace fetch dans les tests.
 * Rend { audio, nouveau } ; nouveau dit si Google a été appelé (et donc payé).
 */
export async function direAvecCallirrhoe(texte, { appeler = fetch } = {}) {
  const t = texteVoix(texte);
  if (!t) throw Object.assign(new Error('Texte vide.'), { status: 400 });
  if (!cle()) throw Object.assign(new Error("La voix de Google n'est pas réglée sur ce serveur."), { status: 503 });
  const id = empreinte(t);
  if (cache.has(id)) {
    const audio = cache.get(id);
    cache.delete(id); cache.set(id, audio);
    return { audio, nouveau: false };
  }
  const rep = await appeler(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(cle())}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: { text: t }, voice: VOIX_GOOGLE, audioConfig: { audioEncoding: 'MP3' } }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await rep.json().catch(() => ({}));
  if (!rep.ok || !data.audioContent) {
    // Le message de Google dit ce qui manque (service fermé sur le projet, clé restreinte) ; jamais la clé elle-même.
    const raison = String(data?.error?.message || `Google a répondu ${rep.status}`).slice(0, 200);
    throw Object.assign(new Error(raison), { status: 503 });
  }
  cache.set(id, data.audioContent);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return { audio: data.audioContent, nouveau: true };
}

export const viderCacheVoix = () => cache.clear();
