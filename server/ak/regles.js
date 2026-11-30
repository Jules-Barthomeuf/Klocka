// Les règles de conduite des assistants (30 nov. 2026, Jules : « il faut donner à l'IA des règles génériques qu'on veut
// qu'elle suive pour répondre, pas essayer de mapper chaque cas possible »). Elles sont dans regles.json, avec leur raison
// et leur date ; seules les règles validées par Jules entrent dans les consignes : le chat de l'assistant (et donc
// l'extension), le rangement des notes, la correction d'une carte, la réponse proposée dans l'extension. Le fichier se
// relit dès qu'il change, sans redémarrer.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const CHEMIN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'regles.json');
let lu = { regles: [], modifie: -1 };

/** Toutes les règles du fichier, validées ou non. */
export function regles() {
  try {
    const modifie = fs.statSync(CHEMIN).mtimeMs;
    if (modifie !== lu.modifie) lu = { regles: JSON.parse(fs.readFileSync(CHEMIN, 'utf8')).regles || [], modifie };
  } catch { /* illisible un instant : la dernière version lue */ }
  return lu.regles;
}

/** Pure : le bloc des règles validées, à mettre dans une consigne ; vide s'il n'y en a aucune. */
export function reglesPourConsigne(liste = regles()) {
  const v = (Array.isArray(liste) ? liste : []).filter((r) => r?.etat === 'validee' && r.titre && r.texte);
  if (!v.length) return '';
  return `\n\nRÈGLES DE CONDUITE (fixées par l'équipe : elles passent avant tes habitudes, et valent aussi pour les cas qu'elles ne citent pas)\n${v.map((r, i) => `${i + 1}. ${r.titre} ${r.texte}`).join('\n')}\n`;
}
