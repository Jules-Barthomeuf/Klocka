import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MonitorPlay, Pause, Play, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { DetailClient } from "@/pages/SuiviSimulateur";
import EcranDirect from "@/components/suivi/EcranDirect";
import LecteurEcran from "@/components/monitoring/LecteurEcran";
import { anneauDe, aTraiter, chaleurDe, dureeCourte, jourCle, nomsDesAnneaux } from "../../../server/ruche-calcul.js";

/*
 * La Ruche, refaite le 13 déc. 2026 d'après la maquette de Jules (« la place des cartes ne veut rien dire ; chaque carte est
 * un pavé de texte ; rien ne dit quoi faire ») : Klocka au centre, les noms autour, et l'information portée par la position
 * et la couleur plutôt que par le texte.
 *   - Vue « Qui » : la distance au centre dit le jour de la dernière visite (anneaux Aujourd'hui, Hier, deux jours, la
 *     semaine, plus tôt). Halo vert et lumière qui file vers le centre : en ligne ; point et contour miel : client chaud ;
 *     avatar lavande : l'équipe. Le miel est le sable `lu-ia` et la lavande la `pervenche` : hors du CRM, les couleurs
 *     de statut n'ont que le rouge, le vert et le gris (index.css), le `statut-ambre` y sort en rouge.
 *   - Vue « Sur quoi » : un rond par projet (plus d'hexagone nulle part, 13 déc. 2026, Jules), sa taille et son miel selon le temps des clients dessus ; les noms glissent
 *     vers les projets qu'ils ont regardés, un trait d'autant plus épais qu'ils y ont passé du temps (lavande pour l'équipe).
 *   - « Rejouer la semaine » sous la carte : chaque jour allume ceux qui sont venus ce jour-là.
 *   - Le panneau de droite : À traiter cette semaine et les projets qui chauffent ; ou la personne, ou le projet choisi.
 * Sans IA : la chaleur, la raison et la prochaine action viennent de server/ruche-calcul.js.
 */

const RAYONS = [150, 255, 360, 465, 570]; // un anneau par tranche de jours (ANNEAUX de ruche-calcul)
const ESPACE_NOM = 118; // la place d'un nom sur son anneau, en pixels d'arc
const RAYON_PROJETS = 215;
const PROJETS_MAX = 8;
const DEPART = { x: 0, y: 0, k: 0.74 };
const GLISSE = "left .75s cubic-bezier(.22,1,.36,1), top .75s cubic-bezier(.22,1,.36,1), opacity .4s ease, transform .75s cubic-bezier(.22,1,.36,1)";
const ambre = (a) => `rgb(var(--k-lu-ia-rgb) / ${a})`;
const vert = (a) => `rgb(var(--k-vert-rgb) / ${a})`;
const lavande = (a) => `rgb(var(--k-pervenche-rgb) / ${a})`;

const pluriel = (n, mot, motP = `${mot}s`) => `${n} ${n > 1 ? motP : mot}`;

// « 14 h 32 », « hier 16 h 40 », « jeudi 9 h 05 ».
function quand(v, maintenant = Date.now()) {
  if (!v) return "";
  const d = new Date(v);
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).replace(":", " h ");
  const ecart = Math.round((Date.parse(jourCle(maintenant)) - Date.parse(jourCle(d))) / 86400000);
  return ecart <= 0 ? heure : ecart === 1 ? `hier ${heure}` : `${d.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "Europe/Paris" })} ${heure}`;
}

// ———————————————————————————————————————— l'exemple inventé (local seulement)
const il = (min) => new Date(Date.now() - min * 60000).toISOString();
const joursDe = (...mins) => [...new Set(mins.map((m) => jourCle(il(m))))].sort();
const vu = (cle, nom, min, genre = "dossier") => ({ genre, cle, nom, lien: null, temps_ms: min * 60000 });

// Les fiches des clients inventés de l'exemple (13 déc. 2026, Jules : « je dois pouvoir cliquer sur un client et voir comme
// dans Suivi > Clients ») : le même contenu que le Suivi, résumé, inquiétudes et intérêt, la phrase pour ouvrir l'appel, ses
// questions, ses visites, le simulateur. Inventées, jamais lues ni envoyées à l'IA.
const visite = (id, min, actif_s, pages) => ({ id, debut: il(min), actif_s, pages: pages.map(([page, s]) => ({ page, actif_s: s })) });
const FICHES_EXEMPLE = {
  c5: {
    resume: { le: il(80), a_jour: true, interet: "chaud",
      resume: "Christophe Lepas est venu trois fois cette semaine, 46 minutes en tout, presque tout sur « Macsf - Lorient » (39 min) : il a relu le bail, regardé le loyer au m² et refait le financement sur 20 ans. Il a aussi ouvert « Le Traversin - Nantes » cinq minutes, sans aller plus loin.",
      inquietudes: ["La durée restante du bail de la Macsf", "Le financement sur 20 ans, refait deux fois"],
      pourquoi_interet: "Trois visites en six jours, centrées sur un seul projet : il le compare à son budget.",
      accroche: "Bonjour Monsieur Lepas, vous êtes revenu plusieurs fois sur les murs de la Macsf à Lorient : je peux vous dire où en est le bail, si vous voulez qu'on en parle." },
    echanges: [],
    visites: [visite("x8", 90, 1260, [["Dashboard", 40], ["ProjetDetail", 1100], ["SimulateurRentabilite", 120]]), visite("x9", 1600, 900, [["ProjetDetail", 700], ["ProjetDetail", 200]]), visite("x10", 4300, 600, [["MesProjets", 300], ["ProjetDetail", 300]])],
    sessions: [],
  },
  c1: {
    resume: { le: il(30), a_jour: true, interet: "chaud",
      resume: "Bruno Thiriet est revenu deux fois cette semaine, surtout sur le projet « Pharmacie Dijon » (21 min) : il a refait le financement à 15 ans avec 350 000 € d'emprunt, testé une vacance de six mois, puis comparé avec les murs de Beaune. Ses trois questions à l'IA portent sur la solidité du locataire et la revente.",
      inquietudes: ["La solidité du pharmacien, questionnée deux fois", "La revente à dix ans, regardée dans l'onglet Revente", "Une vacance après le départ du locataire, testée à six mois"],
      pourquoi_interet: "Deux visites longues, des réglages précis et des questions de fond : il prépare une offre.",
      accroche: "Bonjour Monsieur Thiriet, j'ai vu que vous regardiez la pharmacie de Dijon : je peux vous dire ce qu'on sait du pharmacien et de son bail, si vous voulez qu'on en parle." },
    echanges: [
      { le: il(40), ou: "Pharmacie Dijon", question: "Le pharmacien est-il installé depuis longtemps ?", reponse: "Depuis 2009, avec un bail renouvelé en 2021 pour neuf ans." },
      { le: il(35), ou: "Pharmacie Dijon", question: "Que se passe-t-il si le locataire part ?", reponse: "Le simulateur compte six mois de vacance et une relocation au même loyer : le rendement passe de 6,4 % à 5,9 % sur dix ans." },
      { le: il(25), ou: "Simulateur", question: "À quel prix pourrais-je revendre dans dix ans ?", reponse: "Au même taux de 6,5 %, autour de 520 000 € avec l'indexation du loyer." },
    ],
    visites: [visite("x1", 45, 1320, [["Dashboard", 40], ["ProjetDetail", 760], ["SimulateurRentabilite", 520]]), visite("x2", 2900, 960, [["Dashboard", 30], ["ProjetDetail", 500], ["Comparateur", 430]])],
    sessions: [{ id: "s1", ouverte_le: il(44), lieu: "simulateur", projet: "Pharmacie Dijon", actif_s: 720, temps_vues: { graphiques: 300, revente: 240, scenarios: 180 } }],
  },
  c2: {
    resume: { le: il(320), a_jour: true, interet: "tiède",
      resume: "Thomas Garnier s'est connecté une fois, quatorze minutes, presque tout sur le comparateur : il a mis côte à côte deux murs de commerce à Lyon sans en ouvrir le détail. Aucune question à l'IA.",
      inquietudes: ["Le prix au m², comparé d'un projet à l'autre", "L'emplacement, sans rien qui le confirme"],
      pourquoi_interet: "Une seule visite, centrée sur la comparaison : il cherche encore ce qui lui convient.",
      accroche: "Bonjour Monsieur Garnier, je vous appelle pour savoir ce qui comptait le plus pour vous entre les deux murs de Lyon que vous avez comparés." },
    echanges: [],
    visites: [visite("x3", 300, 840, [["Dashboard", 60], ["Comparateur", 560], ["ProjetDetail", 220]])],
    sessions: [{ id: "s2", ouverte_le: il(298), lieu: "comparaison", projet: "Lyon 2e et Lyon 6e", actif_s: 540 }],
  },
  c3: {
    resume: { le: il(1490), a_jour: true, interet: "chaud",
      resume: "Adrien Mina est venu trois fois, 52 minutes en tout, surtout sur les murs du Monoprix à Lyon : il a lu le bail en entier et posé une question sur la clause de destination.",
      inquietudes: ["La clause de destination du bail", "Le prix, proche de son budget de 500 000 €"],
      pourquoi_interet: "Trois visites, le bail lu en entier et une question précise : le projet l'intéresse vraiment.",
      accroche: "Bonjour Monsieur Mina, vous avez lu le bail du Monoprix de Lyon : je vous appelle pour répondre à votre question sur la clause de destination." },
    echanges: [{ le: il(1500), ou: "Murs Monoprix Lyon", question: "La clause de destination permet-elle un autre commerce ?", reponse: "Elle est « tous commerces sauf nuisances » : un autre locataire pourrait s'installer sans avenant." }],
    visites: [visite("x4", 1500, 1800, [["ProjetDetail", 1500], ["SimulateurRentabilite", 300]]), visite("x5", 4200, 780, [["Dashboard", 80], ["ProjetDetail", 700]]), visite("x6", 7000, 540, [["ProjetDetail", 540]])],
    sessions: [{ id: "s3", ouverte_le: il(1495), lieu: "projet", projet: "Murs Monoprix Lyon", actif_s: 1500, temps_vues: { bail: 900, marche: 360, locataire: 240 } }],
  },
  c4: {
    resume: { le: il(3990), a_jour: true, interet: "froid",
      resume: "Louis Vidal s'est connecté une fois, six minutes, pour regarder la liste de ses projets sans en ouvrir aucun.",
      inquietudes: [],
      pourquoi_interet: "Une visite courte, rien d'ouvert : rien ne dit encore ce qu'il cherche.",
      accroche: "Bonjour Monsieur Vidal, je vous appelle pour savoir si les projets que nous vous avons proposés correspondent à ce que vous cherchez." },
    echanges: [],
    visites: [visite("x7", 4000, 360, [["Dashboard", 120], ["MesProjets", 240]])],
    sessions: [],
  },
};


