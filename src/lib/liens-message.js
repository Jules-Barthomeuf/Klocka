// Les liens dans une réponse de l'assistant (1er déc. 2026, Jules : « La lettre d'intention est enregistrée en PDF. Tu
// peux la télécharger depuis la page Offres : /Offres?loi=… ; ce lien, on ne peut pas cliquer dessus, il ne sert à rien.
// Je veux soit un bouton, soit le lien cliquable »). Une adresse de Klocka (« /Offres?loi=… ») devient un bouton qui
// ouvre la page ; une adresse web (« https://… ») un lien. La ponctuation qui suit n'en fait pas partie.

const INTERNE = /(^|[\s(«"'])(\/[A-Z][A-Za-z0-9]*(?:\?[^\s)»"'<>]*)?)/g;
const EXTERNE = /https?:\/\/[^\s<>"«»]+/g;
const FIN = /[.,;:!?)\]]+$/;

/** Pure : le texte coupé en morceaux : { texte } ou { lien, interne, libelle }. */
export function decouperLiens(texte) {
  const t = String(texte || "");
  const trouves = [];
  for (const m of t.matchAll(EXTERNE)) {
    const brut = m[0].replace(FIN, "");
    trouves.push({ debut: m.index, fin: m.index + brut.length, lien: brut, interne: false, libelle: brut });
  }
  for (const m of t.matchAll(INTERNE)) {
    const debut = m.index + m[1].length;
    const brut = m[2].replace(FIN, "");
    if (trouves.some((x) => debut >= x.debut && debut < x.fin)) continue;
    const page = brut.slice(1).split("?")[0];
    trouves.push({ debut, fin: debut + brut.length, lien: brut, interne: true, libelle: `Ouvrir ${page}` });
  }
  trouves.sort((a, b) => a.debut - b.debut);
  const morceaux = [];
  let i = 0;
  for (const x of trouves) {
    if (x.debut > i) morceaux.push({ texte: t.slice(i, x.debut) });
    morceaux.push({ lien: x.lien, interne: x.interne, libelle: x.libelle });
    i = x.fin;
  }
  if (i < t.length) morceaux.push({ texte: t.slice(i) });
  return morceaux;
}
