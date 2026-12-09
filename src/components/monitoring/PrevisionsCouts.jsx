import React, { useEffect, useRef } from "react";
import { Kpi, Ligne, Majuscule, Somme, TitreSection, dollars, jourCourt, jourMois, moisEn, nombreFr } from "@/components/monitoring/DessinCouts";
import { ChiffreCle } from "@/components/monitoring/DessinSuivi";
import { ajouterJours, remplir } from "@/lib/projection-couts";
import { useCouleurAccent } from "@/lib/couleur-accent";

// Les prévisions de la page Coûts IA (8 déc. 2026, Jules : « on sélectionne deux jours et ça extrapole ; de base, la semaine
// prochaine et le mois ; combien on a économisé par rapport au mois dernier »). Le calcul : src/lib/projection-couts.js.

const JOURS_MONTRES = 14;
const jourSemaine = (iso) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)).replace(".", "");
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const deMois = (nom) => (/^[aeiouyéè]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

/** D'où vient un prix : le jour s'il est seul, sinon leur nombre. */
const dapres = (p) => (!p.jours.length ? "pas encore de jour à lire" : p.jours.length <= 2 ? `d'après ${p.jours.map(jourCourt).join(" et ")}` : `moyenne de ${pluriel(p.jours.length, "jour")}`);

/** Les derniers jours en barres : un clic en fait la base de la prévision, un autre l'ajoute ou le retire. */
function ChoixDesJours({ jours, base, manuel, onChoisir, couleur }) {
  const max = Math.max(...jours.map((j) => j.total), 0.01);
  // Au téléphone, la rangée glisse : elle s'ouvre sur les jours les plus récents.
  const rangee = useRef(null);
  useEffect(() => { if (rangee.current) rangee.current.scrollLeft = rangee.current.scrollWidth; }, []);
  return (
    <div ref={rangee} className="-mx-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="grid min-w-[520px] gap-0.5 px-1" style={{ gridTemplateColumns: `repeat(${jours.length}, minmax(0, 1fr))` }} role="group" aria-label="Jours de la prévision">
        {jours.map((j) => {
          const pris = base.includes(j.jour);
          return (
            <button key={j.jour} type="button" aria-pressed={pris} onClick={() => onChoisir(j.jour)}
              title={`${jourCourt(j.jour)} : ${dollars(j.total)}`}
              className={`flex flex-col items-center rounded-[10px] border-0 px-0 pb-1.5 pt-2 transition-colors ${pris && manuel ? "!bg-encre/[0.05]" : "!bg-transparent hover:!bg-encre/[0.05]"}`}>
              <span className={`text-[12.5px] leading-4 tabular-nums ${pris ? "text-encre" : "text-ardoise"}`}>{nombreFr(j.total, j.total >= 10 ? 0 : 1)}</span>
              <span className="mt-1.5 flex h-[72px] w-full items-end justify-center">
                <span className="w-2.5 rounded-full transition-colors" style={{ height: `${Math.max(5, (j.total / max) * 100)}%`, background: pris ? couleur : "rgb(var(--k-encre-rgb) / 0.16)" }} />
              </span>
              <span className={`mt-2 text-[12.5px] leading-4 ${pris ? "text-encre" : "text-ardoise"}`}>{jourSemaine(j.jour)}</span>
              <span className="text-[12.5px] leading-4 tabular-nums text-ardoise">{Number(j.jour.slice(8))}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** La dépense du mois sur le plafond : le plein, ce qui est dépensé ; le voile, ce qui est prévu d'ici la fin du mois. */
function JaugeDuMois({ p, couleur }) {
  const { plafond, mois } = p;
  const depasse = !!plafond.depasseLe;
  const large = (x) => `${Math.min(100, Math.max(0, x * 100))}%`;
  const teinte = depasse ? "rgb(var(--k-alerte-rgb))" : couleur;
  return (
    <div className="min-w-0 px-1">
      <p className="m-0 font-titre text-[26px] leading-8 tracking-[-0.02em] text-encre">
        <Somme valeur={mois.depense} petite="text-[14px]" /><span className="ml-2 font-sans text-[14px] tracking-normal text-ardoise">sur {nombreFr(plafond.montant, 0)} $</span>
      </p>
      <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-encre/[0.08]" role="img"
        aria-label={`${nombreFr(plafond.part * 100, 0)} % du plafond dépensés, ${nombreFr(plafond.partPrevue * 100, 0)} % prévus à la fin du mois`}>
        <span className="absolute inset-y-0 left-0 rounded-full opacity-30 transition-[width] duration-700" style={{ width: large(plafond.partPrevue), background: teinte }} />
        <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700" style={{ width: large(plafond.part), background: teinte }} />
      </div>
      <p className="m-0 mt-2.5 text-[12.5px] leading-[18px] text-ardoise">
        {nombreFr(plafond.part * 100, 0)} % du plafond · prévu au {jourMois(mois.a)} : <span className="text-encre">{dollars(mois.total)}</span>, soit {nombreFr(plafond.partPrevue * 100, 0)} %
      </p>
      {depasse && <p className="m-0 mt-0.5 text-[12.5px] leading-[18px] text-alerte">{plafond.depasseLe < p.aujourdhui ? "Plafond passé" : "Plafond passé, à ce rythme,"} le {jourMois(plafond.depasseLe)}</p>}
    </div>
  );
}

/** `p` : la projection ; `choisis` : les jours pris à la main, ou null. La page les tient : son grand graphique les suit. */
export default function PrevisionsCouts({ p, historique, produit = null, choisis, setChoisis }) {
  const { aujourdhui } = p;
  const couleur = useCouleurAccent();
  // Rien de choisi : les jours automatiques. Le premier clic repart de ce seul jour, les suivants ajoutent ou retirent.
  const choisir = (jour) => setChoisis((l) => {
    const suite = !l ? [jour] : l.includes(jour) ? l.filter((x) => x !== jour) : [...l, jour].sort();
    return suite.length ? suite : null;
  });
  const derniers = remplir(historique, ajouterJours(aujourdhui, -JOURS_MONTRES), ajouterJours(aujourdhui, -1));
  const nomMois = moisEn(p.mois.de);
  const nomAvant = p.moisAvant ? moisEn(p.moisAvant.de) : null;
  const baisse = (p.economie?.montant || 0) >= 0;

  return (
    <>
    {/* Le mois face au plafond, et ce que cette dépense a produit (8 déc. 2026). */}
    <section aria-label="Le mois" className="mt-12 grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
      <div className="min-w-0">
        <TitreSection titre={Majuscule(nomMois)} droite={`plafond de ${nombreFr(p.plafond.montant, 0)} $`} />
        <JaugeDuMois p={p} couleur={couleur} />
      </div>
      {produit && (
        <div className="min-w-0">
          <TitreSection titre="Produit ce mois-ci" droite="compté par l'app" />
          <div className="grid grid-cols-4 gap-2 max-lg:grid-cols-2">
            <ChiffreCle libelle={produit.fiches > 1 ? "Fiches pré-analysées" : "Fiche pré-analysée"} valeur={nombreFr(produit.fiches, 0)} note="une par bien lu" />
            <ChiffreCle libelle={produit.dossiers > 1 ? "Dossiers analysés" : "Dossier analysé"} valeur={nombreFr(produit.dossiers, 0)} note="pièces lues ce mois" />
            <ChiffreCle libelle={produit.decks > 1 ? "Decks" : "Deck"} valeur={nombreFr(produit.decks, 0)} note="présentations bancaires" />
            <ChiffreCle libelle={produit.appels > 1 ? "Appels traités" : "Appel traité"} valeur={nombreFr(produit.appels, 0)} note={`dont ${pluriel(produit.conversations, "conversation")}`} />
          </div>
        </div>
      )}
    </section>

    <section aria-label="Prévisions" className="mt-12">
      <TitreSection titre="Prévisions" droite={choisis ? `d'après ${choisis.length > 2 ? `${choisis.length} jours choisis` : choisis.map(jourCourt).join(" et ")}` : "d'après les derniers jours"} />
      <div className="grid grid-cols-4 gap-2 max-lg:grid-cols-2">
        <Kpi libelle="Cette semaine" valeur={p.cetteSemaine.total} sous={`${dollars(p.cetteSemaine.depense)} déjà dépensés`} />
        <Kpi libelle="Semaine prochaine" valeur={p.semaineProchaine.total} sous={`du ${jourMois(p.semaineProchaine.de)} au ${jourMois(p.semaineProchaine.a)}`} />
        <Kpi libelle={`${Majuscule(moisEn(p.moisProchain.de))}, mois entier`} valeur={p.moisProchain.total} sous="à ce rythme, du premier au dernier jour" />
        {p.economie && (
          <Kpi libelle={baisse ? "Économie du mois" : "Surcoût du mois"} valeur={Math.abs(p.economie.montant)}
            sous={<><span className={baisse ? "text-pos" : "text-neg"}>{baisse ? "▼" : "▲"} {nombreFr(Math.abs(p.economie.part) * 100, 0)} %</span>{` face aux ${nombreFr(p.moisAvant.total, 0)} $ ${deMois(nomAvant)}`}</>} />
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-2">
        <div className="min-w-0">
          <div className="flex min-h-[38px] items-center justify-between gap-3 px-1 pb-2">
            <h3 className="m-0 text-[14px] font-medium leading-5 text-encre">Choisir les jours</h3>
            {choisis && <button type="button" onClick={() => setChoisis(null)} className="k-pastille-ronde k-pastille-ronde--texte">Revenir à l'automatique</button>}
          </div>
          <ChoixDesJours jours={derniers} base={p.base} manuel={!!choisis} onChoisir={choisir} couleur={couleur} />
        </div>
        <div className="min-w-0">
          <div className="flex min-h-[38px] items-center px-1 pb-2"><h3 className="m-0 text-[14px] font-medium leading-5 text-encre">À ce rythme</h3></div>
          <div className="border-t border-divider">
            <Ligne titre="Un jour de semaine" detail={dapres(p.semaine)} valeur={p.semaine.valeur} />
            <Ligne titre="Un jour de week-end" detail={dapres(p.weekend)} valeur={p.weekend.valeur} />
            <Ligne titre={`${Majuscule(nomMois)}, fin du mois`} detail={`${dollars(p.mois.depense)} déjà dépensés`} valeur={p.mois.total} />
            <Ligne titre="Sur un an" detail="À ce rythme, douze mois" valeur={(p.semaine.valeur * 5 + p.weekend.valeur * 2) * (365 / 7)} />
          </div>
        </div>

      </div>
    </section>
    </>
  );
}
