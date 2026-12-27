import React from 'react';
import { X } from 'lucide-react';
import { BeoordelingResultaat } from '../types';
import { FeedbackCard } from './FeedbackCard';

interface BeoordelingModalProps {
  isOpen: boolean;
  onClose: () => void;
  resultaat: BeoordelingResultaat | null;
  voorbeeldantwoord: string;
  voiceURI?: string;
  speechRate?: number;
  opnameURI?: string;
}

export const BeoordelingModal: React.FC<BeoordelingModalProps> = ({
  isOpen,
  onClose,
  resultaat,
  voorbeeldantwoord,
  voiceURI,
  speechRate,
  opnameURI,
}) => {
  if (!isOpen || !resultaat) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="AI-beoordeling"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 rounded-full bg-white p-2 text-slate-600 shadow-md border border-slate-200 hover:bg-slate-100"
          aria-label="Beoordeling sluiten"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="overflow-y-auto p-2 sm:p-4">
          <FeedbackCard
            resultaat={resultaat}
            voorbeeldantwoord={voorbeeldantwoord}
            voiceURI={voiceURI}
            speechRate={speechRate}
            opnameURI={opnameURI}
          />
        </div>
      </div>
    </div>
  );
};
