import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// Les articles de presse d'un dossier, en cartes dessinées (30 nov. 2026, Jules : « des trucs dessinés avec le titre, un
// peu comme Géorisques, au style de /Dossiers », puis « le même design dans la partie Presse de l'Analyse »). Le dessin des
// cartes de dossiers (CarteDossier) : carte en verre, le titre de l'article en gras, le journal dessous, une une de journal
// dessinée, penchée, qui sort de la carte au survol ; en bas, la date et « Lire l'article ». Toute la carte ouvre l'article.
// Pour l'équipe, chaque carte se masque (« masquer article par article », même jour) : un article masqué est grisé ici et
// n'est plus montré au client (server/deal/presse.js, masquerArticle).

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
/** « 2026-10-17 » → « 17 oct. 2026 » ; « 2026-10 » → « oct. 2026 ». */
export const dateLue = (d) => {
  const m = String(d || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) return null;
  const mois = m[2] ? MOIS[Number(m[2]) - 1] : null;
  return [m[3] ? Number(m[3]) : null, mois, m[1]].filter(Boolean).join(" ");
};

const trait = (largeur, classe = "bg-[rgb(var(--p)/0.12)]") => <span className={`block h-[6px] flex-none rounded-full ${classe}`} style={{ width: largeur }} />;

/** La une d'un journal, vue de loin : le titre du journal, un filet, le gros titre, la photo, des colonnes de lignes. */
function PageJournal({ rang }) {
  const penche = ["rotate-[5deg]", "rotate-[-4deg]", "rotate-[3deg]"][rang % 3];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -left-10 -right-10 -top-[90px] bottom-0 z-20 overflow-hidden">
      <div className={`k-page-verre absolute -bottom-10 right-[60px] top-[110px] flex w-[calc((100%-80px)*0.44)] min-w-[128px] max-w-[190px] flex-col gap-2 rounded-[10px] px-3 pb-12 pt-3 transition-[transform,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-8 group-hover:rotate-0 group-hover:scale-[1.06] group-hover:brightness-[1.15] motion-reduce:transition-none ${penche}`}>
        <span className="mx-auto block h-[7px] w-[58%] rounded-full bg-[rgb(var(--p))]" />
        <span className="block h-[2px] w-full bg-[rgb(var(--p)/0.7)]" />
        <span className="block h-[9px] w-[88%] rounded-full bg-[rgb(var(--p)/0.8)]" />
        <span className="block h-[9px] w-[64%] rounded-full bg-[rgb(var(--p)/0.8)]" />
        <span className="flex gap-2">
          <span className="block h-12 flex-[1.3] rounded-[5px] bg-[rgb(var(--k-couleur-rgb)/0.5)]" />
          <span className="flex flex-1 flex-col gap-1.5 pt-0.5">{trait("100%")}{trait("86%")}{trait("94%")}{trait("70%")}</span>
        </span>
        <span className="flex gap-2">
          <span className="flex flex-1 flex-col gap-1.5">{trait("100%")}{trait("82%")}</span>
          <span className="flex flex-1 flex-col gap-1.5">{trait("92%")}{trait("76%")}</span>
        </span>
      </div>
    </div>
  );
}

function CarteArticle({ a, rang, onMasquer = null, enCours = false }) {
  const court = String(a.titre || "").length <= 26;
  return (
    // Le lien couvre la carte ; le bouton Masquer passe au-dessus (un bouton ne se met pas dans un lien).
    <div className={`k-verre k-entree group relative overflow-visible transition-[colors,opacity] hover:z-30 hover:border-bord-vif ${a.masque ? "opacity-50" : ""}`}>
      <a href={a.url} target="_blank" rel="noopener noreferrer" title={a.resume || a.titre} aria-label={`${a.titre}${a.media ? `, ${a.media}` : ""}`} className="absolute inset-0 z-[5] rounded-[inherit]" />
      {/* Au style de la page (5 déc. 2026, Jules : « Actualités, un peu pareil que Géorisques, léger ») : une lueur de la
          couleur système derrière la une, le titre en DM Sans, la photo de la une dans la couleur système. */}
      <div className={`pointer-events-none relative h-[176px] rounded-t-[16px] border-b border-trait ${a.masque ? "grayscale" : ""}`}
        style={{ background: "radial-gradient(90% 120% at 80% 100%, rgb(var(--k-couleur-rgb) / 0.18), transparent 65%)" }}>
        <div className="absolute left-5 top-1/2 z-10 max-w-[calc(100%-max(128px,min(44%,190px))-48px)] -translate-y-1/2 text-encre">
          <p className={`m-0 font-titre font-medium tracking-[-0.01em] ${court ? "line-clamp-2 text-[21px] leading-[1.15]" : "line-clamp-4 text-[16px] leading-[1.25]"}`}>{a.titre}</p>
          {a.media && <p className="m-0 mt-1.5 truncate text-[13px] leading-[1.3] text-ardoise">{a.media}</p>}
        </div>
        <PageJournal rang={rang} />
      </div>
      <div className="pointer-events-none flex min-h-[20px] items-center justify-between gap-2 px-4 py-3">
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ardoise">
          <span aria-hidden="true" className={`h-1.5 w-1.5 flex-none rounded-full ${a.masque ? "bg-alerte" : "bg-brume"}`} />
          <span className="truncate">{a.masque ? "Masqué au client" : dateLue(a.date) || "Date inconnue"}</span>
        </span>
        <span className="flex flex-none items-center gap-2">
          {onMasquer && (
            <button type="button" onClick={() => onMasquer(a.url, !a.masque)} disabled={enCours} aria-label={a.masque ? "Remontrer l'article" : "Masquer l'article"} title={a.masque ? "Remontrer l'article au client" : "Masquer l'article au client"}
              className="pointer-events-auto relative z-30 grid h-7 w-7 place-items-center rounded-full text-ardoise transition-colors hover:bg-relief hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
              {enCours ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : a.masque ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </button>
          )}
          <span className="inline-flex items-center gap-1 text-[12.5px] text-ardoise transition-colors group-hover:text-encre">Lire l'article<ArrowUpRight className="h-3.5 w-3.5" /></span>
        </span>
      </div>
    </div>
  );
}

/** Masquer ou remontrer un article : la presse du dossier et les Actualités des projets se relisent. */
export function useMasquerArticle(dealId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ url, masque }) => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/presse/masquer`, { body: { url, masque } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["presse-dossier", dealId] });
      queryClient.invalidateQueries({ queryKey: ["projet-presse"] });
    },
    onError: (e) => toast.error(e?.message || "L'article n'a pas changé."),
  });
}

/** La grille des cartes. `dealId` donné : chaque carte a son bouton Masquer / Remontrer. */
export default function CartesPresse({ articles, dealId = null }) {
  const masquer = useMasquerArticle(dealId);
  return (
    // Sur toute la largeur de la page (5 déc. 2026, Jules) : trois par ligne sur ordinateur, deux en dessous.
    <div className="k-serie grid grid-cols-1 gap-[18px] sm:grid-cols-2 lg:grid-cols-3">
      {articles.map((a, i) => (
        <CarteArticle key={a.url} a={a} rang={i}
          onMasquer={dealId ? (url, masque) => masquer.mutate({ url, masque }) : null}
          enCours={masquer.isPending && masquer.variables?.url === a.url} />
      ))}
    </div>
  );
}
