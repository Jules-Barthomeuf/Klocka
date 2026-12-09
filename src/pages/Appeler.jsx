import React, { useEffect } from "react";
import { Phone } from "lucide-react";
import { BoutonRecevoirAppels } from "@/components/RecevoirAppels";

// L'appel qui arrive sur le portable (9 déc. 2026) : le tap sur la notification ouvre cette page, qui lance l'appel du
// téléphone tout de suite (l'iPhone demande « Appeler … ? ») ; le grand bouton refait le geste. Sans numéro, la page sert à
// relier le téléphone (« Recevoir les appels sur ce téléphone »). Hors menu, sans la barre de l'application.
const propre = (t) => String(t || "").replace(/[^\d+]/g, "");

export default function Appeler() {
  const p = new URLSearchParams(window.location.search);
  const tel = propre(p.get("tel"));
  const qui = String(p.get("qui") || "").slice(0, 120);
  useEffect(() => { if (tel) window.location.href = `tel:${tel}`; }, [tel]);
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