function clientExemple(x) {
  const c = { ...x, derniere: il(x.vu_min), en_ce_moment: x.vu_min < 3, jours: joursDe(...x.visites) };
  c.chaleur = chaleurDe(c);
  return { ...c, ...aTraiter(c) };
}
const MACSF = ["p1", "Macsf - Lorient"], TRAVERSIN = ["p2", "Le Traversin - Nantes"], DIJON = ["p3", "Pharmacie Dijon"], MONOPRIX = ["p4", "Murs Monoprix Lyon"], BIJOU = ["deal:d1", "Bijou Brigitte - Perpignan"];
function exempleRuche() {
  return {
    maintenant: new Date().toISOString(),
    equipe: [
      { email: "e1", prenom: "Jules", en_ligne: true, phrase: "est en train de suivre les transactions", depuis: "8 min", vu_le: il(0), jours: joursDe(0, 1500, 4400), sur: [], liens: [] },
      { email: "e2", prenom: "Maxime", en_ligne: false, phrase: "a analysé le dossier « Bijou Brigitte - Perpignan » et travaillé dans le CRM", derniere: { le: il(200), duree: "1 h 10" }, vu_le: il(200), jours: joursDe(200, 1600, 3000),
        sur: [{ genre: "analyse", cle: BIJOU[0], nom: BIJOU[1], temps_ms: 42 * 60000 }],
        liens: [{ le: il(15), qui: "Christophe Lepas", texte: "a envoyé un mail à Maxime", sujet: "Bail signé, version définitive" }] },
      { email: "e3", prenom: "Paul", en_ligne: false, phrase: "a géré la relation client avec Bruno Thiriet", derniere: { le: il(1500), duree: "35 min" }, vu_le: il(1500), jours: joursDe(1500), sur: [{ genre: "dossier", cle: DIJON[0], nom: DIJON[1], temps_ms: 12 * 60000 }], liens: [] },
      { email: "e4", prenom: "Nora", en_ligne: false, phrase: "a rentré un dossier et prospecté des agents", derniere: { le: il(1700), duree: "50 min" }, vu_le: il(1700), jours: joursDe(1700, 5800), sur: [],
        liens: [{ le: il(70), qui: "Léa Martin", texte: "a envoyé un mail à Nora", sujet: "Murs loués à Nice" }] },
      { email: "e5", prenom: "Coralie", en_ligne: false, phrase: "a appelé Agence du Port, analysé le dossier « KFC - Lyon » et prospecté des agents", derniere: { le: il(3100), duree: "45 min" }, vu_le: il(3100), jours: joursDe(3100), sur: [], liens: [] },
      { email: "e6", prenom: "Sourcing", en_ligne: false, phrase: "a parcouru les projets", derniere: { le: il(7000), duree: "20 min" }, vu_le: il(7000), jours: joursDe(7000), sur: [{ genre: "dossier", cle: MACSF[0], nom: MACSF[1], temps_ms: 8 * 60000 }], liens: [] },
    ],
    clients: [
      clientExemple({ email: "c5", fiche: "c5", nom: "Christophe Lepas", vu_min: 90, visites: [90, 1600, 4300], connexions: 3, temps_ms: 46 * 60000, questions: 0, vus: [vu(...MACSF, 39), vu(...TRAVERSIN, 5)] }),
      clientExemple({ email: "c3", fiche: "c3", nom: "Adrien Mina", vu_min: 1500, visites: [1500, 4200], connexions: 2, temps_ms: 17 * 60000, questions: 2, vus: [vu(...MONOPRIX, 11), vu("simulateur", "le simulateur", 4, "outil")] }),
      clientExemple({ email: "c6", nom: "Loic Grange", vu_min: 300, visites: [300], connexions: 1, temps_ms: 28 * 60000, questions: 0, vus: [vu(...TRAVERSIN, 12), vu(...MACSF, 9)] }),
      clientExemple({ email: "c1", fiche: "c1", nom: "Bruno Thiriet", vu_min: 1, visites: [1, 2900], connexions: 2, temps_ms: 9 * 60000, questions: 0, vus: [vu(...DIJON, 6)] }),
      clientExemple({ email: "c2", fiche: "c2", nom: "Thomas Garnier", vu_min: 2950, visites: [2950], connexions: 1, temps_ms: 14 * 60000, questions: 0, vus: [vu("comparateur", "le comparateur", 9, "outil")] }),
      clientExemple({ email: "c7", nom: "Alexandre Beaudry", vu_min: 4400, visites: [4400, 5900], connexions: 2, temps_ms: 8 * 60000, questions: 0, vus: [vu(...MACSF, 4)] }),
      clientExemple({ email: "c4", fiche: "c4", nom: "Louis Vidal", vu_min: 5800, visites: [5800], connexions: 1, temps_ms: 6 * 60000, questions: 0, vus: [] }),
      clientExemple({ email: "c8", nom: "Hajar Benali", vu_min: 200, visites: [200], connexions: 1, temps_ms: 3 * 60000, questions: 0, vus: [] }),
    ],
  };
}

