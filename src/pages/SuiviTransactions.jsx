import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Tableau from "@/components/suivi/TableauTransactions";
import FicheTransaction from "@/components/suivi/FicheTransaction";
import { base44 } from "@/api/base44Client";
import TitreDossiersProjets from "@/components/preanalyse/TitreDossiersProjets";
import MenuProfil from "@/components/MenuProfil";
import { BoutonMicro, BoutonNotes } from "@/components/socle/BoutonsEnTete";
import { useUser } from "@/components/providers/UserProvider";
import { montant } from "../../server/montants.js";

// Le Suivi des transactions (9 déc. 2026, Jules : « suivre les projets dans un kanban : quel client est positionné dessus,
// depuis combien de temps, l'étape, et que chacun ait un compteur d'honoraires si tout va au bout » ; « à droite de Projets
// mets Suivi »). Le troisième mot du titre Dossiers · Projets · Suivi. Les Transactions 2026 et 2027 de Twenty, une colonne
// par statut, au design « C · Couleurs » choisi par Jules ; glisser une carte change son statut dans Twenty. Les
// compteurs du haut (Si tout va au bout, En cours, Encaissé) et les pilules par personne retirés le même jour (Jules :
// « enlève ») : les totaux restent en tête de chaque colonne. Sans IA. Calcul et lecture : server/suivi-transactions.js.
// Piloté d'ici, le CRM suit (même jour, Jules) : un clic ouvre la fiche de la transaction (FicheTransaction), un « + »
// sous une colonne en crée une ; tout s'écrit dans Twenty sur le moment.

const ANNEES = [["", "Toutes"], ["2026", "2026"], ["2027", "2027"]];

const euros = (n) => montant(n) || "0 €";

