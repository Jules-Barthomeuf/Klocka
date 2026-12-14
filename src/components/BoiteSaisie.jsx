import React from "react";
import { ArrowUp, Square } from "lucide-react";
import PenseeIA from "@/components/PenseeIA";
import { entreeEnvoie } from "@/lib/entree-envoie";

// La boîte de saisie, la même partout : un cadre sombre arrondi, le texte,
// une barre en bas avec les commandes discrètes à gauche et le bouton blanc à
// droite. Ce qui change d'un chat à l'autre, c'est ce qu'on met à gauche et
// ce que dit le bouton.
export default function BoiteSaisie({
  valeur,
  onChange,
  placeholder,
  onEnvoyer,
  peutEnvoyer = true,
  enCours = false,
  libelle = "Envoyer",
  gauche = null,
  sous = null,
  rows = 3,
  // maxLignes : la zone grandit avec le texte, jusqu'à ce nombre de lignes,
  // puis défile. Sans lui, la hauteur est celle de rows.
  maxLignes = null,
  disabled = false,
  compact = false,
  conteneur = {},
  className = "",
  // lumiere : une lueur discrète fait lentement le tour du cadre — le chat IA
  // du dossier et du dashboard la portent, pas les boîtes utilitaires.
  lumiere = false,
  // sobre : sans halo, filet ni ombre, au fond et aux coins des cartes (k-verre-plein), comme le contexte de la vente
  // (27 nov. 2026, Jules : « le chat de feedback comme le contexte ; enlève aussi l'effet »).
  sobre = false,
  // voile : au dessin de la colonne « Note » de l'assistant (14 déc. 2026, Jules, sur la page Feedback : « du même style
  // que le champ notes ; il y a l'effet et le champ de texte est opaque ») : ni halo, ni ombre, ni bord, ni filet ; le fond
  // en voile à 3 % (k-voile-carte) qui laisse voir la page.
  voile = false,
}) {
  if (voile) sobre = true;
  const { className: classeConteneur = "", ...propsConteneur } = conteneur;
  // Même cadre que la connexion : la couche du dessous peint un filet constant
  // tout autour, et un dégradé conique qui tourne lentement fait courir une
  // lueur blanche sur ce filet. Le fond de la boîte couvre le reste : il reste
  // opaque dans ce cas-là, et passe en verre sinon.
  return (
    <div
      {...propsConteneur}
      className={`relative isolate ${sobre ? "rounded-[16px]" : "rounded-[20px] shadow-[0_18px_50px_rgba(0,0,0,.45)]"} ${lumiere ? "p-px overflow-hidden bg-encre/[0.12] [.glisse_&]:bg-menthe" : ""} ${classeConteneur}`}
    >
      {/* L'aura des chats de Haka (26 oct. 2026, Jules : « dans tous les chats ») : le halo qui tourne et son filet (index.css). */}
      {!lumiere && !sobre && <div className="k-aura-halo" aria-hidden />}
      {lumiere && (
        <div
          aria-hidden="true"
          className="absolute inset-[-100%] animate-[spin_10s_linear_infinite] motion-reduce:animate-none pointer-events-none"
          style={{ background: "conic-gradient(rgba(237,234,229,0) 0deg, rgba(237,234,229,0) 288deg, rgba(237,234,229,0.9) 332deg, rgba(237,234,229,0) 360deg)" }}
        />
      )}
    <div
      className={`${lumiere || sobre ? "" : "k-aura-filet "}relative transition-colors ${lumiere ? "bg-fond rounded-[19px]" : voile ? "k-voile-carte rounded-[16px]" : sobre ? "k-saisie-chat k-verre-plein rounded-[16px]" : "bg-barre border border-trait rounded-[20px] focus-within:border-bord-vif [.glisse_&]:border-menthe"} ${className}`}
    >
      <div className={compact ? "px-5 pt-3" : "px-7 max-md:px-5 pt-6"}>
        <textarea
          rows={maxLignes ? Math.min(maxLignes, Math.max(rows, String(valeur || "").split("\n").length)) : rows}
          style={maxLignes ? { maxHeight: `${maxLignes * 1.55}em`, overflowY: "auto" } : undefined}
          value={valeur}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (entreeEnvoie(e) && peutEnvoyer && !enCours) { e.preventDefault(); onEnvoyer(); } }}
          placeholder={placeholder}
          disabled={disabled}
          className={`w-full bg-transparent border-0 outline-none resize-none ${compact ? "text-[15px] max-md:text-[16px]" : "text-[18px] max-md:text-[16px]"} leading-[1.55] text-encre placeholder:text-brume disabled:opacity-50`}
        />
        {sous}
      </div>
      <div className={`flex items-center justify-between gap-4 ${voile ? "" : "border-t border-trait "}${compact ? "px-4 py-2" : "px-7 max-md:px-5 py-4"}`}>
        <div className="flex flex-wrap items-center gap-2 min-w-0 text-ardoise">{gauche}</div>
        {/* Le bouton d'envoi ne dit plus « Envoyer » : une flèche ronde, comme
            dans les chats qu'on connaît. Le libellé reste l'intitulé accessible. */}
        <button
          onClick={enCours ? undefined : onEnvoyer}
          disabled={(!peutEnvoyer && !enCours) || disabled}
          aria-busy={enCours}
          title={libelle}
          aria-label={libelle}
          className={`inline-flex items-center justify-center rounded-full text-encre hover:text-menthe disabled:opacity-30 transition-colors flex-shrink-0 ${compact ? "w-8 h-8 max-md:w-9 max-md:h-9" : "w-10 h-10"}`}
          style={{ background: "transparent" }}
        >
          {enCours ? <Square className="h-3 w-3" fill="currentColor" /> : <ArrowUp className={compact ? "w-4 h-4" : "w-[18px] h-[18px]"} strokeWidth={2.2} />}
        </button>
      </div>
    </div>
    </div>
  );
}

// Un bouton discret de la barre du bas : une icône, un titre.
export function BoutonBarre({ actif = false, alerte = false, children, ...props }) {
  return (
    <button
      {...props}
      className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-40 ${
        alerte ? "bg-alerte text-fond animate-pulse" : actif ? "text-encre bg-encre/10" : "text-ardoise hover:text-encre hover:bg-encre/[0.06]"
      } ${props.className || ""}`}
    >
      {children}
    </button>
  );
}
