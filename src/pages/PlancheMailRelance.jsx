import React, { useState } from "react";
import { ArrowRight, Check, Mail, MoreHorizontal, Phone, Send } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import ActionRonde from "@/components/prospection/ActionRonde";
import { EnteteAgence, PASTILLE_AGENCE } from "@/components/prospection/ModeAppel";
import { BlocsResume, HistoriqueRelance, TitreDeCarte, ligneColonne } from "@/components/prospection/JourneeAppel";

// La planche de l'écran du mail dans Relances (19 déc. 2026, Jules : « retravailler le mail quand on est dedans ; là,
// j'aime pas du tout ; une planche pour que ce soit le plus possible comme le truc d'appel »). Les pièces de l'écran
// d'appel elles-mêmes (la grande carte EnteteAgence et ses actions rondes, la carte Résumé IA, Relances restantes,
// Historique), le mail à la place de l'appel. Agent inventé, rien ne part, aucune IA. Réservée à l'équipe, hors menu
// (adresse /PlancheMailRelance) ; la page réelle (/Relances) n'est pas touchée.

const AGENT = { id: "planche", titre: "Gilles Peyron", nom: "Ofys Real Estate", ville: "Lyon", niveau: "B", relance: { niveau: "B" } };
const EMAIL = "gilles.peyron@ofys.test";
const OBJET = "Suite à notre échange du 11 décembre";
const CORPS = `Bonjour monsieur,

Je me permets de vous recontacter au sujet de ma recherche de murs commerciaux. Nous nous étions appelés le 11 décembre et vous m'aviez parlé du retail park d'Aubenas que vous avez en portefeuille.

Pour rappel, je travaille pour un portefeuille d'investisseurs privés cherchant des murs commerciaux loués, donc n'hésitez pas à m'envoyer les biens que vous avez actuellement et je me ferai un plaisir de vous faire un retour rapide à ce sujet.

Bien à vous,`;
const RESUME = [
  ["A promis une fiche le 11 déc., à Maxime.", "« Un retail park à Aubenas. » Il devait regarder avec ses collègues s'ils avaient d'autres commerces."],
  ["Rien reçu depuis.", "Pas de mail de sa part, pas de fiche dans la Mémoire."],
];
const HISTO = [
  { quand: "11 déc.", qui: "Maxime", quoi: "appel", texte: "A un retail park à Aubenas. Regarde avec ses collègues pour d'autres commerces." },
  { quand: "11 déc.", qui: "Maxime", quoi: "mail", texte: "Mail de présentation et cahier des charges envoyés." },
  { quand: "2 oct.", qui: "Coralie", quoi: "appel", texte: "Premier appel : agence tournée vers le commerce, Lyon et Rhône." },
];
const FILE = [
  ["Mediat Conseil", "mail"], ["Xavier Crouzet", "mail"], ["Gilles Peyron", "mail"], ["Camille Ferrand", "appel"], ["Geoffrey Duhayon", "appel"],
  ["Po Dubois", "mail"], ["Francois Divisia", "appel"], ["Alec Sari-Bert", "appel"], ["Axel Nechiche", "mail"],
];
const ICI = 2;

