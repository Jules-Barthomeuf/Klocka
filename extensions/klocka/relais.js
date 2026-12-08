// Entre Klocka et l'extension (8 déc. 2026, Jules : préparer une offre dans Yousign). Posé sur les pages de Klocka seulement :
// il dit que l'extension est là, et passe au fond la demande de « Qui signe ? ». Rien d'autre ne traverse.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  document.documentElement.dataset.klockaYousign = "1";
  window.addEventListener("message", async (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.klocka !== "yousign:preparer") return;
    const s = e.data.signataire || {};
    let r;
    try {
      r = await api.runtime.sendMessage({ quoi: "yousign:preparer", loi_id: String(e.data.loi_id || ""), signataire: { prenom: String(s.prenom || ""), nom: String(s.nom || ""), email: String(s.email || "") } });
    } catch { r = { error: "L'extension a été rechargée : recharge cette page, puis recommence." }; }
    window.postMessage({ klocka: "yousign:reponse", ...(r?.error ? { error: r.error } : { ok: true }) }, location.origin);
  });
})();
