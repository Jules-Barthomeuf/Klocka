import moment from "moment";

// Les mots du bandeau de synthèse et de l'historique d'un projet (BandeauSynthese.jsx, 22 déc. 2026). Pur.

/** Pure : « 6 ans 3 mois » d'après des années décimales ; « — » sans échéance. */
export function bailRestant(annees) {
  if (annees == null || !Number.isFinite(annees)) return "—";
  const mois = Math.round(annees * 12);
  if (mois <= 0) return "Échu";
  const a = Math.floor(mois / 12), m = mois % 12;
  return [a ? `${a} an${a > 1 ? "s" : ""}` : "", m ? `${m} mois` : ""].filter(Boolean).join(" ");
}

const enEuros = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? String(v ?? "—") : `${Math.round(Number(v)).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} €`);
/** Pure : une valeur de l'historique, lisible (« 42 000 € », « 31/03/2030 », « vide »). */
export function valeurHistorique(v, genre) {
  if (v == null || v === "") return "vide";
  if (genre === "euros") return enEuros(v);
  if (genre === "date") { const m = moment(v, [moment.ISO_8601, "DD/MM/YYYY"], true); return m.isValid() ? m.format("DD/MM/YYYY") : String(v); }
  return String(v);
}

