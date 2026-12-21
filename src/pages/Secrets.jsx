import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import BoiteSaisie from "@/components/BoiteSaisie";
import { TitrePage } from "@/components/mandataire/elements";

// Secrets (21 déc. 2026, Jules : « un chat où on peut mettre ce qu'on veut comme texte, on appuie sur Entrée et on a juste
// les textes qu'on a mis, sans rien d'autre dans la carte ; ces cartes peuvent être vues par tout le monde »).
// Aucun menu n'y mène : on y va par l'adresse /Secrets (Jules, même jour).
// La carte ne porte que le texte : ni nom, ni heure, ni bouton. Les cartes des autres arrivent seules, toutes les dix secondes.

const CLE = ["secrets"];

export default function Secrets() {
  const queryClient = useQueryClient();
  const [texte, setTexte] = useState("");
  const { data, isLoading, error } = useQuery({ queryKey: CLE, queryFn: () => base44.request("GET", "/api/secrets"), refetchInterval: 10_000 });
  // Mélangées au hasard (21 déc. 2026, Jules) : chaque carte tire son rang une fois, à l'ouverture de la page. L'ordre change
  // donc à chaque visite, mais rien ne bouge sous les yeux aux relectures ; une carte nouvelle se glisse n'importe où.
  const [rangs] = useState(() => new Map());
  const rang = (id) => { if (!rangs.has(id)) rangs.set(id, Math.random()); return rangs.get(id); };
  const secrets = [...(data?.secrets || [])].sort((a, b) => rang(a.id) - rang(b.id));

  const envoyer = useMutation({
    mutationFn: (t) => base44.request("POST", "/api/secrets", { body: { texte: t } }),
    onSuccess: async (r) => {
      setTexte("");
      // Une relecture partie avant l'envoi effacerait la carte qu'on vient de poser.
      await queryClient.cancelQueries({ queryKey: CLE });
      queryClient.setQueryData(CLE, (d) => ({ secrets: [r.secret, ...(d?.secrets || []).filter((s) => s.id !== r.secret.id)] }));
    },
    onError: (e) => toast.error(e?.message || "Ça n'est pas parti."),
  });

  return (
    <div className="min-h-screen px-5 py-8 text-encre md:px-10 md:py-12">
      <div className="mx-auto max-w-[1100px]">
        <TitrePage titre="Secrets" className="mb-4" />
        <BoiteSaisie
          compact
          voile
          valeur={texte}
          onChange={setTexte}
          rows={2}
          maxLignes={8}
          placeholder="Écris ce que tu veux"
          onEnvoyer={() => envoyer.mutate(texte)}
          peutEnvoyer={!!texte.trim()}
          enCours={envoyer.isPending}
        />
        {isLoading ? null : error && !data ? (
          <p className="m-0 mt-10 text-center text-[15px] text-brume">Les secrets ne se chargent pas. Recharge la page.</p>
        ) : secrets.length === 0 ? (
          <p className="m-0 mt-10 text-center text-[15px] text-brume">Aucun secret encore : écris le premier.</p>
        ) : (
          <div className="mt-6 grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {secrets.map((s) => (
              <p key={s.id} className="k-carte-fond m-0 whitespace-pre-wrap break-words rounded-bloc p-5 text-[15px] leading-[1.55] text-encre">{s.texte}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
