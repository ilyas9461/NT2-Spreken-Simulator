import React, { useState, useEffect } from 'react';
import { X, Save, Plus, Trash2, Image as ImageIcon } from 'lucide-react';
import { Opdracht } from '../types';
import { AfbeeldingModal } from './AfbeeldingModal';

interface EditOpdrachtModalProps {
  isOpen: boolean;
  onClose: () => void;
  opdracht: Opdracht | null;
  categories?: string[];
  onSave: (updated: Opdracht) => void;
  onDelete: (opdrachtId: number) => boolean;
}

export const EditOpdrachtModal: React.FC<EditOpdrachtModalProps> = ({
  isOpen,
  onClose,
  opdracht,
  categories = [],
  onSave,
  onDelete,
}) => {
  const [formData, setFormData] = useState<Opdracht>({
    id: 1,
    categorie: '',
    bron: '',
    titel: '',
    deel: 'Deel 1 (Kort)',
    situatie: '',
    gesprekspartner_vraag: '',
    vraag: '',
    voorbereidingstijd_sec: 5,
    spreektijd_sec: 20,
    afbeeldingen: [],
    voorbeeldantwoord: '',
  });
  const [newImageUrl, setNewImageUrl] = useState('');
  const [vergroteAfbeelding, setVergroteAfbeelding] = useState<string | null>(null);

  useEffect(() => {
    if (opdracht) {
      setFormData({ ...opdracht, afbeeldingen: [...opdracht.afbeeldingen] });
    }
  }, [opdracht, isOpen]);

  if (!isOpen || !opdracht) return null;

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setFormData((prev) => ({
        ...prev,
        afbeeldingen: [...prev.afbeeldingen, result],
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleAddImageUrl = () => {
    if (!newImageUrl.trim()) return;
    setFormData((prev) => ({
      ...prev,
      afbeeldingen: [...prev.afbeeldingen, newImageUrl.trim()],
    }));
    setNewImageUrl('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
    onClose();
  };

  const handleDelete = () => {
    const confirmed = window.confirm(
      `Weet u zeker dat u opdracht #${formData.id} "${formData.titel}" wilt verwijderen? Dit kan niet ongedaan worden gemaakt.`,
    );
    if (confirmed && onDelete(formData.id)) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 bg-duo-darkBlue text-white rounded-t-xl">
          <h2 className="text-lg font-semibold">Opdracht Bewerken (#{formData.id})</h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Titel</label>
              <input
                type="text"
                required
                value={formData.titel}
                onChange={(e) => setFormData({ ...formData, titel: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Deel</label>
              <select
                value={formData.deel}
                onChange={(e) => {
                  const newDeel = e.target.value;
                  const isDeel2 = newDeel.includes('2');
                  setFormData({
                    ...formData,
                    deel: newDeel,
                    voorbereidingstijd_sec: isDeel2 ? 15 : 5,
                    spreektijd_sec: isDeel2 ? 30 : 20,
                  });
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="Deel 1 (Kort)">Deel 1 (Kort) – 5s voorb. / 20s spreken</option>
                <option value="Deel 2 (Lang)">Deel 2 (Lang) – 15s voorb. / 30s spreken</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Categorie / Bestand (kies of typ een nieuwe categorie)
              </label>
              <input
                type="text"
                list="categorie-options"
                required
                placeholder="bijv. Ad-Appel-Set-1 of Eigen Opdrachten"
                value={formData.categorie || ''}
                onChange={(e) => setFormData({ ...formData, categorie: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-duo-blue outline-none"
              />
              <datalist id="categorie-options">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bron / Pagina</label>
              <input
                type="text"
                value={formData.bron}
                onChange={(e) => setFormData({ ...formData, bron: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Voorbereidingstijd (sec)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={formData.voorbereidingstijd_sec}
                onChange={(e) =>
                  setFormData({ ...formData, voorbereidingstijd_sec: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Spreektijd (sec)
              </label>
              <input
                type="number"
                min={5}
                max={300}
                value={formData.spreektijd_sec}
                onChange={(e) =>
                  setFormData({ ...formData, spreektijd_sec: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Situatie</label>
            <textarea
              rows={3}
              required
              value={formData.situatie}
              onChange={(e) => setFormData({ ...formData, situatie: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Vraag van de gesprekspartner (wordt hardop voorgelezen)
            </label>
            <input
              type="text"
              required
              value={formData.gesprekspartner_vraag}
              onChange={(e) =>
                setFormData({ ...formData, gesprekspartner_vraag: e.target.value })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Opdracht aan kandidaat (`vraag`)
            </label>
            <textarea
              rows={2}
              required
              value={formData.vraag}
              onChange={(e) => setFormData({ ...formData, vraag: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Voorbeeldantwoord (B1-referentie voor de AI-examinator)
            </label>
            <textarea
              rows={2}
              value={formData.voorbeeldantwoord}
              onChange={(e) => setFormData({ ...formData, voorbeeldantwoord: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {/* Afbeeldingen beheer */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Afbeeldingen ({formData.afbeeldingen.length})
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Afbeelding URL of pad (bijv. /images/opdracht1.png)"
                value={newImageUrl}
                onChange={(e) => setNewImageUrl(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> URL toevoegen
              </button>
              <label className="cursor-pointer inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-duo-lightBlue text-duo-darkBlue hover:bg-blue-100 text-xs font-medium">
                <ImageIcon className="w-3.5 h-3.5" /> Plaatje uploaden
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {formData.afbeeldingen.length > 0 && (
              <div className="grid grid-cols-3 gap-2 pt-2">
                {formData.afbeeldingen.map((img, idx) => (
                  <div
                    key={idx}
                    className="relative group border border-slate-200 rounded-lg overflow-hidden bg-slate-50 h-24 flex items-center justify-center"
                  >
                    <button
                      type="button"
                      onClick={() => setVergroteAfbeelding(img)}
                      className="h-full w-full flex items-center justify-center"
                      title="Afbeelding vergroten"
                    >
                      <img src={img} alt={`Plaatje ${idx + 1}`} className="max-h-full object-contain" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          afbeeldingen: formData.afbeeldingen.filter((_, i) => i !== idx),
                        })
                      }
                      className="absolute top-1 right-1 p-1 bg-rose-600 text-white rounded-md opacity-90 hover:opacity-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap justify-between gap-2">
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium"
            >
              <Trash2 className="w-4 h-4" /> Verwijderen
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                Annuleren
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-duo-blue hover:bg-duo-darkBlue text-white text-sm font-medium"
              >
                <Save className="w-4 h-4" /> Opslaan
              </button>
            </div>
          </div>
        </form>
      </div>
      <AfbeeldingModal
        src={vergroteAfbeelding}
        alt="Voorbeeldafbeelding"
        onClose={() => setVergroteAfbeelding(null)}
      />
    </div>
  );
};
