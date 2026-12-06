// La valeur d'une case lue dans une pièce, coupée en deux pour un tableau (5 déc. 2026, Jules : « mets en place ce que tu
// as dit » ; la colonne Valeur recopiait des phrases entières du bail) : la réponse courte d'abord, le reste de la phrase
// en gris dessous. Par le code seul, sans appel au modèle : une valeur qu'on ne sait pas couper proprement reste entière.
// Lu par le tableau des pièces de l'Analyse (src/components/preanalyse/AnalysePieces.jsx).

const COURTE = 48;
const maj = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const propre = (t) => String(t || '').replace(/^[\s:;,.–-]+/, '').trim();

/** Pure : { court, detail } ; `detail` vaut null quand la valeur tient d'un trait. */
export function valeurCourte(v) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return { court: '', detail: null };
  // « OUI : loyer assujetti à la TVA… » → « Oui », puis le reste.
  const oui = t.match(/^(oui|non)\b\s*[:,.–-]?\s*(.*)$/i);
  if (oui) {
    const reste = propre(oui[2]);
    return { court: maj(oui[1].toLowerCase()), detail: reste ? maj(reste) : null };
  }
  if (t.length <= COURTE) return { court: t, detail: null };
  // Un montant en tête : « 22 500 € soit 3 mois… » → « 22 500 € », puis le reste.
  const montant = t.match(/^\d{1,3}(?:[\s\u202F.]\d{3})*(?:,\d+)?\s?(?:k€|M€|€)(?:\s*(?:\/\s*an|\/\s*mois|par an|par mois|HT|HC|TTC))*/i);
  if (montant) {
    const reste = propre(t.slice(montant[0].length));
    return { court: montant[0].trim(), detail: reste ? maj(reste) : null };
  }
  // « Bail commercial 3/6/9 soumis aux articles… » : la nature, puis le cadre.
  const cadre = t.match(/^(.{6,40}?)\s+((?:soumis|soumise|régi|régie|conformément)\b.+)$/i);
  if (cadre) return { court: cadre[1].trim(), detail: maj(cadre[2].trim()) };
  // Sinon, la première proposition, jusqu'à la première virgule ou au premier point-virgule (pas au point : « L. 145-1 »).
  const coupe = t.match(/^(.{6,60}?)\s*(?:;|,)\s+(.{12,})$/);
  if (coupe) return { court: coupe[1].trim(), detail: maj(coupe[2].trim()) };
  return { court: t, detail: null };
}
