import React from "react";

// Le cadre des barres où l'on dicte (BarreChat, AssistantFlottant, Feedback).
// Plus de bord arc-en-ciel pendant la dictée (22 déc. 2026, Jules : « juste mets
// les deux ondes, pas l'effet derrière le chat ») : le cadre ne change plus,
// le micro allumé suffit, et les ondes là où il y en a. `actif` reste accepté
// pour ne pas toucher aux appels.
export default function BordureEcoute({ radius = "9999px", className = "", children }) {
  return (
    <div className={`relative ${className}`} style={{ borderRadius: radius }}>
      {children}
    </div>
  );
}
