import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { CadreEpingle } from "@/components/dashboard/CadreEpingle";
import { base44 } from "@/api/base44Client";
import { ArrowLeft } from "lucide-react";
import { toast } from "@/components/ui/avis";

// Le Brouillon (27 nov. 2026, Jules, après l'analyse des notes de Maxime : « je pense qu'il faut qu'on rajoute un truc
// comme ça ; test ») : une page de texte libre, privée, qui se garde, à côté de « Fiches » et « À faire ». On y écrit
// ses messages petit à petit et ses notes en vrac, comme dans l'onglet de notes du téléphone. Deux gestes :
// - « Copier » : le passage sélectionné (sinon tout) va dans le presse-papiers ; « Envoyé » le range comme un message
//   déjà parti, qui entre dans l'historique de la fiche à l'accord ;
// - (« Ranger » et « Remettre » retirés le 28 nov. 2026.)
// Renommé « Note » à l'écran le 28 nov. 2026 (Jules). Depuis le 28 nov. 2026 (Jules : « Brouillon, Fiches et À faire marchent pareil ») : un panneau épinglé à droite du
// chat (voir CadreEpingle.jsx). Le soir même (Jules : « ranger et privé, ça sert à rien ; remettre ce qui a été rangé,
// ça sert à rien ») : plus que Copier, puis Envoyé.

const RANGER = "klocka:ranger-brouillon";

