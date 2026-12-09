// Entre Klocka et l'extension (8 déc. 2026, Jules : préparer une offre dans Yousign). Posé sur les pages de Klocka seulement :
// il dit que l'extension est là, et passe au fond la demande de « Qui signe ? », puis ce que fait le pilote et sa réponse, pour une
// mission que l'extension a lancée elle-même. Rien d'autre ne traverse.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  document.documentElement.dataset.klockaYousign = "1";
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || !["mission:etape", "mission:fin"].includes(m?.klocka)) return;
    const t = (v, n) => String(v ?? "").slice(0, n);
    api.runtime.sendMessage({ quoi: m.klocka, id: t(m.id, 60), etat: t(m.etat, 12), texte: t(m.texte, 4000), suites: Array.isArray(m.suites) ? m.suites.slice(0, 4).map((s) => t(s, 60)) : [], memoire: t(m.memoire, 1500), retour: m.retour === true }).catch(() => {});
  });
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
