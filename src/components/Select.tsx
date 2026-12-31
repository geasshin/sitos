import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/**
 * Menu déroulant maison Tactile Pop macOS remplaçant les `<select>` natifs.
 * Gère la navigation clavier (↑/↓/Entrée/Échap), la fermeture au clic extérieur
 * et le retournement automatique vers le haut si proche du bord inférieur.
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder = 'Choisir…',
  size = 'md',
  className = '',
  ariaLabel,
  disabled = false,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  placeholder?: string;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value),
    ),
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUp(spaceBelow < 240 && rect.top > spaceBelow);
      setAlignRight(rect.left + 220 > window.innerWidth && rect.right > 180);
      const idx = options.findIndex((o) => o.value === value);
      setActiveIndex(idx >= 0 ? idx : 0);
    }
    setOpen((prev) => !prev);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleOpen();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) {
        onChange(opt.value);
        setOpen(false);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (!open || !listRef.current) return;
    const item = listRef.current.children[activeIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const sizeClass =
    size === 'sm'
      ? 'h-[38px] sm:h-[32px] px-2.5 sm:px-2 text-xs sm:text-[11px] rounded-xl sm:rounded-lg gap-1'
      : 'px-3 py-2.5 sm:py-2 text-xs rounded-xl gap-2';

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={toggleOpen}
        onKeyDown={handleKeyDown}
        className={`w-full flex items-center justify-between font-semibold bg-white border border-black/[0.09] hover:border-black/[0.18] focus:border-[#FF5A26] focus:ring-2 focus:ring-[#FF5A26]/15 shadow-[0_1px_2px_rgba(15,23,42,0.03)] text-[#12151D] outline-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeClass} ${
          open ? 'border-[#FF5A26] ring-2 ring-[#FF5A26]/15' : ''
        }`}
      >
        <span className="truncate text-left">{selected?.label ?? placeholder}</span>
        <ChevronDown
          size={size === 'sm' ? 12 : 14}
          className={`text-[#8E96A6] shrink-0 transition-transform duration-150 ${open ? 'rotate-180 text-[#FF5A26]' : ''}`}
        />
      </button>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          className={`absolute z-50 ${alignRight ? 'right-0' : 'left-0'} min-w-full w-max max-w-[min(260px,calc(100vw-2rem))] max-h-[240px] overflow-y-auto p-1.5 rounded-2xl bg-white/98 backdrop-blur-xl border border-black/[0.09] shadow-[0_16px_40px_-10px_rgba(15,23,42,0.22),0_2px_6px_rgba(15,23,42,0.06)] animate-pop-up ${
            openUp ? 'bottom-[calc(100%+6px)]' : 'top-[calc(100%+6px)]'
          }`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2.5 sm:px-2.5 sm:py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#FFF0EA] text-[#C4380C]'
                    : isActive
                      ? 'bg-[#F3F5F9] text-[#12151D]'
                      : 'text-[#2C3340] hover:bg-[#F3F5F9]'
                }`}
              >
                <div className="min-w-0">
                  <div className={`truncate ${size === 'sm' ? 'text-[11.5px]' : 'text-xs'} font-bold`}>
                    {opt.label}
                  </div>
                  {opt.hint && (
                    <div className="text-[10.5px] font-medium text-[#8E96A6] truncate">{opt.hint}</div>
                  )}
                </div>
                {isSelected && <Check size={13} strokeWidth={2.8} className="text-[#FF5A26] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
