// Cmd + K ouvre l'assistant (28 nov. 2026, Jules : « mets aussi la possibilité d'ouvrir l'extension en faisant cmd k »,
// puis « ça ne fait rien, je n'arrive pas à le mettre en place ») : Firefox garde Cmd + K pour sa recherche et ne le
// laisse pas à une extension. C'est donc la page (WhatsApp Web, Gmail, Google Chat) qui l'écoute, avant le site et avant
// Firefox, et demande au fond d'ouvrir l'assistant. Option + K reste le raccourci du navigateur, partout.
// Dans un mail en cours d'écriture, Gmail garde Cmd + K pour « insérer un lien ».
// Firefox et Safari parlent `browser`, Chrome `chrome` : le même code pour les trois.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const ecritUnMail = (cible) => location.hostname === "mail.google.com" && !!cible?.closest?.('[contenteditable="true"], textarea, input');
  window.addEventListener("keydown", (e) => {
    if (e.key?.toLowerCase() !== "k" || e.altKey || e.shiftKey) return;
    if (!(navigator.platform.startsWith("Mac") ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)) return;
    if (ecritUnMail(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    Promise.resolve(api.runtime.sendMessage({ quoi: "ouvrir" })).catch(() => {});
  }, true);
})();
