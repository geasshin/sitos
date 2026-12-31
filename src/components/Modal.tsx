import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Fenêtre modale centrale Tactile Pop macOS (sheet arrondie iOS sur mobile).
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  width = 'max-w-[740px]',
  footer,
  bodyClassName = 'px-4 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerExtra?: React.ReactNode;
  width?: string;
  footer?: React.ReactNode;
  bodyClassName?: string;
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-[#14171F]/28 backdrop-blur-[3px] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full ${width} max-h-[93dvh] sm:max-h-[88dvh] rounded-t-[28px] sm:rounded-[26px] bg-[#F8F9FB] border-t sm:border border-black/[0.08] shadow-[0_28px_72px_-16px_rgba(15,23,42,0.32)] flex flex-col overflow-hidden mobile-sheet-anim desktop-pop-up`}
      >
        {/* Poignée visuelle iOS sur mobile */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 bg-white/95 shrink-0">
          <span className="w-10 h-1 rounded-full bg-black/[0.15]" />
        </div>

        <header className="px-4 sm:px-6 pt-2 pb-3 sm:py-4 bg-white/95 backdrop-blur-md border-b border-black/[0.06] flex items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[17px] sm:text-lg font-bold tracking-tight text-[#12151D] truncate">
              {title}
            </h2>
            {subtitle && <p className="text-[11.5px] sm:text-xs text-[#646B7A] mt-0.5 truncate">{subtitle}</p>}
          </div>
          {headerExtra && <div className="shrink-0 flex items-center gap-1.5">{headerExtra}</div>}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.09] active:scale-95 text-[#5A6170] flex items-center justify-center transition-all shrink-0 cursor-pointer"
          >
            <X size={17} />
          </button>
        </header>

        <div className={`flex-1 overflow-y-auto overflow-x-clip ${bodyClassName}`}>{children}</div>

        {footer && (
          <footer className="px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-3.5 bg-white/95 backdrop-blur-md border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
