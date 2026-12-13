import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronRight, Loader2, RotateCcw } from "lucide-react";
import AvatarAK from "@/components/AvatarAK";
import { base44 } from "@/api/base44Client";
import { calculerTableauAnnuel } from "@/components/simulator/CalculFinancier";
import { milliers, decimal } from "@/lib/chiffres";

// L'IA du simulateur (5 déc. 2026, Jules : « on dit "simule 10 mois de vacance tous les 5 ans", ça met à jour les champs
// et les paramètres avancés, et ça fait une synthèse ; puis on va sur le simulateur voir ce que ça donne »).
// Un message part au serveur (server/simulateur-ia.js, un appel court au modèle léger) qui rend des changements de
// réglages ; ils s'appliquent tout de suite. La synthèse avant / après n'est pas demandée au modèle : le simulateur la
// calcule ici, sans crédit. « Annuler » remet les réglages d'avant ce message.

// L'accueil (10 déc. 2026, Jules) : une phrase neutre, « on le sent qu'on va se faire surveiller » ; les questions
// toutes prêtes portent les inquiétudes courantes, puis des hypothèses à tester.
export const EXEMPLES = [
  "Et si le locataire part ?",
  "Et si on négocie 10 % ?",
  "Simule 10 mois de vacance tous les 5 ans",
];

const pc = (n, d = 1) => `${decimal(Number(n) || 0, d)} %`;
const eur = (n) => `${Number(n) < 0 ? "−" : ""}${milliers(Number(n) || 0)} €`;

/** Pure : les paramètres après un changement de l'IA (réglages, vacance, travaux par année). */
export function appliquerAuxParametres(parametres, patch) {
  const p = { ...parametres, ...(patch.champs || {}) };
  if (patch.vacancesLocatives) p.vacancesLocatives = patch.vacancesLocatives;
  if (patch.travauxBailleur) p.travauxBailleur = patch.travauxBailleur;
  return p;
}

/** Pure : les lignes de la synthèse, avant → après, pour ce qui a bougé. */
export function lignesSynthese(avant, apres) {
  const l = [
    ["Rendement net", pc(avant.rendementLocatifGlobalNet), pc(apres.rendementLocatifGlobalNet), Number(apres.rendementLocatifGlobalNet) - Number(avant.rendementLocatifGlobalNet)],
    ["Cash-flow par mois", eur(avant.cashFlowMoyenMois), eur(apres.cashFlowMoyenMois), Number(apres.cashFlowMoyenMois) - Number(avant.cashFlowMoyenMois)],
    ["TRI brut", pc(avant.triBrut, 2), pc(apres.triBrut, 2), Number(apres.triBrut) - Number(avant.triBrut)],
    ["Richesse créée", eur(avant.creationRichesseBrute), eur(apres.creationRichesseBrute), Number(apres.creationRichesseBrute) - Number(avant.creationRichesseBrute)],
  ];
  return l.filter(([, a, b]) => a !== b);
}

/**
 * Pure : l'accroche sous la synthèse, toujours du côté du projet (5 déc. 2026, Jules : « l'IA du simulateur ne va jamais
 * contre le projet, elle voit toujours le côté positif ; "votre projet est boosté à 9,2 %", et une ligne : le cash-flow
 * fait 2,5 fois plus »). Un gain : le rendement net atteint, puis le meilleur des autres gains. Une perte : ce que le
 * projet garde malgré l'hypothèse. `{ titre, ligne }`.
 */
export function accroche(avant, apres) {
  const n = (x) => Number(x) || 0;
  const rend = n(apres.rendementLocatifGlobalNet); const rend0 = n(avant.rendementLocatifGlobalNet);
  const cf = n(apres.cashFlowMoyenMois); const cf0 = n(avant.cashFlowMoyenMois);
  const rich = n(apres.creationRichesseBrute); const rich0 = n(avant.creationRichesseBrute);
  const tri = n(apres.triBrut); const tri0 = n(avant.triBrut);
  const fois = (a, b) => decimal(a / b, 1);
  let ligne = null;
  if (cf > 0 && cf0 > 0 && cf / cf0 >= 1.2) ligne = `Le cash-flow par mois est multiplié par ${fois(cf, cf0)} : ${eur(cf)} au lieu de ${eur(cf0)}.`;
  else if (cf > 0 && cf0 <= 0) ligne = `Le cash-flow devient positif : ${eur(cf)} par mois.`;
  else if (cf > cf0 + 10) ligne = `${eur(cf - cf0)} de cash-flow en plus chaque mois.`;
  else if (rich > rich0 + 1000) ligne = `${eur(rich - rich0)} de richesse créée en plus.`;
  else if (tri > tri0 + 0.05) ligne = `Le TRI monte à ${pc(tri, 2)}.`;
  if (rend > rend0 + 0.05) return { titre: `Votre projet est boosté à ${pc(rend)} de rendement net`, ligne };
  if (ligne) return { titre: "Votre projet y gagne", ligne };
  return {
    titre: `Même dans ce scénario, votre projet garde ${pc(rend)} de rendement net`,
    ligne: rich > 0 ? `Et il crée encore ${eur(rich)} de richesse${apres.nbAnnees ? ` sur ${apres.nbAnnees} ans` : ""}.` : null,
  };
}

