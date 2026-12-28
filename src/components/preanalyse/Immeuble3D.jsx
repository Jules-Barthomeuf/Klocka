import React, { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Loader2, Minus, Plus, Timer, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { J } from "@/design/jetons";

// L'immeuble en 3D, en tête de l'onglet Copropriété de l'analyse (22 déc. 2026, Jules, d'après son prototype « Analyse
// experte du dossier ») : l'immeuble s'ouvre étage par étage, les résolutions des PV d'AG se rangent sur leur partie et
// par argent en jeu, notre part calculée avec la quote-part du règlement. Tout vient de server/deal/immeuble-3d.js, sans
// IA. Sous la scène, « Modèle réaliste » : des captures Google Earth déposées, Claude Code écrit la fiche de l'immeuble
// sur le Mac de Jules (veille du clone), et la scène prend sa forme et ses couleurs.

const PARTIES = { facade: "Façade", toit: "Toiture", cave: "Cave et structure", cana: "Colonnes d'eau", asc: "Ascenseur", parties_communes: "Parties communes", lot: "Notre lot" };
const ISSUE = { adoptee: "Votée", rejetee: "Refusée", ajournee: "Reportée", sans_vote: "Sans vote" };
const euros = (n) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const jour = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const webgl = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };

function BoutonScene({ actif = false, children, ...p }) {
  return (
    <button type="button" {...p} aria-pressed={actif}
      className={`h-9 rounded-full px-4 text-[13.5px] transition-colors ${actif ? "bg-menthe text-sur-menthe" : "bg-surface-pleine/90 text-encre hover:bg-relief"}`}>
      {children}
    </button>
  );
}

