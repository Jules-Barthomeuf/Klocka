import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, FileText, Loader2, Search, X } from "lucide-react";
import { base44 } from "@/api/base44Client";

// Importer un transcript (12 déc. 2026, Jules : « dans la page Clients de Twenty, un moyen de sélectionner le client et
// lui importer un transcript ; ça fait comme quand on enregistre en live, ça fait le résumé, et on peut aller voir le
// transcript complet »). On choisit le client, on colle l'appel (ou on dépose un .txt, .vtt, .srt), Klocka le lit comme
// après une visio (server/visio/import.js) : le résumé, la fiche, ce qu'il reste à demander, la transcription complète.
// « Ranger sur sa fiche » fait le OK du live : la fiche client de Klocka et, coché, sa ligne de Twenty avec la note.

const req = (methode, chemin, body) => base44.request(methode, chemin, body ? { body } : undefined);
const TYPES = [["decouverte", "Appel de stratégie"], ["presentation", "Présentation de projets"]];
const lisible = (v) => (v == null ? "" : Array.isArray(v) ? v.join(", ") : typeof v === "number" ? v.toLocaleString("fr-FR") : String(v));
const bouton = "h-11 rounded-full px-6 text-[14px]";
const plein = `${bouton} bg-menthe text-sur-menthe hover:bg-menthe-survol disabled:opacity-40`;
const contour = `${bouton} border border-trait text-craie hover:border-bord-vif hover:text-encre`;

