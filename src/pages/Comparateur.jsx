import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Check, Heart, Search } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { TitrePage } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";
import { chiffresDuProjet, ligneLieu, TramePhoto } from "@/components/projet/CarteProjet";
import { FenetreRendezVous } from "@/components/dashboard/ClientDashboardView";
import { titreSansAdresse } from "@/lib/titre-projet";
import { PARTIES, afficher, enBref, gagnant, metriquesProjet } from "@/lib/comparaison-projets";
import { nouvelleSession, noterComparaison, useSuiviSimulateur } from "@/lib/suivi-simulateur";
import BandeauObservation from "@/components/suivi/BandeauObservation";

// Comparer mes projets (10 déc. 2026, Jules : « surtout le module de comparaison de projets »). Remplace le comparateur
// hérité de Base44 (cinq onglets, des calculs à part de ceux du simulateur) : une seule page, jusqu'à trois projets côte
// à côte, avec les chiffres du simulateur et de la carte du projet (src/lib/comparaison-projets.js).
//
// Pour le client : « En bref », une phrase par point où un projet l'emporte ; puis le tableau par partie (le prix, ce
// qu'il rapporte, dans la durée, le locataire et le bail), le meilleur chiffre de chaque ligne en `pos` ; « Je préfère
// celui-ci », gardé sur son compte ; « En parler avec mon conseiller ».
//
// Pour nous (Suivi > Simulateur, la notification de l'équipe, « Voir son écran ») : les projets qu'il met côte à côte,
// celui qu'il préfère, le rendez-vous demandé. Aucun appel au modèle.

const MAX = 3;

function nomDe(p) {
  return titreSansAdresse(p.titre, p.adresse_complete) || p.titre || "Projet";
}

function Choix({ p, choisi, onBasculer, desactive }) {
  const photo = p.photos?.[0];
  return (
    <button type="button" onClick={onBasculer} disabled={desactive} aria-pressed={choisi}
      title={desactive ? `${MAX} projets au plus` : undefined}
      className={`inline-flex h-10 max-w-[280px] items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-[14px] transition-colors disabled:opacity-40 ${choisi ? "bg-seg-on text-encre" : "bg-ctl text-ardoise hover:text-encre"}`}>
      <span className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-encre/[0.06]">
        {choisi ? <Check className="h-4 w-4 text-encre" /> : photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : null}
      </span>
      <span className="truncate">{nomDe(p)}</span>
    </button>
  );
}

