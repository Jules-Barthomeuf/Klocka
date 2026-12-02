import React, { useState } from "react";
import { ArrowLeft, Check, CircleDashed, FileText, Minus, Paperclip, Reply, Sparkles, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche du suivi des pièces (2 déc. 2026, Jules : « l'assistant analyse les mails qu'on reçoit et qu'on envoie, met
// à jour les fiches tout seul, et nous dit quelles pièces manquent ; un petit point sur l'extension quand on ouvre la
// conversation ; il manque la dernière quittance ; le bail date de 2010 mais il dit que c'est en tacite reconduction, donc
// on ne le redemande pas ; voulez-vous que je fasse un message ? oui, et ça le draft » ; puis « vas-y, crée un prototype »).
// Un prototype seulement : des données d'exemple, rien n'est lu ni écrit. Quatre endroits où le suivi se voit. Réservée à
// l'équipe, hors menu.

const CARTE = "rounded-[16px] bg-surface-pleine";

const DOSSIER = { nom: "Kawe · 12 rue Kéréon, Quimper", agent: "Yann Le Gall", agence: "Cabinet Le Gall Immobilier" };
const RECUES = [
  { nom: "PV d'AG 2025", detail: "2 PV : 2024 et 2025", quand: "27 nov." },
  { nom: "Bail commercial", detail: "signé le 12 mars 2010", quand: "27 nov." },
  { nom: "Quittances", detail: "août et septembre 2026", quand: "27 nov." },
  { nom: "Diagnostics", detail: "DPE et amiante", quand: "27 nov." },
];
const MANQUE = [
  { nom: "La dernière quittance", pourquoi: "octobre 2026 ; vous avez demandé les trois dernières, deux sont arrivées." },
  { nom: "L'avis de taxe foncière", pourquoi: "demandé le 21 nov., ni reçu ni évoqué depuis." },
];
const PAS_A_DEMANDER = [
  { nom: "Un bail plus récent", pourquoi: "le bail date de 2010, mais il écrit le 27 nov. : « le local est en tacite reconduction depuis 2019 ». Il reste valable." },
];
const BROUILLON = `Bonjour Monsieur Le Gall,

Merci pour l'envoi des pièces sur le 12 rue Kéréon.

Pour finir notre analyse, il nous manque encore :
- la quittance d'octobre 2026 ;
- le dernier avis de taxe foncière.

Pourriez-vous nous les transmettre ?

Bien à vous,
Maxime`;

function Pastille({ children, ton = "neutre" }) {
  const t = { ok: "bg-menthe/15 text-menthe", manque: "bg-statut-ambre-fond text-statut-ambre", neutre: "bg-rail-actif text-craie" }[ton];
  return <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[12px] ${t}`}>{children}</span>;
}

function Liste({ titre, Icone, couleur, items, rendu }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="m-0 mb-1.5 text-[12.5px] text-ardoise">{titre}</p>
      <ul className="m-0 list-none space-y-1.5 p-0">
        {items.map((x) => (
          <li key={x.nom} className="flex gap-2.5">
            <Icone className={`mt-[3px] h-3.5 w-3.5 flex-none ${couleur}`} strokeWidth={2.2} />
            <span className="min-w-0 text-[13.5px] leading-[1.45] text-encre">{rendu(x)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ce que l'extension montre au clic sur son icône, dans la conversation Gmail. */
function FenetreExtension({ onFermer, onOui, brouillonPose }) {
  return (
    <div className="w-[360px] overflow-hidden rounded-[18px] border border-trait bg-fond text-encre shadow-[0_24px_60px_rgb(0_0_0/0.45)]">
      <div className="flex items-center gap-2 border-b border-trait px-4 py-3">
        <Sparkles className="h-4 w-4 text-pervenche" />
        <p className="m-0 min-w-0 flex-1 truncate text-[14px]">{DOSSIER.nom}</p>
        <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-7 w-7 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
      </div>
      <div className="space-y-4 px-4 py-4">
        <Liste titre={`${DOSSIER.agent} vous a envoyé`} Icone={Check} couleur="text-menthe" items={RECUES}
          rendu={(x) => <>{x.nom} <span className="text-ardoise">· {x.detail}</span></>} />
        <Liste titre="Il manque" Icone={CircleDashed} couleur="text-statut-ambre" items={MANQUE}
          rendu={(x) => <>{x.nom} <span className="text-ardoise">· {x.pourquoi}</span></>} />
        <Liste titre="Pas à redemander" Icone={Minus} couleur="text-brume" items={PAS_A_DEMANDER}
          rendu={(x) => <>{x.nom} <span className="text-ardoise">· {x.pourquoi}</span></>} />
      </div>
      <div className="border-t border-trait px-4 py-3">
        {brouillonPose ? (
          <p className="m-0 text-[13px] text-craie">Le message est dans la réponse, à relire. Rien n'est parti.</p>
        ) : (
          <div className="flex items-center gap-2">
            <p className="m-0 flex-1 text-[13.5px]">Je prépare le message ?</p>
            <button type="button" onClick={onFermer} className="h-8 rounded-full px-3 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Non</button>
            <button type="button" onClick={onOui} className="h-8 rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol">Oui</button>
          </div>
        )}
      </div>
    </div>
  );
}

function VueGmail() {
  const [ouverte, setOuverte] = useState(false);
  const [brouillon, setBrouillon] = useState(false);
  const pj = ["PV AG 2024.pdf", "PV AG 2025.pdf", "Bail Kereon 2010.pdf", "Quittance 08-2026.pdf", "Quittance 09-2026.pdf", "DPE.pdf", "Amiante.pdf"];
  return (
    <div className={`${CARTE} relative overflow-hidden`}>
      {/* La barre du navigateur, l'icône de l'extension et son point. */}
      <div className="flex items-center gap-3 border-b border-trait px-4 py-2.5">
        <span className="flex gap-1.5"><i className="h-3 w-3 rounded-full bg-rail-actif" /><i className="h-3 w-3 rounded-full bg-rail-actif" /><i className="h-3 w-3 rounded-full bg-rail-actif" /></span>
        <span className="flex-1 truncate rounded-full bg-barre px-3 py-1 text-[12.5px] text-ardoise">mail.google.com · Pièces 12 rue Kéréon</span>
        <button type="button" onClick={() => setOuverte((o) => !o)} aria-label="Extension Klocka" title="Klocka : 2 pièces manquent"
          className="relative grid h-8 w-8 place-items-center rounded-[10px] bg-barre text-[13px] font-medium text-encre hover:bg-rail-actif">
          K
          {!brouillon && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-menthe ring-2 ring-surface-pleine" />}
        </button>
      </div>
      <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)]">
        <div className="space-y-4 px-6 py-5">
          <p className="m-0 text-[19px] text-encre">Pièces 12 rue Kéréon</p>
          <div className="rounded-[14px] bg-barre px-5 py-4">
            <p className="m-0 text-[13px] text-ardoise">Maxime · 21 nov.</p>
            <p className="m-0 mt-2 whitespace-pre-wrap text-[14px] leading-[1.6] text-craie">Bonjour Monsieur Le Gall,{"\n"}Pour avancer sur le 12 rue Kéréon, pourriez-vous m'envoyer le bail, les trois dernières quittances, les PV d'AG, les diagnostics et le dernier avis de taxe foncière ?{"\n"}Merci, Maxime</p>
          </div>
          <div className="rounded-[14px] bg-barre px-5 py-4">
            <p className="m-0 text-[13px] text-ardoise">Yann Le Gall · 27 nov.</p>
            <p className="m-0 mt-2 whitespace-pre-wrap text-[14px] leading-[1.6] text-craie">Bonjour Maxime,{"\n"}Voici ce que j'ai. Le bail est ancien mais le local est en tacite reconduction depuis 2019, le locataire est toujours là.{"\n"}Cordialement</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {pj.map((n) => <span key={n} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-trait px-2.5 text-[12px] text-craie"><Paperclip className="h-3 w-3" />{n}</span>)}
            </div>
          </div>
          {brouillon ? (
            <div className="rounded-[14px] border border-menthe/50 px-5 py-4">
              <p className="m-0 inline-flex items-center gap-2 text-[13px] text-menthe"><Reply className="h-3.5 w-3.5" /> Réponse préparée par l'assistant, à relire</p>
              <p className="m-0 mt-2 whitespace-pre-wrap text-[14px] leading-[1.6] text-encre">{BROUILLON}</p>
              <div className="mt-3 flex gap-2">
                <span className="inline-flex h-8 items-center rounded-full bg-statut-bleu-fond px-4 text-[13px] text-statut-bleu">Envoyer (par vous, dans Gmail)</span>
                <button type="button" onClick={() => setBrouillon(false)} className="h-8 rounded-full px-3 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Recommencer</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setOuverte(true)} className="text-[13px] text-ardoise underline underline-offset-4 hover:text-encre" style={{ background: "transparent" }}>
              Cliquez sur l'icône K en haut à droite : son point dit qu'il y a du nouveau sur ce dossier.
            </button>
          )}
        </div>
      </div>
      {ouverte && (
        <div className="absolute right-4 top-12 z-10">
          <FenetreExtension onFermer={() => setOuverte(false)} onOui={() => { setBrouillon(true); setOuverte(false); }} brouillonPose={brouillon} />
        </div>
      )}
    </div>
  );
}

function VueDataRoom() {
  const [versees, setVersees] = useState(() => new Set());
  const verser = (nom) => setVersees((s) => new Set([...s, nom]));
  return (
    <div className={`${CARTE} space-y-5 px-6 py-5`}>
      <div className="flex flex-wrap items-center gap-3">
        <p className="m-0 flex-1 text-[17px] text-encre">Pièces du dossier</p>
        <Pastille ton="ok">{RECUES.length} reçues</Pastille>
        <Pastille ton="manque">{MANQUE.length} manquent</Pastille>
        <span className="text-[12.5px] text-brume">Tenu par l'assistant d'après les mails du 21 et du 27 nov.</span>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <p className="m-0 mb-2 text-[12.5px] text-ardoise">Reçues dans les mails</p>
          <ul className="m-0 list-none divide-y divide-trait p-0">
            {RECUES.map((x) => (
              <li key={x.nom} className="flex items-center gap-3 py-2.5">
                <FileText className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.7} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] text-encre">{x.nom}</span>
                  <span className="block text-[12.5px] text-ardoise">{x.detail} · reçue le {x.quand}</span>
                </span>
                {versees.has(x.nom)
                  ? <span className="inline-flex items-center gap-1 text-[12.5px] text-menthe"><Check className="h-3.5 w-3.5" /> Dans la Data Room</span>
                  : <button type="button" onClick={() => verser(x.nom)} className="h-8 flex-none rounded-full border border-trait px-3 text-[12.5px] text-craie hover:border-menthe hover:text-encre" style={{ background: "transparent" }}>Mettre dans la Data Room</button>}
              </li>
            ))}
          </ul>
          {versees.size < RECUES.length && (
            <button type="button" onClick={() => setVersees(new Set(RECUES.map((x) => x.nom)))} className="mt-3 h-8 rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol">Tout mettre dans la Data Room</button>
          )}
        </div>
        <div className="space-y-4">
          <Liste titre="Il manque" Icone={CircleDashed} couleur="text-statut-ambre" items={MANQUE} rendu={(x) => <>{x.nom} <span className="text-ardoise">· {x.pourquoi}</span></>} />
          <Liste titre="Pas à redemander" Icone={Minus} couleur="text-brume" items={PAS_A_DEMANDER} rendu={(x) => <>{x.nom} <span className="text-ardoise">· {x.pourquoi}</span></>} />
          <button type="button" className="h-8 rounded-full border border-trait px-3.5 text-[13px] text-craie hover:border-menthe hover:text-encre" style={{ background: "transparent" }}>Préparer la relance à {DOSSIER.agent}</button>
        </div>
      </div>
    </div>
  );
}

function VueAFaire() {
  const lignes = [
    [DOSSIER.nom, "2 pièces manquent · demandées il y a 11 jours", "Relancer Yann Le Gall"],
    ["Pharmacie · 4 place Saint-Corentin, Quimper", "Bail reçu, PV d'AG manquants · demandés il y a 4 jours", "Relancer Anne Riou"],
    ["Boulangerie · 2 bd Alsace-Lorraine, Bayonne", "Tout est reçu depuis hier", "Lancer l'analyse"],
  ];
  return (
    <div className="space-y-3">
      <h3 className="m-0 px-1 text-[17px] font-medium text-encre">Dossiers qui attendent des pièces</h3>
      {lignes.map(([nom, etat, geste]) => (
        <div key={nom} className={`${CARTE} flex flex-wrap items-center gap-3 px-5 py-4`}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] text-encre">{nom}</span>
            <span className="block text-[12.5px] text-ardoise">{etat}</span>
          </span>
          <button type="button" className="h-8 flex-none rounded-full bg-barre-relief px-3.5 text-[13px] text-craie hover:bg-rail-actif hover:text-encre">{geste}</button>
        </div>
      ))}
    </div>
  );
}

function VueFiche() {
  const [retirees, setRetirees] = useState(() => new Set());
  const lignes = [
    ["27 nov.", "Yann Le Gall envoie 7 pièces : 2 PV d'AG, le bail de 2010, 2 quittances, DPE et amiante.", "mail"],
    ["27 nov.", "Le local est en tacite reconduction depuis 2019, le locataire est toujours en place.", "mail"],
    ["25 nov.", "Maxime : l'agent pense que le vendeur accepterait 380 k€ si on signe avant janvier.", "note"],
    ["21 nov.", "Maxime demande le bail, trois quittances, les PV d'AG, les diagnostics et la taxe foncière.", "mail"],
  ];
  return (
    <div className={`${CARTE} px-6 py-5`}>
      <p className="m-0 text-[17px] text-encre">Historique · {DOSSIER.nom}</p>
      <p className="m-0 mt-1 text-[12.5px] text-brume">Rien n'est saisi à la main : l'assistant lit les mails reçus et envoyés, et les notes de l'équipe.</p>
      <ul className="m-0 mt-4 list-none divide-y divide-trait p-0">
        {lignes.filter(([, t]) => !retirees.has(t)).map(([quand, texte, source]) => (
          <li key={texte} className="group flex items-start gap-3 py-3">
            <span className="w-14 flex-none pt-0.5 text-[12.5px] tabular-nums text-ardoise">{quand}</span>
            <span className="min-w-0 flex-1 text-[14px] leading-[1.5] text-encre">{texte}</span>
            <span className="flex-none pt-0.5 text-[12px] text-brume">{source === "mail" ? "d'un mail" : "d'une note"} · assistant</span>
            <button type="button" onClick={() => setRetirees((s) => new Set([...s, texte]))} aria-label="Retirer" title="Retirer"
              className="grid h-6 w-6 flex-none place-items-center rounded-full text-brume opacity-0 hover:text-alerte group-hover:opacity-100" style={{ background: "transparent" }}><X className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const VUES = [["gmail", "Dans Gmail"], ["dataroom", "Dans la Data Room"], ["afaire", "Dans À faire"], ["fiche", "Sur la fiche"]];

export default function PlancheSuiviPieces() {
  const user = useUser();
  const [vue, setVue] = useState("gmail");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5 px-6 py-8 max-md:px-4">
      <div className="flex flex-wrap items-center gap-4">
        <a href="/Dashboard" className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:text-encre" aria-label="Retour"><ArrowLeft className="h-4 w-4" /></a>
        <div className="min-w-0 flex-1">
          <h1 className="m-0 text-[26px] font-normal text-encre">Suivi des pièces · prototype</h1>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">Données d'exemple. L'assistant lit les mails reçus et envoyés d'un dossier et les notes de l'équipe ; rien ne part sans vous.</p>
        </div>
      </div>
      <div className="inline-flex w-fit flex-wrap gap-1 rounded-full bg-barre p-1" role="tablist">
        {VUES.map(([id, mot]) => (
          <button key={id} type="button" role="tab" aria-selected={vue === id} onClick={() => setVue(id)}
            className={`h-8 rounded-full px-4 text-[13.5px] transition-colors ${vue === id ? "bg-rail-actif text-encre" : "text-ardoise hover:text-encre"}`} style={vue === id ? undefined : { background: "transparent" }}>{mot}</button>
        ))}
      </div>
      {vue === "gmail" && <VueGmail />}
      {vue === "dataroom" && <VueDataRoom />}
      {vue === "afaire" && <VueAFaire />}
      {vue === "fiche" && <VueFiche />}
    </div>
  );
}