// ———————————————————————————————————————— la géométrie
const polaire = (r, a) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

/** Vue « Qui » : chacun sur l'anneau de sa dernière visite ; le haut de l'anneau est laissé à son nom. */
function placesQui(personnes, maintenant) {
  const parAnneau = new Map();
  for (const p of personnes) {
    const n = p.en_ligne ? 0 : Math.max(0, anneauDe(p.vu_le || maintenant, maintenant));
    if (!parAnneau.has(n)) parAnneau.set(n, []);
    parAnneau.get(n).push(p);
  }
  const places = new Map();
  for (const [n, l] of parAnneau) {
    const R = RAYONS[n];
    const marge = 58 / R; // le nom de l'anneau, en haut
    const debut = -Math.PI / 2 + marge, etendue = 2 * Math.PI - 2 * marge;
    const serre = l.length * ESPACE_NOM > etendue * R; // trop de monde : en quinconce, de part et d'autre de l'anneau
    l.forEach((p, i) => {
      const r = serre ? R + (i % 2 ? 26 : -26) : R;
      places.set(p.id, polaire(r, debut + (etendue * (i + 0.5)) / l.length));
    });
  }
  return { places, anneaux: [...parAnneau.keys()] };
}

/** Les projets de la semaine : le temps des clients dessus, et qui y a passé du temps. */
function projetsDe(personnes) {
  const m = new Map();
  for (const p of personnes) for (const s of p.sur) {
    const x = m.get(s.cle) || { cle: s.cle, nom: s.nom, lien: s.lien || null, genre: s.genre, clients_ms: 0, equipe_ms: 0, gens: [] };
    if (p.genre === "client") x.clients_ms += s.temps_ms; else x.equipe_ms += s.temps_ms;
    x.gens.push({ id: p.id, temps_ms: s.temps_ms });
    m.set(s.cle, x);
  }
  return [...m.values()].sort((a, b) => b.clients_ms - a.clients_ms || b.equipe_ms - a.equipe_ms);
}

/** Vue « Sur quoi » : les alvéoles en cercle, chacun près du projet où il a passé le plus de temps. */
function placesSurQuoi(personnes, projets) {
  const montres = projets.slice(0, PROJETS_MAX);
  const max = Math.max(1, ...montres.map((x) => x.clients_ms));
  const R = montres.length > 5 ? RAYON_PROJETS + 30 : RAYON_PROJETS;
  const alveoles = new Map(montres.map((x, j) => {
    const a = -Math.PI / 2 + (2 * Math.PI * j) / montres.length;
    const part = x.clients_ms / max;
    return [x.cle, { ...polaire(R, a), angle: a, taille: x.clients_ms ? 74 + 56 * Math.sqrt(part) : 62, part }];
  }));
  const autour = new Map();
  for (const p of personnes) {
    const siens = p.sur.filter((s) => alveoles.has(s.cle)).sort((a, b) => b.temps_ms - a.temps_ms);
    if (!siens.length) continue;
    const c = siens[0].cle;
    if (!autour.has(c)) autour.set(c, []);
    autour.get(c).push(p);
  }
  const places = new Map();
  for (const [c, l] of autour) {
    const al = alveoles.get(c);
    l.forEach((p, k) => {
      const d = R + al.taille / 2 + 70 + (k % 2) * 46;
      places.set(p.id, polaire(d, al.angle + (k - (l.length - 1) / 2) * (0.5 / Math.max(1, l.length / 2)) * (230 / d)));
    });
  }
  return { places, alveoles };
}

// ———————————————————————————————————————— les pièces
function Trait({ a, b, epaisseur = 1, couleur, opacite = 1, flux = false, retard = 0 }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const long = Math.hypot(dx, dy);
  return (
    <div className="ruche-trait pointer-events-none absolute" style={{
      left: a.x, top: a.y - epaisseur / 2, width: long, height: epaisseur, background: couleur, borderRadius: epaisseur,
      transform: `rotate(${Math.atan2(dy, dx)}rad)`, transformOrigin: "0 50%", opacity: opacite, transition: "opacity .3s ease",
    }}>
      {/* Une lumière qui file vers la personne en ligne (13 déc. 2026, Jules : « une lumière qui traverse le trait »). */}
      {flux && <span className="dash-flux ruche-flux absolute top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full bg-vert" style={{ animationDelay: `${retard}s`, boxShadow: `0 0 10px 3px ${vert(0.55)}` }} />}
    </div>
  );
}

