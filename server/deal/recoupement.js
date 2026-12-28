// Le Recoupement d'un dossier (28 déc. 2026, Jules : « un module un peu récapitulatif qui permette de recouper les
// documents entre eux ») : ce que les pièces disent du même sujet, côte à côte, et où elles ne se rejoignent pas.
//
// Calculé par le code seul, à partir des tableaux déjà lus (lireAnalyse) : aucun appel au modèle, aucun coût. Chaque
// valeur garde sa pièce, sa page et sa citation ; l'analyste retient une valeur (écart) ou dit « C'est vu ». Une
// comparaison que le code ne sait pas trancher (l'activité du bail face au règlement) se montre « à lire ensemble » :
// le code rapproche les passages, il ne juge pas à la place de l'analyste.
//
// Les décisions vivent avec celles des croisements, dans `Deal.analyse_pieces.ecarts[cle]` (deciderEcart).

import { facteurIlc } from '../ilc.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const eur = (v) => (v == null ? null : `${Math.round(v).toLocaleString('fr-FR')} €`);
const pct = (x) => `${Math.round(x * 100)} %`;
const nombre = (t) => {
  const m = String(t ?? '').replace(/\u202f|\u00a0/g, ' ').match(/\d[\d ]*(?:[,.]\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/ /g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const ouiNon = (d) => (typeof d?.oui === 'boolean' ? d.oui : /^\s*oui/i.test(d?.texte || '') ? true : /^\s*non/i.test(d?.texte || '') ? false : null);
const parAnDe = (per) => (per === 'trimestriel' ? 4 : per === 'annuel' ? 1 : 12);
const periodicite = (d) => (d?.periodicite && d.periodicite !== 'inconnu' ? d.periodicite : /trimestr/i.test(d?.texte || '') ? 'trimestriel' : /annuel|par an/i.test(d?.texte || '') ? 'annuel' : /mensuel|par mois/i.test(d?.texte || '') ? 'mensuel' : null);
const dateDe = (t) => {
  const m = String(t || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};
const trimestre = (p) => (p ? p.replace(/^(\d{4})-Q(\d)$/, '$2T $1') : '');

/** La ligne d'une grille lue (lireAnalyse) et sa source retenue. */
function ligne(grilles, gid, cid) {
  const l = grilles[gid]?.lignes?.find((x) => x.id === cid) || null;
  if (!l) return { texte: null, donnees: {}, source: null };
  const source = l.statut === 'corrige' || l.statut === 'introuvable' ? null : l.sources.find((s) => s.document_id === l.retenue) || null;
  return { texte: l.statut === 'introuvable' ? null : l.valeur || null, donnees: source?.donnees || {}, source, corrige: l.statut === 'corrige' };
}

/** Une valeur montrée, avec sa pièce. */
const valeur = (id, source, texte, s = null) => ({
  id, source, valeur: texte,
  ...(s ? { document_id: s.document_id, document_nom: s.document_nom, document_titre: s.document_titre, document_url: s.document_url, mime: s.mime, page: s.page, citation: s.citation } : {}),
});

// Les mots qui ne disent pas l'activité : on les écarte avant de rapprocher le bail, le règlement et le Kbis.
const VIDES = new Set('activite activites commerce commerces toute toutes tous tout exercice exercer exploitation exploiter local locaux usage destination autorise autorisee autorisees interdit interdite interdites dans pour avec sans sous ainsi que leur leurs elle elles plus etre sont sera seront etc notamment exclusivement principalement accessoirement exception vente cette celle ceux preneur bailleur bail article lots immeuble copropriete reglement'.split(' '));
const mots = (t) => new Set(norm(t).split(' ').filter((m) => m.length > 4 && !VIDES.has(m)).map((m) => m.replace(/(ions|ion|ies|es|s|e)$/, '')));
const communs = (a, b) => [...a].filter((m) => b.has(m));

const ORDRE = { bloquant: 0, ecart: 1, attention: 2, a_lire: 3, accord: 4, incomplet: 5 };

/**
 * Pure : les points du recoupement.
 * `grilles` : les grilles lues, par id ; `lot` : le lot de la fiche ; `docs` : documentsDe ; `etatDocs` :
 * `analyse_pieces.docs` ; `assemblees` : assembleesAG ; `croises` : le résultat de croiser() ; `decisions` :
 * `analyse_pieces.ecarts` ; `indices` : les ILC gardés (vide sans réseau).
 */
export function recouper({ grilles = {}, lot = {}, docs = [], etatDocs = {}, assemblees = [], croises = [], decisions = {}, indices = [], ajouts = [] } = {}) {
  const points = [];
  const poser = (p) => {
    const d = decisions[p.cle];
    points.push({ ...p, retenu: d?.retenu || null, par: d?.par || null, le: d?.le || null, tranche: !!d?.retenu });
  };
  const croise = Object.fromEntries(croises.map((c) => [c.cle, c]));

  // 1. Le loyer : fiche, bail, quittances (croiser). Les autres croisements suivent le même moule.
  const MANQUE = {
    loyer: 'Il faut au moins deux de ces pièces : fiche, bail, quittances.',
    tva: 'Il faut le bail et les quittances.',
    frequence: 'Il faut le bail et les quittances.',
    locataire: 'Il faut le bail et le Kbis du locataire.',
  };
  const TITRES = { loyer: 'Loyer annuel', tva: 'TVA sur le loyer', frequence: 'Fréquence de paiement', locataire: 'Locataire' };
  for (const cle of ['loyer', 'tva', 'frequence', 'locataire']) {
    const c = croise[cle];
    if (!c) { poser({ cle, titre: TITRES[cle], etat: 'incomplet', phrase: MANQUE[cle], valeurs: [], choix: false }); continue; }
    poser({
      cle, titre: TITRES[cle], etat: c.ecart ? 'ecart' : 'accord',
      phrase: c.ecart ? c.motif : 'Les pièces disent la même chose.',
      valeurs: c.valeurs.map((v) => ({ ...v, document_titre: v.document_nom })), choix: !!c.ecart,
    });
  }

  // 2. Le loyer indexé : le loyer de signature ramené à aujourd'hui par l'ILC, face aux quittances.
  {
    const bail = ligne(grilles, 'bail', 'loyer_signature');
    const ech = ligne(grilles, 'bail', 'echeance');
    const idx = ligne(grilles, 'bail', 'indexation');
    const q = ligne(grilles, 'quittances', 'loyer_hc_ht');
    const bailAn = Number(bail.donnees.annuel_ht) || nombre(bail.texte);
    const debut = dateDe(ech.donnees.debut) || dateDe(ech.texte);
    const qM = Number(q.donnees.montant) || nombre(q.texte);
    const qAn = qM ? qM * parAnDe(periodicite({ ...q.donnees, texte: q.texte }) || 'mensuel') : null;
    const indice = idx.donnees.indice || (/\bILC\b/i.test(idx.texte || '') ? 'ILC' : /\bICC\b/i.test(idx.texte || '') ? 'ICC' : /\bILAT\b/i.test(idx.texte || '') ? 'ILAT' : null);
    const base = { cle: 'loyer_indexe', titre: 'Loyer indexé' };
    const valeurs = [
      bailAn ? valeur('bail', 'Bail', `${eur(bailAn)} / an à la signature${debut ? ` (${debut.split('-').reverse().join('/')})` : ''}`, bail.source) : null,
      idx.texte ? valeur('indexation', 'Bail', idx.texte, idx.source) : null,
    ].filter(Boolean);
    if (!bailAn || !qAn) poser({ ...base, etat: 'incomplet', phrase: 'Il faut le loyer de signature du bail et les quittances.', valeurs, choix: false });
    else if (idx.donnees.absente || indice === 'aucun') poser({ ...base, etat: 'a_lire', phrase: "Le bail n'a pas de clause d'indexation lue : le loyer d'aujourd'hui devrait être celui de la signature.", valeurs: [...valeurs, valeur('quittances', 'Quittances', `${eur(qAn)} / an`, q.source)], choix: false });
    else if (indice && indice !== 'ILC') poser({ ...base, etat: 'a_lire', phrase: `Le bail est indexé sur l'${indice} : le calcul n'est fait que pour l'ILC.`, valeurs: [...valeurs, valeur('quittances', 'Quittances', `${eur(qAn)} / an`, q.source)], choix: false });
    else {
      const f = facteurIlc(debut, indices);
      if (!f.actualise) poser({ ...base, etat: 'a_lire', phrase: debut ? "Les indices ILC ne sont pas encore chargés : le calcul se fera à la prochaine ouverture." : "La date de début du bail n'est pas lue : le calcul ne peut pas se faire.", valeurs: [...valeurs, valeur('quittances', 'Quittances', `${eur(qAn)} / an`, q.source)], choix: false });
      else {
        const attendu = bailAn * f.facteur;
        const r = qAn / attendu - 1;
        const etat = r < -0.03 ? 'attention' : r > 0.03 ? 'ecart' : 'accord';
        const phrase = etat === 'accord'
          ? "Les quittances suivent le loyer indexé, à 3 % près."
          : etat === 'attention'
            ? `Les quittances sont ${pct(-r)} sous le loyer indexé : l'indexation n'a peut-être pas été appliquée chaque année.`
            : `Les quittances sont ${pct(r)} au-dessus du loyer indexé : un avenant, un palier ou une autre base ?`;
        poser({ ...base, etat, phrase, choix: false, valeurs: [...valeurs,
          valeur('calcul', `Calcul ILC (${trimestre(f.de)} → ${trimestre(f.a)})`, `${eur(attendu)} / an attendus aujourd'hui (× ${f.facteur.toLocaleString('fr-FR')})`),
          valeur('quittances', 'Quittances', `${eur(qAn)} / an`, q.source)] });
      }
    }
  }

  // 3. L'activité : la destination du bail, le règlement de copropriété, le Kbis.
  {
    const dest = ligne(grilles, 'bail', 'destination');
    const aut = ligne(grilles, 'rcp', 'activites_autorisees');
    const int = ligne(grilles, 'rcp', 'activites_interdites');
    const kbis = ligne(grilles, 'kbis', 'activite');
    const valeurs = [
      dest.texte ? valeur('bail', 'Bail · destination', dest.texte, dest.source) : null,
      aut.texte ? valeur('rcp_autorisees', 'Règlement · autorisées', aut.texte, aut.source) : null,
      int.texte ? valeur('rcp_interdites', 'Règlement · interdites', int.texte, int.source) : null,
      kbis.texte ? valeur('kbis', 'Kbis · activité', kbis.texte, kbis.source) : null,
    ].filter(Boolean);
    const base = { cle: 'activite', titre: 'Activité du locataire', valeurs, choix: false };
    if (!dest.texte || valeurs.length < 2) poser({ ...base, etat: 'incomplet', phrase: 'Il faut la destination du bail et le règlement de copropriété ou le Kbis.' });
    else {
      const mDest = mots(dest.texte);
      const interdites = (int.donnees.liste?.length ? int.donnees.liste : int.texte && !/^\s*aucun/i.test(int.texte) ? [int.texte] : []);
      const touche = interdites.map((x) => ({ x, m: communs(mDest, mots(x)) })).filter((x) => x.m.length);
      const mKbis = kbis.texte ? mots(kbis.texte) : null;
      if (touche.length) poser({ ...base, etat: 'bloquant', phrase: `Le règlement interdit « ${touche[0].x} », que la destination du bail semble viser. À lire ensemble : une activité interdite par la copropriété arrête le dossier.` });
      else if (dest.donnees.toute_activite && interdites.length) poser({ ...base, etat: 'attention', phrase: 'Le bail autorise toute activité, mais le règlement en interdit certaines : le locataire reste tenu par le règlement.' });
      else if (mKbis && mKbis.size && mDest.size && !communs(mDest, mKbis).length) poser({ ...base, etat: 'a_lire', phrase: "L'activité du Kbis ne reprend aucun mot de la destination du bail : vérifier que le locataire exerce bien ce que le bail permet." });
      else poser({ ...base, etat: 'a_lire', phrase: 'Rien ne se contredit dans les mots ; à lire ensemble pour confirmer.' });
    }
  }

  // 4. Les travaux votés en AG, face à ce que le bail laisse au bailleur, et notre part dans la copropriété.
  {
    const votes = ligne(grilles, 'pv_ag', 'travaux_votes');
    const bailleur = ligne(grilles, 'bail', 'charges_bailleur');
    const qp = ligne(grilles, 'rcp', 'quote_part');
    const adoptees = assemblees.flatMap((ag) => (ag.resolutions || []).filter((r) => r.issue === 'adoptee' && Number(r.montant) > 0 && !r.cachee).map((r) => ({ ...r, ag })));
    const total = adoptees.reduce((n, r) => n + Number(r.montant), 0);
    const part = Number(qp.donnees.pct) || (qp.texte ? nombre(qp.texte) : null);
    const valeurs = [
      ...adoptees.slice(0, 4).map((r) => ({
        id: `res:${r.cle}`, source: `PV d'AG${r.ag.annee ? ` ${r.ag.annee}` : ''}`, valeur: `${r.nom || 'Résolution'} · ${eur(r.montant)} · adoptée`,
        document_id: r.ag.document_id, document_nom: r.ag.document_nom, document_titre: r.ag.document_titre, document_url: r.ag.document_url, mime: r.ag.mime, page: r.page, citation: r.citation,
      })),
      !adoptees.length && votes.texte ? valeur('pv', "PV d'AG · travaux votés", votes.texte, votes.source) : null,
      bailleur.texte ? valeur('bail', 'Bail · reste au bailleur', bailleur.texte, bailleur.source) : null,
      qp.texte ? valeur('rcp', 'Règlement · quote-part', qp.texte, qp.source) : null,
    ].filter(Boolean);
    const base = { cle: 'travaux', titre: 'Travaux votés et bail', valeurs, choix: false };
    const sansTravaux = !adoptees.length && (!votes.texte || /^\s*aucun/i.test(votes.texte));
    if (!votes.texte && !adoptees.length) poser({ ...base, etat: 'incomplet', phrase: "Il faut les PV d'AG pour savoir quels travaux sont votés." });
    else if (sansTravaux) poser({ ...base, etat: 'accord', phrase: "Les PV d'AG lus ne votent pas de gros travaux." });
    else if (!bailleur.texte) poser({ ...base, etat: 'incomplet', phrase: 'Des travaux sont votés ; il faut le bail pour savoir qui les paie.' });
    else {
      const auBailleur = /606|grosses? r[ée]parations?|gros travaux|ravalement|toiture|structure/i.test(bailleur.texte) && !/^\s*aucun/i.test(bailleur.texte);
      const notrePart = total && part && part > 0 && part < 100 ? total * part / 100 : null;
      const chiffre = total ? ` ${eur(total)} votés${notrePart ? `, soit environ ${eur(notrePart)} pour ce lot (${String(part).replace('.', ',')} %)` : ''}.` : '';
      if (auBailleur) poser({ ...base, etat: 'attention', phrase: `Le bail laisse ces travaux au bailleur : ils seront à la charge de l'acheteur.${chiffre}`, montant: notrePart || total || null });
      else poser({ ...base, etat: 'accord', phrase: `Le bail ne laisse au bailleur aucun de ces travaux : le locataire les paie.${chiffre}` });
    }
  }

  // 5. Les charges et la taxe foncière : ce que le bail refacture, la provision des quittances, l'avis de taxe.
  {
    const taxes = ligne(grilles, 'bail', 'taxes');
    const prov = ligne(grilles, 'quittances', 'provision');
    const qLoyer = ligne(grilles, 'quittances', 'loyer_hc_ht');
    const tf = ligne(grilles, 'taxe_fonciere', 'montant');
    const refact = typeof taxes.donnees.taxe_fonciere_refacturee === 'boolean' ? taxes.donnees.taxe_fonciere_refacturee : taxes.texte && /fonci/i.test(taxes.texte) ? ouiNon({ texte: taxes.texte }) : null;
    const tfMontant = Number(tf.donnees.montant) || nombre(tf.texte);
    const pMontant = prov.donnees.mentionnee === false ? null : Number(prov.donnees.montant) || nombre(prov.texte);
    const pAn = pMontant ? pMontant * parAnDe(periodicite({ ...qLoyer.donnees, texte: qLoyer.texte }) || 'mensuel') : null;
    const valeurs = [
      taxes.texte ? valeur('bail', 'Bail · taxes refacturées', taxes.texte, taxes.source) : null,
      prov.texte ? valeur('quittances', 'Quittances · provision', pAn ? `${prov.texte} (${eur(pAn)} / an)` : prov.texte, prov.source) : null,
      tfMontant ? valeur('taxe_fonciere', 'Avis de taxe foncière', eur(tfMontant), tf.source) : null,
    ].filter(Boolean);
    const base = { cle: 'charges_taxes', titre: 'Charges et taxe foncière', valeurs, choix: false };
    if (refact == null || valeurs.length < 2) poser({ ...base, etat: 'incomplet', phrase: "Il faut le bail et les quittances ou l'avis de taxe foncière." });
    else if (refact === false) poser({ ...base, etat: 'attention', phrase: `Le bail ne refacture pas la taxe foncière : elle reste à la charge du bailleur${tfMontant ? `, ${eur(tfMontant)} par an qui baissent le rendement net` : ''}.`, montant: tfMontant || null });
    else if (prov.texte && !pAn) poser({ ...base, etat: 'attention', phrase: "Le bail refacture la taxe foncière, mais les quittances ne montrent pas de provision : vérifier qu'elle est bien payée chaque année." });
    else if (pAn && tfMontant && pAn < tfMontant * 0.8) poser({ ...base, etat: 'attention', phrase: `La provision (${eur(pAn)} par an) couvre moins que la taxe foncière seule (${eur(tfMontant)}) : une régularisation est à prévoir.` });
    else poser({ ...base, etat: 'accord', phrase: 'Le bail refacture la taxe foncière et les quittances portent une provision qui la couvre.' });
  }

  // 6. La surface : la fiche, le bail, les diagnostics.
  {
    const titreDoc = (d) => d.titre || d.nom;
    const lues = docs.filter((d) => ['bail', 'diagnostics'].includes(d.type)).map((d) => {
      const v = etatDocs[d.id]?.valeurs?.bien_surface;
      const m2 = v?.valeur ? Number(v.donnees?.m2) || nombre(v.valeur) : null;
      return m2 ? { m2, v: valeur(d.type, d.type === 'bail' ? 'Bail' : 'Diagnostics', v.valeur, { document_id: d.id, document_nom: d.nom, document_titre: titreDoc(d), document_url: d.url, mime: d.mime, page: v.page, citation: v.citation }) } : null;
    }).filter(Boolean);
    const ficheM2 = Number(lot?.surface_m2?.valeur ?? lot?.surface_m2) || null;
    const toutes = [ficheM2 ? { m2: ficheM2, v: valeur('fiche', 'Fiche commerciale', `${ficheM2.toLocaleString('fr-FR')} m²`) } : null, ...lues].filter(Boolean)
      .filter((x, i, t) => t.findIndex((y) => y.v.id === x.v.id) === i);
    const ns = toutes.map((x) => x.m2);
    const base = { cle: 'surface', titre: 'Surface', valeurs: toutes.map((x) => x.v) };
    if (toutes.length < 2) poser({ ...base, etat: 'incomplet', phrase: 'Il faut au moins deux de ces pièces : fiche, bail, diagnostics.', choix: false });
    else {
      const ecart = Math.max(...ns) / Math.min(...ns) - 1 > 0.1;
      poser({ ...base, etat: ecart ? 'ecart' : 'accord', choix: ecart, phrase: ecart ? "Les pièces ne donnent pas la même surface (plus de 10 % d'écart). Une surface Carrez, utile ou louée ne se compare pas toujours : choisissez celle à retenir." : 'Les surfaces se rejoignent, à 10 % près.' });
    }
  }

  // Ce qui demande un geste d'abord, puis ce qui est tranché, ce qui s'accorde, ce qui manque.
  points.sort((a, b) => (a.tranche - b.tranche) || ORDRE[a.etat] - ORDRE[b.etat]);
  const aVoir = points.filter((p) => !p.tranche && ['bloquant', 'ecart', 'attention', 'a_lire'].includes(p.etat)).length;
  // Ce que l'équipe a demandé de vérifier passe en tête, le dernier ajouté d'abord ; il ne compte pas dans « à voir ».
  const demandes = [...ajouts].reverse().map((mot) => chercherDansLesPieces(mot, grilles, lot)).filter(Boolean);
  return { points: [...demandes, ...points], a_voir: aVoir };
}

// --- Vérifier une chose dans les pièces (28 déc. 2026, Jules : « taper une commande en bas, exemple : loyer, ça va
// chercher dans les pièces et ça les affiche en haut du tableau ») --------------------------------------------------
// Sans IA : le mot est cherché dans les intitulés des lignes que les pièces ont remplies, puis, s'il n'y est pas, dans ce
// qu'elles disent et leurs passages cités ; la fiche du bien est lue par le nom de ses champs.
const NOM_PIECE = { bail: 'Bail', avenants: 'Avenant', quittances: 'Quittances', rcp: 'Règlement', diagnostics: 'Diagnostics', taxe_fonciere: 'Taxe foncière', kbis: 'Kbis', fiche: 'Fiche' };
const CHAMPS_FICHE = { prix_fai: 'Prix FAI', loyer_annuel_ht_hc: 'Loyer annuel HT HC', surface_m2: 'Surface', bail_echeance: 'Échéance du bail', bail_type: 'Type de bail', locataire: 'Locataire', activite: 'Activité', adresse: 'Adresse', taxe_fonciere: 'Taxe foncière', charges: 'Charges' };
const racine = (m) => m.replace(/(aux|s|x)$/, '');

/** Pure : une ligne du recoupement pour un mot libre (« loyer », « surface », « parking »), ou null si le mot est vide. */
export function chercherDansLesPieces(mot, grilles = {}, lot = {}) {
  const termes = norm(mot).split(' ').filter((t) => t.length >= 3).map(racine);
  if (!termes.length) return null;
  const contient = (texte) => { const ms = norm(texte).split(' ').map(racine); return termes.every((t) => ms.some((m) => m.startsWith(t))); };
  const titre = String(mot).trim().replace(/^./, (c) => c.toUpperCase());
  const vus = new Set();
  const valeurs = [];
  const prendre = (v) => { if (vus.has(v.id) || valeurs.length >= 12) return; vus.add(v.id); valeurs.push(v); };

  for (const [cle, nom] of Object.entries(CHAMPS_FICHE)) {
    const c = lot?.[cle];
    const v = c && typeof c === 'object' ? (c.absent === false ? c.valeur : null) : c;
    if (v != null && v !== '' && contient(`${nom} ${cle.replace(/_/g, ' ')}`)) prendre(valeur(`fiche.${cle}`, `Fiche · ${nom}`, String(v)));
  }
  const lignes = Object.entries(grilles).flatMap(([gid, g]) => (g?.lignes || []).map((l) => ({ gid, l })));
  const parIntitule = lignes.filter(({ l }) => contient(l.libelle));
  const parTexte = parIntitule.length ? [] : lignes.filter(({ l }) => (l.sources || []).some((s) => contient(`${s.valeur || ''} ${s.citation || ''}`)));
  for (const { gid, l } of [...parIntitule, ...parTexte]) {
    const court = String(l.libelle || '').split(' — ').pop();
    for (const s of l.sources || []) {
      if (!s?.valeur) continue;
      if (parTexte.length && !contient(`${s.valeur} ${s.citation || ''}`)) continue;
      prendre(valeur(`${gid}.${l.id}.${s.document_id}`, `${NOM_PIECE[s.type] || 'Autres'} · ${court}`, String(s.valeur), s));
    }
  }

  const base = { cle: `ajout:${norm(mot)}`, titre, choix: false, ajout: true, retenu: null, par: null, le: null, tranche: false };
  if (!valeurs.length) return { ...base, etat: 'incomplet', phrase: "Aucune pièce lue n'en parle.", valeurs };
  const distinctes = new Set(valeurs.map((v) => norm(v.valeur))).size;
  return distinctes === 1
    ? { ...base, etat: 'accord', phrase: valeurs.length > 1 ? 'Les pièces disent la même chose.' : 'Une seule pièce en parle.', valeurs }
    : { ...base, etat: 'a_lire', phrase: `${valeurs.length} passages en parlent : à lire ensemble.`, valeurs };
}
