import React from 'react';
import { Check } from 'lucide-react';
import { NOTE_COLORS, type NoteColor } from '../types';

interface ColorPalettePopoverProps {
  value: NoteColor;
  isDark: boolean;
  onChange: (color: NoteColor) => void;
  onClose?: () => void;
}

export const ColorPalettePopover: React.FC<ColorPalettePopoverProps> = ({
  value,
  isDark,
  onChange,
  onClose,
}) => {
  return (
    <div
      className="cove-glass flex items-center gap-1.5 rounded-xl border p-2 shadow-lg"
      onClick={(e) => e.stopPropagation()}
      role="group"
      aria-label="Choose note color"
    >
      {NOTE_COLORS.map((c) => {
        const selected = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            title={c.label}
            aria-label={c.label}
            onClick={() => {
              onChange(c.id);
              onClose?.();
            }}
            style={{ backgroundColor: isDark ? c.darkSwatch : c.lightSwatch }}
            className={`relative flex h-6 w-6 items-center justify-center rounded-full border cove-transition hover:scale-110 ${
              selected
                ? 'border-teal-600 ring-2 ring-teal-500/35 dark:border-teal-300 dark:ring-teal-400/40'
                : 'border-slate-300/80 dark:border-sky-200/30'
            }`}
          >
            {selected && (
              <Check className={`h-3.5 w-3.5 ${isDark ? 'text-teal-200' : 'text-teal-800'}`} />
            )}
          </button>
        );
      })}
    </div>
  );
};