function Avatar({ p, taille = 28 }) {
  const enLigne = p.en_ligne ? { boxShadow: `0 0 0 4px ${vert(0.16)}, 0 0 18px 2px ${vert(0.45)}` } : {};
  if (p.genre === "equipe") {
    return (
      <span className="grid flex-none place-items-center overflow-hidden rounded-full bg-pervenche/15 text-[12px] font-medium text-pervenche ring-1 ring-pervenche/40" style={{ width: taille, height: taille, ...enLigne }}>
        {p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" draggable={false} /> : (p.nom || "?")[0]}
      </span>
    );
  }
  const chaud = p.chaleur === "chaud", tiede = p.chaleur === "tiède";
  return (
    <span className="grid flex-none place-items-center rounded-full bg-relief" style={{ width: taille, height: taille, boxShadow: chaud ? `inset 0 0 0 1.5px ${ambre(0.75)}` : undefined, ...enLigne, ...(chaud && p.en_ligne ? { boxShadow: `inset 0 0 0 1.5px ${ambre(0.75)}, 0 0 0 4px ${vert(0.16)}, 0 0 18px 2px ${vert(0.45)}` } : {}) }}>
      <span className="h-2 w-2 rounded-full" style={{ background: chaud ? ambre(1) : tiede ? ambre(0.5) : "rgb(var(--k-brume-rgb) / 0.8)" }} />
    </span>
  );
}

function Badge({ niveau }) {
  if (niveau === "chaud") return <span className="rounded-full px-2 py-0.5 text-[12px] text-lu-ia" style={{ background: ambre(0.16) }}>Chaud</span>;
  if (niveau === "tiède") return <span className="rounded-full bg-relief px-2 py-0.5 text-[12px] text-craie">Tiède</span>;
  return <span className="rounded-full bg-relief px-2 py-0.5 text-[12px] text-brume">Froid</span>;
}

function Barre({ part, couleur = ambre(0.8) }) {
  return <span className="block h-1.5 w-full overflow-hidden rounded-full bg-relief"><span className="block h-full rounded-full" style={{ width: `${Math.max(4, Math.round(part * 100))}%`, background: couleur }} /></span>;
}

const TITRE_PANNEAU = "m-0 text-[13px] font-medium uppercase tracking-[0.06em] text-brume";
const BOUTON = "inline-flex h-9 items-center gap-2 rounded-[12px] bg-relief px-3.5 text-[14px] text-encre transition-colors hover:bg-encre/[0.07]";

function Accueil({ clients, projets, onPersonne, onProjet }) {
  const aTraiterListe = clients.filter((c) => c.chaleur !== "froid").sort((a, b) => b.score - a.score).slice(0, 6);
  const top = projets.filter((x) => x.clients_ms > 0).slice(0, 5);
  const max = Math.max(1, ...top.map((x) => x.clients_ms));
  return (
    <div className="flex flex-col gap-7">
      <section className="flex flex-col gap-2">
        <h3 className={TITRE_PANNEAU}>À traiter cette semaine</h3>
        {!aTraiterListe.length && <p className="m-0 text-[14px] text-ardoise">Aucun client chaud ni tiède ces sept jours.</p>}
        <div className="flex flex-col">
          {aTraiterListe.map((c) => (
            <button key={c.id} type="button" onClick={() => onPersonne(c.id)} className="-mx-2 flex flex-col gap-1 rounded-[12px] px-2 py-2.5 text-left transition-colors hover:bg-encre/[0.05]">
              <span className="flex items-center justify-between gap-2"><span className="truncate text-[15px] text-encre">{c.nom}</span><Badge niveau={c.chaleur} /></span>
              <span className="text-[13px] leading-[18px] text-ardoise">{c.brut.pourquoi}</span>
              <span className="text-[13px] leading-[18px] text-craie">→ {c.brut.action}</span>
            </button>
          ))}
        </div>
      </section>
      {top.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={TITRE_PANNEAU}>Projets qui chauffent</h3>
          {top.map((x) => (
            <button key={x.cle} type="button" onClick={() => onProjet(x.cle)} className="-mx-2 flex flex-col gap-1.5 rounded-[12px] px-2 py-2 text-left transition-colors hover:bg-encre/[0.05]">
              <span className="flex items-baseline justify-between gap-2 text-[14px]"><span className="truncate text-encre">{x.nom}</span><span className="flex-none tabular-nums text-ardoise">{dureeCourte(x.clients_ms)}</span></span>
              <Barre part={x.clients_ms / max} />
            </button>
          ))}
        </section>
      )}
    </div>
  );
}

// Un client : la partie action en tête, puis exactement sa fiche de Suivi > Clients (13 déc. 2026, Jules : « quand on clique
// sur un client, on doit voir comme dans la partie client : le résumé, et voir son écran ; c'est important »). Le résumé est
// celui du Suivi : s'il manque ou n'est plus à jour, le Suivi le fait refaire par l'IA (un appel court, comme sur sa page).
// « d'aujourd'hui », « d'hier », « de jeudi », « du 9 décembre » : le jour d'un écran enregistré.
function duJour(v, maintenant = Date.now()) {
  const d = new Date(v);
  const ecart = Math.round((Date.parse(jourCle(maintenant)) - Date.parse(jourCle(d))) / 86400000);
  if (ecart <= 0) return "d'aujourd'hui";
  if (ecart === 1) return "d'hier";
  if (ecart < 7) return `de ${d.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "Europe/Paris" })}`;
  return `du ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" })}`;
}

// « Aujourd'hui », « Hier », « Jeudi », « Le 9 décembre » : le même jour, en bouton.
const jourCourt = (v, maintenant) => {
  const j = duJour(v, maintenant);
  const court = j.startsWith("d'") ? j.slice(2) : j.startsWith("de ") ? j.slice(3) : `le ${j.slice(3)}`;
  return court.charAt(0).toUpperCase() + court.slice(1);
};

// Son écran, tout de suite (13 déc. 2026, Jules : « beaucoup plus direct : à la place de prochaine action ou de préparer le
// WhatsApp, voir son écran d'aujourd'hui, ou d'hier ») : en direct s'il est là, sinon sa dernière visite enregistrée en
// grand, et un bouton par jour d'avant (le dernier écran de chaque jour, trois au plus). Les visites viennent de la même
// fiche que Suivi > Clients.
function SesEcrans({ c, la, visites, exemple, maintenant, onDirect, onRevoir }) {
  const parJour = [];
  for (const v of [...visites].filter((x) => x.ecran || exemple).sort((a, b) => Date.parse(b.debut) - Date.parse(a.debut))) {
    if (la && v.en_ce_moment) continue;
    if (!parJour.some((x) => jourCle(x.debut) === jourCle(v.debut))) parJour.push(v);
  }
  const [premiere, ...autres] = parJour;
  const GRAND = "k-btn k-btn--principal h-11 w-full justify-center text-[15px] disabled:opacity-50";
  const titre = exemple ? "Exemple inventé : pas d'écran enregistré" : undefined;
  if (!la && !premiere) return <p className="m-0 text-[13px] text-brume">Aucun écran enregistré pour l'instant.{c.fiche_cle && <> <button type="button" onClick={() => ouvrirFiche(c.fiche_cle, { nom: c.nom })} className="text-ardoise underline-offset-2 hover:text-encre hover:underline" style={{ background: "transparent" }}>Sa fiche</button></>}</p>;
  return (
    <div className="flex flex-col gap-2">
      {la
        ? <button type="button" onClick={onDirect} className={GRAND}><MonitorPlay className="h-4 w-4" />Voir son écran en direct</button>
        : <button type="button" disabled={exemple} title={titre} onClick={() => onRevoir(premiere)} className={GRAND}><Play className="h-4 w-4" />Voir son écran {duJour(premiere.debut, maintenant)}</button>}
      <div className="flex flex-wrap gap-2">
        {(la ? parJour : autres).slice(0, 3).map((v) => (
          <button key={v.id} type="button" disabled={exemple} title={titre} onClick={() => onRevoir(v)} className={`${BOUTON} disabled:opacity-60`}><Play className="h-3.5 w-3.5" />{jourCourt(v.debut, maintenant)}</button>
        ))}
        {c.fiche_cle && <button type="button" onClick={() => ouvrirFiche(c.fiche_cle, { nom: c.nom })} className={BOUTON}>Fiche</button>}
      </div>
    </div>
  );
}

