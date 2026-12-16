import { trouver, visible } from "@/lib/pilote-gestes";
import { aRemplir, champsAgent, phrasePreanalyse } from "@/lib/pilote-reponses";
import { allerEtape, allerPartie, dansLeDossier, ouvrirDossier, ouvrirListe } from "@/lib/pilote-dossier";

// Les tâches lancées depuis l'extension (8 déc. 2026, Jules : « on voit exactement comment il clique dans chaque écran, et ensuite
// ça met une réponse dans l'extension »). Chacune reçoit son plan (server/extension-taches.js), travaille à l'écran, et rend ce que
// l'extension affichera : { texte, suites }. Aucun appel à l'IA, sauf les deux que la personne a demandés et qui partent d'un
// bouton de Klocka : la pré-analyse d'une fiche et la création du projet.

const q = (v) => CSS.escape(String(v));
// La Data Room entière, pas la seule case « fiche » que montre la Pré-analyse.
const dataRoom = () => (document.querySelectorAll("[data-case]").length > 1 ? trouver("[data-case]") : null);

// --- La pré-analyse d'une fiche reçue par mail --------------------------------------------------------------------------------

export async function rentrerPreanalyse(plan, outils) {
  const { gestes, dire, requete, relire } = outils;
  const { attendre, cliquer, ecrire, viser, pause, verifier } = gestes;
  const mission = `/api/extension/missions/${plan.mission_id}`;
  const faits = []; const rates = [];
  for (const f of plan.fiches) {
    const sur = plan.fiches.length > 1 ? ` (${faits.length + rates.length + 1} sur ${plan.fiches.length})` : "";
    await ouvrirListe(outils);
    dire(`Je crée le dossier${sur}`);
    const neuf = await attendre('[data-pilote="nouveau-dossier"]', 8000);
    if (!neuf) throw new Error("La page Dossiers ne s'ouvre pas.");
    await cliquer(neuf);
    const nom = await attendre('[data-pilote="nom-dossier"]', 3000);
    if (!nom) throw new Error("La fenêtre « Nouveau dossier » ne s'ouvre pas.");
    dire(`Je l'appelle « ${f.nom} »`);
    await ecrire(nom, f.nom, { sortir: false });
    const admin = plan.responsable && trouver(() => [...document.querySelectorAll("[data-admin]")].find((b) => b.dataset.admin.toLowerCase() === plan.responsable.toLowerCase() && visible(b)));
    // Les responsables restent choisis d'un dossier à l'autre : le bouton n'est cliqué que s'il n'est pas déjà allumé.
    if (admin && !/border-menthe/.test(admin.className)) await cliquer(admin);
    const avant = new URLSearchParams(window.location.search).get("deal_id");
    await cliquer(await attendre('[data-pilote="creer-dossier"]:not([disabled])', 2000) || trouver('[data-pilote="creer-dossier"]'));
    const dealOuvert = () => { const id = new URLSearchParams(window.location.search).get("deal_id"); return id && id !== avant ? id : null; };
    let deal = null;
    for (let i = 0; i < 60 && !deal; i += 1) {
      deal = dealOuvert();
      const pareil = !deal && trouver('[data-pilote="similaires"]');
      if (pareil) {
        await viser(pareil);
        const noms = [...pareil.querySelectorAll("button span:first-child")].map((s) => s.textContent.trim()).filter(Boolean);
        if (!plan.quand_meme) {
          trouver('[data-pilote="nom-dossier"]')?.closest(".fixed")?.querySelector('button[aria-label="Fermer"]')?.click();
          return { texte: `Je n'ai ${faits.length ? `pas créé « ${f.nom} »` : "rien créé"} : il y a déjà ${noms.length > 1 ? "des dossiers au nom proche" : "un dossier au nom proche"}, ${noms.map((x) => `« ${x} »`).join(", ")}.${faits.length ? `\nDéjà rentrés : ${faits.map((x) => `« ${x.nom} »`).join(", ")}.` : ""}`, suites: ["Crée-le quand même"], memoire: "Un dossier au nom proche existe. « Crée-le quand même » : rentrer_preanalyse avec quand_meme." };
        }
        await cliquer(trouver('[data-pilote="creer-dossier"]'));
      }
      if (!deal) await pause(150);
    }
    if (!deal) throw new Error("Le dossier ne s'est pas créé.");
    await requete("POST", `${mission}/dossier`, { body: { i: f.i, deal_id: deal } }).catch(() => {});

    dire("Je passe à la pré-analyse");
    const depot = '[data-pilote="deposer-fiche"]';
    if (!(await attendre(depot, 3000))) await allerEtape("preanalyse", outils, depot);
    const zone = await attendre(depot, 6000);
    if (!zone) throw new Error("Je ne vois pas où déposer la fiche.");
    if (f.texte) {
      dire("Je colle le texte du mail");
      const t = await attendre('[data-pilote="texte-fiche"]', 3000);
      await ecrire(t, f.texte, { sortir: false });
      await cliquer(await attendre('[data-pilote="analyser-texte"]:not([disabled])', 2000));
    } else {
      dire(`Je prends « ${f.fichier} » dans le mail`);
      const r = await fetch(`${mission}/fiche/${f.i}`, { credentials: "include" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "La pièce du mail n'est pas venue.");
      const fichier = new File([await r.blob()], f.fichier, { type: r.headers.get("Content-Type") || "application/octet-stream" });
      await viser(zone);
      dire("Je dépose la fiche");
      await pause(250);
      verifier();
      const entree = document.querySelector('[data-pilote="fichier-fiche"]');
      const lot = new DataTransfer();
      lot.items.add(fichier);
      entree.files = lot.files;
      entree.dispatchEvent(new Event("change", { bubbles: true }));
    }
    gestes.lacher();
    // La lecture prend une à deux minutes : la page dit où elle en est, on attend le résultat.
    dire(`Je lis la fiche, une minute environ${sur}`);
    const enCours = '[data-pilote="analyse-en-cours"]';
    const barre = await attendre(enCours, 4000);
    if (barre) await viser(barre);
    let lu = null;
    for (let i = 0; i < 200 && !lu; i += 1) {
      await pause(1500);
      if (trouver(enCours)) continue;
      const d = await requete("GET", `/api/preanalyse/dossiers/${deal}`).catch(() => null);
      if (d?.lots?.length) lu = d;
      else if (trouver(depot) && i > 2) break;
    }
    if (!lu) { rates.push(f); continue; }
    const lie = await requete("POST", `${mission}/dossier`, { body: { i: f.i, deal_id: deal, fini: true } }).catch(() => null);
    faits.push({ ...lu, nom: lie?.nom || lu.nom || f.nom, memes: lie?.memes || [] });
    relire(["preanalyse-pipeline"]);

    const chiffres = await attendre('section[aria-label="Chiffres clés"]', 8000);
    if (chiffres) { dire("Les chiffres sont là"); await viser(chiffres); await pause(900); }
    const emplacement = trouver('section[aria-label="Emplacement"]');
    if (emplacement) { dire("L'emplacement aussi"); await viser(emplacement); await pause(700); }
  }
  if (!faits.length) throw new Error(rates.length > 1 ? "Aucune fiche n'a pu être lue." : "La fiche n'a pas pu être lue. Le dossier est créé, vide : dépose-la à la main pour voir pourquoi.");
  return {
    texte: [...faits.map(phrasePreanalyse), rates.length ? `Pas pu lire : ${rates.map((r) => r.fichier || r.nom).join(", ")}.` : null].filter(Boolean).join("\n\n"),
    suites: ["Qu'est-ce qui manque ?", "Fais le projet"],
    memoire: `Dossiers créés : ${faits.map((d) => `« ${d.nom} » deal_id ${d.deal_id}`).join(" ; ")}.`,
  };
}

// --- Un dossier qu'on montre, sans rien y faire -----------------------------------------------------------------------------
export async function montrerDossier(plan, outils) {
  await ouvrirDossier(plan.deal_id, plan.titre, outils);
  const { attendre, viser, pause } = outils.gestes;
  outils.dire("Le voilà");
  const vu = await attendre('section[aria-label="Chiffres clés"], [data-etape="preanalyse"]', 6000);
  if (vu) await viser(vu);
  await pause(600);
  return { texte: plan.texte };
}

// --- Ce qui manque ------------------------------------------------------------------------------------------------------------
export async function chercherCeQuiManque(plan, outils) {
  const { gestes, dire } = outils;
  const { attendre, viser, pause } = gestes;
  const b = plan.bilan;
  if (!dansLeDossier(plan.deal_id)) await ouvrirDossier(plan.deal_id, plan.titre, outils);
  dire("Je vais dans la Data Room");
  if (!(await attendre(dataRoom, 1200))) await allerPartie("data_room", outils);
  if (!(await attendre(dataRoom, 9000))) throw new Error("La Data Room ne s'ouvre pas.");
  const cases = [...b.recues.map((x) => ({ ...x, la: true })), ...b.manquantes];
  const ordre = [...document.querySelectorAll("[data-case]")].map((e) => e.dataset.case);
  for (const c of cases.sort((x, y) => ordre.indexOf(x.id) - ordre.indexOf(y.id))) {
    const la = trouver(`[data-case="${q(c.id)}"]`);
    if (!la) continue;
    dire(c.la ? `${c.titre} : c'est là` : c.recues ? `${c.titre} : ${c.recues} sur ${c.attendues}` : `${c.titre} : il manque`);
    await viser(la);
    await pause(c.la ? 60 : 420);
  }
  // Puis les tableaux : ce que les pièces reçues ne disent pas, deux lignes par partie.
  const parties = [...new Set(b.lignes.map((l) => l.onglet))];
  const NOMS = { bail: "le bail", quittances: "les quittances", copropriete: "la copropriété", diagnostics: "les diagnostics" };
  for (const p of parties) {
    dire(`Je regarde ${NOMS[p] || p}`);
    await allerPartie(p, outils);
    if (!(await attendre("[data-ligne]", 5000))) continue;
    const siennes = b.lignes.filter((l) => l.onglet === p);
    for (const l of siennes.slice(0, 2)) {
      const la = trouver(() => [...document.querySelectorAll("[data-ligne]")].find((e) => visible(e) && e.textContent.includes(l.libelle)));
      if (!la) continue;
      dire(`${l.libelle} : pas dans les pièces`);
      await viser(la);
      await pause(350);
    }
  }
  if (parties.length) { dire("Je reviens aux pièces"); await allerPartie("data_room", outils); await pause(300); }
  return { texte: plan.texte, suites: plan.suites };
}

// --- Le projet ------------------------------------------------------------------------------------------------------------------
export async function faireProjet(plan, outils) {
  const { gestes, dire, requete, relire } = outils;
  const { attendre, cliquer, viser, pause } = gestes;
  await ouvrirDossier(plan.deal_id, plan.titre, outils);
  dire("Je passe à l'étape Projet");
  const bouton = '[data-pilote="creer-projet"]';
  // La page du projet s'ouvre dans l'étape, ou dans l'éditeur des projets quand il existe : ses onglets disent qu'elle est là.
  const onglet = (nom) => [...document.querySelectorAll('[role="tab"]')].find((t) => visible(t) && t.textContent.trim().startsWith(nom)) || null;
  const pret = () => onglet("Marché") || onglet("Bien");
  if (!(await allerEtape("projet", outils, () => pret() || trouver(bouton), 12000))) throw new Error("L'étape Projet ne s'ouvre pas.");
  let agent = null;
  if (trouver(bouton)) {
    dire("Je crée le projet");
    await cliquer(await attendre(`${bouton}:not([disabled])`, 4000) || trouver(bouton));
    // L'agent du projet travaille sur le serveur : on répète ce qu'il fait, étape par étape.
    const lire = async () => (await requete("GET", "/api/preanalyse/agents-projet"))?.agents?.find((a) => a.deal_id === plan.deal_id) || null;
    for (let i = 0; i < 400; i += 1) {
      await pause(1200);
      agent = await lire().catch(() => agent);
      const ici = [...(agent?.etapes || [])].reverse().find((e) => e.etat === "en_cours");
      if (ici) dire(ici.texte);
      if (agent && agent.etat !== "en_cours") break;
      if (!agent && i > 8) throw new Error("Le projet ne démarre pas.");
    }
    if (agent?.etat === "erreur") throw new Error(agent.erreur || "Le projet n'a pas pu être créé.");
    if (agent?.etat !== "fini") throw new Error("Le projet met trop de temps. Il continue tout seul, en bas à gauche de Klocka.");
    relire(["preanalyse-pipeline"]);
  }
  if (!(await attendre(pret, 20000))) throw new Error("Le projet est créé, mais sa page ne s'affiche pas.");
  dire("Je relis la page du client");
  for (const nom of ["Marché", "Bien", "Locataire", "Analyse du bail"]) {
    const ici = onglet(nom);
    if (!ici) continue;
    dire(nom);
    await viser(ici);
    // Les onglets de la page réagissent à l'appui, pas au clic.
    ici.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    ici.click();
    await pause(900);
  }
  const questions = (agent?.questions || []).map((x) => (typeof x === "string" ? x : x?.texte || x?.question || "")).filter(Boolean);
  const nom = agent?.titre || plan.titre;
  return {
    texte: plan.projet_id ? `Le projet de « ${nom} » existait déjà : je te l'ai ouvert, sans rien y changer.` : `Le projet « ${nom} » est créé.${questions.length ? `\nPour le finir, il me manque :\n${questions.map((x) => `- ${x}`).join("\n")}` : "\nRien ne manque. Relis-le avant de l'envoyer au client."}`,
    suites: ["Fais le dossier bancaire"],
    memoire: `Projet du dossier ${plan.deal_id}${agent?.project_id || plan.projet_id ? `, projet_id ${agent?.project_id || plan.projet_id}` : ""}.`,
  };
}

// --- Le dossier bancaire --------------------------------------------------------------------------------------------------------

const API = "/api/admin/presentations-bancaires";
export async function faireBancaire(plan, outils) {
  const { gestes, dire, aller, requete, relire } = outils;
  const { attendre, cliquer, ecrire, viser, pause } = gestes;
  dire("J'ouvre les présentations bancaires");
  const lien = await attendre('a[href="/Presentations"]', 600);
  if (lien) await cliquer(lien); else aller("/Presentations");
  let id = plan.presentation_id;
  if (id) {
    const ligne = await attendre(`[data-presentation="${q(id)}"]`, 8000);
    dire("Il y en a déjà une pour ce projet");
    if (!ligne) throw new Error("Je ne retrouve pas la présentation de ce projet.");
    await cliquer(ligne);
  } else {
    if (!(await attendre(".k-page-presentation h1", 10000))) throw new Error("La page Présentations ne s'ouvre pas.");
    await pause(500);
    const avant = new Set(((await requete("GET", API))?.presentations || []).map((p) => p.id));
    window.dispatchEvent(new CustomEvent("klocka:choisir-projet"));
    const champ = await attendre('[data-pilote="chercher-projet"]', 4000);
    if (!champ) throw new Error("Je ne peux pas choisir le projet.");
    dire(`Je choisis ${plan.titre}`);
    // La fenêtre grandit quand la liste arrive : on l'attend, pour viser juste.
    await attendre("[data-projet]", 6000);
    await pause(250);
    const carte = `[data-projet="${q(plan.projet_id)}"]`;
    await ecrire(champ, plan.titre, { sortir: false });
    const projet = await attendre(`${carte}:not([disabled])`, 6000);
    if (!projet) throw new Error("Le projet n'est pas dans la liste.");
    await cliquer(projet);
    dire("Les diapositives se remplissent avec le projet");
    for (let i = 0; i < 60 && !id; i += 1) { await pause(700); id = ((await requete("GET", API).catch(() => null))?.presentations || []).find((p) => !avant.has(p.id) && p.projet_id === plan.projet_id)?.id || null; }
    if (!id) throw new Error("La présentation ne s'est pas construite.");
  }
  if (!(await attendre(".pb-scene", 20000))) throw new Error("La présentation ne s'affiche pas.");
  await pause(700);
  const lire = async () => (await requete("GET", `${API}/${id}`))?.diapos || [];
  const chemin = (d, c) => c.split(".").reduce((o, k) => (o == null ? o : o[Array.isArray(o) ? Number(k) : k]), d);
  let diapo = null;
  for (const c of plan.champs || []) {
    if (c.diapo !== diapo) {
      const repere = trouver(`[data-diapo="${q(c.diapo)}"]`);
      if (repere) { await viser(repere); repere.click(); await pause(1100); }
      diapo = c.diapo;
    }
    dire(c.dire);
    const el = await attendre(`[data-chemin="${q(`${c.diapo}.${c.chemin}`)}"]`, 2500);
    if (el?.isContentEditable) await ecrire(el, c.valeur);
    // Ce qui est écrit doit être gardé : on relit ; sinon le champ s'enregistre directement.
    let bon = false;
    for (let i = 0; i < 6 && !bon; i += 1) { await pause(220); bon = chemin((await lire()).find((d) => d.id === c.diapo) || {}, c.chemin) === c.valeur; }
    if (!bon) {
      const d = (await lire()).find((x) => x.id === c.diapo);
      if (!d) continue;
      const copie = structuredClone(d);
      const morceaux = c.chemin.split("."); const dernier = morceaux.pop();
      const o = chemin(copie, morceaux.join(".")) ?? copie;
      if (morceaux.length === 0) copie[dernier] = c.valeur; else o[Array.isArray(o) ? Number(dernier) : dernier] = c.valeur;
      await requete("PATCH", `${API}/${id}`, { body: { diapo: copie } });
      relire(["presentation-bancaire", id]);
      await pause(400);
    }
  }
  relire(["presentations-bancaires"]);
  const reste = aRemplir(await lire());
  const premiere = trouver(".pb-repere");
  if (premiere) { await viser(premiere); premiere.click(); await pause(700); }
  return {
    texte: `Le dossier bancaire de « ${plan.titre} » est ${plan.presentation_id ? "ouvert" : "prêt"}${plan.client ? `, au nom de ${plan.client}` : ""}.${reste.length ? `\nIl reste à remplir, entre crochets : ${reste.slice(0, 14).join(", ")}${reste.length > 14 ? "…" : ""}.` : ""}${plan.client ? "" : "\nDis-moi pour quel client, et je le mets à son nom."}`,
    memoire: `Présentation bancaire ${id} du projet ${plan.projet_id}.`,
  };
}

// --- Le compromis face à l'offre ----------------------------------------------------------------------------------------------
const BLOCS = { surface_m2: "offre-liste", locataire: "offre-liste", fin_bail: "offre-liste", prix: "offre-liste", apport: "financement", duree_ans: "financement", taux: "financement", fin_exclusivite: "exclusivite", validite: "validite", adresse_bien: "objet" };
const LIGNE = { prix: /prix de vente/i, locataire: /loué/i, fin_bail: /échéance|bail/i, surface_m2: /surface/i };

export async function comparerOffre(plan, outils) {
  const { gestes, dire } = outils;
  const { attendre, cliquer, viser, pause } = gestes;
  await ouvrirDossier(plan.deal_id, plan.titre, outils);
  const feuille = `[data-loi="${q(plan.loi_id)}"]`;
  dire("J'ouvre notre offre");
  if (!(await allerEtape("offre", outils, "[data-loi]", 10000))) throw new Error("L'offre ne s'ouvre pas.");
  // Plusieurs offres sur ce dossier : la bonne se choisit en haut de la lettre.
  const autre = !trouver(feuille) && (await attendre(`[data-lettre="${q(plan.loi_id)}"]`, 3000));
  if (autre) await cliquer(autre);
  if (!(await attendre(feuille, 6000))) throw new Error("Je ne retrouve pas cette offre dans le dossier.");
  await pause(500);
  for (const p of plan.points) {
    // La LOI vérifiée (15 déc. 2026) : le point dit sa valeur, et un écart avec le mail se signale.
    dire(p.dit ? `${p.sujet} : ${p.dit}${p.compare && !p.pareil ? `, votre mail dit ${p.mail}` : ""}` : p.pareil ? `${p.sujet} : pareil` : `${p.sujet} : différent`);
    const bloc = BLOCS[p.champ];
    const lignes = bloc ? [...document.querySelectorAll(`${feuille} [data-cible="bloc:${bloc}"]`)].filter((e) => e.getBoundingClientRect().height > 1) : [];
    const la = (p.champ && trouver(`${feuille} [data-cible="champ:${p.champ}"]`)) || (LIGNE[p.champ] && lignes.find((e) => LIGNE[p.champ].test(e.textContent))) || lignes[0] || null;
    if (la) await viser(la);
    await pause(p.dit ? 1100 : p.pareil ? 150 : 800);
  }
  return { texte: plan.texte, suites: plan.suites };
}

// --- Une annonce : nos dossiers, puis les clients du CRM ------------------------------------------------------------------------
async function ouvrirCrm(page, nom, { gestes: { attendre, cliquer }, dire, aller }) {
  dire("J'ouvre le CRM");
  const lien = await attendre('a[href="/CRM"]', 2500);
  if (lien) await cliquer(lien); else aller("/CRM");
  const onglet = await attendre(`[data-page="${page}"]`, 12000);
  if (!onglet) throw new Error(`Le tableau ${nom} du CRM ne s'ouvre pas.`);
  dire(`Je vais dans ${nom}`);
  await cliquer(onglet);
  if (!(await attendre("[data-fiche]", 15000))) throw new Error(`Le tableau ${nom} ne se charge pas.`);
}

/** La ligne d'une fiche dans le tableau ouvert : à l'écran, sinon par la recherche. */
async function ligneCrm(id, nom, { gestes: { attendre, ecrire } }) {
  const ligne = `[data-fiche="${q(id)}"]`;
  const la = await attendre(ligne, 300);
  if (la) return la;
  const champ = trouver('input[aria-label="Rechercher"], input[aria-label="Rechercher dans le tableau"]');
  if (!champ) return null;
  await ecrire(champ, nom, { sortir: false });
  return attendre(ligne, 6000);
}

export async function regarderAnnonce(plan, outils) {
  const { gestes, dire } = outils;
  const { attendre, ecrire, viser, pause } = gestes;
  if (plan.deja) {
    await ouvrirListe(outils);
    const champ = await attendre('input[aria-label="Rechercher un dossier"]', 8000);
    const premier = plan.deja.dossiers[0] || null;
    const cherche = premier?.titre || plan.bien.ville || plan.bien.code_postal || "";
    if (champ && cherche) {
      dire(`Je cherche ${premier ? `« ${cherche} »` : `un bien à ${cherche}`}`);
      await ecrire(champ, cherche, { sortir: false });
      await pause(900);
      const la = premier && (await attendre(`[data-deal="${q(premier.deal_id)}"]`, 4000));
      if (la) { dire(premier.sur ? "On l'a déjà" : "Celui-ci lui ressemble"); await viser(la); await pause(900); } else if (!premier) { dire("Ce bien n'y est pas"); await pause(900); }
    }
  }
  if (plan.clients?.length) {
    await ouvrirCrm("clients", "Clients", outils);
    dire("Je compare leur budget et où ils cherchent");
    await pause(500);
    for (const c of plan.clients) {
      const ligne = await ligneCrm(c.id, c.nom, outils);
      if (!ligne) continue;
      dire(c.nom);
      await viser(ligne);
      for (const col of ["budget", "lieuDeRecherche"]) {
        const cellule = ligne.querySelector(`[data-champ="${col}"]`);
        // Les colonnes sont loin à droite : le tableau glisse jusqu'à elles.
        if (cellule && cellule.textContent.trim().length > 1) { cellule.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); await pause(350); await viser(cellule); }
      }
      await pause(250);
    }
  }
  dire("Je reviens sur l'annonce");
  await pause(500);
  return { texte: plan.texte };
}

