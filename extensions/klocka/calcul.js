// Le calcul de l'extension (7 déc. 2026, Jules : « lorsqu'on ouvre un mail avec des chiffres, une calculatrice apparaît ») :
// les chiffres d'un texte (montants, pourcentages, surfaces) et une opération écrite à la française. Sans IA ni réseau,
// tout reste dans la page. Commun à Gmail (gmail-calcul.js) et à la fenêtre ; server/extension-calcul.test.js le vérifie.
(() => {
  const ESP = "[ \\u00a0\\u202f]";
  const NOMBRE = `\\d{1,3}(?:(?:${ESP}|[.,'’])\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d+)?`;

  /** « 450 000 », « 450.000 », « 1 250,50 », « 7,5 » : le nombre. `decimal` : « 1.250 M€ » se lit 1,25. */
  function nombre(brut, { decimal = false } = {}) {
    let t = String(brut).replace(/[\s  '’]/g, "");
    const seps = t.match(/[.,]/g) || [];
    if (seps.length > 1 && new Set(seps).size > 1) {
      const dernier = t[Math.max(t.lastIndexOf("."), t.lastIndexOf(","))];
      t = t.split(dernier === "," ? "." : ",").join("").replace(dernier, ".");
    } else if (seps.length > 1) t = t.replace(/[.,]/g, "");
    else if (seps.length === 1) t = !decimal && /^[1-9]\d{0,2}[.,]\d{3}$/.test(t) ? t.replace(/[.,]/, "") : t.replace(",", ".");
    return Number(t);
  }

  const UNITES = "k€|k ?euros?|keur|m€|meur|millions?(?: d['’]euros?| €)?|€|euros?|eur|%|m²|m2";
  const AUTRE = /chiffre d['’]affaires|\bca\b|honoraires|charges?|taxe|foncière|dépôt|depot|garantie|apport|travaux|frais|capital/gi;
  const LOYER = /loyers?|loué|louée|revenus? locatifs?/gi;
  const PRIX = /prix|\bfai\b|net vendeur|vendu|mise à prix|vente|offre/gi;
  const derniere = (re, t) => { let i = -1; for (const m of t.matchAll(re)) i = m.index; return i; };

  /** Les chiffres d'un texte, dans l'ordre : { valeur, genre: "euros" | "pourcent" | "surface" | "m2", texte, role, annuel }. */
  function chiffres(texte) {
    const t = String(texte || "");
    const vus = new Set();
    const liste = [];
    for (const m of t.matchAll(new RegExp(`(?<![\\d\\p{L}.,])(${NOMBRE})${ESP}*(${UNITES})(?![\\p{L}\\d])`, "giu"))) {
      const u = m[2].toLowerCase();
      const million = /^m€|^meur|^million/.test(u);
      const genreEuros = !/^(%|m²|m2)$/.test(u);
      const apres = t.slice(m.index + m[0].length, m.index + m[0].length + 34).split(/[\n;]/)[0];
      const valeur = nombre(m[1], { decimal: million }) * (million ? 1e6 : /^k/.test(u) ? 1e3 : 1);
      if (!Number.isFinite(valeur) || valeur <= 0) continue;
      const genre = u === "%" ? "pourcent" : !genreEuros ? "surface" : /^\s*(ht|hc|ttc)?[\s/]*(\/|par|du)\s*m(²|2)/i.test(apres) ? "m2" : "euros";
      // Le mot qui nomme le montant : le plus proche avant lui sur sa ligne, sinon juste après (« 36 000 € de loyer »).
      let role = null;
      if (genre === "euros") {
        const avant = t.slice(Math.max(0, m.index - 70), m.index).split(/[\n;]|\d(?:€|%| ?euros?)/i).pop();
        const places = [["prix", derniere(PRIX, avant)], ["loyer", derniere(LOYER, avant)], ["autre", derniere(AUTRE, avant)]].sort((a, b) => b[1] - a[1]);
        if (places[0][1] >= 0) role = places[0][0];
        const suite = apres.split(/[,.]\s|\d/)[0];
        if (/^\s*(ht|hc|ttc)?\s*(de|en)\s+loyer/i.test(suite)) role = "loyer";
        else if (/^\s*(fai|net vendeur)/i.test(suite)) role = "prix";
        else if (/^\s*(ht|hc|ttc)?[\s,]*(\/|par|mensuel|annuel)\s*(mois|an\b|trimestre|s?\b)/i.test(suite) && role !== "autre") role = "loyer";
      }
      const periode = apres.split(/\d/)[0];
      const fois = role === "loyer" ? (/mois|mensuel/i.test(periode) ? 12 : /trimestr/i.test(periode) ? 4 : /\ban\b|annuel/i.test(periode) ? 1 : /mensuel/i.test(t.slice(Math.max(0, m.index - 30), m.index)) ? 12 : /trimestriel/i.test(t.slice(Math.max(0, m.index - 30), m.index)) ? 4 : 1) : 1;
      const cle = `${genre}:${valeur}`;
      if (vus.has(cle)) continue;
      vus.add(cle);
      liste.push({ valeur, genre, role, annuel: role === "loyer" ? valeur * fois : null, texte: m[0].replace(/\s+/g, " ").trim() });
    }
    return liste;
  }

  /** Le bien que disent ces chiffres : son prix, son loyer à l'année, sa surface ; rien n'est deviné d'un montant nommé autrement. */
  function bien(liste) {
    const euros = liste.filter((c) => c.genre === "euros");
    const prix = euros.find((c) => c.role === "prix" && c.valeur >= 10000)?.valeur || Math.max(0, ...euros.filter((c) => !c.role && c.valeur >= 50000).map((c) => c.valeur)) || null;
    return { prix, loyer: euros.find((c) => c.role === "loyer")?.annuel || null, surface: liste.find((c) => c.genre === "surface" && c.valeur >= 5)?.valeur || null };
  }

  /** Un texte qui mérite la calculatrice : deux chiffres au moins, dont un montant de 1 000 € ou plus. */
  const aCalculer = (liste) => liste.length >= 2 && liste.some((c) => c.genre === "euros" && c.valeur >= 1000);

  /**
   * Une opération écrite (« 450 000 + 8 % », « 7,5 % de 450k », « (36000 - 2000) / 450000 ») : sa valeur, ou null si elle
   * n'est pas finie. Comme sur une calculatrice, « + 8 % » ajoute 8 % de ce qui précède. Aucun code n'est exécuté.
   */
  function evaluer(expression) {
    const jetons = [];
    let s = String(expression || "").trim();
    const re = new RegExp(`^(?:(${NOMBRE})\\s*(k€|k|m€|m(?![²2\\p{L}])|€|%)?|([-+*/()×÷−–x:])|(de|sur)(?!\\p{L}))\\s*`, "iu");
    while (s) {
      const m = re.exec(s);
      if (!m) return null;
      s = s.slice(m[0].length);
      if (m[1]) {
        const u = (m[2] || "").toLowerCase();
        jetons.push({ n: nombre(m[1], { decimal: /^m/.test(u) }) * (/^k/.test(u) ? 1e3 : /^m/.test(u) ? 1e6 : u === "%" ? 0.01 : 1), pct: u === "%" });
      } else if (m[4]) jetons.push({ op: m[4].toLowerCase() === "de" ? "*" : "/" });
      else jetons.push({ op: { "×": "*", x: "*", X: "*", "÷": "/", ":": "/", "−": "-", "–": "-" }[m[3]] || m[3] });
    }
    let i = 0;
    const op = (...o) => (o.includes(jetons[i]?.op) ? jetons[i++].op : null);
    const facteur = () => {
      if (op("-")) { const f = facteur(); return { n: -f.n, pct: f.pct }; }
      if (op("+")) return facteur();
      if (op("(")) { const v = somme(); if (!op(")")) throw new Error("parenthèse"); return { n: v.n }; }
      const j = jetons[i++];
      if (!j || j.n === undefined) throw new Error("nombre attendu");
      return j;
    };
    const produit = () => { let a = facteur(); for (let o = op("*", "/"); o; o = op("*", "/")) { const b = facteur(); a = { n: o === "*" ? a.n * b.n : a.n / b.n }; } return a; };
    const somme = () => { let a = produit(); for (let o = op("+", "-"); o; o = op("+", "-")) { const b = produit(); const x = b.pct && !a.pct ? a.n * b.n : b.n; a = { n: o === "+" ? a.n + x : a.n - x, pct: a.pct && b.pct }; } return a; };
    try {
      const v = somme();
      return i === jetons.length && Number.isFinite(v.n) ? v.n : null;
    } catch { return null; }
  }

  /** « 450 000 », « 0,08 » : deux décimales, quatre sous 1. */
  const ecrire = (n, max = Math.abs(n) < 1 ? 4 : 2) => n.toLocaleString("fr-FR", { maximumFractionDigits: max }).replace(/[  ]/g, " ");

  globalThis.klockaCalcul = { nombre, chiffres, bien, aCalculer, evaluer, ecrire };
})();