function PanneauClient({ p, maintenant, exemple, onProjet, ouvrirEcran = false }) {
  const c = p.brut;
  const [ecran, setEcran] = useState(null);
  const [revoir, setRevoir] = useState(null);
  const suivi = useQuery({ queryKey: ["suivi-client", c.email], queryFn: () => base44.request("GET", `/api/suivi/clients/${encodeURIComponent(c.email)}`), enabled: !!c.email && !exemple, refetchInterval: 30000 });
  const lues = useQuery({ queryKey: ["sessions-simulateur"], queryFn: () => base44.request("GET", "/api/simulateur/sessions"), staleTime: 30_000, refetchInterval: 30_000, enabled: !exemple });
  const fiche = exemple ? { nom: c.nom, resume: null, echanges: [], visites: [], sessions: [], ...(c.fiche ? FICHES_EXEMPLE[c.fiche] : {}) } : null;
  const sessions = fiche ? fiche.sessions : (lues.data?.sessions || []).filter((s) => String(s.par || "").toLowerCase() === c.email);
  const la = exemple ? null : sessions.find((s) => s.en_ce_moment) || null;
  const max = Math.max(1, ...(c.vus || []).map((v) => v.temps_ms));
  // Son écran ouvert d'office (la notification) : en direct s'il est là, sinon sa dernière visite enregistrée.
  const ouvert = useRef(false);
  useEffect(() => {
    if (!ouvrirEcran || exemple || ouvert.current || !lues.data || !suivi.data) return;
    ouvert.current = true;
    if (la) { setEcran(la); return; }
    const v = [...(suivi.data.visites || [])].filter((x) => x.ecran).sort((a, b) => Date.parse(b.debut) - Date.parse(a.debut))[0];
    if (v) setRevoir(v);
  }, [ouvrirEcran, exemple, lues.data, suivi.data, la]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-2"><Avatar p={p} taille={30} /><span className="text-[19px] text-encre">{c.nom}</span><Badge niveau={p.chaleur} /></span>
        <span className="text-[13px] text-brume">{c.en_ce_moment ? "Sur la plateforme en ce moment" : `Vu ${quand(c.derniere, maintenant)}`}</span>
      </div>
      <SesEcrans c={c} la={la} visites={(fiche || suivi.data)?.visites || []} exemple={!!exemple} maintenant={maintenant} onDirect={() => setEcran(la)} onRevoir={setRevoir} />
      <div className="grid grid-cols-3 gap-2">
        {[[c.connexions || 0, c.connexions > 1 ? "visites" : "visite"], [dureeCourte(c.temps_ms), "en tout"], [c.chaleur?.score ?? 0, "de chaleur"]].map(([v, l]) => (
          <span key={l} className="flex flex-col rounded-[14px] bg-relief px-3 py-2.5"><span className="text-[17px] tabular-nums text-encre">{v}</span><span className="text-[12px] text-brume">{l}</span></span>
        ))}
      </div>
      {(c.vus || []).length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={TITRE_PANNEAU}>Ce qu'il a regardé</h3>
          {c.vus.map((v) => (
            <button key={v.cle} type="button" disabled={v.genre !== "dossier"} onClick={() => onProjet(v.cle)} className="-mx-2 flex flex-col gap-1.5 rounded-[12px] px-2 py-1.5 text-left transition-colors enabled:hover:bg-encre/[0.05] disabled:cursor-default">
              <span className="flex items-baseline justify-between gap-2 text-[14px]"><span className="truncate text-encre">{v.nom}</span><span className="flex-none tabular-nums text-ardoise">{dureeCourte(v.temps_ms)}</span></span>
              <Barre part={v.temps_ms / max} couleur={v.genre === "dossier" ? ambre(0.8) : "rgb(var(--k-brume-rgb) / 0.7)"} />
            </button>
          ))}
        </section>
      )}
      {/* Sa fiche du Suivi, telle quelle : résumé de l'IA, inquiétudes et intérêt, la phrase pour ouvrir l'appel, ses
          questions, ses visites avec « Revoir » (son écran enregistré), le simulateur. */}
      <div className="-mt-3 border-t border-divider">
        <DetailClient key={c.email} email={c.email} sessions={sessions} exemple={fiche} />
      </div>
      {ecran && <EcranDirect session={ecran.session} nom={c.nom} onFermer={() => setEcran(null)} />}
      {revoir && <LecteurEcran titre={`${c.nom} · son écran ${duJour(revoir.debut, maintenant)}`} url={`/api/suivi/visites/${revoir.id}/ecran`} onFermer={() => setRevoir(null)} />}
    </div>
  );
}