function Restantes() {
  return (
    <section className="flex flex-none flex-col" aria-label="Relances restantes">
      <div className="flex items-baseline justify-between gap-3 px-1 pb-3">
        <h3 className="k-section-titre k-titre-degrade">Relances restantes</h3>
        <span className="k-section-info tabular-nums">{FILE.length}</span>
      </div>
      <ul className="m-0 h-[300px] list-none overflow-hidden p-0" style={{ maskImage: "linear-gradient(#000 calc(100% - 36px), transparent)" }}>
        {FILE.map(([nom, type], k) => {
          const Icone = type === "appel" ? Phone : Mail;
          return (
            <li key={nom} className={ligneColonne(k)}>
              <span className="w-6 flex-none font-titre tabular-nums text-ardoise">{k + 1}</span>
              <Icone className="h-3.5 w-3.5 flex-none self-center text-brume" strokeWidth={1.8} />
              <span className="min-w-0 flex-1 truncate text-encre">{nom}</span>
              {k === ICI && <span className="flex-none text-[13px] text-ardoise">En cours</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Le mail en carte, au dessin de la carte Résumé IA : À, Objet, le texte, modifiables. */
function CarteMail({ titre = "Le mail", sansTitre = false, haut = 360 }) {
  const [corps, setCorps] = useState(CORPS);
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label="Le mail">
      {!sansTitre && <div className="flex items-baseline justify-between px-1"><h3 className="k-section-titre m-0">{titre}</h3><span className="k-section-info">part de ta boîte Gmail</span></div>}
      <div className="k-card flex flex-col px-[22px] pb-4 pt-2">
        <div className="flex gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 flex-none text-ardoise">À</span><span className="min-w-0 truncate text-encre">{EMAIL}</span></div>
        <div className="flex gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 flex-none text-ardoise">Objet</span><span className="min-w-0 truncate text-encre">{OBJET}</span></div>
        <textarea value={corps} onChange={(e) => setCorps(e.target.value)} aria-label="Le texte du mail"
          className="mt-3 w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-[23px] text-encre outline-none" style={{ height: haut }} />
      </div>
    </section>
  );
}

function Changer() {
  return (
    <form onSubmit={(e) => e.preventDefault()} className="flex items-center gap-2 rounded-full bg-surface py-1.5 pl-4 pr-1.5">
      <input aria-label="Ce que tu veux changer" placeholder="Dis ce que tu veux changer : plus court, parle de son local…" className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] text-encre outline-none placeholder:text-brume" />
      <button type="submit" className="k-btn k-btn--secondaire inline-flex h-8 items-center px-3.5 text-[13px]">Modifier</button>
    </form>
  );
}

function Resume({ titre = "Résumé IA" }) {
  return (
    <section className="relative flex min-w-0 flex-col" aria-label={titre}>
      <div className="k-card flex h-full flex-col">
        <TitreDeCarte onClick={() => {}}>{titre}</TitreDeCarte>
        <div className="px-[22px] pb-5"><BlocsResume blocs={RESUME} /></div>
      </div>
    </section>
  );
}

const actions = (
  <>
    <ActionRonde icone={Send} mot="Envoyer" accent onClick={() => {}} titre="Le mail part de ta boîte Gmail" />
    <ActionRonde icone={Check} mot="Fait" onClick={() => {}} titre="Envoyé autrement : il compte, le suivant s'ouvre" />
    <ActionRonde icone={ArrowRight} mot="Passer" onClick={() => {}} titre="La relance suivante" />
    <ActionRonde icone={MoreHorizontal} mot="Plus" onClick={() => {}} />
  </>
);
const entete = (
  <EnteteAgence a={AGENT} sur={`Relance ${ICI + 1} sur ${FILE.length} · Mail · Lyon`} actions={actions} sansPastilles
    dernierAppel={null} pastillesFin={<><span className={PASTILLE_AGENCE}>Fiche promise</span><span className="select-all font-titre text-[18px] leading-9 text-ardoise">{EMAIL}</span></>} />
);
const Grille = ({ gauche, droite }) => (
  <div className="grid grid-cols-1 items-start gap-x-5 gap-y-8 xl:grid-cols-[minmax(0,1fr)_340px]">
    <div className="flex min-w-0 flex-col gap-8">{gauche}</div>
    <aside className="flex min-w-0 flex-col gap-8">{droite}</aside>
  </div>
);

/** A : la carte d'appel telle quelle (Envoyer à la place d'Appeler), puis Résumé IA et le mail à la place des Collaborateurs. */
function VersionA() {
  return (
    <Grille
      gauche={<>
        {entete}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,35fr)_minmax(0,65fr)]">
          <Resume />
          <div className="flex flex-col gap-3"><CarteMail /><Changer /></div>
        </div>
      </>}
      droite={<><Restantes /><HistoriqueRelance lignes={HISTO} /></>} />
  );
}

/** B : la carte d'appel, puis le mail en grand sur toute la largeur ; ce qu'il a dit passe à droite, sur l'historique. */
function VersionB() {
  return (
    <Grille
      gauche={<>{entete}<CarteMail haut={300} /><Changer /></>}
      droite={<><Restantes /><Resume titre="Ce qu'il a dit" /><HistoriqueRelance lignes={HISTO} /></>} />
  );
}

/** C : comme pendant l'appel : la carte compacte en tête, le mail à gauche et « Pour reprendre » à droite, côte à côte. */
function VersionC() {
  return (
    <Grille
      gauche={<>
        <section className="k-entree flex flex-wrap items-center justify-between gap-6 rounded-carte border border-card-border bg-panel px-8 py-6">
          <div className="min-w-0">
            <div className="text-[14px] text-ardoise">Relance {ICI + 1} sur {FILE.length} · Mail · Ofys Real Estate, Lyon</div>
            <h2 className="m-0 mt-1 font-titre text-[34px] font-medium leading-[40px] tracking-[-0.03em] text-encre">Gilles Peyron</h2>
            <div className="mt-2 flex flex-wrap gap-2"><span className={PASTILLE_AGENCE}>Fiche promise</span><span className={PASTILLE_AGENCE}>{EMAIL}</span></div>
          </div>
          <div className="flex items-end gap-2.5">{actions}</div>
        </section>
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)]">
          <div className="flex flex-col gap-3"><CarteMail sansTitre haut={380} /><Changer /></div>
          <Resume titre="Pour reprendre" />
        </div>
      </>}
      droite={<><Restantes /><HistoriqueRelance lignes={HISTO} /></>} />
  );
}

/** D : le mail dans la grande carte, sous le nom ; les actions rondes en haut à droite, rien d'autre à gauche. */
function VersionD() {
  const [corps, setCorps] = useState(CORPS);
  return (
    <Grille
      gauche={<>
        <section className="k-entree relative flex flex-col gap-6 rounded-carte border border-card-border bg-panel px-8 py-[30px]">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="min-w-0">
              <div className="text-[14px] text-ardoise">Relance {ICI + 1} sur {FILE.length} · Mail · Ofys Real Estate, Lyon</div>
              <h2 className="m-0 mt-2 font-titre text-[46px] font-medium leading-[52px] tracking-[-0.03em] text-encre">Gilles Peyron</h2>
              <p className="m-0 mt-2 text-[15px] text-craie">A promis une fiche le 11 déc. à Maxime : « Un retail park à Aubenas »</p>
            </div>
            <div className="flex items-end gap-2.5">{actions}</div>
          </div>
          <div className="flex flex-col border-t border-trait">
            <div className="flex gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 text-ardoise">À</span><span className="text-encre">{EMAIL}</span></div>
            <div className="flex gap-4 border-b border-trait py-3 text-[15px]"><span className="w-14 text-ardoise">Objet</span><span className="text-encre">{OBJET}</span></div>
            <textarea value={corps} onChange={(e) => setCorps(e.target.value)} aria-label="Le texte du mail" className="mt-4 h-[330px] w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-[23px] text-encre outline-none" />
          </div>
        </section>
        <Changer />
      </>}
      droite={<><Restantes /><HistoriqueRelance lignes={HISTO} /></>} />
  );
}

const VERSIONS = [
  ["a", "A · Comme l'appel", "La carte de l'appel telle quelle, Envoyer à la place d'Appeler ; dessous Résumé IA et le mail à la place des Collaborateurs.", VersionA],
  ["b", "B · Le mail en grand", "La même carte, puis le mail sur toute la largeur ; ce qu'il a dit passe à droite, entre les relances et l'historique.", VersionB],
  ["c", "C · Comme pendant l'appel", "La carte plus basse, le mail à gauche et « Pour reprendre » à côté, comme la transcription et les notes pendant un appel.", VersionC],
  ["d", "D · Le mail dans la carte", "Une seule grande carte : le nom, ce qu'il a promis, puis le mail ; les actions rondes en haut à droite.", VersionD],
];

export default function PlancheMailRelance() {
  const user = useUser();
  const [v, setV] = useState("a");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const [, , phrase, V] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">Relances, l'écran du mail</h1>
        <span className="text-[13px] text-brume">Planche : agent inventé, rien ne part</span>
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 mb-4 text-[14px] text-ardoise">{phrase}</p>
      <div className="k-cartes-carrees" style={{ zoom: 0.9 }}><V key={v} /></div>
    </div>
  );
}
