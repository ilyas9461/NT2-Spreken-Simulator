import { useEffect, useRef, useState } from "react";
import { ChevronDown, CircleUserRound } from "lucide-react";

interface GebruikerMenuProps {
  naam: string;
}

export function GebruikerMenu({ naam }: GebruikerMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-label={`Gebruikersmenu van ${naam}`}
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-controls="gebruiker-menu"
        className="flex h-10 items-center gap-2 rounded-lg border border-white/20 bg-duo-darkBlue px-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
      >
        <CircleUserRound className="h-5 w-5 shrink-0" />
        <span className="hidden max-w-32 truncate sm:inline">{naam}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div
          id="gebruiker-menu"
          aria-label="Gebruikersopties"
          className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-white/20 bg-duo-darkBlue p-2 text-white shadow-xl"
        >
          <div className="border-b border-white/20 px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200">Gebruiker</p>
            <p className="truncate text-sm font-bold text-white">{naam}</p>
          </div>
          <div className="flex flex-col gap-1 pt-2">
            <button
              type="button"
              disabled
              title="Binnenkort beschikbaar"
              className="rounded-lg px-3 py-2 text-left text-sm text-blue-200/50"
            >
              Accountgegevens
            </button>
            <button
              type="button"
              disabled
              title="Binnenkort beschikbaar"
              className="rounded-lg px-3 py-2 text-left text-sm text-blue-200/50"
            >
              Uitloggen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
