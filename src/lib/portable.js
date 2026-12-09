// Le numéro envoyé sur le portable (9 déc. 2026) : relier ce téléphone à son compte, et envoyer un numéro à ses portables
// (server/portable.js). Gratuit : les notifications passent par Apple ou Google.
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

const octets = (b64) => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const memeCle = (sub, cle) => {
  const k = sub?.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k); const b = octets(cle);
  return a.length === b.length && a.every((x, i) => x === b[i]);
};

/** Ce téléphone peut-il recevoir les appels ? (« installee » : ouverte depuis l'écran d'accueil.) */
export function etatDuTelephone() {
  const installee = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const possible = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return { installee, possible, permission: possible ? Notification.permission : "absente" };
}

/** Relie ce téléphone au compte : la permission (dans un geste de la personne), puis l'abonnement gardé par Klocka. */
export async function relierCeTelephone() {
  const { possible } = etatDuTelephone();
  if (!possible) throw new Error("Ce navigateur ne reçoit pas de notifications. Sur iPhone : ajoute Klocka à l'écran d'accueil (Partager > Sur l'écran d'accueil), puis ouvre-la de là.");
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Les notifications sont refusées : autorise-les dans les réglages du téléphone (Notifications > Klocka).");
  const reg = await navigator.serviceWorker.ready;
  const { cle } = await base44.request("GET", "/api/portable");
  let sub = await reg.pushManager.getSubscription();
  if (sub && !memeCle(sub, cle)) { await sub.unsubscribe().catch(() => {}); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(cle) });
  return base44.request("POST", "/api/portable/abonnement", { body: { abonnement: sub.toJSON() } });
}

let ditSansPortable = false;
/** « Appeler » : le numéro part sur ses portables ; rien ne bloque l'appel s'il n'y en a pas. */
export async function numeroAuPortable(telephone, qui = null) {
  if (!telephone) return;
  try {
    const r = await base44.request("POST", "/api/portable/appeler", { body: { telephone, qui } });
    if (r?.envoye) { toast.success("Le numéro est sur ton portable : touche la notification pour appeler."); return r.envoye; }
    else if (!ditSansPortable) {
      ditSansPortable = true;
      toast("Pour recevoir le numéro sur ton portable : ouvre Klocka sur ton téléphone, depuis l'écran d'accueil, et active « Recevoir les appels ».");
    }
  } catch { /* l'appel continue comme avant */ }
  return 0;
}

/** Un numéro du CRM (9 déc. 2026) : sur le téléphone, il appelle ; sur l'ordinateur, il part sur le portable, sinon l'appel
 *  de l'ordinateur comme avant (FaceTime, Lien avec le mobile). */
export async function appelerDepuisLaPage(telephone, qui = null) {
  const tel = String(telephone || "").replace(/[^\d+]/g, "");
  if (!tel) return;
  if (window.matchMedia?.("(pointer: coarse)").matches) { window.location.href = `tel:${tel}`; return; }
  if (!(await numeroAuPortable(telephone, qui))) window.location.href = `tel:${tel}`;
}