export default function SuiviTransactions() {
  const user = useUser();
  const queryClient = useQueryClient();
  const [annee, setAnnee] = useState("");
  const [voirArretees, setVoirArretees] = useState(false);
  const [glissee, setGlissee] = useState(null);
  const [survol, setSurvol] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [fiche, setFiche] = useState(null); // { cle: "objet:id" } ou { statut } pour une neuve
  // La photo du profil est dans l'en-tête de la page : celle de Layout, en haut à droite, se retire (sinon elle est en double).
  useEffect(() => {
    document.documentElement.classList.add("k-avatar-page");
    return () => document.documentElement.classList.remove("k-avatar-page");
  }, []);
  const cle = ["suivi-transactions", annee];
  const { data, isLoading } = useQuery({ queryKey: cle, queryFn: () => base44.request("GET", `/api/suivi-transactions${annee ? `?annee=${annee}` : ""}`), placeholderData: (p) => p, staleTime: 60_000 });

  const cartes = data?.cartes || [];
  const t = data?.totaux;
  const colonnes = useMemo(() => {
    const l = [...(data?.etapes || [])];
    // « Sans statut » tout à droite (9 déc. 2026, Jules).
    if (cartes.some((c) => !c.statut)) l.push({ cle: "sans", titre: "Sans statut" });
    return l;
  }, [data, cartes]);
  const arretees = cartes.filter((c) => (data?.arrets || []).some((a) => a.cle === c.statut));
  const titreArret = Object.fromEntries((data?.arrets || []).map((a) => [a.cle, a.titre]));

  // Les handlers d'une zone de dépôt (une colonne ou une rangée).
  const zone = (cleCol) => ({
    onDragOver: (e) => { if (glissee && cleCol !== "sans") { e.preventDefault(); setSurvol(cleCol); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSurvol(null); },
    onDrop: (e) => { e.preventDefault(); deposer(cleCol); },
  });

  // Une carte réécrite par le serveur remplace l'ancienne partout ; les totaux des colonnes suivent au rechargement.
  const poserCarte = (carte) => {
    queryClient.setQueriesData({ queryKey: ["suivi-transactions"] }, (d) => d?.cartes && { ...d, cartes: d.cartes.map((x) => (x.objet === carte.objet && x.id === carte.id ? carte : x)) });
    queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] });
  };
  const ouverte = fiche?.cle ? cartes.find((c) => `${c.objet}:${c.id}` === fiche.cle) : null;
  const ecrire = async (valeurs) => {
    const r = await base44.request("PATCH", `/api/suivi-transactions/${ouverte.objet}/${ouverte.id}`, { body: { valeurs } });
    poserCarte(r.carte);
  };
  const creer = async (an, valeurs) => {
    const r = await base44.request("POST", "/api/suivi-transactions", { body: { annee: an, valeurs } });
    if (!annee || Number(annee) === r.carte.annee) queryClient.setQueryData(cle, (d) => d && { ...d, cartes: [...d.cartes, r.carte] });
    queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] });
    setFiche({ cle: `${r.carte.objet}:${r.carte.id}` });
  };

  const deposer = async (statut) => {
    const c = glissee;
    setSurvol(null); setGlissee(null);
    if (!c || statut === "sans" || c.statut === statut) return;
    setErreur(null);
    const avant = queryClient.getQueryData(cle);
    const aujourdhui = new Date().toISOString().slice(0, 10);
    queryClient.setQueryData(cle, (d) => d && { ...d, cartes: d.cartes.map((x) => (x.id === c.id ? { ...x, statut, depuis: aujourdhui } : x)) });
    try {
      await base44.request("PATCH", `/api/suivi-transactions/${c.objet}/${c.id}`, { body: { statut } });
      queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] });
    } catch (e) {
      queryClient.setQueryData(cle, avant);
      setErreur(`« ${c.nom} » n'a pas changé d'étape : ${e?.message || "Twenty n'a pas répondu"}.`);
    }
  };

  return (
    <div className="relative px-5 pt-6 text-encre md:px-10 md:pt-5">
      <div className="relative mx-auto max-w-[1720px]">
        <header className="k-entete k-entree flex flex-wrap items-center gap-2.5">
          <TitreDossiersProjets actif="SuiviTransactions" />
          <div className="k-seg k-seg--36 flex-none" role="radiogroup" aria-label="Année">
            {ANNEES.map(([v, mot]) => <button key={mot} type="button" role="radio" aria-checked={annee === v} aria-pressed={annee === v} onClick={() => setAnnee(v)}>{mot}</button>)}
          </div>
          <BoutonMicro />
          <BoutonNotes />
          <span className="-mt-1 flex max-md:hidden"><MenuProfil user={user} vue="admin" onDeconnexion={() => base44.auth.logout(window.location.origin + "/Connexion")} /></span>
        </header>

        {isLoading && !data ? (
          <div className="mt-16 flex items-center gap-2 text-[13.5px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Lecture des transactions dans Twenty…</div>
        ) : data && !data.configure ? (
          <p className="mt-16 text-[15px] text-ardoise">Twenty n'est pas branché sur ce serveur : les transactions ne peuvent pas être lues.</p>
        ) : t && (
          <div className="k-entree mt-8 max-md:mt-6">
            {erreur && <p className="mt-4 text-[13.5px] text-alerte">{erreur}</p>}

            <Tableau colonnes={colonnes} cartes={cartes} parColonne={t.par_colonne}
              survol={survol} zone={zone} onGlisser={setGlissee}
              onOuvrir={(c) => setFiche({ cle: `${c.objet}:${c.id}` })} onNouvelle={(statut) => setFiche({ statut })} />

            {arretees.length > 0 && (
              <div className="mb-16">
                <button type="button" onClick={() => setVoirArretees((v) => !v)} className="text-[13.5px] text-ardoise underline-offset-4 hover:text-encre hover:underline">
                  {voirArretees ? "Masquer" : "Voir"} les {arretees.length} transactions arrêtées
                </button>
                {voirArretees && (
                  <div className="mt-3 max-w-[900px]">
                    {arretees.map((c) => (
                      <button type="button" key={`${c.objet}:${c.id}`} onClick={() => setFiche({ cle: `${c.objet}:${c.id}` })} className="grid w-full grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_140px_90px] items-center gap-3 border-t border-trait px-2 py-2.5 text-left text-[13.5px] text-encre hover:bg-encre/[0.04]">
                        <span className="truncate">{c.nom}</span>
                        <span className="truncate text-ardoise">{c.clients || "—"}</span>
                        <span className="truncate text-brume">{titreArret[c.statut]}</span>
                        <span className="text-right tabular-nums text-brume">{c.honoraires ? euros(c.honoraires) : "—"}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {(ouverte || (fiche && !fiche.cle)) && (
        <FicheTransaction key={fiche.cle || `neuve:${fiche.statut}`} carte={ouverte} statutNeuf={fiche.statut}
          anneeNeuve={annee ? Number(annee) : (data?.annees || []).includes(new Date().getFullYear()) ? new Date().getFullYear() : data?.annees?.[0]}
          annees={data?.annees} equipe={data?.equipe || []} onEcrire={ecrire} onCreer={creer} onFermer={() => setFiche(null)} />
      )}
    </div>
  );
}
