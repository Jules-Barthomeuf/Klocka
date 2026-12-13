import React, { useEffect, useState } from "react";
import { CalendarClock, Check, CornerDownLeft, Mail, Pencil, Phone, SkipForward, UserX } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche du module Relances (13 déc. 2026, Jules : « donne-moi des designs : comment tu vois ce module, et comment on
// remplace ce qu'on a dans l'onglet Relances » ; l'appel reste celui d'aujourd'hui ; un appel montre le résumé et ce qu'il
// faut dire, un mail se lit et part ; rotation Recherches / Service / Recherches / Rebond, Deal conclu quand c'est vrai ;
// le lundi de la semaine en entreprise, les mails des 3 semaines validés d'un coup). Puis (même jour, Jules : « différents
// designs pour concrètement demain : ils doivent envoyer des mails et passer des appels ; enlève le lundi, programmés,
// agents et ce qui change ») : seulement « Aujourd'hui », en plusieurs versions ; A et C gardées, B et D retirées, puis
// (même jour : « A et C c'est mieux, donne d'autres possibilités ») E, F, G, H dans leur esprit. Données inventées, rien n'est envoyé.
// Réservée à l'équipe, hors menu (adresse /PlancheRelances).

const TYPES = {
  recherches: { nom: "Recherches actives", sous: "1 mail sur 2" },
  service: { nom: "Service gratuit", sous: "1 sur 4" },
  rebond: { nom: "Rebond personnel", sous: "1 sur 4, écrit depuis le dernier appel" },
  deal: { nom: "Deal conclu", sous: "quand un deal est signé dans sa zone" },
};
const CYCLE = ["recherches", "service", "recherches", "rebond"];
const STOP = "Vous ne souhaitez plus recevoir ces mails ? Répondez simplement « stop ».";

const FILE = [
  { id: 1, genre: "appel", nom: "Sophie Martin", agence: "Martin Commerce", ville: "Grenoble", niveau: "A", rythme: ["appel", "mail", "appel", "mail"], pos: 0,
    contexte: "3 fiches depuis septembre · dernier appel le 27 nov. avec toi",
    resume: ["Nous a transmis les murs du Carrefour City rue Thiers : retenu, offre contresignée le 9 déc.", "Le 27 nov., elle rentrait un mandat de pharmacie à Échirolles ; le vendeur hésitait encore.", "Préfère être appelée le matin, avant 10 h."],
    dire: ["La remercier : le Carrefour City est signé, grâce à elle.", "La pharmacie d'Échirolles : le vendeur s'est-il décidé ? Un médecin investisseur cherche exactement ça, jusqu'à 900 k€.", "Lui proposer l'analyse gratuite (rendement, valeur locative) pour caler le prix avec son vendeur."] },
  { id: 2, genre: "mail", type: "recherches", nom: "Pierre Durand", agence: "Durand & Associés", ville: "Grenoble", niveau: "B", pos: 0,
    contexte: "Intéressé en octobre, pas encore de fiche · dernier contact il y a 16 jours",
    objet: "Acquéreurs murs commerciaux – Grenoble",
    texte: "Bonjour M. Durand,\n\nPetit point sur nos recherches en cours dans votre secteur :\n– Investisseur, 400 000 à 800 000 €, murs loués, rendement 6 % minimum, enseigne nationale de préférence\n– Holding familiale, jusqu'à 1,5 M€, centre-ville, tout type de commerce sauf restauration\n\nSi vous avez un local loué qui correspond, même avant sa mise en ligne, je vous réponds sous 24 h.\n\nBonne journée,\nMaxime – Klocka",
    note: "2 recherches à moins de 30 km de Grenoble, sur 14 en cours" },
  { id: 3, genre: "mail", type: "service", nom: "Claire Martin", agence: "Alpes Immo Pro", ville: "Voiron", niveau: "C", pos: 1,
    contexte: "Jamais de fiche · dernier contact il y a 15 jours (mail Recherches)",
    objet: "Votre local commercial en mandat",
    texte: "Bonjour Mme Martin,\n\nSi vous avez des murs commerciaux loués en mandat, je peux vous envoyer sous 24 h une analyse gratuite : rendement réel, valeur locative de marché et taux de vacance de la rue. C'est utile pour caler le prix avec votre vendeur.\n\nIl suffit de me transférer la fiche.\n\nNora – Klocka" },
  { id: 4, genre: "mail", type: "rebond", nom: "Marc Petit", agence: "Côte d'Azur Commerces", ville: "Antibes", niveau: "B", pos: 3,
    contexte: "Appel du 18 nov. (transcription) · intéressé",
    objet: "Suite à notre échange",
    texte: "Bonjour M. Petit,\n\nLors de notre appel en novembre, vous me parliez d'une pharmacie dont le propriétaire réfléchissait à vendre les murs. Est-ce que ça a avancé de son côté ?\n\nJ'ai justement un client qui cherche ce type d'actif autour d'Antibes.\n\nCoralie – Klocka",
    note: "Écrit par l'assistant depuis l'appel du 18 nov. : « une pharmacie, le propriétaire réfléchit à vendre les murs »" },
  { id: 5, genre: "mail", type: "deal", nom: "Anne Leroy", agence: "Vendée Transactions", ville: "La Roche-sur-Yon", niveau: "C", pos: 2,
    contexte: "Remplace le mail Recherches prévu : un deal vient d'être signé à 35 km",
    objet: "Murs signés à Luçon",
    texte: "Bonjour Mme Leroy,\n\nNous venons de finaliser l'acquisition des murs d'un commerce loué à Luçon, avec l'agence qui nous l'avait transmis. Offre acceptée en 3 semaines.\n\nNous cherchons d'autres actifs de ce type : n'hésitez pas à m'envoyer ce que vous avez.\n\nMaxime – Klocka",
    note: "Deal réel, sans nom ni adresse : LOI signée sur Yousign le 2 déc." },
  { id: 6, genre: "appel", nom: "Julien Roche", agence: "Roche Immobilier d'entreprise", ville: "Lyon 6e", niveau: "B", rythme: ["mail", "mail", "appel", "mail"], pos: 2,
    contexte: "Appel déclenché : un nouveau client cherche à Lyon depuis le 10 déc.",
    resume: ["Intéressé depuis octobre, a promis « de regarder son portefeuille », rien reçu.", "Spécialiste des pieds d'immeuble en Presqu'île et 6e.", "Deux mails Recherches partis (26 nov., 10 déc.), pas de réponse."],
    dire: ["Un nouveau client : holding familiale, murs loués à Lyon jusqu'à 2 M€, enseigne nationale.", "Lui demander s'il a un pied d'immeuble loué qui pourrait sortir avant mise en ligne.", "Si rien : lui dire qu'on revient vers lui dès qu'un acheteur précis cherche dans le 6e."] },
  { id: 7, genre: "mail", type: "recherches", nom: "Hélène Faure", agence: "Savoie Commerces", ville: "Chambéry", niveau: "C", pos: 2,
    contexte: "Jamais de fiche · dernier contact il y a 15 jours (mail Rebond)",
    objet: "Acquéreurs murs commerciaux – Chambéry",
    texte: "Bonjour Mme Faure,\n\nPetit point sur nos recherches en cours dans votre secteur :\n– Investisseur, 300 000 à 600 000 €, murs loués, centre-ville ou zone commerciale, rendement 6,5 % minimum\n\nSi vous avez un local loué qui correspond, même avant sa mise en ligne, je vous réponds sous 24 h.\n\nBonne journée,\nMaxime – Klocka",
    note: "1 recherche à moins de 30 km de Chambéry" },
  { id: 8, genre: "mail", type: "service", nom: "Thomas Blanc", agence: "Blanc Immobilier", ville: "Annecy", niveau: "B", pos: 1,
    contexte: "Intéressé en novembre · dernier contact il y a 14 jours",
    objet: "Votre local commercial en mandat",
    texte: "Bonjour M. Blanc,\n\nSi vous avez des murs commerciaux loués en mandat, je peux vous envoyer sous 24 h une analyse gratuite : rendement réel, valeur locative de marché et taux de vacance de la rue. C'est utile pour caler le prix avec votre vendeur.\n\nIl suffit de me transférer la fiche.\n\nMaxime – Klocka" },
];
// Les appels d'abord (A, puis déclenchés), les mails ensuite.
const FILE_RANGEE = [...FILE.filter((x) => x.genre === "appel"), ...FILE.filter((x) => x.genre === "mail")];
const APPELS = FILE_RANGEE.filter((x) => x.genre === "appel");
const MAILS = FILE_RANGEE.filter((x) => x.genre === "mail");

const Avatar = ({ nom, petit = false }) => (
  <span className={`grid flex-none place-items-center rounded-full font-[family-name:var(--k-police-titre)] text-encre ring-1 ring-encre/10 ${petit ? "h-8 w-8 text-[12px]" : "h-12 w-12 text-[16px]"}`}
    style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>
    {nom.split(" ").map((m) => m[0]).slice(0, 2).join("")}
  </span>
);
const Niveau = ({ n }) => <span className={`grid h-6 w-6 flex-none place-items-center rounded-full text-[11.5px] font-semibold ${n === "A" ? "bg-menthe text-sur-menthe" : "bg-encre/[0.08] text-craie"}`}>{n}</span>;
const Touche = ({ children }) => <kbd className="ml-1.5 rounded-[5px] bg-encre/[0.08] px-1.5 py-0.5 font-sans text-[11px] text-ardoise">{children}</kbd>;

/** La frise du rythme : les quatre prochains contacts (téléphone ou mail), celui du jour marqué. */
function Rythme({ x }) {
  const pas = x.genre === "appel" ? x.rythme : CYCLE.map(() => "mail");
  return (
    <span className="flex items-center gap-1 max-md:hidden" aria-label="Le rythme">
      {pas.map((p, i) => {
        const I = p === "appel" ? Phone : Mail;
        const ici = i === x.pos;
        return <span key={i} className={`grid h-6 w-6 place-items-center rounded-full ${ici ? "bg-encre text-fond" : "bg-encre/[0.06] text-brume"}`}><I className="h-3 w-3" strokeWidth={2} /></span>;
      })}
      <span className="ml-1 text-[12px] text-brume">tous les 15 jours</span>
    </span>
  );
}

/** Une relance de la file : un mail à lire et envoyer, ou un appel à préparer (le mode appel reste celui d'aujourd'hui). */
function Relance({ x, onFait }) {
  const [modif, setModif] = useState(false);
  useEffect(() => {
    const clavier = (e) => {
      if (modif || e.target.closest?.("textarea,input")) return;
      if (e.key === "Enter") onFait("envoye");
      if (e.key.toLowerCase() === "p") onFait("passe");
      if (e.key.toLowerCase() === "m" && x.genre === "mail") setModif(true);
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [x, modif, onFait]);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-start gap-3">
        <Avatar nom={x.nom} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><span className="truncate text-[18px] text-encre">{x.nom}</span><Niveau n={x.niveau} /></div>
          <span className="block truncate text-[13.5px] text-ardoise">{x.agence} · {x.ville}</span>
          <span className="block truncate text-[12.5px] text-brume">{x.contexte}</span>
        </div>
        <Rythme x={x} />
      </div>

      {x.genre === "mail" ? (
        <div className="flex flex-col gap-3 rounded-[18px] bg-relief px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-encre/[0.07] px-2.5 py-1 text-[12px] text-craie">{TYPES[x.type].nom}</span>
            {x.note && <span className="text-[12.5px] text-brume">{x.note}</span>}
          </div>
          {modif ? <>
            <input defaultValue={x.objet} className="h-10 rounded-[12px] bg-encre/[0.05] px-3 text-[14.5px] text-encre outline-none" aria-label="Objet" />
            <textarea autoFocus defaultValue={x.texte} rows={11} className="resize-y rounded-[12px] bg-encre/[0.05] px-3 py-2.5 text-[14.5px] leading-[1.55] text-encre outline-none" aria-label="Le mail" />
          </> : <>
            <span className="text-[15px] text-encre">{x.objet}</span>
            <p className="m-0 whitespace-pre-wrap text-[14.5px] leading-[1.6] text-craie">{x.texte}</p>
          </>}
          <p className="m-0 border-t border-trait pt-2.5 text-[12px] text-brume">{STOP}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
          <div className="flex flex-col gap-2 rounded-[18px] bg-relief px-5 py-4">
            <span className="text-[12.5px] text-brume">Le résumé</span>
            {x.resume.map((t) => <p key={t} className="m-0 text-[14px] leading-[1.55] text-craie">{t}</p>)}
          </div>
          <div className="flex flex-col gap-2 rounded-[18px] bg-relief px-5 py-4">
            <span className="text-[12.5px] text-brume">Ce qu'il faut lui dire</span>
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {x.dire.map((t, i) => (
                <li key={t} className="flex gap-2.5 text-[14px] leading-[1.55] text-encre">
                  <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-menthe/20 text-[11px] text-menthe-texte">{i + 1}</span>{t}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => onFait("stop")} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
          <UserX className="h-4 w-4" />Ne plus contacter
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onFait("passe")} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><SkipForward className="h-4 w-4" />Passer<Touche>P</Touche></button>
          {x.genre === "mail"
            ? <button type="button" onClick={() => setModif(true)} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><Pencil className="h-4 w-4" />Modifier<Touche>M</Touche></button>
            : <button type="button" onClick={() => onFait("mail")} className="k-btn k-btn--secondaire inline-flex h-10 items-center gap-1.5 px-4"><Mail className="h-4 w-4" />Un mail à la place</button>}
          <button type="button" onClick={() => onFait("envoye")} className="k-btn k-btn--principal inline-flex h-10 items-center gap-1.5 px-5">
            {x.genre === "mail" ? <><CornerDownLeft className="h-4 w-4" />Envoyer</> : <><Phone className="h-4 w-4" />Appeler</>}<Touche>Entrée</Touche>
          </button>
        </div>
      </div>
      {x.genre === "appel" && <p className="m-0 text-[12.5px] text-brume">« Appeler » ouvre le mode appel d'aujourd'hui, inchangé, avec ce résumé et ces trois points à côté.</p>}
    </div>
  );
}

const ICONE = (x) => (x.genre === "appel" ? Phone : Mail);
const sousLigne = (x) => (x.genre === "appel" ? `Appel · ${x.niveau}` : TYPES[x.type].nom);
const useFaits = () => {
  const [faits, setFaits] = useState({});
  return [faits, (id, quoi) => setFaits((f) => ({ ...f, [id]: quoi }))];
};
// Ce qui reste, en une ligne discrète (13 déc. 2026, Jules : « enlève la barre de progression 0/8, je n'aime pas ») : pas de
// fraction ni de barre ; les lignes faites se cochent dans la liste, et la phrase dit ce qui reste.
const Compteur = ({ faits }) => {
  const mails = MAILS.filter((m) => !faits[m.id]).length;
  const appels = APPELS.filter((m) => !faits[m.id]).length;
  if (!mails && !appels) return <p className="m-0 flex items-center gap-2 text-[14px] text-menthe-texte"><Check className="h-4 w-4" />Tout est fait pour aujourd'hui.</p>;
  const minutes = Math.max(1, Math.round(mails * 0.4 + appels * 5));
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-ardoise">
      <span>Il te reste</span>
      {appels > 0 && <span className="inline-flex items-center gap-1.5 text-encre"><Phone className="h-4 w-4 text-ardoise" />{appels} appel{appels > 1 ? "s" : ""}</span>}
      {mails > 0 && <span className="inline-flex items-center gap-1.5 text-encre"><Mail className="h-4 w-4 text-ardoise" />{mails} mail{mails > 1 ? "s" : ""}</span>}
      <span>environ {minutes} min</span>
    </p>
  );
};
const Fini = () => <p className="m-0 py-10 text-center text-[15px] text-craie">Tout est fait pour aujourd'hui. La prochaine relance de chacun est posée à J+14.</p>;

/** Version A : la file. La liste à gauche, une relance à la fois à droite. */
function VersionFile() {
  const [faits, faire] = useFaits();
  const [choisi, setChoisi] = useState(null);
  const reste = FILE_RANGEE.filter((x) => !faits[x.id]);
  const x = reste.find((r) => r.id === choisi) || reste[0];
  return (
    <div className="flex gap-6 max-lg:flex-col">
      <aside className="flex w-[250px] flex-none flex-col gap-1 max-lg:w-full max-md:hidden">
        {FILE_RANGEE.map((r) => {
          const I = ICONE(r);
          return (
            <button key={r.id} type="button" onClick={() => setChoisi(r.id)} aria-current={x?.id === r.id ? "true" : undefined}
              className={`flex items-center gap-2.5 rounded-[12px] px-2 py-2 text-left transition-colors ${x?.id === r.id ? "bg-seg-on" : "hover:bg-encre/[0.04]"}`} style={x?.id === r.id ? undefined : { background: "transparent" }}>
              <span className={`grid h-7 w-7 flex-none place-items-center rounded-full ${faits[r.id] ? "bg-menthe/20 text-menthe-texte" : "bg-encre/[0.06] text-craie"}`}>{faits[r.id] ? <Check className="h-3.5 w-3.5" /> : <I className="h-3.5 w-3.5" />}</span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[14px] ${faits[r.id] ? "text-brume line-through" : "text-encre"}`}>{r.nom}</span>
                <span className="block truncate text-[12px] text-brume">{sousLigne(r)}</span>
              </span>
            </button>
          );
        })}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <Compteur faits={faits} />
        {x ? <Relance key={x.id} x={x} onFait={(q) => { faire(x.id, q); setChoisi(null); }} /> : <Fini />}
      </div>
    </div>
  );
}

/** Une ligne de boîte de réception : l'icône (appel en menthe), le nom et la ville, l'objet ou le premier point, un aperçu. */
function LigneBoite({ r, ici, fait, onClick, sansVille = false }) {
  const I = ICONE(r);
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-start gap-3 border-b border-trait px-4 py-3 text-left last:border-b-0 ${ici ? "bg-seg-on" : "hover:bg-encre/[0.03]"}`} style={ici ? undefined : { background: "transparent" }}>
      <span className={`mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full ${fait ? "bg-menthe/20 text-menthe-texte" : r.genre === "appel" ? "bg-menthe text-sur-menthe" : "bg-encre/[0.06] text-craie"}`}>{fait ? <Check className="h-3.5 w-3.5" /> : <I className="h-3.5 w-3.5" />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2"><span className={`truncate text-[14.5px] ${fait ? "text-brume" : "font-medium text-encre"}`}>{r.nom}</span>{!sansVille && <span className="flex-none text-[12px] text-brume">{r.ville}</span>}</span>
        <span className="block truncate text-[13px] text-craie">{r.genre === "appel" ? r.dire[0] : r.objet}</span>
        <span className="block truncate text-[12px] text-brume">{r.genre === "appel" ? r.resume[0] : r.texte.split("\n").filter(Boolean)[1]}</span>
      </span>
    </button>
  );
}

/** Version C : la boîte de réception. Des lignes comme Gmail, l'aperçu à droite ; ↑ ↓ pour passer de l'une à l'autre. */
function VersionBoite() {
  const [faits, faire] = useFaits();
  const [i, setI] = useState(0);
  const x = FILE_RANGEE[i];
  useEffect(() => {
    const clavier = (e) => {
      if (e.target.closest?.("textarea,input")) return;
      if (e.key === "ArrowDown") { e.preventDefault(); setI((k) => Math.min(FILE_RANGEE.length - 1, k + 1)); }
      if (e.key === "ArrowUp") { e.preventDefault(); setI((k) => Math.max(0, k - 1)); }
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, []);
  const suivant = (quoi) => { faire(x.id, quoi); const k = FILE_RANGEE.findIndex((r, n) => n > i && !faits[r.id]); if (k >= 0) setI(k); };
  return (
    <div className="flex flex-col gap-4">
      <Compteur faits={faits} />
      <div className="grid grid-cols-[minmax(0,420px)_minmax(0,1fr)] overflow-hidden rounded-[18px] border border-trait max-lg:grid-cols-1">
        <div className="flex flex-col border-r border-trait max-lg:border-b max-lg:border-r-0">
          {FILE_RANGEE.map((r, n) => <LigneBoite key={r.id} r={r} ici={n === i} fait={!!faits[r.id]} onClick={() => setI(n)} />)}
        </div>
        <div className="min-w-0 p-6">
          {faits[x.id] ? <p className="m-0 text-[14px] text-ardoise">{x.genre === "appel" ? "Appel fait." : "Mail envoyé."} ↓ pour la suivante.</p> : <Relance key={x.id} x={x} onFait={suivant} />}
        </div>
      </div>
    </div>
  );
}

/** Version E : le focus. Pas de liste : les têtes du jour en haut, une relance au centre, en grand ; ← → pour circuler. */
function VersionFocus() {
  const [faits, faire] = useFaits();
  const [i, setI] = useState(0);
  const x = FILE_RANGEE[i];
  const suivant = (quoi) => { faire(x.id, quoi); const k = FILE_RANGEE.findIndex((r, n) => n > i && !faits[r.id]); if (k >= 0) setI(k); };
  useEffect(() => {
    const clavier = (e) => {
      if (e.target.closest?.("textarea,input")) return;
      if (e.key === "ArrowRight") setI((k) => Math.min(FILE_RANGEE.length - 1, k + 1));
      if (e.key === "ArrowLeft") setI((k) => Math.max(0, k - 1));
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, []);
  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col gap-6 pt-2">
      <div className="flex flex-col items-center gap-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {FILE_RANGEE.map((r, k) => (
            <button key={r.id} type="button" onClick={() => setI(k)} title={r.nom} className={`relative rounded-full transition-transform ${k === i ? "scale-110 ring-2 ring-encre ring-offset-2 ring-offset-fond" : faits[r.id] ? "opacity-40" : "hover:scale-105"}`} style={{ background: "transparent" }}>
              <Avatar nom={r.nom} petit />
              <span className={`absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full ring-2 ring-fond ${faits[r.id] ? "bg-menthe text-sur-menthe" : r.genre === "appel" ? "bg-menthe text-sur-menthe" : "bg-relief text-craie"}`}>
                {faits[r.id] ? <Check className="h-2.5 w-2.5" /> : r.genre === "appel" ? <Phone className="h-2.5 w-2.5" /> : <Mail className="h-2.5 w-2.5" />}
              </span>
            </button>
          ))}
        </div>
        <Compteur faits={faits} />
      </div>
      {faits[x.id] ? <p className="m-0 py-10 text-center text-[15px] text-craie">{x.genre === "appel" ? "Appel fait." : "Mail envoyé."} → pour la suivante.</p> : <Relance key={x.id} x={x} onFait={suivant} />}
    </div>
  );
}

/** Version F : la liste qui se déplie. Une seule colonne ; la relance s'ouvre sous sa ligne, se referme cochée, la suivante s'ouvre. */
function VersionDepliee() {
  const [faits, faire] = useFaits();
  const [ouvert, setOuvert] = useState(FILE_RANGEE[0].id);
  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-4">
      <Compteur faits={faits} />
      <div className="overflow-hidden rounded-[18px] border border-trait">
        {FILE_RANGEE.map((r) => (
          <div key={r.id} className="border-b border-trait last:border-b-0">
            <LigneBoite r={r} ici={ouvert === r.id} fait={!!faits[r.id]} onClick={() => setOuvert(ouvert === r.id ? null : r.id)} />
            {ouvert === r.id && !faits[r.id] && (
              <div className="border-t border-trait bg-encre/[0.02] px-5 py-5">
                <Relance x={r} onFait={(q) => { faire(r.id, q); setOuvert(FILE_RANGEE.find((z) => z.id !== r.id && !faits[z.id] && FILE_RANGEE.indexOf(z) > FILE_RANGEE.indexOf(r))?.id || null); }} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Le fil d'un agent (inventé) : ce qui s'est passé avec lui, du plus récent au plus ancien.
const FILS = {
  1: [["27 nov.", Phone, "Appel avec toi, 6 min : mandat de pharmacie à Échirolles en cours"], ["9 déc.", Check, "Offre contresignée sur le Carrefour City"], ["14 oct.", Mail, "Fiche reçue : murs Carrefour City, rue Thiers"], ["2 sept.", Phone, "Premier appel (Maxime)"]],
  6: [["10 déc.", Mail, "Mail Recherches parti, pas de réponse"], ["26 nov.", Mail, "Mail Recherches parti, pas de réponse"], ["21 oct.", Phone, "Appel : « je regarde mon portefeuille »"]],
};
const filDe = (x) => FILS[x.id] || [["il y a 15 j", Mail, `Mail ${x.genre === "mail" ? "Recherches" : "Service"} parti, pas de réponse`], ["il y a 1 mois", Phone, "Appel : intéressé, rien en ce moment"], ["oct.", Phone, "Premier appel"]];

/** Version G : la boîte avec son fil. Trois colonnes : la liste, la relance, et à droite tout ce qui s'est passé avec lui. */
function VersionFil() {
  const [faits, faire] = useFaits();
  const [i, setI] = useState(0);
  const x = FILE_RANGEE[i];
  const suivant = (quoi) => { faire(x.id, quoi); const k = FILE_RANGEE.findIndex((r, n) => n > i && !faits[r.id]); if (k >= 0) setI(k); };
  return (
    <div className="flex flex-col gap-4">
      <Compteur faits={faits} />
      <div className="grid grid-cols-[320px_minmax(0,1fr)_280px] overflow-hidden rounded-[18px] border border-trait max-xl:grid-cols-[300px_minmax(0,1fr)] max-lg:grid-cols-1">
        <div className="flex flex-col border-r border-trait max-lg:border-b max-lg:border-r-0">
          {FILE_RANGEE.map((r, n) => <LigneBoite key={r.id} r={r} ici={n === i} fait={!!faits[r.id]} onClick={() => setI(n)} />)}
        </div>
        <div className="min-w-0 p-6">{faits[x.id] ? <p className="m-0 text-[14px] text-ardoise">Fait.</p> : <Relance key={x.id} x={x} onFait={suivant} />}</div>
        <aside className="flex flex-col gap-3 border-l border-trait p-5 max-xl:col-span-2 max-xl:border-l-0 max-xl:border-t max-lg:col-span-1">
          <span className="text-[12.5px] text-brume">Avec {x.nom.split(" ")[0]}</span>
          <ol className="m-0 flex list-none flex-col p-0">
            {filDe(x).map(([le, I, t], k, l) => (
              <li key={k} className="relative flex gap-3 pb-4">
                {k < l.length - 1 && <span className="absolute left-[13px] top-7 h-[calc(100%-24px)] w-px bg-trait" />}
                <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-encre/[0.06] text-craie"><I className="h-3.5 w-3.5" /></span>
                <span className="min-w-0"><span className="block text-[12px] text-brume">{le}</span><span className="block text-[13.5px] leading-[1.45] text-craie">{t}</span></span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}

// Les recherches actives par secteur (inventées) : dites une fois en tête du secteur.
const SECTEURS = { Grenoble: "2 recherches : murs loués 400-800 k€, holding jusqu'à 1,5 M€", Voiron: "Secteur de Grenoble", Annecy: "1 recherche : murs loués jusqu'à 700 k€", Chambéry: "1 recherche : murs loués 300-600 k€", Antibes: "1 recherche : pharmacie, murs", "Lyon 6e": "Nouveau client depuis le 10 déc. : holding, jusqu'à 2 M€", "La Roche-sur-Yon": "Deal signé à Luçon le 2 déc." };

/** Version H : par secteur. La boîte rangée par ville, ce qu'on cherche dans chaque secteur dit une fois en tête. */
function VersionSecteurs() {
  const [faits, faire] = useFaits();
  const [choisi, setChoisi] = useState(FILE_RANGEE[0].id);
  const villes = [...new Set(FILE_RANGEE.map((r) => r.ville))];
  const x = FILE.find((r) => r.id === choisi);
  const suivant = (quoi) => { faire(x.id, quoi); const k = FILE_RANGEE.find((r) => r.id !== x.id && !faits[r.id] && FILE_RANGEE.indexOf(r) > FILE_RANGEE.indexOf(x)); if (k) setChoisi(k.id); };
  return (
    <div className="flex flex-col gap-4">
      <Compteur faits={faits} />
      <div className="grid grid-cols-[minmax(0,400px)_minmax(0,1fr)] overflow-hidden rounded-[18px] border border-trait max-lg:grid-cols-1">
        <div className="flex flex-col border-r border-trait max-lg:border-b max-lg:border-r-0">
          {villes.map((v) => (
            <div key={v}>
              <div className="flex flex-col gap-0.5 border-b border-trait bg-encre/[0.03] px-4 py-2.5">
                <span className="text-[13px] font-medium text-encre">{v}</span>
                {SECTEURS[v] && <span className="text-[12px] text-ardoise">{SECTEURS[v]}</span>}
              </div>
              {FILE_RANGEE.filter((r) => r.ville === v).map((r) => <LigneBoite key={r.id} r={r} sansVille ici={r.id === choisi} fait={!!faits[r.id]} onClick={() => setChoisi(r.id)} />)}
            </div>
          ))}
        </div>
        <div className="min-w-0 p-6">{faits[x.id] ? <p className="m-0 text-[14px] text-ardoise">Fait.</p> : <Relance key={x.id} x={x} onFait={suivant} />}</div>
      </div>
    </div>
  );
}

const VERSIONS = [
  ["a", "A · La file", "Une relance à la fois, la liste à gauche. Entrée envoie ou appelle, la suivante arrive.", VersionFile],
  ["c", "C · Boîte de réception", "Comme Gmail : une ligne par agent, l'aperçu à droite, ↑ ↓ pour circuler.", VersionBoite],
  ["e", "E · Le focus", "Pas de liste : les têtes du jour en haut, une relance au centre en grand. ← → pour circuler.", VersionFocus],
  ["f", "F · La liste qui se déplie", "Une seule colonne : la relance s'ouvre sous sa ligne, se referme cochée, la suivante s'ouvre. Va aussi au téléphone.", VersionDepliee],
  ["g", "G · La boîte avec son fil", "La boîte de réception, plus à droite tout ce qui s'est passé avec l'agent : appels, mails, fiches.", VersionFil],
  ["h", "H · Par secteur", "La boîte rangée par ville : ce qu'on cherche dans chaque secteur est dit une fois, en tête.", VersionSecteurs],
];

export default function PlancheRelances() {
  const user = useUser();
  const [v, setV] = useState("a");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, , phrase, V] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">Relances du jour</h1>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-brume"><CalendarClock className="h-4 w-4" />Planche : agents inventés, rien ne part</span>
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 text-[14px] text-ardoise">{phrase}</p>
      <V key={v} />
    </div>
  );
}