/** `demande` : { id, texte } venu de l'invitation (InvitationIA) ; envoyé une fois par id. */
export default function SimChatIA({ parametres, appliquer, onFermer = null, pleinePage = false, contexte = null, session = null, demande = null }) {
  const [messages, setMessages] = useState([]);
  const [texte, setTexte] = useState("");
  const [enCours, setEnCours] = useState(false);
  const fin = useRef(null);
  // Seule la liste des messages défile vers le bas, jamais la page (scrollIntoView faisait descendre toute la fenêtre).
  useEffect(() => { const z = fin.current?.parentElement; if (z && (messages.length || enCours)) z.scrollTo({ top: z.scrollHeight, behavior: "smooth" }); }, [messages.length, enCours]);

  const envoyer = async (demande) => {
    const message = String(demande || texte).trim();
    if (!message || enCours) return;
    setTexte("");
    const fil = [...messages, { role: "user", contenu: message }];
    setMessages(fil);
    setEnCours(true);
    try {
      // Les chiffres du moment, calculés ici, et ce que le dossier dit du bien : l'IA s'en sert pour répondre en conseiller.
      const c = calculerTableauAnnuel(parametres);
      const i0 = c.indicateurs;
      const chiffres = { rendementNet: i0.rendementLocatifGlobalNet, cashFlowParMoisMoyen: i0.cashFlowMoyenMois, cashFlowParMoisAn1: Math.round((c.tableauAnnuel?.[1]?.cashFlowAnnuel || 0) / 12), triBrut: i0.triBrut, richesseCreee: i0.creationRichesseBrute, annees: i0.nbAnnees };
      const r = await base44.request("POST", "/api/simulateur/ia", { body: { message, session, etat: parametres, chiffres, contexte: contexte || {}, historique: messages.slice(-4).map(({ role, contenu }) => ({ role, contenu })) } });
      // Les travaux arrivent par année : ils se posent dans le tableau des 25 années, le reste garde sa valeur.
      const travauxBailleur = r.travaux?.length ? (() => { const t = [...(parametres.travauxBailleur || Array(25).fill(0))]; for (const x of r.travaux) t[x.annee - 1] = x.montant; return t; })() : null;
      const patch = { champs: r.champs || {}, vacancesLocatives: r.vacancesLocatives || null, travauxBailleur };
      const change = Object.keys(patch.champs).length > 0 || patch.vacancesLocatives || patch.travauxBailleur;
      let synthese = null;
      let mise = null;
      let annuler = null;
      if (change) {
        const avant = calculerTableauAnnuel(parametres).indicateurs;
        const apres = calculerTableauAnnuel(appliquerAuxParametres(parametres, patch)).indicateurs;
        synthese = lignesSynthese(avant, apres);
        mise = accroche(avant, apres);
        annuler = {
          champs: Object.fromEntries(Object.keys(patch.champs).map((k) => [k, parametres[k]])),
          vacancesLocatives: patch.vacancesLocatives ? parametres.vacancesLocatives : null,
          travauxBailleur: patch.travauxBailleur ? parametres.travauxBailleur : null,
        };
        appliquer(patch);
      }
      setMessages([...fil, { role: "assistant", contenu: r.reponse || (change ? "C'est appliqué." : "Je n'ai rien changé."), synthese, annuler, accroche: change ? mise : null }]);
    } catch (e) {
      setMessages([...fil, { role: "assistant", contenu: e?.message || "L'IA n'a pas répondu. Réessayez.", erreur: true }]);
    } finally {
      setEnCours(false);
    }
  };

  const demandeEnvoyee = useRef(null);
  useEffect(() => {
    if (!demande?.texte || demandeEnvoyee.current === demande.id) return;
    demandeEnvoyee.current = demande.id;
    envoyer(demande.texte);
  }, [demande?.id]);

  const defaire = (i) => {
    const m = messages[i];
    if (!m?.annuler) return;
    appliquer(m.annuler);
    setMessages((l) => l.map((x, j) => (j === i ? { ...x, annuler: null, annule: true } : x)));
  };

  // Au dessin du chat des dossiers (5 déc. 2026, Jules, capture : « un chat complet, et à droite ça pousse le simulateur »)
  // : en haut le retour au simulateur, les réponses à côté de l'avatar de l'assistant, les demandes en bulle à droite, la
  // grande barre de saisie en bas. `pleinePage` : la colonne pleine hauteur (SimulateurCadre) ; sinon, dans la page (téléphone).
  return (
    <div className={`flex flex-col ${pleinePage ? "h-full" : "min-h-[420px]"}`}>
      {onFermer && (
        <div className="flex h-20 flex-none items-center justify-end px-6">
          <button type="button" onClick={onFermer} className="inline-flex items-center gap-1.5 text-[15px] text-craie hover:text-encre" style={{ background: "transparent" }}>
            Fermer <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 pb-4 pt-2">
        <div className="flex gap-4 duration-500 animate-in fade-in">
          <AvatarAK />
          <div className="min-w-0 flex-1 pt-1.5">
            <p className="m-0 text-[16px] leading-[1.55] text-encre">Posez votre question ou testez une hypothèse : je mets le simulateur à jour et je vous dis ce qui change.</p>
            {messages.length === 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {EXEMPLES.map((e) => (
                  <button key={e} type="button" onClick={() => envoyer(e)} className="rounded-full bg-ctl px-3.5 py-2 text-left text-[13.5px] text-encre hover:bg-seg-on">{e}</button>
                ))}
              </div>
            )}
          </div>
        </div>
        {messages.map((m, i) => (
          <div key={i} className="duration-300 animate-in fade-in slide-in-from-bottom-1">
            {m.role === "user" ? (
              <div className="flex justify-end"><p className="m-0 max-w-[85%] rounded-[20px] bg-ctl px-4 py-2.5 text-[15px] leading-[1.5] text-encre">{m.contenu}</p></div>
            ) : (
              <div className="flex gap-4">
                <AvatarAK />
                <div className="min-w-0 flex-1 pt-1.5 text-[15px] leading-[1.6]">
                  <p className={`m-0 ${m.erreur ? "text-alerte" : "text-encre"}`}>{m.contenu}</p>
                  {m.synthese?.length > 0 && (
                    <div className="mt-3 rounded-[18px] bg-encre/[0.055] px-4 py-2.5 shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06)]">
                      {m.synthese.map(([l, a, b, d]) => (
                        <div key={l} className="flex items-baseline justify-between gap-3 py-1 text-[13.5px]">
                          <span className="text-ardoise">{l}</span>
                          <span className="whitespace-nowrap tabular-nums"><span className="text-ardoise">{a} → </span><span className={d < 0 ? "text-[color:var(--k-neg)]" : "text-encre"}>{b}</span></span>
                        </div>
                      ))}
                    </div>
                  )}
                  {m.accroche && (
                    <div className="mt-3 border-l-2 pl-3" style={{ borderColor: "rgb(var(--k-couleur-rgb))" }}>
                      <p className="m-0 text-[15px] font-medium leading-[1.45]" style={{ color: "rgb(var(--k-couleur-rgb))" }}>{m.accroche.titre}</p>
                      {m.accroche.ligne && <p className="m-0 mt-0.5 text-[15px] leading-[1.6] text-encre">{m.accroche.ligne}</p>}
                    </div>
                  )}
                  {m.annuler && (
                    <button type="button" onClick={() => defaire(i)} className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
                      <RotateCcw className="h-3.5 w-3.5" /> Annuler
                    </button>
                  )}
                  {m.annule && <p className="m-0 mt-1.5 text-[13px] text-ardoise">Annulé : les réglages d'avant sont revenus.</p>}
                </div>
              </div>
            )}
          </div>
        ))}
        {enCours && <p className="m-0 flex items-center gap-2 pl-[3.25rem] text-[14px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Je règle le simulateur…</p>}
        <div ref={fin} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); envoyer(); }} className="flex-none px-6 pb-6 pt-2">
        <div className="rounded-[24px] border border-bord-doux bg-panel px-4 pb-3 pt-3.5 backdrop-blur-[18px]">
          <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={2} placeholder="Votre question…"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); envoyer(); } }}
            className="block min-h-[48px] w-full resize-none border-0 bg-transparent text-[15px] leading-[1.5] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
          <div className="mt-1 flex justify-end">
            <button type="submit" disabled={!texte.trim() || enCours} aria-label="Envoyer" className="grid h-9 w-9 place-items-center rounded-full text-ardoise transition-colors enabled:bg-encre enabled:text-fond disabled:opacity-50" style={{ background: texte.trim() && !enCours ? undefined : "transparent" }}><ArrowUp className="h-4 w-4" /></button>
          </div>
        </div>
      </form>
    </div>
  );
}
