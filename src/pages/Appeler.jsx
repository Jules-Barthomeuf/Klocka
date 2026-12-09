import React, { useEffect, useState } from "react";
import { Check, Copy, MessageSquare, Phone } from "lucide-react";
import { BoutonRecevoirAppels } from "@/components/RecevoirAppels";

// L'appel qui arrive sur le portable (9 déc. 2026) : le tap sur la notification ouvre cette page, qui lance l'appel du
// téléphone tout de suite (l'iPhone demande « Appeler … ? ») ; le grand bouton refait le geste. Sans numéro, la page sert à
// relier le téléphone (« Recevoir les appels sur ce téléphone »). Hors menu, sans la barre de l'application.
const propre = (t) => String(t || "").replace(/[^\d+]/g, "");

// Le SMS déjà écrit (9 déc. 2026, Jules : « un tap ouvre le SMS déjà rempli au bon numéro ; sinon, copier le message »).
// L'iPhone lit « sms:numéro&body= », Android « sms:numéro?body= ».
const lienSms = (tel, texte) => `sms:${tel}${/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(texte)}`;

function Sms({ tel, qui, texte }) {
  const [copie, setCopie] = useState(false);
  useEffect(() => { if (tel && texte) window.location.href = lienSms(tel, texte); }, [tel, texte]);
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); setCopie(true); setTimeout(() => setCopie(false), 2000); } catch { setCopie(false); }
  };
  return (
    <>
      <div>
        <p className="m-0 text-[15px] text-ardoise">Vos coordonnées pour {qui || "l'agent"}</p>
        <p className="m-0 mt-1 font-titre text-[26px] font-medium tracking-[-0.01em] text-encre tabular-nums">{tel.replace(/^\+33/, "0").replace(/(\d{2})(?=\d)/g, "$1 ")}</p>
      </div>
      <p className="m-0 max-w-[34ch] select-text whitespace-pre-line rounded-bloc bg-surface px-4 py-3 text-left text-[15px] leading-[1.5] text-encre">{texte}</p>
      <div className="flex flex-col items-center gap-3">
        <a href={lienSms(tel, texte)} className="inline-flex h-14 items-center gap-2 rounded-full bg-menthe px-8 text-[17px] text-sur-menthe no-underline">
          <MessageSquare className="h-5 w-5" strokeWidth={1.8} />Ouvrir dans Messages
        </a>
        <button type="button" onClick={copier} className="inline-flex h-11 items-center gap-2 rounded-full px-5 text-[15px] text-craie" style={{ background: "transparent" }}>
          {copie ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copie ? "Copié" : "Copier le message"}
        </button>
      </div>
    </>
  );
}

export default function Appeler() {
  const p = new URLSearchParams(window.location.search);
  const tel = propre(p.get("tel"));
  const qui = String(p.get("qui") || "").slice(0, 120);
  const sms = p.get("sms") === "1";
  const texte = String(p.get("texte") || "").slice(0, 1000);
  useEffect(() => { if (tel && !sms) window.location.href = `tel:${tel}`; }, [tel, sms]);
  if (tel && sms) return <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 px-6 text-center" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}><Sms tel={tel} qui={qui} texte={texte} /></div>;
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 px-6 text-center" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      {tel ? (
        <>
          <div>
            {qui && <p className="m-0 text-[15px] text-ardoise">{qui}</p>}
            <p className="m-0 mt-1 font-titre text-[34px] font-medium tracking-[-0.01em] text-encre tabular-nums">{tel.replace(/^\+33/, "0").replace(/(\d{2})(?=\d)/g, "$1 ")}</p>
          </div>
          <a href={`tel:${tel}`} className="inline-flex h-14 items-center gap-2 rounded-full bg-menthe px-8 text-[17px] text-sur-menthe no-underline">
            <Phone className="h-5 w-5" strokeWidth={1.8} />Appeler
          </a>
          <p className="m-0 max-w-[32ch] text-[14px] text-ardoise">Mets le haut-parleur : l'ordinateur enregistre l'appel, comme d'habitude.</p>
        </>
      ) : (
        <>
          <p className="m-0 max-w-[30ch] font-titre text-[24px] font-medium text-encre">Les appels sur ce téléphone</p>
          <BoutonRecevoirAppels />
        </>
      )}
    </div>
  );
}