/** `clients` : les lignes de Twenty du tableau Clients, `{ id, nom }`. `onFiche(id)` ouvre la fiche client de Klocka. */
export default function ImporterTranscript({ clients = [], onFermer, onFiche }) {
  const [client, setClient] = useState(null);
  const [cherche, setCherche] = useState("");
  const [type, setType] = useState("decouverte");
  const [texte, setTexte] = useState("");
  const [fichier, setFichier] = useState(null);
  const [etat, setEtat] = useState("saisie"); // saisie, lecture, resultat, rangement, fait
  const [seance, setSeance] = useState(null);
  const [repliques, setRepliques] = useState(null);
  const [twenty, setTwenty] = useState(true);
  const [recu, setRecu] = useState(null);
  const [klockaId, setKlockaId] = useState(null);
  const [voirTexte, setVoirTexte] = useState(false);
  const [Q, setQ] = useState(null);
  const [erreur, setErreur] = useState(null);
  const minuterie = useRef(null);
  const entree = useRef(null);

  useEffect(() => () => clearInterval(minuterie.current), []);
  const proches = useMemo(() => {
    const n = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const q = n(cherche.trim());
    return clients.filter((c) => !q || n(c.nom).includes(q)).slice(0, 8);
  }, [clients, cherche]);

  const lireFichier = async (f) => {
    if (!f) return;
    if (f.size > 2_000_000) { setErreur("Fichier trop lourd : 2 Mo au plus."); return; }
    setErreur(null);
    setFichier(f.name);
    setTexte(await f.text());
  };

  // Klocka prépare la fiche en arrière-plan ; l'écran relit la séance toutes les deux secondes, comme le panneau du live.
  const attendre = (id) => {
    clearInterval(minuterie.current);
    minuterie.current = setInterval(async () => {
      let s;
      try { s = (await req("GET", `/api/visio/seances/${id}`)).seance; } catch { return; }
      if (s.etat === "preparation") return;
      clearInterval(minuterie.current);
      setSeance(s);
      if (s.etat === "a_valider") setEtat("resultat");
      else { setErreur(s.preparation_erreur || "La lecture n'a pas abouti."); setEtat("saisie"); }
    }, 2000);
  };
  const lire = async () => {
    setErreur(null);
    setEtat("lecture");
    try {
      const [r, q] = await Promise.all([req("POST", "/api/visio/import", { twenty_id: client.id, contenu: texte, type }), Q ? Promise.resolve(Q) : req("GET", "/api/visio/questionnaire")]);
      setQ(q);
      setSeance(r.seance);
      setKlockaId(r.client?.id || null);
      attendre(r.seance.id);
    } catch (e) { setErreur(e?.message || "Import impossible."); setEtat("saisie"); }
  };
  const ouvrirTexte = async () => {
    setVoirTexte((v) => !v);
    if (repliques || !seance) return;
    try { setRepliques((await req("GET", `/api/visio/seances/${seance.id}/transcription`)).repliques || []); } catch (e) { setErreur(e?.message || "Transcription introuvable."); }
  };
  const ranger = async () => {
    setErreur(null);
    setEtat("rangement");
    try {
      const r = await req("POST", `/api/visio/seances/${seance.id}/valider`, { actions: { twenty, mail: null, relance: null } });
      setRecu(r.recu || []);
      setKlockaId(r.client?.id || klockaId);
      setEtat("fait");
    } catch (e) { setErreur(e?.message || "Rangement impossible."); setEtat("resultat"); }
  };
  const abandonner = async () => {
    if (seance && etat === "resultat") await req("POST", `/api/visio/seances/${seance.id}/abandonner`, {}).catch(() => {});
    onFermer();
  };

  const fiche = seance?.fiche || {};
  const lignesFiche = (Q?.fiche || []).filter((f) => fiche[f.cle]?.valeur != null && lisible(fiche[f.cle].valeur) !== "");
  const titres = Object.fromEntries((Q?.sections || []).flatMap((s) => s.questions || []).map((q) => [q.code, q.titre]));
  const manquent = (seance?.a_completer || []).map((c) => titres[c]).filter(Boolean);
  const nomDe = (qui) => (qui === "client" ? client?.nom || "Client" : qui === "paul" ? "Klocka" : "");
  const occupe = etat === "lecture" || etat === "rangement";

  return createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-center p-4">
      <div className="absolute inset-0 bg-fond/70 backdrop-blur-[2px]" onClick={occupe ? undefined : etat === "resultat" ? undefined : onFermer} />
      <div role="dialog" aria-modal="true" aria-label="Importer un transcript" className="relative flex max-h-[90dvh] w-[680px] max-w-full flex-col overflow-hidden rounded-[18px] border border-trait bg-surface-pleine shadow-[0_18px_40px_rgb(0_0_0/0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-trait px-6 pb-4 pt-5">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] tracking-[.16em] text-brume">IMPORTER UN TRANSCRIPT</span>
            <span className="truncate text-[20px] text-encre">{client?.nom || "Choisissez le client"}</span>
          </div>
          <button type="button" onClick={etat === "resultat" ? abandonner : onFermer} disabled={occupe} aria-label="Fermer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre disabled:opacity-30" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
          {etat === "saisie" && !client && (
            <div className="flex flex-col gap-2">
              <label className="flex h-11 items-center gap-2.5 rounded-[12px] border border-trait px-3.5 focus-within:border-menthe">
                <Search className="h-4 w-4 flex-none text-ardoise" />
                <input value={cherche} onChange={(e) => setCherche(e.target.value)} autoFocus placeholder="Rechercher un client" aria-label="Rechercher un client"
                  className="w-full min-w-0 border-none bg-transparent p-0 text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
              </label>
              <div className="flex flex-col">
                {proches.map((c) => (
                  <button key={c.id} type="button" onClick={() => setClient(c)} className="flex h-11 items-center rounded-[10px] px-3 text-left text-[14.5px] text-encre hover:bg-relief" style={{ background: "transparent" }}>{c.nom}</button>
                ))}
                {!proches.length && <p className="m-0 px-3 py-2 text-[13.5px] text-brume">Aucun client à ce nom dans le tableau.</p>}
              </div>
            </div>
          )}

          {etat === "saisie" && client && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-0.5 rounded-full bg-rail-actif p-1" role="tablist" aria-label="Type d'appel">
                  {TYPES.map(([k, mot]) => (
                    <button key={k} type="button" role="tab" aria-selected={type === k} onClick={() => setType(k)}
                      className={`rounded-full px-4 py-2 text-[13.5px] ${type === k ? "bg-relief text-encre" : "text-ardoise hover:text-craie"}`} style={type === k ? undefined : { background: "transparent" }}>{mot}</button>
                  ))}
                </div>
                <button type="button" onClick={() => setClient(null)} className="ml-auto text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Changer de client</button>
              </div>
              <textarea value={texte} onChange={(e) => { setTexte(e.target.value); setFichier(null); }} rows={11} autoFocus
                placeholder={"Collez ici la transcription de l'appel.\nPaul : Bonjour…\nThomas Garnier : Bonjour…"}
                onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); lireFichier(e.dataTransfer.files?.[0]); }}
                className="w-full resize-y rounded-[12px] border border-trait bg-transparent p-4 text-[14px] leading-[1.55] text-encre outline-none placeholder:text-brume focus:border-menthe max-md:text-[16px]" />
              <div className="flex flex-wrap items-center gap-2.5">
                <button type="button" onClick={lire} disabled={texte.trim().length < 80} className={plein}>Lire l'appel</button>
                <button type="button" onClick={() => entree.current?.click()} className={`${contour} inline-flex items-center gap-2`} style={{ background: "transparent" }}><FileText className="h-4 w-4" />Choisir un fichier</button>
                <input ref={entree} type="file" accept=".txt,.vtt,.srt,.md,text/plain" className="hidden" onChange={(e) => lireFichier(e.target.files?.[0])} />
                <span className="text-[13px] text-ardoise">{fichier ? `${fichier} · ` : ""}{texte.trim() ? `${texte.trim().length.toLocaleString("fr-FR")} signes` : ".txt, .vtt ou .srt, ou glissé ici"}</span>
              </div>
              <p className="m-0 text-[13px] leading-[1.5] text-ardoise">Klocka lit l'appel comme après une visio : le résumé, la fiche et la transcription complète. Rien n'est rangé sur la fiche du client avant votre OK.</p>
            </div>
          )}

          {etat === "lecture" && <p className="m-0 flex items-center gap-2.5 py-6 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Klocka relit l'appel et prépare la fiche, une demi-minute environ…</p>}

          {["resultat", "rangement"].includes(etat) && seance && (
            <div className="flex flex-col gap-5">
              {seance.resume && <p className="m-0 text-[14.5px] leading-[1.6] text-encre">{seance.resume}</p>}
              {seance.type === "presentation" ? (
                <div className="flex flex-col">
                  <span className="pb-1.5 text-[11px] tracking-[.16em] text-brume">PROJETS PRÉSENTÉS</span>
                  {(seance.projets || []).map((p) => (
                    <div key={p.nom} className="flex flex-col gap-0.5 border-t border-trait py-2 text-[13.5px]">
                      <span className="text-encre">{p.nom} <span className="text-ardoise">· {p.avis}</span></span>
                      {p.ressenti && <span className="text-craie">{p.ressenti}</span>}
                    </div>
                  ))}
                  {!(seance.projets || []).length && <span className="text-[13.5px] text-ardoise">Aucun projet repéré dans l'appel.</span>}
                </div>
              ) : (
                <div className="flex flex-col">
                  <span className="pb-1.5 text-[11px] tracking-[.16em] text-brume">LA FICHE</span>
                  {lignesFiche.map((f) => (
                    <div key={f.cle} className="grid grid-cols-[170px_minmax(0,1fr)] gap-3 border-t border-trait py-2 text-[13.5px] max-md:grid-cols-1 max-md:gap-0.5">
                      <span className="text-ardoise">{f.libelle}</span>
                      <span className="text-encre">{lisible(fiche[f.cle].valeur)}</span>
                    </div>
                  ))}
                  {!lignesFiche.length && <span className="text-[13.5px] text-ardoise">Rien de sûr dans cet appel pour la fiche.</span>}
                  {manquent.length > 0 && <p className="m-0 pt-2 text-[13.5px] text-ardoise">À lui demander : {manquent.join(", ")}</p>}
                </div>
              )}

              <div className="flex flex-col">
                <button type="button" onClick={ouvrirTexte} aria-expanded={voirTexte} className="flex items-center justify-between gap-3 border-t border-trait py-2.5 text-left" style={{ background: "transparent" }}>
                  <span className="text-[11px] tracking-[.16em] text-brume">TRANSCRIPTION COMPLÈTE · {seance.repliques} RÉPLIQUE{seance.repliques > 1 ? "S" : ""}</span>
                  <ChevronDown className={`h-4 w-4 flex-none text-brume transition-transform ${voirTexte ? "rotate-180" : ""}`} />
                </button>
                {voirTexte && (
                  <div className="flex max-h-[340px] flex-col gap-2 overflow-y-auto rounded-[12px] border border-trait p-4 text-[13.5px] leading-[1.55] text-craie">
                    {!repliques && <Loader2 className="h-4 w-4 animate-spin text-ardoise" />}
                    {(repliques || []).map((r) => <p key={r.n} className="m-0">{nomDe(r.qui) && <span className="text-ardoise">{nomDe(r.qui)} : </span>}{r.texte}</p>)}
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-center gap-3 text-[14px] text-encre">
                <input type="checkbox" checked={twenty} onChange={(e) => setTwenty(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--k-menthe-rgb))]" />
                Mettre à jour sa ligne de Twenty CRM et y laisser la note de l'appel
              </label>
              <div className="flex flex-wrap gap-2.5">
                <button type="button" onClick={ranger} disabled={etat === "rangement"} className={`${plein} inline-flex items-center gap-2`}>{etat === "rangement" && <Loader2 className="h-4 w-4 animate-spin" />}Ranger sur sa fiche</button>
                <button type="button" onClick={abandonner} disabled={etat === "rangement"} className={contour} style={{ background: "transparent" }}>Ne rien garder</button>
              </div>
            </div>
          )}

          {etat === "fait" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col">
                {(recu || []).map((l) => (
                  <div key={l.cle} className="flex items-start gap-3 border-t border-trait py-2.5 text-[14px]">
                    <span className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full ${l.echec ? "bg-alerte/20 text-alerte" : "bg-menthe/20 text-menthe"}`}>{l.echec ? <X className="h-3 w-3" /> : <Check className="h-3 w-3" />}</span>
                    <span className="flex flex-col"><span className="text-encre">{l.nom}</span><span className="text-[13px] text-ardoise">{l.resultat}</span></span>
                  </div>
                ))}
              </div>
              <p className="m-0 text-[13.5px] text-ardoise">La transcription complète est gardée avec l'appel, dans « Appels » sur sa fiche client.</p>
              <div className="flex flex-wrap gap-2.5">
                {klockaId && onFiche && <button type="button" onClick={() => onFiche(klockaId)} className={plein}>Ouvrir sa fiche client</button>}
                <button type="button" onClick={onFermer} className={contour} style={{ background: "transparent" }}>Fermer</button>
              </div>
            </div>
          )}

          {erreur && <p className="m-0 text-[13.5px] text-alerte">{erreur}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
