import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import { montant } from "../../../server/montants.js";

// Le tableau de bord des deals, en tête du Suivi (12 déc. 2026, Jules : « un dashboard avec le suivi de tous les projets,
// les honoraires, pour tout rassembler et suivre facilement tous les deals »). Calcul : server/suivi-deals.js, sans IA.
// Dans l'ordre : les chiffres clés (au dessin de « Chiffres clés » de l'Analyse : une bande entre deux filets, cases
// séparées d'un filet vertical, une sur deux teintée), l'entonnoir des douze derniers mois, puis deux colonnes : les
// deals à traiter (ce qui menace chacun) ; pourquoi on perd et les clients à replacer.

const euros = (n) => montant(n) || "0 €";
const pct = (t) => (t == null ? "—" : `${Math.round(t * 100)} %`);
const nombre = (n) => Number(n || 0).toLocaleString("fr-FR");
const pluriel = (n, mot) => `${nombre(n)} ${mot}${n > 1 ? "s" : ""}`;
// `ambre` et `alerte` ont la même teinte dans les jetons : l'urgent s'écrit en `alerte`, l'attention en `ardoise` (le point seul est teinté).
const ton = (niveau) => (niveau === "alerte" ? "text-alerte" : "text-ardoise");
const point = (niveau) => (niveau === "alerte" ? "bg-alerte" : "bg-ambre");
const MOTS_ETAPE = { LOI_EN_COURS: "LOI", OFFRE_ACCEPTEE: "Offre", FINANCEMENT_OK: "Financement", COMPROMIS: "Compromis" };

function ChiffresCles({ chiffres }) {
  const c = chiffres;
  const tuiles = [
    { label: "Encaissé", valeur: euros(c.encaisse.honoraires), sous: pluriel(c.encaisse.nombre, "acte") },
    { label: "En cours, si tout va au bout", valeur: euros(c.en_cours.honoraires), sous: `${pluriel(c.en_cours.nombre, "deal")}${c.en_cours.probable != null ? ` · probable ${euros(c.en_cours.probable)}` : ""}`, aide: "Probable : les honoraires en cours multipliés par la part des deals terminés qui sont allés à l'acte" },
    { label: "Réussite après la LOI", valeur: pct(c.reussite.taux), sous: c.reussite.terminees ? `${nombre(c.reussite.finalisees)} actes sur ${nombre(c.reussite.terminees)} deals terminés` : "Aucun deal terminé" },
    { label: "Perdu", valeur: euros(c.perdu.honoraires), sous: c.perdu.nombre > 1 ? `${nombre(c.perdu.nombre)} deals arrêtés` : `${nombre(c.perdu.nombre)} deal arrêté`, alerte: c.perdu.nombre > 0 },
  ];
  return (
    <div className="grid grid-cols-4 border-y border-divider max-lg:grid-cols-2 [&>div]:border-divider lg:[&>div:not(:first-child)]:border-l max-lg:[&>div]:border-b">
      {tuiles.map((t, i) => (
        <div key={t.label} title={t.aide} className={`min-w-0 px-5 pb-5 pt-4 ${i % 2 ? "bg-encre/[0.03]" : ""}`}>
          <p className="m-0 truncate text-[14px] text-ardoise">{t.label}</p>
          <p className="m-0 mt-1.5 whitespace-nowrap font-[family-name:var(--k-police-titre)] text-[26px] leading-[30px] tabular-nums text-encre">{t.valeur}</p>
          <p className={`m-0 mt-2 truncate text-[13px] ${t.alerte ? "text-alerte" : "text-ardoise"}`}>{t.sous}</p>
        </div>
      ))}
    </div>
  );
}

function Entonnoir({ entonnoir }) {
  const l = entonnoir?.etapes || [];
  if (!l.length) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2 px-1 text-[13.5px]" aria-label="Entonnoir des douze derniers mois">
      <span className="mr-1 text-brume">Sur 12 mois</span>
      {l.map((e, i) => (
        <React.Fragment key={e.cle}>
          {i > 0 && (
            <span className="inline-flex items-center gap-1 text-brume" title={`${pct(e.taux)} passent de ${l[i - 1].mot.toLowerCase()} à ${e.mot.toLowerCase()}`}>
              <ArrowRight className="h-3.5 w-3.5" /><span className="tabular-nums">{pct(e.taux)}</span><ArrowRight className="h-3.5 w-3.5" />
            </span>
          )}
          <span className="whitespace-nowrap"><span className="tabular-nums text-encre">{nombre(e.nombre)}</span> <span className="text-ardoise">{e.mot}</span></span>
        </React.Fragment>
      ))}
    </div>
  );
}

function Titre({ children, compte }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
      <h2 className="k-section-titre">{children}</h2>
      {compte != null && <span className="text-[14px] tabular-nums text-ardoise">{compte}</span>}
    </div>
  );
}

const LIGNE = "grid w-full items-center gap-3 border-t border-trait px-2 py-2.5 text-left transition-colors hover:bg-encre/[0.04]";

