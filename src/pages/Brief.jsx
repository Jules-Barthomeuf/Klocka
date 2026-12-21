import React from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { ouvrirProjet } from "@/components/fiche-dossier/FicheClient";
import "./brief.css";

// Le brief avant une présentation (19 déc. 2026, Jules : « on assigne un projet à un client, on a directement le briefing
// dans l'application ; une page de résumé, un PDF qu'on lit avant le call »). /Brief?id=<brief> : la feuille A4, écrite
// par le code à l'ouverture (server/brief-presentation.js, sans IA) ; « Imprimer en PDF » la sort seule.

const SORTE = { crainte: "Crainte", objection: "Objection", interet: "Intérêt", question: "Question" };
const court = (t, n) => (t && t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}…` : t);

export default function Brief() {
  // Depuis la carte « Brief prêt » : ?id= ; depuis la fiche client (21 déc. 2026) : ?projet= et sa clé ou son adresse.
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id") || (params.get("projet") ? `du-projet?${new URLSearchParams(["projet", "cle", "email"].filter((k) => params.get(k)).map((k) => [k, params.get(k)]))}` : null);
  const q = useQuery({ queryKey: ["brief", id], queryFn: () => base44.request("GET", `/api/briefs/${params.get("id") ? encodeURIComponent(id) : id}`), enabled: !!id, retry: false });
  const b = q.data?.brief;
  const barre = (
    <div className="mb-5 flex w-[210mm] max-w-full items-center justify-between print:hidden">
      <button type="button" onClick={() => window.history.length > 1 ? window.history.back() : (window.location.href = "/")} className="k-pastille-ronde k-pastille-ronde--texte flex items-center gap-1.5">
        <ArrowLeft className="h-3.5 w-3.5" /> Retour
      </button>
      {b && (
        <div className="flex items-center gap-2">
          {b.client.cle && <button type="button" onClick={() => ouvrirFiche(b.client.cle, { nom: b.client.nom, onglet: "resume" })} className="k-pastille-ronde k-pastille-ronde--texte">Sa fiche</button>}
          {b.projet?.id && <button type="button" onClick={() => ouvrirProjet(b.projet.id)} className="k-pastille-ronde k-pastille-ronde--texte">Le projet</button>}
          <button type="button" onClick={() => window.print()} className="k-pastille-ronde k-pastille-ronde--texte flex items-center gap-1.5 text-encre">
            <Printer className="h-3.5 w-3.5" /> Imprimer en PDF
          </button>
        </div>
      )}
    </div>
  );
  if (!id) return <div className="p-10 text-[14px] text-ardoise">Aucun brief demandé.</div>;
  if (q.isLoading) return <div className="flex flex-col items-center px-4 py-10">{barre}<p className="m-0 text-[14px] text-brume">Le brief se prépare…</p></div>;
  if (q.isError || !b) return <div className="flex flex-col items-center px-4 py-10">{barre}<p className="m-0 text-[14px] text-alerte">{q.error?.message || "Ce brief ne s'ouvre pas."}</p></div>;
  const c = b.client;
  const p = b.projet;
  const chiffres = p ? [["Prix", p.prix], ["Loyer", p.loyer], ["Rendement", p.rendement], ["Surface", p.surface]].filter(([, v]) => v) : [];
  return (
    <div className="flex flex-col items-center overflow-x-auto px-4 py-8">
      {barre}
      <article className="brief-feuille">
        <p className="brief-petit">Brief avant la présentation · {new Date(b.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
        <h1 style={{ marginTop: "2mm" }}>{p?.titre || "Projet"} pour {c.nom}</h1>
        {p?.adresse && <p className="brief-sous" style={{ marginTop: "1mm" }}>{p.adresse}</p>}

        <div className="brief-filet" />
        <div className="brief-deux">
          <section>
            <h2>Le client</h2>
            <p>{court(c.resume, 520) || "Pas encore de résumé sur sa fiche."}</p>
            <p className="brief-petit" style={{ marginTop: "2mm" }}>
              {[c.budget ? `Budget ${c.budget}` : "Budget non noté", c.apport ? `apport ${c.apport}` : null, c.rdv ? `${c.rdv} rendez-vous, le dernier le ${c.dernier_rdv}` : "aucun rendez-vous enregistré"].filter(Boolean).join(" · ")}
            </p>
            {c.comment_parler && (
              <div style={{ marginTop: "3mm" }}>
                <h2>Comment lui parler</h2>
                <p>{court(c.comment_parler, 320)}</p>
              </div>
            )}
          </section>
          <section>
            <h2>Le projet</h2>
            {chiffres.length ? (
              <div className="brief-chiffres">
                {chiffres.map(([mot, v]) => <span key={mot} className="brief-chiffre"><span className="brief-petit">{mot}</span><b>{v}</b></span>)}
              </div>
            ) : <p className="brief-sous">Les chiffres du projet ne sont pas encore remplis.</p>}
            {p?.locataire && <p style={{ marginTop: "3mm" }}><span className="brief-petit">Locataire </span>{p.locataire}</p>}
            {b.deja.length > 0 && (
              <div style={{ marginTop: "4mm" }}>
                <h2>Déjà présentés</h2>
                <ul>{b.deja.map((x) => <li key={x.nom}>{x.nom}{x.avis ? <span className="brief-sous"> · {x.avis}</span> : null}{x.dit ? <span className="brief-petit"> · {court(x.dit, 110)}</span> : null}</li>)}</ul>
              </div>
            )}
          </section>
        </div>

        {b.moments.length > 0 && (
          <>
            <div className="brief-filet" />
            <section>
              <h2>Ce qu'il a dit en rendez-vous</h2>
              <ul>
                {b.moments.map((m, i) => (
                  <li key={i}><span className="brief-sorte">{SORTE[m.sorte] || m.sorte}</span>{m.titre}{m.citation ? <span className="brief-citation"> · « {court(m.citation, 140)} »</span> : null}</li>
                ))}
              </ul>
            </section>
          </>
        )}

        <div className="brief-filet" />
        <section className="brief-encart">
          <h2>À préparer avant le call</h2>
          {b.points.length ? <ul>{b.points.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="brief-sous">Rien de particulier relevé : relire sa fiche avant le call.</p>}
        </section>

        <div className="brief-pied">
          <span>Préparé pour {b.pour}</span>
          <span>Klocka · document interne, à ne pas transmettre au client</span>
        </div>
      </article>
    </div>
  );
}
