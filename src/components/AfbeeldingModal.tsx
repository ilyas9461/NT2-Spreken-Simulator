import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface AfbeeldingModalProps {
  src: string | null;
  alt?: string;
  onClose: () => void;
}

export const AfbeeldingModal: React.FC<AfbeeldingModalProps> = ({
  src,
  alt = 'Afbeelding',
  onClose,
}) => {
  useEffect(() => {
    if (!src) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label="Vergrote afbeelding"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 rounded-full bg-white p-2 text-slate-700 shadow-lg hover:bg-slate-100"
        aria-label="Afbeelding sluiten"
      >
        <X className="h-5 w-5" />
      </button>
      <img
        src={src}
        alt={alt}
        className="max-h-[calc(100vh-4rem)] max-w-[calc(100vw-4rem)] rounded-lg object-contain shadow-2xl"
      />
    </div>
  );
};
