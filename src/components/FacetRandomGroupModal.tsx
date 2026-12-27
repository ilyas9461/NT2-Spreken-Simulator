import React, { useState } from 'react';
import { X } from 'lucide-react';

export interface FacetRandomGroupOption {
  name: string;
  shortCount: number;
  longCount: number;
}

interface FacetRandomGroupModalProps {
  groups: FacetRandomGroupOption[];
  initialSelectedGroups: string[];
  onCancel: () => void;
  onConfirm: (selectedGroups: string[]) => void;
}

export const FacetRandomGroupModal: React.FC<FacetRandomGroupModalProps> = ({
  groups,
  initialSelectedGroups,
  onCancel,
  onConfirm,
}) => {
  const [selectedGroups, setSelectedGroups] = useState<string[]>(() => {
    const availableGroups = new Set(groups.map((group) => group.name));
    const validInitialSelection = initialSelectedGroups.filter((group) => availableGroups.has(group));
    return validInitialSelection.length > 0
      ? validInitialSelection
      : groups.map((group) => group.name);
  });

  const selectedGroupSet = new Set(selectedGroups);
  const selectedShortCount = groups
    .filter((group) => selectedGroupSet.has(group.name))
    .reduce((total, group) => total + group.shortCount, 0);
  const selectedLongCount = groups
    .filter((group) => selectedGroupSet.has(group.name))
    .reduce((total, group) => total + group.longCount, 0);
  const canStart = selectedShortCount + selectedLongCount > 0;

  const toggleGroup = (groupName: string) => {
    setSelectedGroups((current) =>
      current.includes(groupName)
        ? current.filter((group) => group !== groupName)
        : [...current, groupName]
    );
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="facet-random-group-title"
        className="flex h-[90vh] max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
          <div>
            <h2 id="facet-random-group-title" className="text-lg font-bold text-slate-900">
              Kies opdrachtgroepen
            </h2>
            <p className="mt-1 text-sm text-slate-600">
                  Selecteer hele groepen. Eerst proberen we willekeurig 8 korte en 8 lange opdrachten te kiezen; daarna gaan we door met alle resterende taken.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Sluiten"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
          <p className="text-xs font-semibold text-slate-700">
            Geselecteerd: {selectedShortCount} kort · {selectedLongCount} lang
          </p>
          <div className="flex gap-3 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSelectedGroups(groups.map((group) => group.name))}
              className="text-duo-blue hover:underline"
            >
              Alles selecteren
            </button>
            <button
              type="button"
              onClick={() => setSelectedGroups([])}
              className="text-duo-blue hover:underline"
            >
              Wissen
            </button>
          </div>
        </div>
        <p className="px-5 pt-2 text-[11px] text-slate-500">
          Scroll in de lijst om ook de overige groepen te zien.
        </p>

        <fieldset className="min-h-0 flex-1 space-y-2 overflow-y-auto p-5 pt-3 facet-random-group-list">
          <legend className="sr-only">Opdrachtgroepen</legend>
          {groups.map((group) => (
            <label
              key={group.name}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 transition-colors hover:bg-slate-100"
            >
              <span className="flex min-w-0 items-center gap-3">
                <input
                  type="checkbox"
                  checked={selectedGroupSet.has(group.name)}
                  onChange={() => toggleGroup(group.name)}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 text-duo-blue focus:ring-duo-blue"
                />
                <span className="truncate text-sm font-semibold text-slate-800">{group.name}</span>
              </span>
              <span className="shrink-0 text-xs text-slate-500">
                {group.shortCount} kort · {group.longCount} lang
              </span>
            </label>
          ))}
          {groups.length === 0 && (
            <p className="py-8 text-center text-sm text-slate-500">Er zijn geen opdrachtgroepen beschikbaar.</p>
          )}
        </fieldset>

        <div className="border-t border-slate-200 p-5">
          {!canStart && (
            <p className="mb-3 text-sm text-amber-700" role="status">
              Selecteer minimaal één opdrachtgroep.
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Annuleren
            </button>
            <button
              type="button"
              disabled={!canStart}
              onClick={() => onConfirm(selectedGroups)}
              className="rounded-lg bg-duo-blue px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-duo-darkBlue disabled:cursor-not-allowed disabled:opacity-50"
            >
              Start oefenen
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
