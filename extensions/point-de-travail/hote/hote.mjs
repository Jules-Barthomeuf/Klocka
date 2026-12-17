// Le petit programme du Mac (17 déc. 2026) : il dit à l'extension quelle app est au premier plan, ce qu'un navigateur
// ne voit pas seul. Firefox (ou Chrome) le lance quand l'extension démarre et l'arrête avec elle ; rien ne sort de l'ordi.
// Lecture par `lsappinfo` (outil de macOS, sans autorisation à donner). Protocole « native messaging » : chaque message
// est un JSON précédé de sa longueur sur 4 octets.
import { execFile } from "node:child_process";

const envoyer = (msg) => {
  const corps = Buffer.from(JSON.stringify(msg));
  const tete = Buffer.alloc(4);
  tete.writeUInt32LE(corps.length, 0);
  process.stdout.write(Buffer.concat([tete, corps]));
};

const lire = (args) => new Promise((ok) => execFile("/usr/bin/lsappinfo", args, { timeout: 2000 }, (err, out) => ok(err ? "" : String(out))));

async function appAuPremierPlan() {
  const asn = (await lire(["front"])).trim();
  if (!asn) return null;
  const info = await lire(["info", "-only", "name", asn]);
  const m = /"LSDisplayName"="([^"]*)"/.exec(info);
  return m ? m[1] : null;
}

let derniere = undefined;
let dernierEnvoi = 0;
async function tour() {
  const app = await appAuPremierPlan();
  const t = Date.now();
  if (app !== derniere || t - dernierEnvoi > 5000) {
    envoyer({ app, t });
    derniere = app;
    dernierEnvoi = t;
  }
}

setInterval(tour, 1500);
tour();
// L'extension ferme le canal : on s'arrête.
process.stdin.on("end", () => process.exit(0));
process.stdin.on("error", () => process.exit(0));
process.stdin.resume();
