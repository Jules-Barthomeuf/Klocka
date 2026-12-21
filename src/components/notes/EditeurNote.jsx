import React, { useCallback, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import ProposerAFaire from "@/components/notes/ProposerAFaire";

/**
 * Une note libre : un champ et rien d'autre, sans mise en forme. Elle s'enregistre une seconde après la
 * dernière frappe, et tout de suite si on la quitte. Une note neuve (`note` null) ne se crée qu'à la première frappe.
 * Le parent la monte avec une `key` par note.
 */
export default function EditeurNote({ note, onEnregistree, supprimees }) {
  const [titre, setTitre] = useState(note?.titre || "");
  const [texte, setTexte] = useState(note?.texte || "");
  const [etat, setEtat] = useState("");
  const champ = useRef(null);
  const id = useRef(note?.id || null);
  const maj = useRef(note?.maj_le || null);
  const courant = useRef({ titre: note?.titre || "", texte: note?.texte || "" });
  const garde = useRef(courant.current);
  const file = useRef(Promise.resolve());
  courant.current = { titre, texte };

  // Les envois se suivent un par un : deux frappes rapprochées ne créent pas deux notes, et le dernier texte gagne.
  const enregistrer = useCallback(() => {
    file.current = file.current.then(async () => {
      const corps = courant.current;
      if (supprimees.has(id.current) || (corps.titre === garde.current.titre && corps.texte === garde.current.texte)) return;
      if (!id.current && !corps.titre.trim() && !corps.texte.trim()) return;
      setEtat("Enregistrement…");
      try {
        const r = id.current ? await base44.request("PUT", `/api/notes/${id.current}`, { body: corps }) : await base44.request("POST", "/api/notes", { body: corps });
        id.current = r.id;
        maj.current = r.maj_le;
        garde.current = corps;
        setEtat("Enregistrée");
        onEnregistree(r);
      } catch (e) {
        setEtat("Pas enregistrée");
        toast.error(e?.message || "La note n'a pas été enregistrée.");
      }
    });
    return file.current;
  }, [onEnregistree, supprimees]);
  const envoyer = useRef(enregistrer);
  envoyer.current = enregistrer;

  useEffect(() => {
    if (titre === garde.current.titre && texte === garde.current.texte) return undefined;
    const t = setTimeout(() => envoyer.current(), 1000);
    return () => clearTimeout(t);
  }, [titre, texte]);
  // Quitter la note, la page ou l'onglet n'attend pas la seconde.
  useEffect(() => {
    const cachee = () => { if (document.visibilityState === "hidden") envoyer.current(); };
    document.addEventListener("visibilitychange", cachee);
    return () => { document.removeEventListener("visibilitychange", cachee); envoyer.current(); };
  }, []);
  // La même note écrite ailleurs entre-temps (la colonne de l'assistant, un autre onglet) : son texte arrive, sauf si une
  // frappe attend ici.
  useEffect(() => {
    if (!note?.maj_le || !maj.current || note.maj_le <= maj.current) return;
    if (courant.current.titre !== garde.current.titre || courant.current.texte !== garde.current.texte) return;
    maj.current = note.maj_le;
    garde.current = { titre: note.titre, texte: note.texte };
    setTitre(note.titre);
    setTexte(note.texte);
  }, [note?.maj_le]);
  useEffect(() => { if (window.matchMedia("(min-width: 768px)").matches) champ.current?.focus(); }, []);

  const sansTitre = !note?.titre && !titre;
  return (
    <section aria-label="La note ouverte" className="flex min-h-0 w-full max-w-[820px] flex-1 flex-col">
      <p className="sr-only" role="status">{etat}</p>
      {/* Le titre ne se montre que pour une note qui en a déjà un ; sinon, la première ligne sert de nom. */}
      {!sansTitre && <input value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Titre" aria-label="Le titre" maxLength={200}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); champ.current?.focus(); champ.current?.setSelectionRange(0, 0); } }}
        className="w-full flex-none border-0 bg-transparent p-0 pb-3 font-titre text-[24px] text-encre outline-none placeholder:text-brume" style={{ background: "transparent" }} />}
      <textarea ref={champ} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Écris ce que tu veux" aria-label="La note" maxLength={60000}
        className="block min-h-0 w-full flex-1 resize-none border-0 bg-transparent p-0 pb-8 text-[17px] leading-[1.65] text-encre outline-none [scrollbar-width:none] placeholder:text-brume" style={{ background: "transparent" }} />
      <ProposerAFaire texte={texte} className="w-full flex-none pb-5" />
    </section>
  );
}