export default function Comparateur() {
  const user = useUser();
  const navigate = useNavigate();
  const [ids, setIds] = useState(() => {
    const q = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    return (q.get("ids") || q.get("preselect") || "").split(",").filter(Boolean).slice(0, MAX);
  });
  const [recherche, setRecherche] = useState("");
  const [rdv, setRdv] = useState(false);
  const [prefere, setPrefere] = useState(null);
  useEffect(() => { if (user && prefere === null) setPrefere(user.projet_prefere?.id || ""); }, [user]);

  const { data: projets = [], isLoading } = useQuery({
    queryKey: ["comparateur-projets", user?.email, user?.compte_maitre_email],
    queryFn: async () => {
      const tous = await base44.entities.Project.list();
      if (user.role === "admin") return tous;
      const emails = [user.email, user.est_compte_shadow ? user.compte_maitre_email : null].filter(Boolean);
      return tous.filter((p) => emails.some((e) => p.client_email === e || (p.client_emails || []).includes(e)));
    },
    enabled: !!user,
  });

  // Sans choix dans l'adresse, les premiers projets (trois au plus) : le client voit tout de suite une comparaison.
  useEffect(() => {
    if (!projets.length) return;
    setIds((avant) => {
      const gardes = avant.filter((id) => projets.some((p) => p.id === id));
      return gardes.length ? gardes : projets.slice(0, Math.min(MAX, projets.length)).map((p) => p.id);
    });
  }, [projets]);

  const choisis = useMemo(() => ids.map((id) => projets.find((p) => p.id === id)).filter(Boolean), [ids, projets]);
  const metriques = useMemo(() => choisis.map((p) => metriquesProjet(p, chiffresDuProjet(p))), [choisis]);
  const bref = useMemo(() => enBref(metriques), [metriques]);
  const basculer = (id) => setIds((avant) => (avant.includes(id) ? avant.filter((x) => x !== id) : avant.length >= MAX ? avant : [...avant, id]));

  // Le suivi : clients seulement (ni l'équipe, ni les mandataires).
  const session = useRef(null);
  if (!session.current) session.current = nouvelleSession();
  const suivi = user?.role === "user";
  const titres = choisis.map((p) => ({ id: p.id, titre: nomDe(p) }));
  const observe = useSuiviSimulateur({ actif: suivi, session: session.current, vue: "comparaison", projet: titres.map((t) => t.titre).join(" · ") || null, lieu: "comparaison" });
  const cleChoix = ids.join(",");
  useEffect(() => {
    if (!suivi || titres.length < 2) return undefined;
    const t = setTimeout(() => noterComparaison(session.current, { projets: titres }), 1500);
    return () => clearTimeout(t);
  }, [suivi, cleChoix]);

  const preferer = (p) => {
    const nouveau = prefere === p.id ? "" : p.id;
    setPrefere(nouveau);
    base44.request("POST", "/api/comparaison/preference", { body: { projet: nouveau ? { id: p.id, titre: nomDe(p) } : null } }).catch(() => {});
    if (suivi) noterComparaison(session.current, { projets: titres, prefere: nouveau ? { id: p.id, titre: nomDe(p) } : null });
  };
  const parler = () => {
    setRdv(true);
    if (suivi) noterComparaison(session.current, { projets: titres, rendezVous: true });
  };

  if (!user || isLoading) return <div className="grid min-h-[60vh] place-items-center"><Chargement titre="Vos projets" /></div>;

  const q = recherche.trim().toLowerCase();
  const proposes = q ? projets.filter((p) => `${p.titre || ""} ${p.adresse_complete || ""}`.toLowerCase().includes(q) || ids.includes(p.id)) : projets;
  const colonnes = { gridTemplateColumns: `minmax(150px, 220px) repeat(${Math.max(1, choisis.length)}, minmax(170px, 1fr))` };
  const nomParId = Object.fromEntries(choisis.map((p) => [p.id, nomDe(p)]));

  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 pb-20 pt-[22px] md:px-8">
      {rdv && <FenetreRendezVous user={user} onFermer={() => setRdv(false)} />}
      <BandeauObservation noms={observe} />
      <TitrePage titre="Comparer mes projets" className="mb-1.5" />
      <p className="m-0 mb-6 text-[14px] text-ardoise">Jusqu'à {MAX} projets côte à côte, avec les mêmes chiffres que le simulateur.</p>

      {projets.length < 2 ? (
        <p className="m-0 border-t border-divider py-8 text-[15px] text-ardoise">
          La comparaison s'ouvre dès que vous avez deux projets. {projets.length === 1 ? "Votre conseiller vous en proposera d'autres." : ""}
        </p>
      ) : (
        <>
          {/* Le choix des projets : des pastilles, trois au plus ; la recherche quand la liste est longue. */}
          <div className="mb-8 flex flex-wrap items-center gap-2">
            {projets.length > 8 && (
              <label className="mr-1 inline-flex h-10 items-center gap-2 rounded-full bg-ctl px-3.5 text-[14px] text-ardoise">
                <Search className="h-4 w-4" />
                <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un projet" className="w-[180px] bg-transparent text-encre outline-none placeholder:text-ardoise" />
              </label>
            )}
            {proposes.slice(0, 40).map((p) => (
              <Choix key={p.id} p={p} choisi={ids.includes(p.id)} desactive={!ids.includes(p.id) && ids.length >= MAX} onBasculer={() => basculer(p.id)} />
            ))}
          </div>

          {choisis.length < 2 ? (
            <p className="m-0 border-t border-divider py-8 text-[15px] text-ardoise">Choisissez au moins deux projets.</p>
          ) : (
            <div className="overflow-x-auto [scrollbar-width:thin]">
              <div className="min-w-fit">
                {/* Les projets en tête de colonne : la photo, le nom, le lieu, « Je préfère celui-ci ». */}
                <div className="grid gap-x-4" style={colonnes}>
                  <div />
                  {choisis.map((p) => {
                    const photo = p.photos?.[0];
                    const aime = prefere === p.id;
                    return (
                      <div key={p.id} className="min-w-0">
                        <button type="button" onClick={() => navigate(`/Projet?id=${p.id}`)} title="Ouvrir le projet" className="block h-[130px] w-full overflow-hidden rounded-[14px] bg-ctl">
                          {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <TramePhoto mot="" />}
                        </button>
                        <p className="m-0 mt-3 truncate font-titre text-[17px] font-medium text-encre" title={p.titre}>{nomDe(p)}</p>
                        <p className="m-0 truncate text-[13px] text-ardoise">{ligneLieu(p) || " "}</p>
                        <button type="button" onClick={() => preferer(p)} aria-pressed={aime}
                          className={`mt-3 inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13.5px] transition-colors ${aime ? "bg-pos/15 text-pos" : "bg-ctl text-encre hover:bg-seg-on"}`}>
                          <Heart className={`h-4 w-4 ${aime ? "fill-current" : ""}`} />{aime ? "Mon préféré" : "Je préfère celui-ci"}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* En bref : une phrase par point où un projet l'emporte. */}
                {bref.length > 0 && (
                  <div className="mt-8 rounded-[18px] bg-encre/[0.055] px-5 py-4 shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06)]">
                    <p className="m-0 mb-2 font-titre text-[17px] font-medium text-encre">En bref</p>
                    <ul className="m-0 list-none space-y-1.5 p-0">
                      {bref.map((b) => (
                        <li key={b.cle} className="text-[15px] leading-[1.5] text-craie">
                          <span className="text-encre">{nomParId[b.id]}</span> {b.texte}.
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Le tableau, partie par partie ; le meilleur chiffre de chaque ligne en `pos`. */}
                {PARTIES.map((partie) => (
                  <section key={partie.titre} className="mt-10">
                    <h2 className="m-0 mb-2 font-titre text-[17px] font-medium text-encre">{partie.titre}</h2>
                    {partie.lignes.map((ligne) => {
                      const meilleur = gagnant(metriques, ligne.cle, ligne.sens);
                      const horizon = ligne.horizon && metriques[0]?.horizon ? ` sur ${metriques[0].horizon} ans` : "";
                      return (
                        <div key={ligne.cle} className="grid gap-x-4 border-t border-divider py-3" style={colonnes}>
                          <div className="min-w-0 pr-2">
                            <p className="m-0 text-[14px] text-encre">{ligne.libelle}{horizon}</p>
                            {ligne.aide && <p className="m-0 mt-0.5 text-[12.5px] leading-[1.45] text-ardoise">{ligne.aide}</p>}
                          </div>
                          {metriques.map((m) => (
                            <p key={m.id} className={`m-0 self-center text-[15px] tabular-nums ${meilleur === m.id ? "font-medium text-pos" : "text-encre"}`}>
                              {afficher(m, ligne)}
                            </p>
                          ))}
                        </div>
                      );
                    })}
                  </section>
                ))}

                <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-6">
                  <p className="m-0 text-[13px] text-ardoise">Les chiffres viennent du simulateur de chaque projet, avec ses hypothèses.</p>
                  <button type="button" onClick={parler} className="k-btn k-btn--principal">En parler avec mon conseiller</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
