import React, { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Loader2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { EN_APERCU } from "@/lib/apercu";

// Préparer la signature d'une offre (8 déc. 2026, Jules) : on vérifie le nom et le mail de l'acquéreur, puis l'extension
// ouvre Yousign et y met la lettre, le signataire et la case. Rien n'est envoyé : la personne relit et envoie elle-même.
// Ouverte par « Envoyer à Yousign », par le chat (« klocka:signer ») ou par l'extension (« ?signer= »). Posée par le Layout.

/** L'extension Klocka est là et sait préparer Yousign (extensions/klocka/relais.js le dit sur la page). */
export const extensionPrete = () => typeof document !== "undefined" && document.documentElement.dataset.klockaYousign === "1";

const demanderYousign = (loi_id, signataire) => window.postMessage({ klocka: "yousign:preparer", loi_id, signataire }, window.location.origin);

const champ = "h-11 w-full rounded-[12px] border border-trait bg-surface px-3.5 text-[15px] text-encre outline-none placeholder:text-brume focus:border-bord-vif";

export default function Signature() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [loi, setLoi] = useState(null);
  const [d, setD] = useState(null);
  const [f, setF] = useState({ prenom: "", nom: "", email: "" });
  const [etat, setEtat] = useState(null);
  const [erreur, setErreur] = useState(null);
  const demande = useRef(null);
  const aLaMain = useRef(null);

  useEffect(() => {
    if (EN_APERCU) return undefined;
    const ouvrir = (e) => {
      const id = e.detail?.loi_id;
      if (!id) return;
      demande.current = id;
      const main = e.detail.aLaMain;
      aLaMain.current = typeof main === "function" ? main : null;
      setLoi(id); setD(null); setErreur(null); setEtat(null); setF({ prenom: "", nom: "", email: "" });
      base44.request("GET", `/api/offres/${encodeURIComponent(id)}/signataire`)
        .then((r) => { if (demande.current !== id) return; setD(r); const s = { prenom: r.prenom || "", nom: r.nom || "", email: r.mails?.length === 1 ? r.mails[0].email : "" };
          setF(s);
          // Un seul mail au CRM pour ce nom entier : Klocka prend la main tout de suite (8 déc. 2026, Jules) ; le mail se relit à la fin.
          if (s.prenom && s.nom && s.email && extensionPrete()) { setEtat("ouvre"); demanderYousign(id, s); }
        })
        .catch((x) => { if (demande.current === id) setErreur(x?.message || "L'offre ne s'ouvre pas."); });
    };
    window.addEventListener("klocka:signer", ouvrir);
    return () => window.removeEventListener("klocka:signer", ouvrir);
  }, []);

  useEffect(() => {
    const id = EN_APERCU ? null : new URLSearchParams(search).get("signer");
    if (!id) return;
    const reste = new URLSearchParams(search);
    reste.delete("signer");
    navigate({ pathname, search: reste.toString() }, { replace: true });
    window.dispatchEvent(new CustomEvent("klocka:signer", { detail: { loi_id: id } }));
  }, [pathname, search, navigate]);

  // La réponse de l'extension : Yousign est ouvert, ou ce qui l'en empêche.
  useEffect(() => {
    const entendre = (e) => {
      if (e.source !== window || e.origin !== window.location.origin || e.data?.klocka !== "yousign:reponse") return;
      if (e.data.error) { setEtat(null); setErreur(e.data.error); } else setLoi(null);
    };
    window.addEventListener("message", entendre);
    return () => window.removeEventListener("message", entendre);
  }, []);

  useEffect(() => {
    if (!loi) return undefined;
    const echap = (e) => { if (e.key === "Escape") setLoi(null); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [loi]);

  if (!loi) return null;
  const pret = extensionPrete();
  const complet = f.prenom.trim() && f.nom.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim());
  const preparer = (e) => {
    e.preventDefault();
    if (!complet || etat) return;
    setErreur(null); setEtat("ouvre");
    demanderYousign(loi, { prenom: f.prenom.trim(), nom: f.nom.trim(), email: f.email.trim() });
  };
  return (
    <div className="fixed inset-0 z-[110] grid place-items-center bg-fond/60 p-4 backdrop-blur-sm duration-200 animate-in fade-in-0" onMouseDown={(e) => { if (e.target === e.currentTarget) setLoi(null); }}>
      <form onSubmit={preparer} role="dialog" aria-modal="true" aria-label="Préparer la signature" className="w-full max-w-[460px] rounded-[22px] border border-trait bg-surface-pleine p-6 shadow-[0_24px_60px_rgb(0_0_0/0.18)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="m-0 font-titre text-[22px] font-medium leading-7 text-encre">{etat ? "J'ouvre Yousign" : "Qui signe\u00a0?"}</h2>
            {d?.adresse && <p className="m-0 mt-1 truncate text-[14px] text-ardoise">{d.adresse}</p>}
          </div>
          <button type="button" onClick={() => setLoi(null)} aria-label="Fermer" className="grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
        </div>
        {!pret ? (
          <div className="mt-5">
            <p className="m-0 text-[15px] leading-[1.5] text-craie">Pour que Klocka remplisse Yousign, il faut l'extension Klocka 1.10 dans ce navigateur. Charge-la, puis recharge cette page.</p>
            {aLaMain.current && (
              <button type="button" onClick={() => { const f0 = aLaMain.current; setLoi(null); f0(); }} className="k-btn k-btn--verre mt-5 w-full justify-center text-encre">Continuer à la main</button>
            )}
          </div>
        ) : !d && !erreur ? (
          <p className="m-0 mt-6 flex items-center gap-2.5 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" />Je cherche son mail dans le CRM</p>
        ) : d ? (
          <div className="mt-5 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <input className={champ} aria-label="Prénom" placeholder="Prénom" value={f.prenom} onChange={(e) => setF({ ...f, prenom: e.target.value })} />
              <input className={champ} aria-label="Nom" placeholder="Nom" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} />
            </div>
            <input className={champ} type="email" aria-label="Adresse mail" placeholder="Son adresse mail" autoFocus={!f.email} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            {d.mails?.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {d.mails.map((m) => <button key={m.email} type="button" onClick={() => setF({ ...f, email: m.email })} className="rounded-full bg-ctl px-3 py-1.5 text-[13px] text-encre">{m.email}</button>)}
              </div>
            )}
            <p className="m-0 text-[13px] leading-[1.45] text-ardoise">
              {d.mails?.length === 1 ? `Trouvé dans le CRM (${[d.mails[0].tableau, d.mails[0].fiche].filter(Boolean).join(", ")}). Vérifie-le.` : d.mails?.length ? "Plusieurs mails dans le CRM : choisis le bon." : "Pas de mail dans le CRM pour ce nom : écris-le."}
            </p>
          </div>
        ) : null}
        {erreur && <p role="alert" className="m-0 mt-4 text-[14px] leading-[1.45] text-alerte">{erreur}</p>}
        {pret && d && (
          <>
            <button type="submit" disabled={!complet || !!etat} className="k-btn k-btn--principal mt-6 w-full justify-center disabled:opacity-40">
              {etat ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Préparer dans Yousign
            </button>
            <p className="m-0 mt-3 text-center text-[13px] text-ardoise">Rien n'est envoyé : tu relis et tu envoies toi-même.</p>
          </>
        )}
      </form>
    </div>
  );
}
