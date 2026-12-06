import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useCurrentUser } from "@/components/hooks/useCurrentUser";
import Deck from "@/components/presentations/Deck";
import EditeurPresentation from "@/components/presentations/EditeurPresentation";
import { NoteDesign } from "@/components/presentations/ChatClient";
import ChatDashboard from "@/components/dashboard/ChatDashboard";
import { useQueryClient } from "@tanstack/react-query";
import Chargement from "@/components/ui/Chargement";
import ApercuPdf from "@/components/presentations/ApercuPdf";
import { ArrowRight, Download, Play } from "lucide-react";

// Présentations, côté client (13 oct. 2026, Jules) : les dossiers bancaires
// que l'équipe Klocka lui a envoyés. Une présentation ouverte prend toute la
// page : depuis le 16 oct. 2026 (Jules), le même écran que l'équipe, le chat d'AK
// à gauche et l'éditeur à droite (édition, lecture, sources, plein écran), et en
// bas à droite la note du design, en étoiles, qui arrive dans le Feedback ;
// ses retouches enregistrées d'elles-mêmes, et « Une question » qui arrive dans
// le Feedback de l'équipe. L'équipe, en vue client, les voit toutes dès leur
// création, avec leurs destinataires ou « pas encore envoyée ». La liste : la
// première diapositive en grand, un clic l'ouvre (13 oct. 2026, Jules).