function ATraiter({ liste, onOuvrir }) {
  const [tout, setTout] = useState(false);
  const vus = tout ? liste : liste.slice(0, 8);
  return (
    <section aria-label="Deals à traiter">
      <Titre compte={liste.length || null}>À traiter</Titre>
      {!liste.length && <p className="m-0 border-t border-trait px-2 py-4 text-[13.5px] text-ardoise">Aucun deal en cours n'est menacé.</p>}
      {vus.map((d) => {
        const [premiere, ...autres] = d.alertes;
        return (
          <button type="button" key={d.cle} onClick={() => onOuvrir(d.cle)} className={`${LIGNE} grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_90px] max-md:grid-cols-[minmax(0,1fr)_90px]`}>
            <span className="min-w-0">
              <span className="block truncate text-[15px] text-encre">{d.clients || d.nom}</span>
              <span className="block truncate text-[12.5px] text-ardoise">{MOTS_ETAPE[d.statut]}{d.dossier ? ` · ${d.dossier}` : ""}</span>
            </span>
            <span className="flex min-w-0 items-center gap-2 text-[13.5px] max-md:col-span-2 max-md:row-start-2">
              <span className={`h-1.5 w-1.5 flex-none rounded-full ${point(premiere.niveau)}`} />
              <span className={`truncate ${ton(premiere.niveau)}`} title={d.alertes.map((a) => a.texte).join("\n")}>{premiere.texte}</span>
              {autres.length > 0 && <span className="flex-none text-brume">+{autres.length}</span>}
            </span>
            <span className="text-right text-[13.5px] tabular-nums text-ardoise max-md:row-start-1 max-md:col-start-2">{d.honoraires ? euros(d.honoraires) : "—"}</span>
          </button>
        );
      })}
      {liste.length > 8 && (
        <button type="button" onClick={() => setTout((v) => !v)} className="mt-2 px-2 text-[13.5px] text-ardoise underline-offset-4 hover:text-encre hover:underline">
          {tout ? "Moins" : `Voir les ${liste.length - 8} autres`}
        </button>
      )}
    </section>
  );
}

function Pertes({ pertes, causes, onRenseigner }) {
  const mot = Object.fromEntries(causes);
  const max = Math.max(1, ...pertes.map((p) => p.nombre));
  return (
    <section aria-label="Pourquoi on perd">
      <Titre>Pourquoi on perd</Titre>
      {!pertes.length && <p className="m-0 border-t border-trait px-2 py-4 text-[13.5px] text-ardoise">Aucun deal arrêté sur la période.</p>}
      {pertes.map((p) => {
        const aDire = p.cause === "a_renseigner";
        return (
          <div key={p.cause} className="grid grid-cols-[minmax(0,1fr)_minmax(60px,0.8fr)_28px_80px] items-center gap-3 border-t border-trait px-2 py-2.5 text-[13.5px]">
            {aDire ? (
              <button type="button" onClick={onRenseigner} className="truncate text-left text-ambre underline-offset-4 hover:underline">Cause à renseigner</button>
            ) : <span className="truncate text-encre">{mot[p.cause] || p.cause}</span>}
            <span className="h-1.5 overflow-hidden rounded-full bg-encre/[0.06]">
              <span className={`block h-full rounded-full ${aDire ? "bg-ambre/60" : "bg-alerte/60"}`} style={{ width: `${(p.nombre / max) * 100}%` }} />
            </span>
            <span className="text-right tabular-nums text-encre">{p.nombre}</span>
            <span className="text-right tabular-nums text-ardoise">{p.honoraires ? euros(p.honoraires) : "—"}</span>
          </div>
        );
      })}
    </section>
  );
}

function AReplacer({ liste, causes, onOuvrir, onReplace }) {
  const mot = Object.fromEntries(causes);
  if (!liste.length) return null;
  return (
    <section aria-label="Clients à replacer" className="mt-8">
      <Titre compte={liste.length}>Clients à replacer</Titre>
      <p className="m-0 -mt-1 mb-2 px-1 text-[12.5px] text-brume">Allés jusqu'à la LOI, sans autre deal en cours : leur présenter un autre projet.</p>
      {liste.map((c) => (
        <div key={c.cle} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-trait px-2 py-2.5">
          <button type="button" onClick={() => onOuvrir(c.cle)} className="min-w-0 text-left">
            <span className="block truncate text-[15px] text-encre">{c.clients}</span>
            <span className="block truncate text-[12.5px] text-ardoise">{c.dossier}{c.cause ? ` · ${mot[c.cause] || c.cause}` : ""} · il y a {c.jours} j</span>
          </button>
          <button type="button" onClick={() => onReplace(c.cle)} title="Un autre projet lui a été présenté, ou il ne cherche plus"
            className="h-8 rounded-full border border-trait px-3 text-[13px] text-ardoise transition-colors hover:text-encre">Replacé</button>
        </div>
      ))}
    </section>
  );
}

export default function TableauDeBord({ tableau, onOuvrir, onDeal, onRenseigner }) {
  if (!tableau) return null;
  return (
    <section className="k-entree mt-8" aria-label="Tableau de bord des deals">
      <ChiffresCles chiffres={tableau.chiffres} />
      <Entonnoir entonnoir={tableau.entonnoir} />
      <div className="mt-8 grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-x-12 gap-y-8 max-lg:grid-cols-1">
        <ATraiter liste={tableau.a_traiter} onOuvrir={onOuvrir} />
        <div>
          <Pertes pertes={tableau.pertes} causes={tableau.causes} onRenseigner={onRenseigner} />
          <AReplacer liste={tableau.a_replacer} causes={tableau.causes} onOuvrir={onOuvrir} onReplace={(cle) => onDeal(cle, { replace: true })} />
        </div>
      </div>
    </section>
  );
}
