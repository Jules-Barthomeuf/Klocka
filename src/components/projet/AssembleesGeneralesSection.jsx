import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, ChevronDown, ChevronUp, CalendarDays, Save } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useQueryClient } from "@tanstack/react-query";

export default function AssembleesGeneralesSection({ project, isAdmin }) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [selectedYear, setSelectedYear] = useState("");
  const [synthese, setSynthese] = useState("");
  const [resVotees, setResVotees] = useState("");
  const [resRefusees, setResRefusees] = useState("");
  const [saving, setSaving] = useState(false);
  const [expandedAG, setExpandedAG] = useState(null);

  const assemblees = (project.assemblees_generales || []).sort((a, b) => (b.annee || 0) - (a.annee || 0));

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 20 }, (_, i) => currentYear - i);

  const handleAdd = async () => {
    if (!selectedYear) return;
    setSaving(true);
    const newAG = {
      annee: parseInt(selectedYear),
      synthese,
      resolutions_votees: resVotees,
      resolutions_refusees: resRefusees,
    };
    const updated = [...(project.assemblees_generales || []), newAG];
    await base44.entities.Project.update(project.id, { assemblees_generales: updated });
    queryClient.invalidateQueries({ queryKey: ["project", project.id] });
    setShowForm(false);
    setSelectedYear("");
    setSynthese("");
    setResVotees("");
    setResRefusees("");
    setSaving(false);
  };

  const handleDelete = async (index) => {
    setSaving(true);
    const sorted = [...assemblees];
    sorted.splice(index, 1);
    await base44.entities.Project.update(project.id, { assemblees_generales: sorted });
    queryClient.invalidateQueries({ queryKey: ["project", project.id] });
    setSaving(false);
    if (expandedAG === index) setExpandedAG(null);
  };

  return (
    // Le nom hors de la carte, comme les autres cartes du projet (29 déc. 2026, Jules).
    <div className="mt-5 flex min-w-0 flex-col gap-2.5">
      <div className="flex min-h-6 items-center justify-between gap-3 px-1">
        <h3 className="text-[16px] font-medium text-encre mb-0">
          Synthèse des assemblées générales
        </h3>
        {isAdmin && (
          <Button
            size="sm"
            onClick={() => setShowForm(!showForm)}
            className="bg-menthe hover:bg-menthe-survol text-sur-menthe gap-1.5 rounded-full"
          >
            <Plus className="w-4 h-4" />
            Ajouter une AG
          </Button>
        )}
      </div>

      <div className="k-carte min-w-0 p-4">
      {/* Formulaire d'ajout */}
      {showForm && (
        <div className="mb-6 p-5 bg-surface rounded-md border border-menthe/30 space-y-4">
          <div>
            <label className="text-sm text-ardoise mb-1 block">Année</label>
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="bg-surface text-encre border-bord w-40">
                <SelectValue placeholder="Sélectionner" />
              </SelectTrigger>
              <SelectContent className="bg-surface text-encre border-bord">
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedYear && (
            <>
              <div>
                <label className="text-sm text-ardoise mb-1 block">Synthèse de l'assemblée générale</label>
                <Textarea
                  value={synthese}
                  onChange={(e) => setSynthese(e.target.value)}
                  placeholder="Résumé des points abordés..."
                  className="bg-surface text-encre border-bord min-h-[100px]"
                />
              </div>
              <div>
                <label className="text-sm text-ardoise mb-1 block">Résolutions votées</label>
                <Textarea
                  value={resVotees}
                  onChange={(e) => setResVotees(e.target.value)}
                  placeholder="Résolutions acceptées..."
                  className="bg-surface text-encre border-bord min-h-[80px]"
                />
              </div>
              <div>
                <label className="text-sm text-ardoise mb-1 block">Résolutions non votées</label>
                <Textarea
                  value={resRefusees}
                  onChange={(e) => setResRefusees(e.target.value)}
                  placeholder="Résolutions refusées..."
                  className="bg-surface text-encre border-bord min-h-[80px]"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleAdd}
                  disabled={saving}
                  className="bg-menthe hover:bg-menthe-survol text-sur-menthe gap-1.5 rounded-full"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "Enregistrement..." : "Enregistrer"}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => { setShowForm(false); setSelectedYear(""); }}
                  className="text-ardoise hover:text-encre"
                >
                  Annuler
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Liste des AG */}
      {assemblees.length > 0 ? (
        <div>
          {assemblees.map((ag, idx) => {
            const isExpanded = expandedAG === idx;
            return (
              <div
                key={idx}
                className="border-t border-trait"
              >
                <button
                  onClick={() => setExpandedAG(isExpanded ? null : idx)}
                  className="w-full flex items-center justify-between py-3.5 text-left group"
                >
                  <div className="flex items-center gap-3">
                    <CalendarDays className="w-4 h-4 text-menthe" />
                    <span className="text-[15px] text-encre group-hover:text-menthe-clair transition-colors">AG {ag.annee}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {isAdmin && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => { e.stopPropagation(); handleDelete(idx); }}
                        className="text-alerte hover:text-alerte hover:bg-alerte/10 h-8 w-8"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5 text-ardoise" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-ardoise" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="pb-5 space-y-5">
                    {ag.synthese && (
                      <div>
                        <p className="text-[13px] text-ardoise mb-2">Synthèse</p>
                        <p className="text-[15px] leading-[1.8] text-craie whitespace-pre-wrap mb-0">{ag.synthese}</p>
                      </div>
                    )}
                    <div className="grid md:grid-cols-2 gap-x-12 gap-y-5">
                      {ag.resolutions_votees && (
                        <div className="border-l border-menthe pl-5">
                          <p className="text-[13px] text-menthe mb-2">Résolutions votées</p>
                          <p className="text-[15px] leading-[1.8] text-craie whitespace-pre-wrap mb-0">{ag.resolutions_votees}</p>
                        </div>
                      )}
                      {ag.resolutions_refusees && (
                        <div className="border-l border-menthe pl-5">
                          <p className="text-[13px] text-alerte mb-2">Résolutions non votées</p>
                          <p className="text-[15px] leading-[1.8] text-craie whitespace-pre-wrap mb-0">{ag.resolutions_refusees}</p>
                        </div>
                      )}
                    </div>
                    {!ag.synthese && !ag.resolutions_votees && !ag.resolutions_refusees && (
                      <p className="text-sm text-ardoise mb-0">Aucune information renseignée pour cette AG.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        !showForm && (
          <p className="text-sm text-ardoise text-center py-6">Aucune assemblée générale enregistrée.</p>
        )
      )}
      </div>
    </div>
  );
}