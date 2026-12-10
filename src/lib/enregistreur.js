// Un seul enregistreur rrweb par onglet (10 déc. 2026) : la visite du client (src/lib/suivi-visite.js) et l'écran en
// direct du simulateur (src/lib/suivi-visite.js, src/lib/suivi-simulateur.js) s'y abonnent. Deux `record` en même temps
// se marchent dessus ; un seul, partagé, décrit la page à tous ceux qui écoutent. Il s'arrête quand plus personne n'écoute.

const abonnes = new Set();
let arret = null;
let demarrage = null;

async function lancer() {
  if (arret) return true;
  if (demarrage) return demarrage;
  demarrage = (async () => {
    try {
      const { record } = await import("rrweb");
      arret = record({
        emit(e) { for (const f of abonnes) { try { f(e); } catch { /* un abonné qui casse ne coupe pas les autres */ } } },
        maskInputOptions: { password: true },
        sampling: { mousemove: 80, scroll: 150, input: "last" },
        recordCanvas: false,
        collectFonts: false,
      }) || null;
      return !!arret;
    } catch {
      arret = null;
      return false;
    } finally {
      demarrage = null;
    }
  })();
  return demarrage;
}

function couper() {
  try { arret?.(); } catch { /* déjà arrêté */ }
  arret = null;
}

/** S'abonne aux événements de la page ; rend de quoi se désabonner. Le premier abonné lance l'enregistreur. */
export async function abonner(f) {
  abonnes.add(f);
  const ok = await lancer();
  if (!ok) abonnes.delete(f);
  return () => {
    abonnes.delete(f);
    if (!abonnes.size) couper();
  };
}

/** Une image complète de la page, pour un lecteur qui arrive en cours de route. */
export async function instantane() {
  if (!arret) return;
  try { const { record } = await import("rrweb"); record.takeFullSnapshot(); } catch { /* la prochaine demande réessaiera */ }
}
