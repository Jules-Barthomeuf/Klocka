import React, { useEffect } from "react";
import { Check, Play, Square } from "lucide-react";
import { TAILLE_KLOCK, useTailleKlock } from "@/lib/taille-klock";
import { CALLIRRHOE, HAUTEUR, VITESSE, VOIX_DEPART, changerReglagesVoix, direVoix, lireAVoixHaute, taire, useReglagesVoix, useVoixHaute, voixPossible } from "@/lib/voix-haute";

// Les réglages de Klock, dans sa fenêtre du coin (21 déc. 2026, Jules : « personnaliser la taille », « travailler sur la voix »).
// Les voix sont celles de la machine et du navigateur : gratuites. Un clic sur une voix la choisit et la fait entendre.
// Callirrhoe (22 déc. 2026), voix de Google venue du serveur, en tête et choisie au départ ; sa hauteur ne se règle pas.

const PHRASE = "Salut, c'est Klock. Le local de Nice est loué 24 000 euros par an, je te prépare l'analyse ?";

function Curseur({ libelle, valeur, dit, bornes, onChange, onLache }) {
  return (
    <label className="grid grid-cols-[72px_1fr_56px] items-center gap-3 text-[13.5px] text-ardoise">
      <span>{libelle}</span>
      <input type="range" min={bornes.min} max={bornes.max} step={bornes.pas} value={valeur} onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onLache} onKeyUp={onLache} className="w-full accent-[var(--k-menthe)]" />
      <span className="text-right tabular-nums text-brume">{dit}</span>
    </label>
  );
}

const Titre = ({ children }) => <h3 className="m-0 text-[16px] font-normal text-encre">{children}</h3>;
const fois = (n) => `× ${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ReglagesKlock({ actif = true }) {
  const [taille, setTaille] = useTailleKlock();
  const { voix, reglages, retenue } = useReglagesVoix();
  const { lu } = useVoixHaute();
  const parle = lu === PHRASE;
  const essayer = () => lireAVoixHaute(PHRASE);
  const change = taille !== TAILLE_KLOCK.depart || Object.keys(VOIX_DEPART).some((c) => reglages[c] !== VOIX_DEPART[c]);

  // L'essai s'arrête quand on quitte les réglages.
  useEffect(() => (actif ? () => taire() : undefined), [actif]);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <Titre>Taille</Titre>
        <Curseur libelle="Klock" valeur={taille} dit={`${taille} px`} bornes={TAILLE_KLOCK} onChange={setTaille} />
      </section>

      <section className="flex flex-col gap-3">
        <Titre>Voix</Titre>
        {!voixPossible() ? (
          <p className="m-0 text-[13.5px] text-ardoise">Ce navigateur ne sait pas lire à voix haute.</p>
        ) : (
          <>
            <ul className="m-0 max-h-[260px] list-none divide-y divide-trait overflow-y-auto border-y border-trait p-0">
              <li>
                <button type="button" aria-pressed={!reglages.voix} style={{ background: "transparent" }}
                  onClick={() => { if (parle && !reglages.voix) { taire(); return; } changerReglagesVoix({ voix: "" }); essayer(); }}
                  className="flex w-full items-center gap-3 px-1 py-2.5 text-left text-ardoise hover:text-encre">
                  {parle && !reglages.voix ? <Square className="h-4 w-4 flex-none" /> : <Play className="h-4 w-4 flex-none" />}
                  <span className={`text-[15px] ${!reglages.voix ? "text-encre" : ""}`}>{CALLIRRHOE.nom}</span>
                  <span className="mr-auto text-[12.5px] text-brume">{CALLIRRHOE.detail}</span>
                  {!reglages.voix && <Check className="h-4 w-4 flex-none text-menthe" aria-hidden="true" />}
                </button>
              </li>
              {voix.map((v) => {
                const { nom, detail } = direVoix(v);
                const choisie = retenue?.voiceURI === v.voiceURI;
                const joue = parle && choisie;
                return (
                  <li key={v.voiceURI}>
                    <button type="button" aria-pressed={choisie} style={{ background: "transparent" }}
                      onClick={() => { if (joue) { taire(); return; } changerReglagesVoix({ voix: v.voiceURI }); essayer(); }}
                      className="flex w-full items-center gap-3 px-1 py-2.5 text-left text-ardoise hover:text-encre">
                      {joue ? <Square className="h-4 w-4 flex-none" /> : <Play className="h-4 w-4 flex-none" />}
                      <span className={`text-[15px] ${choisie ? "text-encre" : ""}`}>{nom}</span>
                      <span className="mr-auto text-[12.5px] text-brume">{detail}</span>
                      {choisie && <Check className="h-4 w-4 flex-none text-menthe" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <Curseur libelle="Vitesse" valeur={reglages.vitesse} dit={fois(reglages.vitesse)} bornes={VITESSE} onChange={(vitesse) => changerReglagesVoix({ vitesse })} onLache={essayer} />
            {!!reglages.voix && <Curseur libelle="Hauteur" valeur={reglages.hauteur} dit={fois(reglages.hauteur)} bornes={HAUTEUR} onChange={(hauteur) => changerReglagesVoix({ hauteur })} onLache={essayer} />}
          </>
        )}
      </section>

      {change && (
        <button type="button" onClick={() => { taire(); setTaille(TAILLE_KLOCK.depart); changerReglagesVoix(VOIX_DEPART); }} style={{ background: "transparent" }}
          className="self-start p-0 text-[13.5px] text-ardoise underline underline-offset-4 hover:text-encre">Revenir aux réglages de départ</button>
      )}
    </div>
  );
}