export default function MesPresentations() {
  const [params, setParams] = useSearchParams();
  const ouverte = params.get("presentation");
  const ouvrir = (id) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set("presentation", id); else n.delete("presentation"); return n; });
  const { data: user } = useCurrentUser();
  const equipe = user?.role === "admin";
  const { data, isLoading } = useQuery({ queryKey: ["presentations-client"], queryFn: () => base44.request("GET", "/api/client/presentations") });
  const presentations = data?.presentations || [];

  // Ouverte, elle prend l'écran entier : la barre latérale s'efface, comme pour un éditeur.
  useEffect(() => {
    if (!ouverte) return undefined;
    document.documentElement.classList.add("k-sans-barre");
    return () => document.documentElement.classList.remove("k-sans-barre");
  }, [ouverte]);

  if (ouverte) return <VueClient id={ouverte} onFermer={() => ouvrir(null)} />;

  // La page à la maquette Présentations (5 déc. 2026, Jules) : le titre et sa phrase à gauche ; la dernière présentation
  // en grand (la diapositive choisie dans un cadre `k-card`, les miniatures dessous), et à droite sa carte : « Prête à
  // présenter », le nom, préparée par, mise à jour, diapositives, chiffres sourcés, puis « Présenter » et « Télécharger en
  // PDF ». Pas d'« Envoyer à la banque » (Jules). Les autres présentations, s'il y en a, en lignes dessous.
  const [premiere, ...autres] = presentations;
  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 py-6 md:px-10 md:py-9">
      <header className="max-w-[640px]">
        <h1 className="k-titre-page m-0 text-encre">Vos présentations</h1>
        <p className="m-0 mt-2 text-[15px] leading-[1.6] text-ardoise">Les dossiers de financement préparés par Klocka : relisez-les, vérifiez chaque chiffre et présentez-les depuis l'application.</p>
      </header>
      <div className="mt-8">
        {isLoading ? (
          <Chargement taille="grand" />
        ) : !presentations.length ? (
          <p className="k-card m-0 px-7 py-10 text-center text-[14px] text-ardoise">{equipe ? "Aucune présentation pour l'instant : elles apparaissent ici dès leur création." : "Aucune présentation pour l'instant : Klocka vous l'enverra ici dès qu'elle sera prête."}</p>
        ) : (
          <>
            <PresentationEnAvant p={premiere} equipe={equipe} onOuvrir={() => ouvrir(premiere.id)} />
            {autres.length > 0 && (
              <section className="mt-10 flex flex-col gap-3">
                <h2 className="k-section-titre px-1">Les autres présentations</h2>
                <div className="k-card">
                  {autres.map((x, i) => (
                    <button key={x.id} type="button" onClick={() => ouvrir(x.id)} className={`flex w-full items-center gap-4 px-[22px] py-4 text-left transition-colors hover:bg-encre/[0.03] ${i ? "border-t border-trait" : ""}`} style={{ background: "transparent" }}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] text-encre">{x.titre}</span>
                        <span className="block truncate text-[13px] text-ardoise">{[x.adresse, `${x.diapos} diapositive${x.diapos > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 flex-none text-ardoise" />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Le nom court d'une diapositive, sous sa miniature.
const NOM_DIAPO = { couverture: "Couverture", sommaire: "Sommaire", ville: "La ville", emplacement: "L'emplacement", quartier: "Le quartier", local: "Le local", photos: "Photos", bail: "Le bail", enseignes: "Enseignes", marche: "Le marché", projection: "Projection", revenus: "Revenus", conditions: "Conditions", porteur: "Le porteur", structuration: "Structuration", merci: "Merci" };
const jourCourt = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—");
const prenomDe = (email) => { const t = String(email || "").split("@")[0].split(/[._-]/)[0]; return t ? t[0].toUpperCase() + t.slice(1) : "Klocka"; };

/** Une diapositive dessinée à sa place, en lecture, mise à l'échelle de sa boîte. */
function Diapo({ d }) {
  return (
    <div className="pb-apercu pointer-events-none absolute inset-0">
      <Deck diapos={[d]} courante={d.id} onCourante={() => {}} mode="lecture" relief={0} onChange={() => {}} onPhoto={() => {}} />
    </div>
  );
}

function PresentationEnAvant({ p, equipe, onOuvrir }) {
  const { data } = useQuery({ queryKey: ["presentation-client-apercu", p.id], queryFn: () => base44.request("GET", `/api/client/presentations/${p.id}`), staleTime: 60_000 });
  const diapos = (data?.diapos || []).filter((d) => !d.masquee);
  const [vue, setVue] = useState(null);
  const [pdf, setPdf] = useState(false);
  const montree = diapos.find((d) => d.id === vue) || p.premiere || diapos[0] || null;
  const sources = Object.values(data?.sources_champs || {}).reduce((n, c) => n + Object.keys(c || {}).length, 0);
  const lignes = [
    ["Préparée par", prenomDe(p.cree_par)],
    ["Mise à jour", jourCourt(p.maj_le || p.cree_le)],
    ["Diapositives", String(p.diapos)],
    ...(sources ? [["Chiffres sourcés", String(sources)]] : []),
    ...(equipe ? [["Envoyée à", p.envoye_a?.length ? p.envoye_a.join(", ") : "pas encore"]] : []),
  ];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <button type="button" onClick={onOuvrir} aria-label={`Ouvrir ${p.titre}`} className="k-card group block w-full p-2 text-left transition-colors hover:bg-encre/[0.03]" style={{ padding: 8 }}>
          <span className="relative block aspect-[16/9] w-full overflow-hidden rounded-[20px] bg-rail">
            {montree ? <Diapo key={montree.id} d={montree} /> : <span className="grid h-full place-items-center text-[14px] text-brume">{p.titre}</span>}
          </span>
        </button>
        {diapos.length > 1 && (
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
            {diapos.map((d) => {
              const ici = montree?.id === d.id;
              return (
                <button key={d.id} type="button" onClick={() => setVue(d.id)} className="group flex w-[132px] flex-none flex-col gap-1.5 text-left" style={{ background: "transparent" }}>
                  <span className={`relative block aspect-[16/9] w-full overflow-hidden rounded-[10px] bg-rail transition-[box-shadow,opacity] ${ici ? "shadow-[0_0_0_2px_var(--k-ink)]" : "opacity-70 group-hover:opacity-100"}`}>
                    <Diapo d={d} />
                  </span>
                  <span className={`truncate text-[13px] ${ici ? "text-encre" : "text-ardoise"}`}>{NOM_DIAPO[d.id] || d.titre || "Diapositive"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <aside className="k-card flex flex-col gap-5 p-5">
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-pos/15 px-3 py-1 text-[13px] text-pos"><span className="h-1.5 w-1.5 rounded-full bg-pos" />Prête à présenter</span>
        <div>
          <h2 className="m-0 font-titre text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">{p.titre}</h2>
          <p className="m-0 mt-1 text-[14px] text-ardoise">Dossier de financement bancaire</p>
        </div>
        <dl className="m-0">
          {lignes.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3 border-t border-trait py-3 text-[14px]">
              <dt className="text-ardoise">{k}</dt><dd className="m-0 min-w-0 truncate text-right text-encre">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-2.5">
          <button type="button" onClick={onOuvrir} className="k-btn k-btn--principal w-full !text-[15px] !font-medium"><Play className="h-4 w-4 fill-current" />Présenter</button>
          <button type="button" onClick={() => setPdf(true)} className="k-btn k-btn--verre w-full !text-[15px]"><Download className="h-4 w-4" />Télécharger en PDF</button>
        </div>
      </aside>
      {pdf && <ApercuPdf id={p.id} titre={p.titre} onFermer={() => setPdf(false)} api="/api/client/presentations" />}
    </div>
  );
}

/**
 * Une présentation ouverte, côté client : l'écran de l'équipe, à l'identique (16 oct. 2026, Jules) —
 * le chat de l'assistant dans sa colonne à gauche (la même, redimensionnable), l'éditeur en carte à droite,
 * le fond sobre ; au téléphone, l'éditeur en plein écran et « Demander à l'assistant ».
 */
function VueClient({ id, onFermer }) {
  const queryClient = useQueryClient();
  // Le chat s'ouvre déjà en fil, comme chez l'équipe une présentation ouverte : la saisie en bas (Jules, 16 oct. 2026).
  const [, setConversation] = useState(true);
  const [large, setLarge] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const f = () => setLarge(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  useEffect(() => {
    document.documentElement.classList.add("k-sans-barre", "k-sobre");
    window.scrollTo(0, 0);
    return () => document.documentElement.classList.remove("k-sans-barre", "k-sobre");
  }, []);
  const CLE_LARGEUR = "klocka.presentations-client.largeur-chat";
  const LARGEUR_DEFAUT = 420;
  const borner = (l) => Math.round(Math.min(Math.max(l, 300), Math.max(320, window.innerWidth - 560)));
  const [largeurChat, setLargeurChat] = useState(() => { try { const v = Number(localStorage.getItem(CLE_LARGEUR)); return v ? borner(v) : LARGEUR_DEFAUT; } catch { return LARGEUR_DEFAUT; } });
  const [tire, setTire] = useState(false);
  const tirer = (e) => {
    e.preventDefault();
    setTire(true);
    let derniere = largeurChat;
    const bouger = (ev) => { derniere = borner(ev.clientX); setLargeurChat(derniere); };
    const lacher = () => {
      setTire(false);
      try { localStorage.setItem(CLE_LARGEUR, String(derniere)); } catch { /* navigation privée */ }
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerup", lacher);
    };
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", lacher);
  };
  const remettre = () => { setLargeurChat(LARGEUR_DEFAUT); try { localStorage.removeItem(CLE_LARGEUR); } catch { /* rien */ } };
  const surReponse = (r) => { if (r?.presentation_modifiee) queryClient.invalidateQueries({ queryKey: ["presentation-bancaire", id, "client"] }); };
  const chat = <ChatDashboard espace="presentation_client" onConversation={setConversation} onReponse={surReponse} barreApercu={large} filVide="Que voulez-vous changer ? Un texte, un titre, une diapositive : dites-le, l'assistant le fait." contexte={{ presentation_id: id }} />;
  const editeur = <EditeurPresentation key={id} id={id} client onFermer={onFermer} />;
  if (!large) {
    return (
      <div className="h-[100dvh] w-full">
        {editeur}
        <ChatMobile>{chat}</ChatMobile>
        <NoteDesign id={id} />
      </div>
    );
  }
  return (
    <div className="k-page-presentation relative min-h-screen w-full max-w-full overflow-x-hidden text-encre">
      <div className={`relative grid h-[100dvh] overflow-hidden ${tire ? "select-none" : ""}`} style={{ gridTemplateColumns: `${largeurChat}px minmax(0,1fr)` }}>
        <div className="k-colonne-chat h-[100dvh] min-h-0 min-w-0 overflow-hidden px-5">
          <header className="flex flex-col"><div className="w-full">{chat}</div></header>
        </div>
        <div className="h-[100dvh] min-h-0 min-w-0 py-2 pr-2">
          <div className="h-full min-h-0 overflow-hidden border-l border-trait">{editeur}</div>
        </div>
        <div role="separator" aria-orientation="vertical" aria-label="Largeur du chat" title="Tirer pour élargir ou réduire le chat ; double-clic pour revenir"
          onPointerDown={tirer} onDoubleClick={remettre}
          className="group absolute inset-y-0 z-20 flex w-3 cursor-col-resize justify-center" style={{ left: largeurChat - 6 }}>
          <span className={`my-auto h-10 w-[3px] rounded-full transition-colors ${tire ? "bg-menthe" : "bg-transparent group-hover:bg-bord-vif"}`} />
        </div>
      </div>
      <NoteDesign id={id} />
    </div>
  );
}

/** Au téléphone : « Demander à l'assistant » ouvre le chat en plein écran, par-dessus la présentation. */
function ChatMobile({ children }) {
  const [ouvert, setOuvert] = React.useState(false);
  return (
    <div className="lg:hidden">
      {!ouvert && <button type="button" onClick={() => setOuvert(true)} className="fixed bottom-5 left-3 z-[75] h-11 rounded-full bg-menthe px-5 text-[14px] text-sur-menthe shadow-[0_18px_40px_rgb(0_0_0/0.18)]">Demander à l'assistant</button>}
      {ouvert && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-fond">
          <button type="button" onClick={() => setOuvert(false)} className="flex-none border-b border-trait px-5 py-3 text-left text-[14px] text-craie" style={{ background: "transparent" }}>← Revenir à la présentation</button>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">{children}</div>
        </div>
      )}
    </div>
  );
}
