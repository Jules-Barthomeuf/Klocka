// La calculatrice (7 déc. 2026, Jules) : une opération écrite ou tapée aux touches, les chiffres du mail à poser d'un clic,
// et le bien (prix, loyer, surface) avec son rendement. Le même dessin dans la fenêtre de l'extension et dans Gmail
// (gmail-calcul.js, dans une racine fantôme) : le style vient avec elle, les couleurs de `apparence.js`. Voir calcul.js.
(() => {
  const C = globalThis.klockaCalcul;
  const STYLE = `
.k-calc { display: flex; flex-direction: column; gap: 12px; font: 14px/1.4 "Instrument Sans", Inter, system-ui, -apple-system, sans-serif; color: var(--encre); }
.k-calc * { box-sizing: border-box; }
.k-calc button { font: inherit; color: inherit; border: 0; margin: 0; cursor: pointer; background: var(--ctl); transition: background-color .15s; }
.k-calc button:hover { background: var(--seg-on); }
.k-calc button:focus-visible, .k-calc label:focus-within { outline: 2px solid var(--bord-vif); outline-offset: 1px; }
.k-calc input { font: inherit; color: inherit; background: none; border: 0; outline: none; margin: 0; padding: 0; width: 100%; min-width: 0; box-shadow: none; font-variant-numeric: tabular-nums; }
.k-calc input::placeholder { color: var(--brume); }
.k-calc-ecran { border-radius: 18px; background: var(--ctl); padding: 12px 16px 10px; }
.k-calc-ecran input { text-align: right; font-size: 16px; color: var(--ardoise); height: 24px; }
.k-calc .k-calc-resultat { display: block; width: 100%; height: 38px; padding: 0; text-align: right; font-size: 28px; line-height: 38px; letter-spacing: -0.02em; background: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.k-calc-chiffres { display: flex; flex-wrap: wrap; gap: 6px; }
.k-calc-chiffres button { height: 28px; padding: 0 11px; border-radius: 999px; font-size: 13px; white-space: nowrap; }
.k-calc-touches { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.k-calc-touches button { height: 36px; border-radius: 12px; font-size: 16px; padding: 0; }
.k-calc-touches .signe { color: var(--ardoise); }
.k-calc-touches .egal { background: var(--pervenche); color: var(--pervenche-fonce); }
.k-calc-touches .egal:hover { background: var(--pervenche); opacity: .88; }
.k-calc-bien { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.k-calc-bien label { display: block; border-radius: 12px; background: var(--ctl); padding: 7px 10px 8px; cursor: text; }
.k-calc-bien span { display: block; font-size: 12px; color: var(--ardoise); white-space: nowrap; }
.k-calc-bien output { display: block; padding: 2px 10px 0; font-size: 15px; font-variant-numeric: tabular-nums; white-space: nowrap; }`;
  const TOUCHES = [["C", "signe"], ["(", "signe"], [")", "signe"], ["÷", "signe"], "7", "8", "9", ["×", "signe"], "4", "5", "6", ["−", "signe"], "1", "2", "3", ["+", "signe"], "0", ",", ["%", "signe"], ["=", "egal"]];

  function n(tag, classe, texte = null) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (tag === "button") e.type = "button";
    if (texte != null) e.textContent = texte;
    return e;
  }

  /** La calculatrice d'un texte (un mail, ou rien). `etat`, gardé par l'appelant, retrouve l'opération et le bien d'un dessin à l'autre. */
  function creer({ texte = "", etat = {} } = {}) {
    const liste = C.chiffres(texte);
    if (etat.texte !== texte) Object.assign(etat, { texte, operation: "", bien: Object.fromEntries(Object.entries(C.bien(liste)).map(([k, v]) => [k, v ? C.ecrire(v) : ""])) });
    const racine = n("div", "k-calc");
    racine.append(n("style", null, STYLE));

    const ecran = n("div", "k-calc-ecran");
    const champ = n("input");
    Object.assign(champ, { type: "text", inputMode: "decimal", autocomplete: "off", spellcheck: false, placeholder: "Ex. 450 000 + 8 %", value: etat.operation });
    champ.setAttribute("aria-label", "L'opération");
    const resultat = n("button", "k-calc-resultat");
    resultat.title = "Copier le résultat";
    ecran.append(champ, resultat);
    const calculer = () => {
      etat.operation = champ.value;
      const v = C.evaluer(champ.value);
      // Pas encore finie (« 450 + ») : le dernier résultat reste, en gris.
      if (v != null) resultat.textContent = C.ecrire(v); else if (!champ.value.trim()) resultat.textContent = "0";
      resultat.style.color = v == null ? "var(--brume)" : "";
    };
    const poser = (t) => {
      const a = champ.selectionStart ?? champ.value.length;
      const b = champ.selectionEnd ?? a;
      champ.value = champ.value.slice(0, a) + t + champ.value.slice(b);
      champ.focus();
      champ.setSelectionRange(a + t.length, a + t.length);
      champ.scrollLeft = champ.scrollWidth;
      calculer();
    };
    const egal = () => { const v = C.evaluer(champ.value); if (v == null) return; champ.value = C.ecrire(v, 6); champ.focus(); champ.setSelectionRange(champ.value.length, champ.value.length); calculer(); };
    champ.addEventListener("input", calculer);
    champ.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "=") { e.preventDefault(); egal(); } });
    resultat.addEventListener("click", async () => {
      const v = C.evaluer(champ.value);
      if (v == null) return;
      try { await navigator.clipboard.writeText(C.ecrire(v)); } catch { return; }
      resultat.textContent = "Copié";
      setTimeout(calculer, 1000);
    });

    const puces = n("div", "k-calc-chiffres");
    for (const c of liste.slice(0, 8)) {
      const b = n("button", null, c.texte);
      b.title = "Mettre dans l'opération";
      // Un chiffre posé derrière un autre ne s'y colle pas : il commence une autre opération.
      b.addEventListener("click", () => { if (/[\d%)]\s*$/.test(champ.value.slice(0, champ.selectionStart ?? undefined)) && C.evaluer(champ.value) != null) champ.select(); poser(`${C.ecrire(c.valeur, 4)}${c.genre === "pourcent" ? " %" : ""}`); });
      puces.append(b);
    }

    const touches = n("div", "k-calc-touches");
    for (const t of TOUCHES) {
      const [mot, classe] = [].concat(t);
      const b = n("button", classe, mot);
      if (mot === "C") b.setAttribute("aria-label", "Effacer");
      b.addEventListener("click", () => {
        if (mot === "C") { champ.value = ""; champ.focus(); calculer(); } else if (mot === "=") egal();
        else poser(/[÷×−+]/.test(mot) ? ` ${mot} ` : mot);
      });
      touches.append(b);
    }

    const bien = n("div", "k-calc-bien");
    const lu = (k) => C.evaluer(etat.bien[k]) || 0;
    const sorties = {};
    const majBien = () => {
      const [prix, loyer, surface] = [lu("prix"), lu("loyer"), lu("surface")];
      sorties.rendement.textContent = prix && loyer ? `${C.ecrire((loyer / prix) * 100, 2)} %` : "—";
      sorties.prixM2.textContent = prix && surface ? `${C.ecrire(prix / surface, 0)} €` : "—";
      sorties.loyerM2.textContent = loyer && surface ? `${C.ecrire(loyer / surface, 0)} €` : "—";
    };
    for (const [k, mot] of [["prix", "Prix, €"], ["loyer", "Loyer par an, €"], ["surface", "Surface, m²"]]) {
      const l = n("label");
      const i = n("input");
      Object.assign(i, { type: "text", inputMode: "decimal", autocomplete: "off", placeholder: "0", value: etat.bien[k] });
      i.addEventListener("input", () => { etat.bien[k] = i.value; majBien(); });
      l.append(n("span", null, mot), i);
      bien.append(l);
    }
    for (const [k, mot] of [["rendement", "Loyer ÷ prix"], ["prixM2", "Prix au m²"], ["loyerM2", "Loyer au m²/an"]]) {
      const o = n("output");
      o.append(n("span", null, mot), (sorties[k] = n("b")));
      sorties[k].style.fontWeight = "500";
      bien.append(o);
    }
    racine.append(ecran, ...(puces.childNodes.length ? [puces] : []), touches, bien);
    calculer();
    majBien();
    return racine;
  }

  globalThis.klockaCalculatrice = { creer };
})();
