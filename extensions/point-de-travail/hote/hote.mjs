// Le petit programme du Mac (17 déc. 2026) : il dit à l'extension quelle app est au premier plan, ce qu'un navigateur
// ne voit pas seul. Firefox (ou Chrome) le lance quand l'extension démarre et l'arrête avec elle ; rien ne sort de l'ordi.
// Lecture par `lsappinfo` (outil de macOS, sans autorisation à donner). Protocole « native messaging » : chaque message
// est un JSON précédé de sa longueur sur 4 octets.
// 18 déc. 2026 : la caméra. L'extension envoie { camera: true | false } ; on ouvre ou on ferme Regard.app (regard.swift,
// compilé par installer.sh) et on relaie chacune de ses mesures : { type: "regard", visage, lacet, tangage, yeux }.
// Regard.app est ouverte par `open` (macOS lui donne alors sa propre permission de caméra, ce que Firefox ne transmet
// pas) ; on lui parle par deux tubes nommés : elle écrit ses mesures dans l'un, et s'arrête quand on ferme l'autre.
import { execFile, execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, promises as fsp, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const ICI = dirname(fileURLToPath(import.meta.url));
const REGARD = join(ICI, "Regard.app");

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
    envoyer({ type: "app", app, t });
    derniere = app;
    dernierEnvoi = t;
  }
}

setInterval(tour, 1500);
tour();

// La caméra : une seule Regard.app à la fois, fermée quand l'extension le demande ou quand on part.
let oeil = null; // { entree: FileHandle | null, lecture, tubes: [..] }
const tube = (nom) => join(tmpdir(), `klocka-regard-${process.pid}-${nom}`);

function fermerOeil() {
  if (!oeil) return;
  const o = oeil;
  oeil = null;
  o.lecture?.destroy();
  o.entree?.close().catch(() => {});
  o.ferme = true;
  for (const t of o.tubes) rmSync(t, { force: true });
}

async function camera(allumer) {
  if (!allumer) return fermerOeil();
  if (oeil) return;
  if (!existsSync(REGARD)) {
    envoyer({ type: "regard", erreur: "Programme du regard absent : relancer hote/installer.sh" });
    return;
  }
  const entree = tube("entree"), sortie = tube("sortie");
  try {
    for (const t of [entree, sortie]) {
      rmSync(t, { force: true });
      execFileSync("/usr/bin/mkfifo", [t]);
    }
  } catch {
    envoyer({ type: "regard", erreur: "Le programme du regard ne se lance pas" });
    return;
  }
  const o = { entree: null, lecture: null, tubes: [entree, sortie], ferme: false };
  oeil = o;
  spawn("/usr/bin/open", ["-n", "-g", "-j", "-a", REGARD, "--stdin", entree, "--stdout", sortie], { stdio: "ignore" })
    .on("error", () => envoyer({ type: "regard", erreur: "Le programme du regard ne se lance pas" }));
  // Les deux bouts s'ouvrent quand l'app ouvre les siens.
  o.lecture = createReadStream(sortie);
  o.lecture.on("error", () => {});
  o.lecture.on("close", () => { if (oeil === o) fermerOeil(); });
  createInterface({ input: o.lecture }).on("line", (ligne) => {
    try {
      envoyer({ type: "regard", ...JSON.parse(ligne), t: Date.now() });
    } catch { /* ligne illisible : on passe */ }
  });
  try {
    const fh = await fsp.open(entree, "w");
    if (o.ferme) fh.close().catch(() => {});
    else o.entree = fh;
  } catch { /* l'app n'a pas démarré */ }
}

// Les messages de l'extension : longueur sur 4 octets, puis le JSON.
let tampon = Buffer.alloc(0);
process.stdin.on("data", (morceau) => {
  tampon = Buffer.concat([tampon, morceau]);
  while (tampon.length >= 4) {
    const n = tampon.readUInt32LE(0);
    if (tampon.length < 4 + n) break;
    const corps = tampon.subarray(4, 4 + n);
    tampon = tampon.subarray(4 + n);
    try {
      const m = JSON.parse(corps.toString());
      if (typeof m?.camera === "boolean") camera(m.camera);
    } catch { /* message illisible */ }
  }
});
// L'extension ferme le canal : on s'arrête, la caméra avec.
const partir = () => { camera(false); process.exit(0); };
process.stdin.on("end", partir);
process.stdin.on("error", partir);
