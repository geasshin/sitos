import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function SlideOver({
  open,
  onClose,
  title,
  subtitle,
  width = 'max-w-[520px]',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch justify-center sm:justify-end bg-[#14171F]/28 sm:bg-[#14171F]/22 backdrop-blur-[3px] sm:backdrop-blur-[2px] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full ${width} max-h-[93dvh] sm:max-h-none sm:h-full rounded-t-[28px] sm:rounded-none bg-[#F8F9FB] shadow-[0_-18px_48px_-12px_rgba(15,23,42,0.28)] sm:shadow-[-16px_0_48px_-12px_rgba(15,23,42,0.2)] border-t sm:border-t-0 sm:border-l border-black/[0.08] flex flex-col overflow-hidden mobile-sheet-anim desktop-slide-in`}
      >
        {/* Poignée visuelle iOS sur mobile */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-white/95 shrink-0">
          <span className="w-10 h-1 rounded-full bg-black/[0.15]" />
        </div>

        <header className="px-4 sm:px-6 pt-2 pb-3 sm:py-4 bg-white/95 backdrop-blur-md border-b border-black/[0.06] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[17px] sm:text-lg font-bold tracking-tight text-[#14171F] truncate">
              {title}
            </h2>
            {subtitle && <p className="text-[11.5px] sm:text-xs text-[#646B7A] mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.09] active:scale-95 text-[#5A6170] flex items-center justify-center transition-all shrink-0 cursor-pointer"
          >
            <X size={17} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto overflow-x-clip px-4 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5">
          {children}
        </div>

        {footer && (
          <footer className="px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-3.5 bg-white/95 backdrop-blur-md border-t border-black/[0.06] flex items-center justify-between gap-2.5 shrink-0">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
