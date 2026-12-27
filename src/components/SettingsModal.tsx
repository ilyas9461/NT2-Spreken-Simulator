import React, { useEffect, useState } from 'react';
import { X, Key, Volume2, Upload, Download, RotateCcw, CheckCircle2, Moon, Sun } from 'lucide-react';
import { getDutchVoices, speakDutchText } from '../services/ttsService';
import { Opdracht } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkTheme: boolean;
  onToggleDarkTheme: () => void;
  geminiConfigured: boolean;
  geminiStatusError: string | null;
  modelName: string;
  onSaveModelName: (model: string) => void;
  selectedVoiceURI: string;
  onSaveVoiceURI: (uri: string) => void;
  speechRate: number;
  onSaveSpeechRate: (rate: number) => void;
  opdrachten: Opdracht[];
  onImportOpdrachten: (newOpdrachten: Opdracht[]) => void;
  onResetOpdrachten: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  isDarkTheme,
  onToggleDarkTheme,
  geminiConfigured,
  geminiStatusError,
  modelName,
  onSaveModelName,
  selectedVoiceURI,
  onSaveVoiceURI,
  speechRate,
  onSaveSpeechRate,
  opdrachten,
  onImportOpdrachten,
  onResetOpdrachten,
}) => {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  useEffect(() => {
    const loadVoices = () => {
      setVoices(getDutchVoices());
    };
    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setImportSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!Array.isArray(parsed) || parsed.length === 0) {
          throw new Error('JSON-bestand moet een niet-lege lijst (array) met opdrachten bevatten.');
        }
        const first = parsed[0];
        if (typeof first.situatie !== 'string' || typeof first.vraag !== 'string') {
          throw new Error('JSON-formaat komt niet overeen met het verwachte Opdracht-schema.');
        }
        onImportOpdrachten(parsed);
        setImportSuccess(`${parsed.length} opdrachten succesvol geïmporteerd!`);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Ongeldig JSON-bestand');
      }
    };
    reader.readAsText(file);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(opdrachten, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'opdrachten.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 ${isDarkTheme ? 'practice-dark-content settings-dark-modal' : ''}`}>
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 bg-duo-darkBlue text-white rounded-t-xl">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Key className="w-5 h-5" />
            Instellingen & Dataset Beheer
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Sluiten"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
            <div>
              <p className="text-sm font-semibold text-slate-800">Donker thema</p>
              <p className="text-xs text-slate-600">Pas de weergave van de oefenpagina aan.</p>
            </div>
            <button
              type="button"
              onClick={onToggleDarkTheme}
              aria-label={isDarkTheme ? 'Licht thema inschakelen' : 'Donker thema inschakelen'}
              aria-pressed={isDarkTheme}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-white"
            >
              {isDarkTheme ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>{isDarkTheme ? 'Aan' : 'Uit'}</span>
            </button>
          </div>

          <hr className="border-slate-200" />

          {/* Gemini server configuration */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-800">
              Google Gemini-configuratie
            </label>
            <p className="text-xs text-slate-600">
              De Gemini-sleutel wordt uitsluitend door de lokale backend gebruikt en komt niet in de browser terecht. Configureer GEMINI_API_KEY in het projectbestand .env.local en herstart de app.
            </p>
            <p
              role="status"
              className={`rounded-lg p-3 text-sm ${
                geminiStatusError
                  ? 'bg-rose-50 text-rose-700'
                  : geminiConfigured
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-800'
              }`}
            >
              {geminiStatusError ||
                (geminiConfigured
                  ? 'Gemini is geconfigureerd op de server.'
                  : 'Gemini is nog niet geconfigureerd op de server.')}
            </p>

            <div className="pt-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Gemini Model
              </label>
              <select
                value={
                  [
                    'gemini-3.6-flash',
                    'gemini-3.5-flash',
                    'gemini-3.5-flash-lite',
                    'gemini-3.1-flash-lite',
                    'gemini-4-hydrogen',
                    'gemini-4-carbon',
                    'gemini-4-neon',
                    'gemini-4-argon',
                    'gemini-3.8-flash',
                  ].includes(modelName)
                    ? modelName
                    : 'custom'
                }
                onChange={(e) => {
                  if (e.target.value !== 'custom') {
                    onSaveModelName(e.target.value);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-duo-blue outline-none"
              >
                <option value="gemini-3.6-flash">gemini-3.6-flash (Aanbevolen - Snel & Ruime quota)</option>
                <option value="gemini-3.5-flash">gemini-3.5-flash (Stabiel alternatief met Audio)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Extra snel)</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Lichtgewicht)</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Nieuwste generatie)</option>
                <option value="gemini-4-carbon">gemini-4-carbon (Sterkste redeneermodel)</option>
                <option value="gemini-4-neon">gemini-4-neon (Krachtig en snel)</option>
                <option value="gemini-4-argon">gemini-4-argon (Efficiënte Gemini 4)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash</option>
                <option value="custom">Aangepast modelnaam...</option>
              </select>
              <input
                type="text"
                value={modelName}
                onChange={(e) => onSaveModelName(e.target.value)}
                placeholder="bijv. gemini-4-carbon"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 focus:border-duo-blue outline-none"
              />
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* TTS Voice Settings */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-duo-blue" />
              Stem van de Gesprekspartner (Text-to-Speech)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Nederlandse stem</label>
                <select
                  value={selectedVoiceURI}
                  onChange={(e) => onSaveVoiceURI(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-duo-blue outline-none"
                >
                  <option value="">Automatisch (Beste NL-stem)</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Spreeksnelheid: {speechRate.toFixed(2)}x
                </label>
                <input
                  type="range"
                  min="0.75"
                  max="1.15"
                  step="0.05"
                  value={speechRate}
                  onChange={(e) => onSaveSpeechRate(parseFloat(e.target.value))}
                  className="w-full accent-duo-blue mt-2"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                speakDutchText('Goedemorgen, welkom bij het Staatsexamen NT2 Spreken op B1-niveau.', {
                  voiceURI: selectedVoiceURI,
                  rate: speechRate,
                })
              }
              className="text-xs font-medium text-duo-blue hover:underline flex items-center gap-1"
            >
              <Volume2 className="w-3.5 h-3.5" /> Test stemgeluid
            </button>
          </div>

          <hr className="border-slate-200" />

          {/* Dataset Import / Export */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-800">
              Opdrachten Dataset (`opdrachten.json`)
            </label>
            <p className="text-xs text-slate-600">
              U kunt hier uw eigen geëxtraheerde `opdrachten.json` inladen of de huidige opdrachten exporteren.
            </p>
            <div className="flex flex-wrap gap-2">
              <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors">
                <Upload className="w-4 h-4 text-duo-blue" />
                JSON Importeren
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors"
              >
                <Download className="w-4 h-4 text-duo-blue" />
                JSON Exporteren ({opdrachten.length})
              </button>

              <button
                type="button"
                onClick={onResetOpdrachten}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                Standaardset herstellen
              </button>
            </div>
            {importError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                {importError}
              </p>
            )}
            {importSuccess && (
              <p className="text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> {importSuccess}
              </p>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end rounded-b-xl">
          <button
            onClick={() => {
              onClose();
            }}
            className="px-5 py-2 bg-duo-blue hover:bg-duo-darkBlue text-white text-sm font-medium rounded-lg transition-colors"
          >
            Sluiten & Opslaan
          </button>
        </div>
      </div>
    </div>
  );
};