export default function ListeBrouillon() {
  const champ = useRef(null);
  const qc = useQueryClient();
  const { data, isFetched } = useQuery({ queryKey: ["brouillon"], queryFn: () => base44.request("GET", "/api/fiche-dossier/brouillon"), staleTime: 30_000, retry: false });
  const [texte, setTexte] = useState("");
  const [charge, setCharge] = useState(false);
  // Après « Copier » : le passage copié, en attente de « Envoyé » ou « Pas encore ».
  const [copie, setCopie] = useState(null);
  // Les notes de tout le monde (1er déc. 2026, Jules : « que je puisse voir les notes de tout le monde ») : en lecture,
  // pour qui gère les accès (`voir_tous`).
  const [tous, setTous] = useState(false);
  const [lue, setLue] = useState(null); // la personne dont on lit la note
  const quand = (iso) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  const notesTous = useQuery({ queryKey: ["brouillon-tous"], queryFn: () => base44.request("GET", "/api/fiche-dossier/brouillon/tous"), enabled: tous && !!data?.voir_tous, refetchInterval: tous ? 30_000 : false });
  const garde = useRef("");
  useEffect(() => {
    if (!isFetched || charge) return;
    setTexte(data?.texte || "");
    garde.current = data?.texte || "";
    setCharge(true);
  }, [isFetched]);

  const enregistrer = async (corps) => {
    try {
      const r = await base44.request("PUT", "/api/fiche-dossier/brouillon", { body: corps });
      garde.current = r.texte;
      qc.setQueryData(["brouillon"], (d) => ({ ...(d || {}), ...r }));
    } catch (e) {
      toast.error(e?.message || "Le brouillon n'a pas été enregistré.");
    }
  };
  // Une seconde après la dernière frappe.
  useEffect(() => {
    if (!charge || texte === garde.current) return undefined;
    const t = setTimeout(() => enregistrer({ texte }), 1000);
    return () => clearTimeout(t);
  }, [texte, charge]);

  useEffect(() => { const t = setTimeout(() => champ.current?.focus(), 50); return () => clearTimeout(t); }, []);

  // « Je le mets dans À faire ? » (2 déc. 2026, Jules : « on met nos notes et ça va dans À faire ; une fois qu'on a écrit
  // la note, je le mets en rappel pour que vous n'oubliiez pas ? Oui Non ») : six secondes après la dernière frappe, le
  // dernier paragraphe écrit est proposé, une fois ; Oui le pose dans À faire, Non ne le redemande plus.
  const [proposition, setProposition] = useState(null);
  const [envoiAFaire, setEnvoiAFaire] = useState(false);
  const longueurAvant = useRef(null);
  const traites = useRef(null);
  if (traites.current === null) { try { traites.current = new Set(JSON.parse(localStorage.getItem("klocka.note.traites") || "[]")); } catch { traites.current = new Set(); } }
  const marquer = (t) => {
    traites.current.add(t);
    try { localStorage.setItem("klocka.note.traites", JSON.stringify([...traites.current].slice(-80))); } catch { /* sans mémoire */ }
  };
  useEffect(() => {
    if (!charge || tous) return undefined;
    const avant = longueurAvant.current;
    longueurAvant.current = texte.length;
    if (avant === null || texte.length <= avant) return undefined;
    const t = setTimeout(() => {
      const blocs = texte.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
      let dernier = blocs[blocs.length - 1] || "";
      if (dernier.length > 300) dernier = dernier.split("\n").map((x) => x.trim()).filter(Boolean).pop() || "";
      if (dernier.length >= 12 && !traites.current.has(dernier)) setProposition(dernier);
    }, 6000);
    return () => clearTimeout(t);
  }, [texte, charge, tous]);
  const repondre = async (oui) => {
    const p = proposition;
    setProposition(null);
    if (!p) return;
    marquer(p);
    if (!oui) return;
    setEnvoiAFaire(true);
    try {
      const r = await base44.request("POST", "/api/fiche-dossier/a-faire", { body: { texte: p } });
      toast.success(`Dans À faire : ${r.action?.titre || "noté"}${r.fiche?.nom ? `, sur ${r.fiche.nom}` : ""}`);
      qc.invalidateQueries({ queryKey: ["fiche-dossier-mes-actions"] });
    } catch (e) {
      toast.error(e?.message || "Pas mis dans À faire.");
    } finally {
      setEnvoiAFaire(false);
    }
  };

  // Le passage visé : la sélection, sinon tout le texte.
  const passage = () => {
    const el = champ.current;
    const debut = el?.selectionStart ?? 0;
    const fin = el?.selectionEnd ?? 0;
    if (el && fin > debut && texte.slice(debut, fin).trim()) return { debut, fin, texte: texte.slice(debut, fin).trim() };
    return { debut: 0, fin: texte.length, texte: texte.trim() };
  };
  const copier = async () => {
    const p = passage();
    if (!p.texte) return;
    try { await navigator.clipboard.writeText(p.texte); } catch {
      // Sans accès au presse-papiers : le passage sélectionné dans la page, copié à l'ancienne.
      const el = champ.current;
      let ok = false;
      try { if (el) { el.focus(); el.setSelectionRange(p.debut, p.fin); ok = document.execCommand("copy"); } } catch { ok = false; }
      if (!ok) { toast.error("Le presse-papiers a refusé la copie."); return; }
    }
    setCopie(p);
  };
  // « Envoyé » : le passage part au chat, rangé comme un message déjà parti, et quitte la page.
  const ranger = (p, envoye = false) => {
    if (!p?.texte) return;
    window.dispatchEvent(new CustomEvent(RANGER, { detail: { texte: p.texte, envoye } }));
    const reste = `${texte.slice(0, p.debut)}${texte.slice(p.fin)}`.replace(/\n{3,}/g, "\n\n").trim();
    setTexte(reste);
    garde.current = reste;
    enregistrer({ texte: reste, dernier_range: { texte: p.texte, envoye } });
    setCopie(null);
  };

  const plein = texte.trim().length > 0;
  return (
    // « Copier » en haut, à gauche de la croix ; plus de ligne ni de bouton en bas (28 nov. 2026, Jules). Le mot qui suit une
    // copie (« Pas encore » / « Envoyé ») reste sous la carte.
    <CadreEpingle titre="Note"
      actions={(
        <>
        {data?.voir_tous && (
          <div className="inline-flex h-9 items-center rounded-full bg-barre-relief p-1 text-[13px]" role="group" aria-label="Quelles notes">
            {[[false, "Ma note"], [true, "Tout le monde"]].map(([v, mot]) => (
              <button key={mot} type="button" onClick={() => { setTous(v); setLue(null); }} aria-pressed={tous === v}
                className={`h-7 rounded-full px-3 transition-colors ${tous === v ? "bg-rail-actif text-encre" : "text-ardoise hover:text-encre"}`} style={tous === v ? undefined : { background: "transparent" }}>{mot}</button>
            ))}
          </div>
        )}
        {!tous && <button type="button" onClick={copier} disabled={!plein}
          className="inline-flex h-9 items-center rounded-full bg-barre-relief px-4 text-[13px] text-craie transition-colors duration-200 hover:bg-rail-actif hover:text-encre disabled:opacity-40">
          Copier
        </button>}
        </>
      )}
      pied={(
        <>
          {proposition && !tous && !copie && (
            <div className="px-6 pb-4">
              <p className="m-0 text-[13px] leading-[1.45] text-craie">« {proposition.length > 90 ? `${proposition.slice(0, 90)}…` : proposition} » : je le mets dans À faire pour ne pas l'oublier ?</p>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => repondre(false)} className="h-8 rounded-full px-3 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Non</button>
                <button type="button" onClick={() => repondre(true)} disabled={envoiAFaire} className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-60">Oui</button>
              </div>
            </div>
          )}
          {copie && (
            <div className="px-6 pb-4">
              <p className="m-0 text-[13px] leading-[1.45] text-craie">Copié. Une fois envoyé, il va dans l'historique de sa fiche.</p>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setCopie(null)} className="h-8 rounded-full px-3 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Pas encore</button>
                <button type="button" onClick={() => ranger(copie, true)} className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe hover:bg-menthe-survol">Envoyé</button>
              </div>
            </div>
          )}
        </>
      )}>
      {/* La note dans une carte grise arrondie, comme les blocs des Fiches et de À faire (28 nov. 2026, Jules : « mets une
          card derrière Notes »). */}
      {tous ? (
        // Comme l'Historique (2 déc. 2026, Jules : « comme historique mais pour les notes ») : une ligne par personne, la
        // plus récente en haut ; un clic ouvre sa note, en lecture.
        <div className="mx-4 mb-4 mt-1 min-h-0 flex-1 overflow-y-auto">
          {notesTous.isLoading ? <p className="m-0 px-2 py-4 text-[13.5px] text-ardoise">Les notes de l'équipe…</p>
            : !(notesTous.data?.notes || []).length ? <p className="m-0 px-2 py-4 text-[13.5px] text-brume">Personne n'a encore écrit de note.</p>
            : lue ? (() => {
              const n = notesTous.data.notes.find((x) => x.par === lue);
              if (!n) return null;
              return (
                <section className="k-voile-carte rounded-[16px] px-5 py-4">
                  <button type="button" onClick={() => setLue(null)} className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
                    <ArrowLeft className="h-3.5 w-3.5" /> Toutes les notes
                  </button>
                  <p className="m-0 flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="truncate text-encre">{n.nom}</span>
                    <span className="flex-none tabular-nums text-brume">{quand(n.maj_le)}</span>
                  </p>
                  <p className="m-0 mt-2 whitespace-pre-wrap text-[14px] leading-[1.6] text-craie">{n.texte}</p>
                </section>
              );
            })() : (
              <ul className="m-0 list-none space-y-1 p-0">
                {notesTous.data.notes.map((n) => (
                  <li key={n.par}>
                    <button type="button" onClick={() => setLue(n.par)} className="w-full rounded-[12px] px-3 py-2.5 text-left transition-colors hover:bg-barre" style={{ background: "transparent" }}>
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-[14px] text-encre">{n.nom}</span>
                        <span className="flex-none text-[12.5px] tabular-nums text-brume">{quand(n.maj_le)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[13px] leading-[1.45] text-ardoise">{n.texte.trim().split("\n").filter(Boolean).slice(-2).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </div>
      ) : (
      <div className="k-voile-carte mx-4 mb-4 mt-1 flex min-h-0 flex-1 flex-col rounded-[16px]">
        <textarea ref={champ} value={texte} onChange={(e) => setTexte(e.target.value)} disabled={!charge}
          placeholder="À vous maintenant"
          aria-label="La note"
          className="block min-h-0 w-full flex-1 resize-none rounded-[16px] border-0 bg-transparent px-5 py-4 text-[14.5px] leading-[1.6] text-encre outline-none placeholder:text-brume disabled:opacity-50 max-md:text-[16px]" style={{ background: "transparent" }} />
      </div>
      )}
    </CadreEpingle>
  );
}
