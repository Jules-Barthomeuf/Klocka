// Commun aux deux sites : poser un texte dans une case de saisie riche, comme un collage (WhatsApp et Gmail le lisent
// comme si on avait collé), sans jamais appuyer sur Entrée ni sur Envoyer. `remplacer` : le brouillon prend la place de
// ce qui est déjà tapé (WhatsApp) ; sinon il s'écrit en tête, avant la signature et le mail cité (Gmail).
//
// La case se met à jour un instant APRÈS le collage (28 nov. 2026, Jules : le message était bien écrit dans WhatsApp,
// mais l'extension disait « je n'ai pas trouvé la case ») : on laisse passer deux images avant de vérifier, et la
// vérification ne compare que les lettres et les chiffres (WhatsApp change les espaces, les retours et les guillemets).
const lettres = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
// Une page cachée (la fenêtre à part posée par-dessus) ne dessine plus d'images : on n'attend pas plus de 300 ms.
const deuxImages = () => new Promise((ok) => { setTimeout(ok, 300); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 60))); });

globalThis.klockaPoser = async function poser(champ, texte, { remplacer = true } = {}) {
  const selectionner = () => {
    champ.focus();
    const sel = window.getSelection();
    const plage = document.createRange();
    plage.selectNodeContents(champ);
    if (!remplacer) plage.collapse(true);
    sel.removeAllRanges();
    sel.addRange(plage);
  };
  const fin = lettres(texte).slice(-20);
  const pose = () => lettres(champ.innerText).includes(fin);
  // Les retours à la ligne comptent (28 nov. 2026, Jules : « dans WhatsApp, je veux que ça formate bien le message » :
  // le texte arrivait en un bloc) : autant de lignes écrites dans la case que dans le brouillon.
  const nLignes = (t) => String(t || "").split("\n").filter((l) => l.trim()).length;
  const lignesGardees = () => !remplacer || nLignes(champ.innerText) >= nLignes(texte);
  const avant = lettres(champ.innerText);
  selectionner();
  await deuxImages();
  const donnees = new DataTransfer();
  donnees.setData("text/plain", texte);
  champ.dispatchEvent(new ClipboardEvent("paste", { clipboardData: donnees, bubbles: true, cancelable: true }));
  await deuxImages();
  if (pose() && lignesGardees()) return true;
  // Le site n'a pas pris le collage, ou l'a pris en perdant les lignes : on écrit ligne par ligne, à la place de ce qui
  // est dans la case (WhatsApp, Google Chat) ou en tête (Gmail, si rien n'y est encore).
  if (lettres(champ.innerText) !== avant) {
    if (!remplacer) return pose();
    selectionner();
    document.execCommand("delete", false, null);
    await deuxImages();
  }
  selectionner();
  await deuxImages();
  await ecrireLignes(champ, texte);
  return pose();
};

// Ligne par ligne, chaque retour par un « saut de ligne » demandé à l'éditeur, jamais par la touche Entrée (qui
// enverrait le message dans WhatsApp et Google Chat). Un « insertText » d'un texte à plusieurs lignes les perd : les
// éditeurs de ces sites (Lexical pour WhatsApp) n'y voient qu'une ligne. Une image entre deux gestes : l'éditeur suit.
async function ecrireLignes(champ, texte) {
  const lignes = String(texte).replace(/\r/g, "").split("\n");
  for (const [i, ligne] of lignes.entries()) {
    if (i) {
      const saut = new InputEvent("beforeinput", { inputType: "insertLineBreak", bubbles: true, cancelable: true });
      // Un éditeur qui gère le saut lui-même l'annule ; sinon, le navigateur le pose.
      if (champ.dispatchEvent(saut)) document.execCommand("insertLineBreak", false, null) || document.execCommand("insertParagraph", false, null);
      await deuxImages();
    }
    if (ligne) {
      document.execCommand("insertText", false, ligne);
      await deuxImages();
    }
  }
}

// Apprendre de ce qu'on envoie vraiment (28 nov. 2026, Jules) : après un brouillon posé, on guette le message que la
// personne envoie elle-même dans la même conversation. S'il vient de ce brouillon (retouché ou non), sa version envoyée
// part à Klocka, qui apprend ainsi sa façon d'écrire. Un message sans rapport avec le brouillon n'est pas gardé ; on
// cesse de guetter après trente minutes, ou si l'on change de conversation.
const mots = (t) => new Set(String(t || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter((m) => m.length >= 3));
function proches(a, b) {
  const x = mots(a);
  const y = mots(b);
  if (!x.size || !y.size) return false;
  let communs = 0;
  for (const m of x) if (y.has(m)) communs += 1;
  return communs / Math.min(x.size, y.size) >= 0.4;
}
let guet = null;
globalThis.klockaGuetter = function guetter({ envoyes, memeLieu, brouillon, canal, pour, cle }) {
  guet?.arreter();
  const avant = envoyes().length;
  const fin = Date.now() + 30 * 60 * 1000;
  let attente = null;
  const observer = new MutationObserver(() => {
    clearTimeout(attente);
    attente = setTimeout(() => {
      if (Date.now() > fin || !memeLieu()) { guet?.arreter(); return; }
      const liste = envoyes();
      if (liste.length <= avant) return;
      const texte = liste[liste.length - 1];
      guet?.arreter();
      if (texte && proches(texte, brouillon)) (globalThis.browser ?? globalThis.chrome).runtime.sendMessage({ quoi: "envoye", cle, canal, pour, texte, initial: brouillon }).catch?.(() => {});
    }, 700);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  guet = { arreter: () => { observer.disconnect(); clearTimeout(attente); guet = null; } };
};
