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
      className="fixed inset-0 z-50 flex justify-end bg-[#14171F]/22 backdrop-blur-[2px] animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full ${width} h-full bg-[#F8F9FB] shadow-[-16px_0_48px_-12px_rgba(15,23,42,0.2)] border-l border-black/[0.08] flex flex-col animate-slide-in`}
      >
        <header className="px-4 sm:px-6 pb-4 pt-[max(1rem,env(safe-area-inset-top))] bg-white/90 backdrop-blur-md border-b border-black/[0.06] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight text-[#14171F] truncate">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-[#646B7A] mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full bg-black/[0.04] hover:bg-black/[0.08] text-[#5A6170] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">{children}</div>

        {footer && (
          <footer className="px-4 sm:px-6 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-white/95 backdrop-blur-md border-t border-black/[0.06] flex items-center justify-between gap-3 shrink-0">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