export default function Immeuble3D({ dealId, immeuble }) {
  const scene = useRef(null), calque = useRef(null), moteur = useRef(null);
  const [etat, setEtat] = useState({ pret: false, erreur: null });
  const [ouvert, setOuvert] = useState(false);
  const [soir, setSoir] = useState(false);
  const [annee, setAnnee] = useState(0);
  const [choisie, setChoisie] = useState(null);
  const [dedans, setDedans] = useState(false);
  const { part, resolutions = [], annees = [], modele, demande, captures = [], local = {}, interieur = null } = immeuble || {};
  // Le local où l'on entre (23 déc. 2026, Jules) : la surface et l'activité de la fiche du bien, la déco lue sur les photos.
  const lieu = useMemo(() => {
    const i = interieur || {};
    return { surface: i.surface_m2 || local.surface || null, activite: i.activite || local.activite || "boutique", sol: i.sol, sol_couleur: i.sol_couleur, murs: i.murs, mobilier: i.mobilier, accent: i.accent, eclairage: i.eclairage, elements: i.elements };
  }, [interieur, local.surface, local.activite]);
  const cleModele = JSON.stringify({ modele: modele || null, lieu });

  // Les étiquettes : une par partie qui a une résolution, avec ce qu'elle nous coûte ; notre lot toujours.
  const visibles = useMemo(() => resolutions.filter((r) => !annee || r.annee === annee), [resolutions, annee]);
  const parPartie = useMemo(() => {
    const o = {};
    for (const r of visibles) {
      const n = part ? r.notre_part : r.montant;
      o[r.partie] = { total: (o[r.partie]?.total || 0) + (n || 0), connu: o[r.partie]?.connu || n != null };
    }
    return o;
  }, [visibles, part]);

  useEffect(() => {
    if (!scene.current) return undefined;
    if (!webgl()) { setEtat({ pret: false, erreur: "La 3D ne s'ouvre pas dans ce navigateur. Les résolutions restent lisibles à droite." }); return undefined; }
    let fini = false;
    setEtat({ pret: false, erreur: null });
    import("@/lib/immeuble-3d-scene").then(({ monterImmeuble }) => {
      if (fini || !scene.current) return;
      const { modele: fiche, lieu: l } = JSON.parse(cleModele);
      moteur.current = monterImmeuble(scene.current, {
        fiche, local: l, calque: calque.current,
        // Un clic sur notre lot fait entrer dedans ; dedans, un clic ne change rien.
        onPick: (p) => {
          if (moteur.current?.dedans) return;
          if (p === "lot") { setDedans(true); return; }
          setChoisie((c) => (p && p !== c ? p : null));
        },
      });
      setDedans(false);
      setEtat({ pret: true, erreur: null });
    }).catch(() => setEtat({ pret: false, erreur: "La 3D ne s'est pas chargée. Rechargez la page." }));
    return () => { fini = true; moteur.current?.detruire(); moteur.current = null; };
  }, [cleModele]);

  useEffect(() => { moteur.current?.choisir(choisie); }, [choisie, etat.pret]);
  useEffect(() => { moteur.current?.ouvrir(ouvert); }, [ouvert, etat.pret]);
  useEffect(() => { moteur.current?.soir(soir); }, [soir, etat.pret]);
  useEffect(() => {
    if (dedans) { setOuvert(false); setChoisie(null); }
    moteur.current?.entrer(dedans);
  }, [dedans, etat.pret]);
  // Les étiquettes changent avec l'année : le moteur les replace à l'image suivante.
  useEffect(() => { moteur.current?.redessiner(); }, [parPartie]);

  const choisirResolution = (r) => {
    setChoisie((c) => (c === r.partie ? null : r.partie));
    if (["cana", "asc", "parties_communes", "cave"].includes(r.partie)) setOuvert(true);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="k-section-titre m-0">L'immeuble</h3>
        <span className="text-[12.5px] text-ardoise">
          {part ? `Notre lot porte ${part.pct.toLocaleString("fr-FR")} % des charges${part.detail ? ` (${part.detail.replace("/", " sur ")})` : ""}. Les montants sont notre part.` : "Quote-part non trouvée dans le règlement : les montants sont ceux de l'immeuble."}
        </span>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div>
          <div ref={scene} className="relative h-[560px] overflow-hidden rounded-bloc bg-surface max-md:h-[420px]"
            style={{ background: `radial-gradient(circle at 50% 30%, ${J.relief}, transparent 72%)`, cursor: "grab" }}>
            <div ref={calque} className="pointer-events-none absolute inset-0">
              {Object.entries(parPartie).map(([p, x]) => (
                <div key={p} data-partie={p} className="absolute left-0 top-0 whitespace-nowrap rounded-[9px] border px-2.5 py-1 text-[12.5px] text-encre"
                  style={{ background: J["surface-pleine"], borderColor: choisie === p ? J.menthe : J["bord-vif"], zIndex: choisie === p ? 1 : 0 }}>
                  {PARTIES[p]} {x.connu ? <span className="tabular-nums" style={{ color: J.alerte }}>{euros(x.total)}</span> : <span className="text-ardoise">montant non dit</span>}
                </div>
              ))}
              <button type="button" data-partie="lot" onClick={() => setDedans(true)}
                className="pointer-events-auto absolute left-0 top-0 whitespace-nowrap rounded-[9px] border px-2.5 py-1 text-[12.5px] text-encre hover:bg-relief"
                style={{ background: J["surface-pleine"], borderColor: J["bord-vif"] }}>
                Notre lot <span className="text-ardoise">· entrer</span>
              </button>
            </div>
            {!etat.pret && (
              <p className="absolute inset-0 m-0 grid place-items-center px-8 text-center text-[13.5px] text-ardoise">
                {etat.erreur || <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Construction de l'immeuble</span>}
              </p>
            )}
            {etat.pret && dedans && <EncartLocal lieu={lieu} local={local} interieur={interieur} />}
            {etat.pret && (
              <div className="absolute inset-x-3.5 bottom-3.5 flex flex-wrap items-center gap-2">
                {dedans
                  ? <BoutonScene actif onClick={() => setDedans(false)}>Sortir du local</BoutonScene>
                  : <>
                    <BoutonScene onClick={() => setDedans(true)}>Entrer dans le local</BoutonScene>
                    <BoutonScene actif={ouvert} onClick={() => setOuvert((o) => !o)}>{ouvert ? "Refermer l'immeuble" : "Ouvrir l'immeuble"}</BoutonScene>
                  </>}
                <BoutonScene actif={soir} onClick={() => setSoir((s) => !s)}>{soir ? "Voir de jour" : "Voir le soir"}</BoutonScene>
                <BoutonScene onClick={() => moteur.current?.zoom(1)} aria-label="Zoomer"><Plus className="h-4 w-4" /></BoutonScene>
                <BoutonScene onClick={() => moteur.current?.zoom(-1)} aria-label="Dézoomer"><Minus className="h-4 w-4" /></BoutonScene>
                <span className="rounded-full bg-surface-pleine/90 px-3.5 py-2 text-[12.5px] text-ardoise max-md:hidden">{dedans ? "Glissez pour tourner dans le local" : "Glissez pour tourner, cliquez une partie"}</span>
              </div>
            )}
          </div>
          <ModeleRealiste dealId={dealId} modele={modele} demande={demande} captures={captures} attente={immeuble?.attente_estimee_s || 600} />
        </div>
        <Resolutions resolutions={visibles} toutes={resolutions} annees={annees} annee={annee} setAnnee={setAnnee} part={part} choisie={choisie} onChoisir={choisirResolution} />
      </div>
    </section>
  );
}

const METIER = { boutique: "Boutique", restaurant: "Restaurant", cafe: "Café", bureau: "Bureaux", vide: "Local vide" };

// Ce qu'on voit dans le local : sa surface, son activité, et d'où vient l'agencement.
function EncartLocal({ lieu, local, interieur }) {
  return (
    <div className="pointer-events-none absolute left-3.5 top-3.5 max-w-[300px] rounded-[14px] px-4 py-3" style={{ background: J["surface-pleine"] }}>
      <p className="m-0 text-[11px] uppercase tracking-[0.08em] text-ardoise">Notre local</p>
      <p className="m-0 mt-1 text-[20px] text-encre">
        {lieu.surface ? `${lieu.surface.toLocaleString("fr-FR")} m²` : "Surface non dite"}
        <span className="text-[14px] text-craie"> · {local.metier && (!interieur?.activite || interieur.activite === local.activite) ? local.metier : METIER[lieu.activite]}</span>
      </p>
      {local.locataire && <p className="m-0 mt-0.5 text-[13px] text-craie">{local.locataire}</p>}
      <p className="m-0 mt-2 text-[12.5px] text-ardoise">
        {interieur ? `Déco reprise des photos du ${jour(interieur.le)}. L'agencement reste inventé.` : "Agencement inventé d'après la surface et l'activité. Des photos de l'intérieur lui donnent sa déco."}
      </p>
    </div>
  );
}

function Resolutions({ resolutions, toutes, annees, annee, setAnnee, part, choisie, onChoisir }) {
  const [ouverte, setOuverte] = useState(null);
  if (!toutes.length) {
    return <p className="m-0 text-[13.5px] text-ardoise">Aucune résolution de travaux dans les PV d'AG lus. Un PV déposé dans la Data Room remplit l'immeuble tout seul.</p>;
  }
  return (
    <div>
      <h4 className="m-0 text-[20px] font-normal text-encre">Les résolutions, par argent en jeu</h4>
      {annees.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Année d'assemblée">
          {[0, ...annees].map((a) => (
            <BoutonScene key={a} actif={annee === a} onClick={() => setAnnee(a)}>{a || "Toutes"}</BoutonScene>
          ))}
        </div>
      )}
      <div className="mt-3">
        {resolutions.map((r) => {
          const o = ouverte === r.cle;
          const n = part ? r.notre_part : r.montant;
          return (
            <div key={r.cle} className={`border-t border-trait py-3 ${o ? "-mx-3 rounded-[14px] border-transparent bg-surface px-3" : ""}`}>
              <button type="button" onClick={() => { setOuverte(o ? null : r.cle); if (!o || choisie !== r.partie) onChoisir(r); }} aria-expanded={o}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 bg-transparent text-left">
                <span className="text-[15px] text-encre">{r.nom}</span>
                <span className="tabular-nums text-[15px]" style={{ color: n ? J.alerte : J.ardoise }}>{n != null ? euros(n) : "?"}</span>
                <span className="col-span-2 text-[12.5px] text-ardoise">
                  {[PARTIES[r.partie], r.issue ? `${ISSUE[r.issue]}${r.annee ? ` en ${r.annee}` : ""}` : r.annee, part && r.montant != null ? `${euros(r.montant)} pour l'immeuble` : null].filter(Boolean).join(" · ")}
                </span>
              </button>
              {o && r.conseil && <p className="m-0 mt-2 text-[14px] text-craie">{r.conseil}</p>}
              {o && r.page && <p className="m-0 mt-1 text-[12.5px] text-brume">PV d'AG, page {r.page}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Les photos du bien (28 déc. 2026, Jules : « ouvrir un truc d'import pour mettre les photos qu'on veut et aussi supprimer
// ce qu'on veut ; ensuite on fait Lancer, ça ne lance pas automatiquement ») : « Photos du bien » ouvre le panneau, on
// ajoute (clic ou glisser) et on retire chaque photo d'une croix ; rien ne part à Klock avant « Lancer ».
// Le chronomètre de l'attente (28 déc. 2026, Jules) : le temps passé depuis « Lancer », à la seconde, et le temps estimé.
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function Chrono({ depuis, attente }) {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setMaintenant(Date.now()), 1000); return () => clearInterval(t); }, []);
  const passe = Math.max(0, (maintenant - Date.parse(depuis)) / 1000);
  const depasse = passe > attente;
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-ardoise">
      <Timer className={`h-4 w-4 ${depasse ? "text-ambre" : "text-encre"}`} strokeWidth={1.8} />
      <span className="tabular-nums text-encre">{mmss(passe)}</span>
      <span>{depasse ? "· un peu plus long que prévu, vous serez notifié" : `· environ ${Math.round(attente / 60)} min estimées, vous serez notifié`}</span>
    </span>
  );
}

function ModeleRealiste({ dealId, modele, demande, captures, attente = 600 }) {
  const queryClient = useQueryClient();
  const champ = useRef(null);
  const [ouvert, setOuvert] = useState(false);
  const [survol, setSurvol] = useState(false);
  const rafraichir = () => queryClient.invalidateQueries({ queryKey: ["analyse-pieces", dealId] });
  const url = (chemin) => `/api/preanalyse/dossiers/${dealId}/immeuble-3d/${chemin}`;
  const deposer = useMutation({
    mutationFn: (fichiers) => {
      const form = new FormData();
      for (const f of fichiers) form.append("fichiers", f);
      return base44.request("POST", url("captures"), { body: form, isForm: true });
    },
    onSuccess: rafraichir,
    onError: (e) => toast.error(e?.message || "Photos non ajoutées"),
  });
  const enlever = useMutation({
    mutationFn: (u) => base44.request("POST", url("captures/retirer"), { body: { url: u } }),
    onSuccess: rafraichir,
    onError: (e) => toast.error(e?.message || "Photo non retirée"),
  });
  const lancer = useMutation({
    mutationFn: () => base44.request("POST", url("lancer"), { body: {} }),
    onSuccess: () => { toast.success("Demande envoyée à Klock : vous serez notifié quand l'immeuble sera dessiné"); setOuvert(false); rafraichir(); },
    onError: (e) => toast.error(e?.message || "Pas lancé"),
  });
  const retirer = useMutation({
    mutationFn: () => base44.request("POST", url("retirer"), { body: {} }),
    onSuccess: rafraichir,
    onError: (e) => toast.error(e?.message || "Rien n'a changé"),
  });
  const attend = demande?.statut === "en_attente";
  const n = captures.length;
  const ajouter = (liste) => { const l = [...(liste || [])].filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.type)); if (l.length) deposer.mutate(l); };
  return (
    <div className="mt-3 space-y-3 px-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {attend && demande?.le ? <Chrono depuis={demande.le} attente={attente} /> : <span className="text-[13px] text-ardoise">
          {attend ? `Demande envoyée à Klock avec ${n} photo${n > 1 ? "s" : ""}. L'immeuble apparaîtra ici une fois dessiné.`
            : modele ? `Immeuble dessiné d'après vos photos le ${jour(modele.le)}.`
              : n ? `${n} photo${n > 1 ? "s" : ""} prête${n > 1 ? "s" : ""}, pas encore lancée${n > 1 ? "s" : ""}.`
                : "Immeuble type. Des captures Google Earth du bien et des photos de l'intérieur le dessinent à son image."}
        </span>}
        <span className="flex items-center gap-2">
          {modele && <button type="button" onClick={() => retirer.mutate()} className="h-9 rounded-full px-3 text-[13px] text-ardoise hover:text-encre">Revenir à l'immeuble type</button>}
          <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
            className={`inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux px-4 text-[13.5px] text-encre hover:bg-surface ${ouvert ? "bg-ctl" : ""}`}>
            <ImagePlus className="h-4 w-4" strokeWidth={1.8} />Photos du bien{n ? ` · ${n}` : ""}
          </button>
        </span>
      </div>
      {ouvert && (
        <div className="k-card space-y-4 p-4"
          onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)}
          onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouter(e.dataTransfer.files); }}>
          <input ref={champ} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden
            onChange={(e) => { const l = e.target.files; ajouter(l); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-3">
            {captures.map((c) => (
              <figure key={c.url} className="group relative m-0 h-[104px] w-[140px] overflow-hidden rounded-[12px] bg-ctl">
                <img src={c.url} alt={c.nom || "Photo du bien"} className="h-full w-full object-cover" loading="lazy" />
                <button type="button" onClick={() => enlever.mutate(c.url)} disabled={enlever.isPending} aria-label={`Retirer ${c.nom || "cette photo"}`} title="Retirer"
                  className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-fond/80 text-encre opacity-100 transition-opacity hover:bg-fond md:opacity-0 md:group-hover:opacity-100 disabled:opacity-50">
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </figure>
            ))}
            {n < 12 && (
              <button type="button" onClick={() => champ.current?.click()} disabled={deposer.isPending}
                className={`grid h-[104px] w-[140px] place-items-center rounded-[12px] border border-dashed text-[13px] text-ardoise transition-colors hover:text-encre disabled:opacity-60 ${survol ? "border-menthe bg-menthe/10" : "border-bord-doux"}`}>
                <span className="flex flex-col items-center gap-1.5">
                  {deposer.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" strokeWidth={1.8} />}
                  Ajouter
                </span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12.5px] text-ardoise">Captures Google Earth de la façade, photos de l'intérieur. 12 au plus. Glissez-les ici.</span>
            <span className="flex items-center gap-2">
              <button type="button" onClick={() => setOuvert(false)} className="k-btn k-btn--verre h-10 !px-4 !text-[14px]">Fermer</button>
              <button type="button" onClick={() => lancer.mutate()} disabled={!n || lancer.isPending || attend} className="k-btn k-btn--principal h-10 !px-5 !text-[14px]">
                {lancer.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{attend ? "Déjà lancé" : modele ? "Relancer" : "Lancer"}
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
