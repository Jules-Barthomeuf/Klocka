// Plus de crédit chez Anthropic (16 oct. 2026, Jules : « à la place de ce message, mets : Désolé je n'ai plus
// de crédits ! :( »). L'API répond 400 « Your credit balance is too low… » ; la personne qui parle à AK ne lit
// pas ce JSON, elle lit une phrase.

export const MESSAGE_SANS_CREDIT = "Désolé je n'ai plus de crédits ! :(";

/** Pure : l'erreur vient-elle d'un compte Anthropic sans crédit ? */
export const estSansCredit = (e) => /credit balance is too low/i.test(String(e?.message ?? e ?? ''));

// Les autres pannes de l'IA (1er déc. 2026, Jules, sur une conversation du jour : « Impossible : 401 {"type":"error",
// "error":{"type":"authentication_error","message":"invalid x-api-key"}…} ») : une phrase aussi, jamais le JSON.
export const MESSAGE_CLE_REFUSEE = "L'assistant est indisponible pour le moment : l'accès à l'IA est refusé. Prévenez Jules si cela dure.";
export const MESSAGE_LIMITE = "L'assistant est en pause : la limite de dépense de l'IA est atteinte. Jules peut la relever.";
export const MESSAGE_SURCHARGE = "L'IA est surchargée en ce moment : réessayez dans une minute.";
export const MESSAGE_PANNE_IA = "L'IA n'a pas répondu : réessayez dans un instant.";

/** Pure : une erreur renvoyée par l'API du modèle, reconnue à son statut ou à son JSON (« 401 {"type":"error",…} »). */
const brut = (e) => String(e?.message ?? e ?? '');
const statutIA = (e) => {
  const m = brut(e).match(/^(\d{3})\s*\{\s*"type"\s*:\s*"error"/);
  return m ? Number(m[1]) : null;
};

/** Pure : le texte à montrer pour une erreur : une phrase pour toute panne de l'IA, sinon le message tel quel. */
export function messagePourLaPersonne(e) {
  if (estSansCredit(e)) return MESSAGE_SANS_CREDIT;
  const t = brut(e);
  const statut = statutIA(e);
  if (/invalid x-api-key|authentication_error|permission_error/i.test(t) || statut === 401 || statut === 403) return MESSAGE_CLE_REFUSEE;
  if (/enforced_spend_limit_reached|spend limit/i.test(t)) return MESSAGE_LIMITE;
  if (/overloaded_error/i.test(t) || statut === 529 || statut === 429) return MESSAGE_SURCHARGE;
  if (statut) return MESSAGE_PANNE_IA;
  return t;
}

/** Pure : l'erreur vient-elle de l'IA elle-même (la phrase se montre seule, sans « Impossible : ») ? */
export const estPanneIA = (e) => estSansCredit(e) || statutIA(e) != null || /invalid x-api-key|authentication_error|overloaded_error|enforced_spend_limit_reached/i.test(brut(e));
