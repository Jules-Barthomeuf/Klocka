// Les réglages des chats : tout passe par chrome.storage.local, que chaque page écoute.
(() => {
  "use strict";
  const DEFAUT = { visible: true, taille: 2, caches: [], maison: 8, mode: "calins" };
  const $ = (id) => document.getElementById(id);
  const stock = chrome.storage.local;
  let r = Object.assign({}, DEFAUT);
  let hote = "";

  // L'aperçu : les deux chats assis qui clignent et battent de la queue ; un clic les fait miauler.
  const CI = globalThis.ChatIllustration;
  if (CI) {
    CI.creer($("venus"), { pose: "assis", robe: "venus" });
    CI.creer($("mouchka"), { pose: "assis", robe: "mouchka" });
  }

  function afficher() {
    $("visible").checked = !!r.visible;
    $("site").checked = !!hote && (r.caches || []).includes(hote);
    $("site").disabled = !hote;
    $("site-libelle").textContent = hote ? `Cacher sur ${hote}` : "Cacher sur ce site";
    for (const b of $("taille").querySelectorAll("button")) b.classList.toggle("actif", Number(b.dataset.v) === Number(r.taille));
    for (const b of $("mode").querySelectorAll("button")) b.classList.toggle("actif", b.dataset.v === r.mode);
  }
  const ecrire = (o) => { Object.assign(r, o); stock.set(o); afficher(); };

  stock.get(DEFAUT, (v) => { r = Object.assign({}, DEFAUT, v); afficher(); });
  chrome.tabs.query({ active: true, currentWindow: true }, (onglets) => {
    try { const u = new URL(onglets[0].url); if (/^https?:|^file:/.test(u.protocol)) hote = u.hostname; } catch (_) { hote = ""; }
    afficher();
  });

  $("visible").addEventListener("change", (ev) => ecrire({ visible: ev.target.checked }));
  $("site").addEventListener("change", (ev) => {
    const caches = new Set(r.caches || []);
    if (ev.target.checked) caches.add(hote); else caches.delete(hote);
    ecrire({ caches: [...caches] });
  });
  $("taille").addEventListener("click", (ev) => { const v = Number(ev.target.dataset && ev.target.dataset.v); if (v) ecrire({ taille: v }); });
  $("mode").addEventListener("click", (ev) => { const v = ev.target.dataset && ev.target.dataset.v; if (v) ecrire({ mode: v }); });
  $("appel").addEventListener("click", () => stock.set({ appel: Date.now(), visible: true }));
  $("croquettes").addEventListener("click", () => stock.set({ croquettes: Date.now(), visible: true }));
  $("coin").addEventListener("click", () => ecrire({ maison: 8 }));
})();
