import React, { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Check, RotateCcw, Search, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { VERRE } from "@/lib/verre";
import Chargement from "@/components/ui/Chargement";
import { PanneauPiece, useAnalysePieces, useGeste } from "@/components/preanalyse/AnalysePieces";
import { useColonnesAnalyse } from "@/lib/colonnes-analyse";

// Le Recoupement, partie de l'Analyse après les pièces (28 déc. 2026, Jules, après /avis-produit : « en soi ce n'est pas
// vraiment dans le sommaire ») : on confronte les pièces une fois lues. Calculé par le serveur sans IA
// (server/deal/recoupement.js) ; le Sommaire n'en garde que le compte et les bloquants.

const prenom = (email) => { const p = String(email || "").split("@")[0].split(/[._-]/)[0]; return p ? p[0].toUpperCase() + p.slice(1) : ""; };

// --- Le Recoupement en matrice (28 déc. 2026, Jules choisit la version A de /PlancheRecoupement) ----------------------
// Les sujets en lignes, les pièces en colonnes : on voit d'un coup d'œil qui dit quoi. Une case en écart se teinte
// `ambre`. Toutes les cases ont la même hauteur, et un clic sur une case ouvre sa pièce à la page (28 déc. 2026, Jules :
// « les cases toutes de la même hauteur, plus harmonisé ; voir dans chaque pièce en cliquant simplement dessus ») ;
// « Retenir », dans la case, la retient (`menthe`). La dernière colonne dit l'état, avec « C'est vu » ou « Rouvrir ».
// Seules les colonnes qu'une pièce remplit s'affichent. Les choses demandées par la commande en bas passent en tête.
const FOND = "bg-encre/[0.04] transition-colors group-hover/ligne:bg-encre/[0.06]";
const COLONNES_PIECES = ["Fiche", "Bail", "Quittances", "Kbis", "Règlement", "PV d'AG", "Taxe foncière", "Diagnostics", "Autres", "Calcul"];
// Une case : 88 px de haut partout, la valeur sur deux lignes au plus (le texte entier au survol et dans la pièce).
const CASE = "flex h-[88px] flex-col rounded-[10px] px-2.5 py-1.5 text-left transition-colors";
const colonneDe = (v) => {
  if (v.id === "calcul") return "Calcul";
  const s = String(v.source || "");
  if (/^fiche/i.test(s)) return "Fiche";
  if (/^bail|^avenant/i.test(s)) return "Bail";
  if (/^quittance/i.test(s)) return "Quittances";
  if (/^kbis/i.test(s)) return "Kbis";
  if (/^r[èe]glement/i.test(s)) return "Règlement";
  if (/^pv d/i.test(s)) return "PV d'AG";
  if (/taxe fonci/i.test(s)) return "Taxe foncière";
  if (/^diagnostic/i.test(s)) return "Diagnostics";
  if (/^autre/i.test(s)) return "Autres";
  return "Calcul";
};
// « Bail · destination » : le détail après le point, montré en petit dans la case ; le calcul garde son nom entier.
const detailDe = (v) => (v.id === "calcul" ? v.source : String(v.source || "").split(" · ").slice(1).join(" · ") || null);
const ETATS_MATRICE = {
  bloquant: ["Bloquant", "bg-alerte", "text-alerte"], ecart: ["Écart", "bg-ambre", "text-ambre"], attention: ["À savoir", "bg-ambre", "text-ambre"],
  a_lire: ["À lire ensemble", "bg-ardoise", "text-ardoise"], accord: ["Concorde", "bg-pos", "text-ardoise"], incomplet: ["À compléter", "bg-brume", "text-brume"],
};

function MatriceRecoupement({ points, onRetenir, onOuvrir, onRetirer, occupe, nouveau }) {
  const reglage = useColonnesAnalyse();
  const compacte = reglage.densite === "compacte";
  const cols = COLONNES_PIECES.filter((c) => points.some((p) => p.valeurs.some((v) => colonneDe(v) === c)));
  return (
    <section aria-label="Recoupement" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre m-0">Les pièces entre elles</h3>
        <span className="text-[13px] text-ardoise max-lg:hidden">Un clic sur une case ouvre sa pièce</span>
      </div>
      <CartesRecoupement points={points} onRetenir={onRetenir} onOuvrir={onOuvrir} onRetirer={onRetirer} occupe={occupe} nouveau={nouveau} />
      <div className="overflow-x-auto [scrollbar-width:none] max-lg:hidden">
        {/* Chaque ligne séparée, sur sa carte grise (28 déc. 2026, Jules) : 8 px entre les lignes, rayon 16. */}
        <table className="-my-2 w-full border-separate text-left [border-spacing:0_8px]" style={{ minWidth: 260 + cols.length * 150 + 170 }}>
          <thead>
            <tr className="text-[12.5px] text-ardoise">
              <th className="w-[260px] px-5 py-3 font-normal">Sujet</th>
              {cols.map((c) => <th key={c} className="px-3 py-3 font-normal">{c}</th>)}
              <th className="w-[170px] px-5 py-3 font-normal">État</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => {
              const [mot, point, texte] = ETATS_MATRICE[p.etat] || ETATS_MATRICE.a_lire;
              const enEcart = !p.tranche && !["accord", "incomplet"].includes(p.etat);
              const geste = !p.tranche && !p.choix && ["bloquant", "attention", "a_lire"].includes(p.etat);
              return (
                <tr key={p.cle} className={`group/ligne align-top ${p.cle === nouveau ? "duration-700 animate-in fade-in-0 slide-in-from-top-2" : ""}`}>
                  <td className={`${FOND} rounded-l-[16px] px-5 ${compacte ? "py-2.5" : "py-3.5"}`}>
                    <p className="m-0 text-[15px] leading-[22px] text-encre">{p.titre}</p>
                    <p className="m-0 mt-0.5 line-clamp-2 text-[13px] leading-[19px] text-ardoise" title={p.phrase}>{p.phrase}</p>
                  </td>
                  {cols.map((c) => {
                    const vs = p.valeurs.filter((v) => colonneDe(v) === c);
                    if (!vs.length) return <td key={c} className={`${FOND} px-2 py-2`}><span className={`${CASE} justify-center text-[14px] text-brume`}>·</span></td>;
                    return (
                      <td key={c} className={`${FOND} px-2 py-2`}>
                        <div className="space-y-1">
                          {vs.map((v) => {
                            const retenue = p.retenu === v.id;
                            const choisir = p.choix && !p.tranche && !occupe;
                            const detail = detailDe(v);
                            const ouvrir = v.document_id ? () => onOuvrir(v) : choisir ? () => onRetenir(p.cle, v.id) : null;
                            return (
                              <div key={v.id} className={`${CASE} ${retenue ? "bg-menthe/15 shadow-[inset_0_0_0_1px_rgb(var(--k-couleur-rgb)/0.4)]" : enEcart ? "bg-ambre/10" : ""} ${ouvrir ? "cursor-pointer hover:bg-ctl" : ""}`}
                                role={ouvrir ? "button" : undefined} tabIndex={ouvrir ? 0 : undefined}
                                title={v.document_id ? `${v.valeur}\n\nOuvrir ${v.document_titre || v.document_nom || "la pièce"}${v.page ? `, page ${v.page}` : ""}` : v.valeur}
                                onClick={ouvrir || undefined}
                                onKeyDown={ouvrir ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(); } } : undefined}>
                                {detail && <span className="block truncate text-[12px] leading-[17px] text-brume">{detail}</span>}
                                <span className="line-clamp-2 text-[14px] leading-[20px] text-encre">
                                  {retenue && <Check className="mr-1 inline h-3.5 w-3.5 text-menthe" strokeWidth={2.4} aria-label="retenue" />}{v.valeur}
                                </span>
                                <span className="mt-auto flex items-center justify-between gap-2 text-[12px] leading-[17px] text-brume">
                                  <span>{v.document_id ? (v.page ? `p. ${v.page}` : "Voir la pièce") : ""}</span>
                                  {choisir && v.document_id && (
                                    <button type="button" onClick={(e) => { e.stopPropagation(); onRetenir(p.cle, v.id); }} className="rounded-full px-1.5 text-encre hover:underline" style={{ background: "transparent" }}>Retenir</button>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    );
                  })}
                  <td className={`${FOND} rounded-r-[16px] px-5 ${compacte ? "py-2.5" : "py-3.5"}`}>
                    <span className={`inline-flex items-center gap-1.5 text-[13px] ${p.tranche ? "text-ardoise" : texte}`}>
                      <span className={`h-2 w-2 flex-none rounded-full ${p.tranche ? "bg-menthe" : point}`} />
                      {p.tranche ? `${p.retenu === "vu" ? "Vu" : "Tranché"}${p.par ? ` par ${prenom(p.par)}` : ""}` : mot}
                    </span>
                    {p.ajout && <button type="button" disabled={occupe} onClick={() => onRetirer(p.titre)} className="mt-1.5 inline-flex items-center gap-1 text-[13px] text-ardoise hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}><X className="h-3 w-3" />Retirer</button>}
                    {geste && !p.ajout && <button type="button" disabled={occupe} onClick={() => onRetenir(p.cle, "vu")} className="mt-1.5 block text-[13px] text-encre hover:underline disabled:opacity-50" style={{ background: "transparent" }}>{p.etat === "bloquant" ? "Ce n'est pas un blocage" : "C'est vu"}</button>}
                    {p.tranche && <button type="button" disabled={occupe} onClick={() => onRetenir(p.cle, null)} className="mt-1.5 inline-flex items-center gap-1 text-[13px] text-ardoise hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}><RotateCcw className="h-3 w-3" />Rouvrir</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}


// Au téléphone, la matrice ne tient pas : une carte par sujet, les pièces empilées dessous, mêmes gestes.
function CartesRecoupement({ points, onRetenir, onOuvrir, onRetirer, occupe, nouveau }) {
  return (
    <div className="space-y-2 lg:hidden">
      {points.map((p) => {
        const [mot, point, texte] = ETATS_MATRICE[p.etat] || ETATS_MATRICE.a_lire;
        const enEcart = !p.tranche && !["accord", "incomplet"].includes(p.etat);
        const choisir = p.choix && !p.tranche && !occupe;
        return (
          <div key={p.cle} className={`space-y-2.5 rounded-[16px] bg-encre/[0.04] px-4 py-3.5 ${p.cle === nouveau ? "duration-700 animate-in fade-in-0 slide-in-from-top-2" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="m-0 text-[16px] leading-[22px] text-encre">{p.titre}</p>
              <span className={`inline-flex flex-none items-center gap-1.5 text-[13px] ${p.tranche ? "text-ardoise" : texte}`}>
                <span className={`h-2 w-2 rounded-full ${p.tranche ? "bg-menthe" : point}`} />{p.tranche ? (p.retenu === "vu" ? "Vu" : "Tranché") : mot}
              </span>
            </div>
            <p className="m-0 text-[13.5px] leading-[20px] text-ardoise">{p.phrase}</p>
            {p.valeurs.map((v) => {
              const retenue = p.retenu === v.id;
              return (
                <div key={v.id} role={v.document_id || choisir ? "button" : undefined} tabIndex={v.document_id || choisir ? 0 : undefined}
                  onClick={v.document_id ? () => onOuvrir(v) : choisir ? () => onRetenir(p.cle, v.id) : undefined}
                  className={`rounded-[12px] px-3 py-2 ${retenue ? "bg-menthe/15" : enEcart ? "bg-ambre/10" : "bg-ctl"}`}>
                  <span className="block text-[12px] text-brume">{v.source}</span>
                  <span className="block text-[15px] leading-[21px] text-encre">{retenue && <Check className="mr-1 inline h-3.5 w-3.5 text-menthe" strokeWidth={2.4} />}{v.valeur}</span>
                  <span className="mt-0.5 flex items-center justify-between text-[12.5px] text-brume">
                    <span>{v.document_id ? (v.page ? `p. ${v.page}` : "Voir la pièce") : ""}</span>
                    {choisir && v.document_id && <button type="button" onClick={(e) => { e.stopPropagation(); onRetenir(p.cle, v.id); }} className="text-encre" style={{ background: "transparent" }}>Retenir</button>}
                  </span>
                </div>
              );
            })}
            {p.ajout && <button type="button" disabled={occupe} onClick={() => onRetirer(p.titre)} className="inline-flex items-center gap-1 text-[13px] text-ardoise" style={{ background: "transparent" }}><X className="h-3 w-3" />Retirer</button>}
            {!p.ajout && !p.tranche && !p.choix && ["bloquant", "attention", "a_lire"].includes(p.etat) && <button type="button" disabled={occupe} onClick={() => onRetenir(p.cle, "vu")} className="k-pastille-ronde k-pastille-ronde--texte text-encre">{p.etat === "bloquant" ? "Ce n'est pas un blocage" : "C'est vu"}</button>}
            {p.tranche && <button type="button" disabled={occupe} onClick={() => onRetenir(p.cle, null)} className="inline-flex items-center gap-1 text-[13px] text-ardoise" style={{ background: "transparent" }}><RotateCcw className="h-3 w-3" />Rouvrir{p.par ? ` (${prenom(p.par)})` : ""}</button>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * La commande en bas, au milieu (28 déc. 2026, Jules : « taper une commande en bas dans une pill au milieu pour ajouter
 * ce qu'on veut vérifier : loyer, ça va chercher dans les pièces et ça l'affiche en haut du tableau ») : le mot est gardé
 * sur le dossier et cherché par le serveur dans ce que les pièces ont donné, sans IA (recoupement.js).
 */
function CommandeVerifier({ onVerifier, occupe }) {
  const [mot, setMot] = useState("");
  const champ = useRef(null);
  const envoyer = (e) => {
    e.preventDefault();
    const m = mot.trim();
    if (!m || occupe) return;
    onVerifier(m).then((ok) => { if (ok) setMot(""); champ.current?.focus(); });
  };
  return (
    <form onSubmit={envoyer} role="search" aria-label="Vérifier dans les pièces"
      className={`${VERRE} fixed bottom-6 left-1/2 z-30 flex h-12 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 items-center gap-2 rounded-full pl-4 pr-1.5 max-md:bottom-4`}>
      <Search className="h-4 w-4 flex-none text-ardoise" aria-hidden />
      <input ref={champ} value={mot} onChange={(e) => setMot(e.target.value)} maxLength={60} placeholder="Vérifier dans les pièces : loyer, surface, parking…"
        className="min-w-0 flex-1 bg-transparent text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
      <button type="submit" disabled={!mot.trim() || occupe} aria-label="Vérifier"
        className="grid h-9 w-9 flex-none place-items-center rounded-full bg-encre text-fond transition-opacity disabled:opacity-30">
        <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
      </button>
    </form>
  );
}

export default function Recoupement({ dossier, apercu = false }) {
  const dealId = dossier?.deal_id;
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useAnalysePieces(dealId, { enabled: !apercu });
  const geste = useGeste(dealId);
  const [piece, setPiece] = useState(null);
  const [nouveau, setNouveau] = useState(null);
  const [cherche, setCherche] = useState(false);
  if (apercu) return <p className="m-0 py-8 text-[13.5px] text-brume">Le recoupement se lit sur un vrai dossier.</p>;
  if (isLoading) return <Chargement titre="Le recoupement" etats={["Les tableaux lus", "Les pièces entre elles"]} />;
  if (isError || !data?.recoupement) return <p className="m-0 py-8 text-[13.5px] text-alerte">Le recoupement ne se charge pas. Rechargez la page.</p>;
  const { points } = data.recoupement;
  const recoupes = points.filter((p) => p.ajout || p.etat !== "incomplet" || p.tranche);
  const nonRecoupes = points.filter((p) => !p.ajout && p.etat === "incomplet" && !p.tranche);
  const ouvrir = (v) => setPiece({ seul: true, doc: { id: v.document_id, nom: v.document_nom, url: v.document_url, mime: v.mime }, page: v.page, citation: v.citation });
  const decider = (cle, retenu) => geste.mutate({ chemin: `ecarts/${cle}`, corps: { retenu } });
  const chemin = `/api/preanalyse/dossiers/${dealId}/analyse-pieces/recoupement/verifier`;
  const relire = () => queryClient.invalidateQueries({ queryKey: ["analyse-pieces", dealId] });
  const verifier = (mot) => {
    setCherche(true);
    return base44.request("POST", chemin, { body: { mot } })
      .then(async () => {
        await relire();
        const cle = `ajout:${mot.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
        setNouveau(cle);
        setTimeout(() => setNouveau((n) => (n === cle ? null : n)), 1200);
        return true;
      })
      .catch((e) => { toast.error(e?.message || "Non vérifié"); return false; })
      .finally(() => setCherche(false));
  };
  const retirer = (mot) => base44.request("POST", chemin, { body: { mot, retirer: true } }).then(relire).catch((e) => toast.error(e?.message || "Non retiré"));
  return (
    <div className="space-y-4 pb-20">
      {recoupes.length ? <MatriceRecoupement points={recoupes} onRetenir={decider} onOuvrir={ouvrir} onRetirer={retirer} occupe={geste.isPending || cherche} nouveau={nouveau} />
        : <p className="m-0 px-1 py-4 text-[15px] text-ardoise">Rien à recouper encore : il faut au moins deux pièces qui parlent du même sujet.</p>}
      {nonRecoupes.length > 0 && (
        <p className="m-0 px-2 text-[13.5px] leading-[21px] text-ardoise">
          Pas encore recoupé, faute de pièces : {nonRecoupes.map((p) => p.titre.toLowerCase()).join(", ")}.
        </p>
      )}
      <CommandeVerifier onVerifier={verifier} occupe={cherche} />
      {piece && <PanneauPiece dealId={dealId} ouverte={piece} onChange={setPiece} onFermer={() => setPiece(null)} />}
    </div>
  );
}