function PanneauEquipe({ p, maintenant, onProjet }) {
  const e = p.brut;
  const max = Math.max(1, ...(e.sur || []).map((s) => s.temps_ms));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-2"><Avatar p={p} taille={30} /><span className="text-[19px] text-encre">{e.prenom}</span><span className="rounded-full bg-pervenche/15 px-2 py-0.5 text-[12px] text-pervenche">Équipe</span></span>
        <span className="text-[13px] text-brume">{e.en_ligne ? `En ligne depuis ${e.depuis}` : `Dernière connexion ${quand(e.derniere?.le, maintenant)}${e.derniere?.duree ? ` · ${e.derniere.duree}` : ""}`}</span>
      </div>
      <section className="flex flex-col gap-1.5">
        <h3 className={TITRE_PANNEAU}>{e.en_ligne ? "En ce moment" : "Sa dernière session"}</h3>
        <p className="m-0 text-[14px] leading-[20px] text-craie"><span className="text-encre">{e.prenom}</span> {e.phrase}.</p>
      </section>
      {(e.sur || []).length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={TITRE_PANNEAU}>Cette semaine</h3>
          {e.sur.map((s) => (
            <button key={s.cle} type="button" onClick={() => onProjet(s.cle)} className="-mx-2 flex flex-col gap-1.5 rounded-[12px] px-2 py-1.5 text-left transition-colors hover:bg-encre/[0.05]">
              <span className="flex items-baseline justify-between gap-2 text-[14px]"><span className="truncate text-encre">{s.nom}</span><span className="flex-none tabular-nums text-ardoise">{dureeCourte(s.temps_ms)}</span></span>
              <Barre part={s.temps_ms / max} couleur={lavande(0.8)} />
            </button>
          ))}
        </section>
      )}
      {(e.liens || []).length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={TITRE_PANNEAU}>Ses mails du jour</h3>
          {e.liens.map((x, k) => (
            <div key={k} className="flex flex-col gap-0.5 rounded-[14px] bg-relief px-3.5 py-2.5">
              <span className="flex items-baseline justify-between gap-2 text-[13.5px]"><span className="min-w-0 truncate text-encre">{x.qui}</span><span className="flex-none text-[12px] tabular-nums text-brume">{quand(x.le, maintenant)}</span></span>
              {x.sujet && <span className="truncate text-[12.5px] text-craie">« {x.sujet} »</span>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function PanneauProjet({ x, parId, onPersonne }) {
  const navigate = useNavigate();
  const clients = x.gens.filter((g) => parId.get(g.id)?.genre === "client");
  const equipe = x.gens.filter((g) => parId.get(g.id)?.genre === "equipe");
  const phrase = [
    clients.length ? `${pluriel(clients.length, "client différent", "clients différents")} dessus cette semaine, ${dureeCourte(x.clients_ms)} en tout` : "Aucun client dessus cette semaine",
    equipe.length ? `${equipe.map((g) => parId.get(g.id).nom).join(" et ")} y ${equipe.length > 1 ? "ont" : "a"} travaillé` : null,
  ].filter(Boolean).join(" ; ");
  const gens = [...x.gens].sort((a, b) => b.temps_ms - a.temps_ms);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="h-9 w-9 flex-none rounded-full" style={{ background: x.clients_ms ? ambre(0.55) : lavande(0.35) }} />
        <span className="text-[19px] leading-6 text-encre">{x.nom}</span>
      </div>
      <p className="m-0 text-[14px] leading-[20px] text-craie">{phrase}.</p>
      <section className="flex flex-col gap-1">
        <h3 className={TITRE_PANNEAU}>Qui l'a regardé</h3>
        {gens.map((g) => { const p = parId.get(g.id); return p ? (
          <button key={g.id} type="button" onClick={() => onPersonne(g.id)} className="-mx-2 flex items-center gap-2.5 rounded-[12px] px-2 py-1.5 text-left transition-colors hover:bg-encre/[0.05]">
            <Avatar p={p} taille={24} /><span className="min-w-0 flex-1 truncate text-[14px] text-encre">{p.nom}</span><span className="flex-none text-[13px] tabular-nums text-ardoise">{dureeCourte(g.temps_ms)}</span>
          </button>) : null; })}
      </section>
      {x.lien && <div><button type="button" onClick={() => navigate(x.lien)} className={BOUTON}>Ouvrir le dossier</button></div>}
    </div>
  );
}

// ———————————————————————————————————————— la Ruche
export default function Ruche({ titre }) {
  const { data, isLoading } = useQuery({ queryKey: ["dashboard-equipe-plateau"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/plateau"), refetchInterval: 20_000 });
  const [exemple, setExemple] = useState(false);
  const exempleDonnees = useMemo(() => (exemple ? exempleRuche() : null), [exemple]);
  const [mode, setMode] = useState("qui"); // « qui » ou « quoi »
  const [montrer, setMontrer] = useState({ equipe: true, clients: true });
  // Ouverte depuis la notification d'arrivée d'un client (13 déc. 2026, Jules : « on clique et là on voit ») :
  // `?client=<email>&ecran=1` choisit le client et ouvre son écran.
  const [params] = useSearchParams();
  const clientDemande = (params.get("client") || "").toLowerCase();
  const ecranDemande = params.get("ecran") === "1";
  const [sel, setSel] = useState(() => (clientDemande ? { personne: `c:${clientDemande}` } : null)); // { personne: id } ou { projet: cle }
  const [jour, setJour] = useState(null);
  const [lecture, setLecture] = useState(false);
  const [vue, setVue] = useState(DEPART);
  const glisse = useRef(null);
  const doigts = useRef(new Map());
  const pince = useRef(null);
  const cadre = useRef(null);

  const source = exemple ? exempleDonnees : data;
  const maintenant = source?.maintenant ? Date.parse(source.maintenant) : Date.now();

  const toutes = useMemo(() => [
    ...(source?.equipe || []).map((e) => ({ id: `e:${e.email}`, genre: "equipe", nom: e.prenom, photo: e.photo, en_ligne: e.en_ligne, vu_le: e.vu_le || e.derniere?.le, jours: e.jours || [], sur: e.sur || [], brut: e })),
    ...(source?.clients || []).map((c) => ({ id: `c:${c.email}`, genre: "client", nom: c.nom, en_ligne: c.en_ce_moment, vu_le: c.derniere, jours: c.jours || [], sur: (c.vus || []).filter((v) => v.genre === "dossier"), chaleur: c.chaleur?.niveau || "froid", score: c.chaleur?.score || 0, brut: c })),
  ], [source]);
  const personnes = useMemo(() => toutes.filter((p) => (p.genre === "equipe" ? montrer.equipe : montrer.clients)), [toutes, montrer]);
  const parId = useMemo(() => new Map(toutes.map((p) => [p.id, p])), [toutes]);
  const clients = toutes.filter((p) => p.genre === "client");
  const projets = useMemo(() => projetsDe(personnes), [personnes]);
  const qui = useMemo(() => placesQui(personnes, maintenant), [personnes, maintenant]);
  const quoi = useMemo(() => placesSurQuoi(personnes, projets), [personnes, projets]);
  const anneauxNoms = nomsDesAnneaux(maintenant);
  const projetsMontres = projets.filter((x) => quoi.alveoles.has(x.cle));

  // Le bandeau des chiffres.
  const enLigne = toutes.filter((p) => p.en_ligne).length;
  const tempsClients = clients.reduce((a, c) => a + (c.brut.temps_ms || 0), 0);
  const questions = clients.reduce((a, c) => a + (c.brut.questions || 0), 0);
  const chauds = clients.filter((c) => c.chaleur === "chaud").length;

  // La sélection : ce qui reste vif autour d'elle.
  const lies = useMemo(() => {
    if (!sel) return null;
    if (sel.personne) { const p = parId.get(sel.personne); return new Set([sel.personne, ...(p?.sur || []).map((s) => s.cle)]); }
    const x = projets.find((y) => y.cle === sel.projet);
    return new Set([sel.projet, ...(x?.gens || []).map((g) => g.id)]);
  }, [sel, parId, projets]);

  // La semaine : les sept derniers jours, et combien sont venus chacun.
  const jours = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = new Date(maintenant - (6 - i) * 86400000);
    const cle = jourCle(d);
    return { cle, mot: d.toLocaleDateString("fr-FR", { weekday: "short", timeZone: "Europe/Paris" }).replace(".", ""), num: d.toLocaleDateString("fr-FR", { day: "numeric", timeZone: "Europe/Paris" }), n: personnes.filter((p) => p.jours.includes(cle)).length };
  }), [maintenant, personnes]);
  const maxJour = Math.max(1, ...jours.map((j) => j.n));
  useEffect(() => {
    if (!lecture) return undefined;
    let i = 0;
    setJour(jours[0].cle);
    const t = setInterval(() => {
      i += 1;
      if (i >= jours.length) { clearInterval(t); setLecture(false); setTimeout(() => setJour(null), 1400); return; }
      setJour(jours[i].cle);
    }, 1000);
    return () => clearInterval(t);
  }, [lecture]);

  // Échap : on revient à l'accueil du panneau.
  useEffect(() => {
    const f = (e) => { if (e.key === "Escape") setSel(null); };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  // La molette : pincement ou molette seule = zoom autour du pointeur ; deux doigts = déplacement.
  useEffect(() => {
    const el = cadre.current;
    if (!el) return undefined;
    const f = (e) => {
      e.preventDefault();
      const zoom = e.ctrlKey || e.deltaMode === 1 || (Math.abs(e.deltaX) < 1 && Math.abs(e.deltaY) >= 50);
      if (!zoom) { setVue((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })); return; }
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
      setVue((v) => {
        const k = Math.min(2.2, Math.max(0.3, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, []);
  // Au téléphone (14 déc. 2026, Jules : « sur téléphone, on voit juste une petite partie ») : la carte part cadrée sur les
  // anneaux occupés, à la taille de l'écran ; le cadrage d'ordinateur reste DEPART.
  const rayonMax = Math.max(RAYONS[0], ...qui.anneaux.map((n) => RAYONS[n] || 0));
  const cadrage = () => {
    const el = cadre.current;
    if (!el || window.innerWidth >= 768) return DEPART;
    const demi = Math.min(el.clientWidth / 2 - 90, el.clientHeight / 2 - 30);
    return { x: 0, y: 0, k: Math.max(0.5, Math.min(DEPART.k, demi / rayonMax)) };
  };
  useEffect(() => { if (window.innerWidth < 768) setVue(cadrage()); }, [rayonMax]);
  // Les noms restent lisibles quand la carte est petite (au moins 10 px à l'écran), au téléphone seulement.
  const lettre = typeof window !== "undefined" && window.innerWidth < 768 ? Math.max(1, 0.72 / vue.k) : 1;
  const zoomer = (f) => setVue((v) => { const k = Math.min(2.2, Math.max(0.3, v.k * f)); return { k, x: (v.x * k) / v.k, y: (v.y * k) / v.k }; });

  const ouvrirProjet = (cle) => { setMode("quoi"); setSel({ projet: cle }); };
  const vif = (cle) => !lies || lies.has(cle);
  const allume = (p) => !jour || p.jours.includes(jour);

  // Les traits de la vue en cours.
  const traits = [];
  if (mode === "qui") {
    personnes.forEach((p, i) => {
      const b = qui.places.get(p.id);
      if (!b) return;
      const d = Math.hypot(b.x, b.y) || 1, u = { x: b.x / d, y: b.y / d };
      const a = { x: u.x * 58, y: u.y * 58 }, f = { x: b.x - u.x * 17, y: b.y - u.y * 17 };
      const couleur = p.en_ligne ? vert(0.55) : p.chaleur === "chaud" ? ambre(0.45) : "rgb(var(--k-encre-rgb) / 0.09)";
      traits.push(<Trait key={`q:${p.id}`} a={a} b={f} epaisseur={p.en_ligne ? 1.5 : 1} couleur={couleur} opacite={vif(p.id) && allume(p) ? 1 : 0.25} flux={p.en_ligne} retard={(i * 0.8) % 3.2} />);
    });
  } else {
    const max = Math.max(1, ...projetsMontres.flatMap((x) => x.gens.map((g) => g.temps_ms)));
    for (const x of projetsMontres) {
      const al = quoi.alveoles.get(x.cle);
      for (const g of x.gens) {
        const p = parId.get(g.id), b = quoi.places.get(g.id);
        if (!p || !b) continue;
        const dx = b.x - al.x, dy = b.y - al.y, d = Math.hypot(dx, dy) || 1;
        const a = { x: al.x + (dx / d) * al.taille * 0.5, y: al.y + (dy / d) * al.taille * 0.5 }, f = { x: b.x - (dx / d) * 17, y: b.y - (dy / d) * 17 };
        const couleur = p.genre === "equipe" ? lavande(0.6) : p.chaleur === "chaud" ? ambre(0.7) : "rgb(var(--k-encre-rgb) / 0.22)";
        traits.push(<Trait key={`s:${g.id}:${x.cle}`} a={a} b={f} epaisseur={1 + 4 * (g.temps_ms / max)} couleur={couleur} opacite={(!lies || (lies.has(g.id) && lies.has(x.cle))) && allume(p) ? 1 : 0.15} />);
      }
    }
  }

  const chiffres = [
    [enLigne, "en ligne"],
    [clients.length, `client${clients.length > 1 ? "s" : ""} venu${clients.length > 1 ? "s" : ""} en 7 jours`],
    [dureeCourte(tempsClients), "passées par les clients"],
    [questions, `question${questions > 1 ? "s" : ""} posée${questions > 1 ? "s" : ""} à l'IA`],
    [chauds, `client${chauds > 1 ? "s" : ""} chaud${chauds > 1 ? "s" : ""}`],
  ];
  const choisi = sel?.personne ? parId.get(sel.personne) : null;
  const projetChoisi = sel?.projet ? projets.find((x) => x.cle === sel.projet) : null;

  return (
    <section className="relative -mx-6 -my-6 flex h-[100dvh] flex-col overflow-hidden max-md:-mx-4 max-md:h-auto max-md:overflow-visible" aria-label="La ruche">
      <style>{`
        @keyframes dash-pouls { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .25; transform: scale(.7); } }
        @keyframes ruche-flux { 0% { left: 0; opacity: 0; } 15% { opacity: 1; } 85% { opacity: 1; } 100% { left: 100%; opacity: 0; } }
        @keyframes ruche-apparait { from { opacity: 0; } }
        .dash-pouls { animation: dash-pouls 2.6s ease-in-out infinite; }
        .ruche-flux { animation: ruche-flux 3.2s cubic-bezier(.45,0,.55,1) infinite both; }
        .ruche-trait { animation: ruche-apparait .5s ease .35s both; }
        @media (prefers-reduced-motion: reduce) { .dash-flux { display: none; } .ruche-noeud { transition: none !important; } }
      `}</style>
      <div className="flex-none px-6 pt-6 max-md:px-4">{titre}</div>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-none flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 pb-3 pt-5 max-md:px-4">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-[14px]">
            {exemple && <span className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-[12.5px] text-alerte">Exemple inventé</span>}
            {isLoading && !exemple ? <span className="text-ardoise">Chargement…</span> : chiffres.map(([v, l]) => (
              <span key={l} className="whitespace-nowrap"><span className="tabular-nums text-encre">{v}</span> <span className="text-ardoise">{l}</span></span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Qui / Sur quoi aux mêmes pastilles que les autres commandes (13 déc. 2026, Jules : « la même taille que les autres »). */}
            {[["qui", "Qui"], ["quoi", "Sur quoi"]].map(([m, mot]) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`k-pastille-ronde ${mode === m ? "" : "!text-ardoise hover:!text-encre"}`}>{mot}</button>
            ))}
            {[["equipe", "Équipe"], ["clients", "Clients"]].map(([k, mot]) => (
              <button key={k} type="button" aria-pressed={montrer[k]} onClick={() => setMontrer((m) => { const n = { ...m, [k]: !m[k] }; return n.equipe || n.clients ? n : m; })}
                className={`k-pastille-ronde ${montrer[k] ? "" : "!text-brume line-through decoration-brume/60"}`}>{mot}</button>
            ))}
            {import.meta.env.DEV && <button type="button" onClick={() => { setExemple((x) => !x); setSel(null); }} className="k-pastille-ronde">{exemple ? "Revenir au vrai" : "Voir un exemple"}</button>}
            <button type="button" onClick={() => zoomer(1 / 1.25)} className="k-pastille-ronde !px-3 text-[17px]" aria-label="Dézoomer">−</button>
            <button type="button" onClick={() => zoomer(1.25)} className="k-pastille-ronde !px-3 text-[17px]" aria-label="Zoomer">+</button>
            <button type="button" onClick={() => { setVue(cadrage()); setSel(null); }} className="k-pastille-ronde">Recentrer</button>
          </div>
        </div>
  
          <div ref={cadre} className="relative min-h-0 flex-1 cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing max-md:h-[64svh] max-md:min-h-[420px] max-md:flex-none"
            onPointerDown={(e) => {
              doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (doigts.current.size === 2) { const [a, b] = [...doigts.current.values()]; pince.current = { d: Math.hypot(a.x - b.x, a.y - b.y), v: vue }; glisse.current = null; return; }
              if (e.button !== 0 || e.target.closest("button")) return; glisse.current = { x: e.clientX, y: e.clientY, v: vue, bouge: false }; e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (doigts.current.has(e.pointerId)) doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const pc = pince.current;
              if (pc && doigts.current.size === 2) {
                const [a, b] = [...doigts.current.values()];
                const k = Math.min(2.2, Math.max(0.3, pc.v.k * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pc.d))));
                setVue({ k, x: (pc.v.x * k) / pc.v.k, y: (pc.v.y * k) / pc.v.k });
                return;
              }
              const g = glisse.current; if (!g) return; if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 4) g.bouge = true; setVue({ ...g.v, x: g.v.x + e.clientX - g.x, y: g.v.y + e.clientY - g.y });
            }}
            onPointerUp={(e) => { doigts.current.delete(e.pointerId); if (pince.current) { if (doigts.current.size < 2) pince.current = null; glisse.current = null; return; } const g = glisse.current; glisse.current = null; if (g && !g.bouge) setSel(null); }}
            onPointerCancel={(e) => { doigts.current.delete(e.pointerId); pince.current = null; glisse.current = null; }}>
            <div className="absolute left-1/2 top-1/2" style={{ transform: `translate(${vue.x}px, ${vue.y}px) scale(${vue.k})`, transformOrigin: "0 0" }}>
              {/* Les anneaux : la distance au centre dit le jour de la dernière visite. */}
              <svg className="pointer-events-none absolute overflow-visible transition-opacity duration-500" style={{ left: 0, top: 0, opacity: mode === "qui" ? 1 : 0 }} width="1" height="1">
                {qui.anneaux.map((n) => <circle key={n} r={RAYONS[n]} fill="none" className="stroke-encre/[0.14]" strokeWidth="1" strokeDasharray="2 7" />)}
              </svg>
              {qui.anneaux.map((n) => (
                <span key={n} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-[12px] text-brume transition-opacity duration-500" style={{ left: 0, top: -RAYONS[n], opacity: mode === "qui" ? 1 : 0, ...(lettre > 1 ? { fontSize: `${12 * lettre}px` } : {}) }}>{anneauxNoms[n]}</span>
              ))}
              {traits}
              {/* Les alvéoles des projets : elles sortent du centre quand on passe à « Sur quoi ». */}
              {projets.map((x) => {
                const al = quoi.alveoles.get(x.cle);
                const la = mode === "quoi" && al;
                const t = al?.taille || 70;
                return (
                  <button key={x.cle} type="button" onClick={() => setSel({ projet: x.cle })} title={x.nom}
                    className="ruche-noeud absolute grid place-items-center rounded-full px-3 text-center"
                    style={{ left: la ? al.x : 0, top: la ? al.y : 0, width: t, height: t, transition: GLISSE,
                      background: x.clients_ms ? ambre(0.14 + 0.5 * (al?.part || 0)) : lavande(0.22),
                      opacity: la ? (vif(x.cle) ? 1 : 0.25) : 0, transform: `translate(-50%, -50%) scale(${la ? 1 : 0.3})`, pointerEvents: la ? "auto" : "none" }}>
                    <span className="flex flex-col items-center">
                      <span className="line-clamp-2 text-[12px] leading-[15px] text-encre">{x.nom}</span>
                      {x.clients_ms > 0 && <span className="text-[11px] tabular-nums text-craie">{dureeCourte(x.clients_ms)}</span>}
                    </span>
                  </button>
                );
              })}
              {/* Klocka au centre, dans un rond (13 déc. 2026, Jules : « à la place de l'hexagone, je veux que ce soit rond »). */}
              <div className="pointer-events-none absolute grid h-[112px] w-[112px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-surface-pleine ring-1 ring-encre/[0.16]">
                <span className="flex flex-col items-center gap-0.5">
                  <span className="font-titre text-[22px] tracking-[-0.01em] text-encre">Klocka</span>
                  <span className="flex items-center gap-1.5 text-[11.5px] text-ardoise">{enLigne > 0 && <span className="dash-pouls h-1.5 w-1.5 rounded-full bg-vert" />}{enLigne} en ligne</span>
                </span>
              </div>
              {!isLoading && !personnes.length && <span className="absolute w-[280px] -translate-x-1/2 pt-[70px] text-center text-[14px] text-ardoise">Personne cette semaine.</span>}
              {/* Les noms : l'avatar sur sa place, le nom vers l'extérieur. */}
              {personnes.map((p) => {
                const b = mode === "qui" ? qui.places.get(p.id) : quoi.places.get(p.id);
                const ici = b || qui.places.get(p.id) || { x: 0, y: 0 };
                const visible = !!b;
                const gauche = ici.x < -4;
                const op = !visible ? 0 : !allume(p) ? 0.18 : vif(p.id) ? 1 : 0.25;
                return (
                  <div key={p.id} className="ruche-noeud absolute" style={{ left: ici.x, top: ici.y, opacity: op, transition: GLISSE, pointerEvents: visible ? "auto" : "none", zIndex: sel?.personne === p.id ? 2 : 1 }}>
                    <button type="button" onClick={() => setSel({ personne: p.id })}
                      className={`absolute top-0 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full py-1 transition-colors hover:bg-encre/[0.07] ${gauche ? "right-0 translate-x-[18px] flex-row-reverse pl-3 pr-1" : "left-0 -translate-x-[18px] pl-1 pr-3"} ${sel?.personne === p.id ? "bg-encre/[0.09]" : ""}`}>
                      <Avatar p={p} />
                      <span className={`text-[14px] ${p.genre === "client" && p.chaleur === "chaud" ? "text-lu-ia" : "text-encre"}`} style={lettre > 1 ? { fontSize: `${14 * lettre}px` } : undefined}>{p.nom}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
          {/* Rejouer la semaine. */}
          <div className="flex flex-none items-end gap-4 px-6 pb-5 pt-2 max-md:px-4">
            <div className="flex flex-col items-start gap-1.5">
              <span className="text-[12px] text-brume">Rejouer la semaine</span>
              <button type="button" onClick={() => { if (lecture) { setLecture(false); setJour(null); } else setLecture(true); }} aria-label={lecture ? "Arrêter" : "Rejouer la semaine"}
                className="grid h-9 w-9 place-items-center rounded-full bg-relief text-encre transition-colors hover:bg-encre/[0.12]">
                {lecture ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
              </button>
            </div>
            <div className="grid min-w-0 flex-1 grid-cols-7 gap-1.5">
              {jours.map((j) => (
                <button key={j.cle} type="button" onClick={() => { setLecture(false); setJour((x) => (x === j.cle ? null : j.cle)); }}
                  className={`flex flex-col items-stretch gap-1 rounded-[10px] px-1 pb-1 pt-1.5 transition-colors hover:bg-encre/[0.05] ${jour === j.cle ? "bg-encre/[0.07]" : ""}`}>
                  <span className="flex h-7 items-end justify-center"><span className="w-full max-w-[44px] rounded-[3px] transition-colors" style={{ height: `${Math.max(2, (j.n / maxJour) * 28)}px`, background: jour === j.cle ? ambre(0.85) : "rgb(var(--k-encre-rgb) / 0.18)" }} /></span>
                  <span className={`text-center text-[12px] ${jour === j.cle ? "text-encre" : "text-ardoise"}`}>{j.mot} {j.num}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Le panneau de droite, à hauteur des chiffres et des commandes, un filet entre lui et la carte (13 déc. 2026, Jules :
            « que ça remonte jusqu'en haut, avec une petite ligne de démarcation »). */}
        <aside className="w-[440px] flex-none overflow-y-auto border-l border-divider px-6 pb-8 pt-5 max-md:w-full max-md:overflow-visible max-md:border-l-0 max-md:border-t max-md:px-4">
          {sel && (
            <button type="button" onClick={() => setSel(null)} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ardoise transition-colors hover:text-encre">
              <X className="h-3.5 w-3.5" />À traiter cette semaine
            </button>
          )}
          {choisi?.genre === "client" ? <PanneauClient key={choisi.id} p={choisi} maintenant={maintenant} exemple={exemple} onProjet={ouvrirProjet} ouvrirEcran={ecranDemande && choisi.id === `c:${clientDemande}`} />
            : choisi ? <PanneauEquipe p={choisi} maintenant={maintenant} onProjet={ouvrirProjet} />
            : projetChoisi ? <PanneauProjet x={projetChoisi} parId={parId} onPersonne={(id) => setSel({ personne: id })} />
            : <Accueil clients={clients} projets={projets} onPersonne={(id) => setSel({ personne: id })} onProjet={ouvrirProjet} />}
        </aside>
      </div>
    </section>
  );
}