// --- Un agent : dans le CRM, dans la liste « À appeler » ----------------------------------------------------------------------
const CRM = "/api/crm/ecran/prospectionAgents";

async function agentDansLeCrm(plan, outils) {
  const { gestes, dire, requete, relire } = outils;
  const { attendre, cliquer, ecrire, viser, pause } = gestes;
  const a = plan.agent;
  if (plan.existant) {
    await ouvrirCrm("agentImmobilier", "Mes agents", outils);
    let ligne = await ligneCrm(plan.existant.id, plan.existant.nom, outils);
    if (!ligne) { const autre = trouver('[data-page="prospectionAgents"]'); if (autre) { await cliquer(autre); await pause(800); ligne = await ligneCrm(plan.existant.id, plan.existant.nom, outils); } }
    dire("Déjà dans le CRM");
    if (ligne) await viser(ligne);
    await pause(700);
    return `${plan.existant.nom || a.complet}${plan.existant.entreprise ? ` (${plan.existant.entreprise})` : ""} est déjà dans le CRM${plan.existant.spoc ? `, suivi par ${plan.existant.spoc}` : ""} : je n'ai rien ajouté.`;
  }
  await ouvrirCrm("prospectionAgents", "Prospection Agent Immo", outils);
  const plus = await attendre('[data-pilote="ajouter-ligne"]:not([disabled])', 4000);
  if (!plus) throw new Error("Je ne peux pas ajouter de ligne dans ce tableau.");
  dire("J'ajoute une ligne");
  await cliquer(plus);
  const neuve = () => [...document.querySelectorAll("tr[data-neuve]")].at(-1) || null;
  if (!(await attendre(neuve, 4000))) throw new Error("La ligne ne s'est pas ajoutée.");
  const cle = neuve().dataset.neuve;
  const ligne = () => document.querySelector(`tr[data-neuve="${q(cle)}"]`);
  const champs = champsAgent(a);
  for (const { colonne, valeur, dire: mot } of champs) {
    // Twenty a refusé la création : on n'écrit pas les autres cases (chacune relancerait une création sans nom).
    if (ligne()?.dataset.erreur) break;
    const cellule = ligne()?.querySelector(`[data-champ="${colonne}"]`);
    // Une colonne cachée, ou un texte long : il s'écrit après, sans l'écran.
    if (!cellule || String(valeur).length > 60) continue;
    dire(mot);
    cellule.scrollIntoView({ inline: "center", block: "nearest" });
    const saisie = () => ligne()?.querySelector(`[data-champ="${colonne}"] input`) || null;
    if (!saisie()) { await viser(cellule); (cellule.querySelector('[role="button"], button, [data-vide] > *') || cellule.firstElementChild || cellule).click(); }
    const entree = await attendre(saisie, 1500);
    if (entree) { await ecrire(entree, valeur); await pause(250); }
  }
  // La ligne a son identifiant une fois la première case gardée : on relit la fiche, et on complète ce qui n'y est pas.
  let id = null;
  let refus = null;
  for (let i = 0; i < 40 && !id && !refus; i += 1) { const f = ligne()?.dataset.fiche; refus = ligne()?.dataset.erreur || null; if (f && f !== cle) id = f; else if (!refus) await pause(250); }
  // Rien n'est revenu à l'écran (9 déc. 2026, Jules : « Le CRM n'a pas gardé la ligne ») : la fiche se crée directement, et
  // si Twenty la refuse, sa raison est dite telle quelle.
  if (!id) {
    dire("J'enregistre la fiche");
    const nom = champs.find((c) => c.colonne === "name")?.valeur || a.complet || "";
    const valeurs = Object.fromEntries(champs.filter((c) => c.colonne !== "name").map((c) => [c.colonne, c.valeur]));
    try { id = (await requete("POST", CRM, { body: { nom, valeurs } }))?.fiche?.id || null; } catch (e) { refus = e?.message || refus; }
    if (!id) throw new Error(`Twenty n'a pas créé la fiche${refus ? ` : ${refus}` : "."}`);
  }
  await pause(900);
  const fiche = (await requete("GET", `${CRM}/${id}`))?.fiche || {};
  const plat = (v) => JSON.stringify(v ?? "").toLowerCase().replace(/\s/g, "");
  for (const { colonne, valeur } of champs) {
    const bout = colonne === "telephone" ? String(valeur).replace(/\D/g, "").slice(-9) : String(valeur).toLowerCase().replace(/\s/g, "").slice(0, 20);
    if (!plat(fiche[colonne]).includes(bout.replace(/"/g, '\\"'))) await requete("PATCH", `${CRM}/${id}`, { body: { champ: colonne, valeur } }).catch((e) => console.warn("[pilote] CRM", colonne, e?.message));
  }
  relire(["crm-page", "prospectionAgents"]);
  if (ligne()) await viser(ligne());
  return `${a.complet}${a.agence && a.agence !== a.complet ? ` (${a.agence})` : ""} est dans le CRM, dans « Prospection Agent Immo ».`;
}

async function agentAAppeler(plan, outils) {
  const { gestes, dire, aller, relire } = outils;
  const { attendre, cliquer, viser, pause } = gestes;
  relire(["agent-ia-listes"]);
  relire(["mode-appel-file", plan.liste_id]);
  dire("J'ouvre les appels");
  const lien = await attendre('a[href="/Prospection"]', 2500);
  if (lien) await cliquer(lien); else aller("/Prospection");
  const villes = await attendre('[data-pilote="villes"]', 12000);
  if (!villes) throw new Error("La Prospection ne s'ouvre pas.");
  dire(plan.priorite ? `J'ouvre la liste « ${plan.liste_nom} »` : plan.deja_ailleurs ? `Elle est déjà dans la liste ${plan.deja_ailleurs.ville}` : "Je choisis la liste « À appeler »");
  await cliquer(villes);
  // Les listes arrivent parfois après le menu : on le rouvre une fois.
  let liste = await attendre(`[data-liste="${q(plan.liste_id)}"]`, 6000);
  if (!liste) { await cliquer(villes); await pause(400); if (!trouver("[data-liste]")) await cliquer(villes); liste = await attendre(`[data-liste="${q(plan.liste_id)}"]`, 8000); }
  if (!liste) throw new Error(plan.deja_ailleurs ? `La liste ${plan.deja_ailleurs.ville} ne s'affiche pas.` : "La liste « À appeler » ne s'affiche pas.");
  await cliquer(liste);
  await pause(1200);
  const nom = plan.agence_nom || plan.agent.agence || plan.agent.complet;
  const la = await attendre(() => trouver(`[data-agence="${q(plan.agence_id)}"]`) || [...document.querySelectorAll('section[aria-label="Agence en cours"]')].find((s) => visible(s) && s.textContent.includes(nom)), 8000);
  dire(plan.priorite ? "En tête de la liste" : plan.deja_ailleurs ? (la ? "La voilà" : "Elle a déjà été appelée") : "C'est prêt à appeler");
  if (la) await viser(la);
  await pause(700);
  if (plan.priorite) return `C'est fait : ${plan.agent.complet}${plan.agent.complet !== plan.agence_nom ? ` (${plan.agence_nom})` : ""} est maintenant en tête de ta liste « ${plan.liste_nom} ».`;
  const question = "\nJe passe ce contact en priorité, en tête de ta liste ?";
  if (plan.deja_ailleurs) {
    const d = plan.deja_ailleurs;
    if (plan.ajoute_a_l_agence) return `L'agence était déjà chez nous : ${plan.agence_nom}, liste ${d.ville}. J'y ai ajouté ${plan.agent.complet}${plan.agent.telephone ? `, au ${plan.agent.telephone}` : ""}.${question}`;
    const jour = d.quand ? new Date(`${d.quand}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : null;
    return `On l'a déjà : ${plan.agence_nom} est dans la liste ${d.ville} de la Prospection${d.appelee ? `, déjà appelée${jour ? ` (dernier appel le ${jour})` : ""}. Je ne l'ai pas rajoutée` : ", pas encore appelée : elle est dans la file. Je ne l'ai pas rajoutée"}.${question}`;
  }
  const qui = `${plan.agent.complet}${plan.agent.agence && plan.agent.agence !== plan.agent.complet ? ` (${plan.agent.agence})` : ""}`;
  if (plan.deja_liste) return `On l'a déjà : ${qui} est dans la liste « À appeler » de la Prospection${plan.agent.telephone ? `, au ${plan.agent.telephone}` : ""}. Je n'ai pas fait de doublon.${question}`;
  return `${qui} n'était pas chez nous : c'est ajouté à la liste « À appeler » de la Prospection${plan.agent.telephone ? `, au ${plan.agent.telephone}` : ""}.${question}`;
}

export async function ajouterAgent(plan, outils) {
  const dits = [];
  if (plan.ou !== "appels") dits.push(await agentDansLeCrm(plan, outils));
  if (plan.ou !== "crm") dits.push(await agentAAppeler(plan, outils));
  return { texte: dits.join("\n"), suites: plan.priorite ? [] : plan.ou === "crm" ? ["Aussi dans la liste d'appels"] : plan.suites || [] };
}

// --- Les pièces d'un mail dans la Data Room (9 déc. 2026, Jules : « envoyer les documents dans la data room, ça doit prendre le
// contrôle de l'écran ») : chaque pièce glissée dans sa case, comme à la main, puis la lecture lancée par le menu de la Data Room.
export async function verserPieces(plan, outils) {
  const { gestes, dire, requete, relire } = outils;
  const { attendre, cliquer, viser, pause, verifier, lacher } = gestes;
  const mission = `/api/extension/missions/${plan.mission_id}`;
  const depots = async () => (await requete("GET", `/api/preanalyse/dossiers/${plan.deal_id}/analyse-pieces/depots`))?.emplacements || [];
  const combien = (l, id) => l.find((e) => e.id === id)?.documents.length || 0;
  await ouvrirDossier(plan.deal_id, plan.titre, outils);
  dire("J'ouvre la Data Room");
  if (!(await attendre(dataRoom, 1500))) await allerPartie("data_room", outils);
  if (!(await attendre(dataRoom, 9000))) throw new Error("La Data Room ne s'ouvre pas.");
  const poses = []; const rates = [];
  for (const p of plan.pieces) {
    verifier();
    const zone = trouver(`[data-case="${q(p.case)}"]`) || trouver('[data-case="autre"]');
    if (!zone) { rates.push(p.fichier); continue; }
    const r = await fetch(`${mission}/fiche/${p.i}`, { credentials: "include" });
    if (!r.ok) { rates.push(p.fichier); continue; }
    const fichier = new File([await r.blob()], p.fichier, { type: r.headers.get("Content-Type") || "application/octet-stream" });
    const titre = zone.getAttribute("aria-label")?.replace(/^Importer : /, "") || p.case;
    dire(`Je mets « ${p.fichier} » dans ${titre}`);
    const avant = combien(await depots(), zone.dataset.case);
    await viser(zone);
    // Le geste de la souris qui lâche un fichier sur la case : la page le reçoit comme un fichier glissé.
    const lot = new DataTransfer();
    lot.items.add(fichier);
    for (const type of ["dragover", "drop"]) zone.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: lot }));
    let arrive = false;
    for (let i = 0; i < 40 && !arrive; i += 1) { await pause(300); arrive = combien(await depots(), zone.dataset.case) > avant; }
    lacher();
    (arrive ? poses : rates).push(arrive ? { fichier: p.fichier, ou: titre } : p.fichier);
  }
  relire(["depots", plan.deal_id]);
  if (!poses.length) throw new Error("Aucune pièce n'est arrivée dans la Data Room.");
  // La lecture des nouvelles pièces, comme le menu ⋯ de la Data Room la lance.
  let lue = false;
  const menu = await attendre('[data-pilote="gestes-data-room"]', 4000);
  if (menu) {
    dire("Je lance la lecture des nouvelles pièces");
    await cliquer(menu);
    const analyser = await attendre('[data-geste="analyser"]:not([disabled])', 3000);
    if (analyser) { await cliquer(analyser); lue = true; await pause(1200); } else menu.click();
  }
  const liste = poses.map((x) => `- ${x.fichier} : ${x.ou}`).join("\n");
  return {
    texte: `${poses.length} pièce${poses.length > 1 ? "s" : ""} dans la Data Room de « ${plan.titre} » :\n${liste}${rates.length ? `\nPas versées : ${rates.join(", ")}.` : ""}${plan.deja ? `\n${plan.deja} déjà là, pas remise${plan.deja > 1 ? "s" : ""}.` : ""}${lue ? "\nLa lecture est lancée : les tableaux de l'analyse se remplissent." : ""}`,
    suites: ["Qu'est-ce qui manque ?"],
    memoire: `Pièces versées dans la Data Room du dossier deal_id ${plan.deal_id}.`,
  };
}
