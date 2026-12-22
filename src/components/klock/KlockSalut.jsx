import React, { useState } from "react";
import { motion } from "framer-motion";
import { salutKlock } from "@/lib/salut-klock";

// Le salut de Klock sur la page Assistant (22 déc. 2026, Jules : « il faut qu'on voie Klock qui nous salue »), sans IA :
// « Salut Prénom ! » et une phrase du moment. Le personnage n'y est plus (même jour, Jules : « je pense pas qu'il faut
// mettre Klock en dessous de Salut Jules au final ») : on le voit dans le coin, et dans sa fenêtre.
export default function KlockSalut({ prenom }) {
  const [salut] = useState(() => salutKlock(prenom));
  return (
    <motion.div className="flex flex-col items-center" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
      <h1 className="k-titre-page relative m-0 text-encre">{salut.bonjour}</h1>
      <p className="m-0 mt-2 text-[16px] text-ardoise">{salut.phrase}</p>
    </motion.div>
  );
}
