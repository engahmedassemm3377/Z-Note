import React, { useState } from 'react';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';

interface LabelManagerModalProps {
  open: boolean;
  labels: string[];
  onClose: () => void;
  onAdd: (label: string) => void;
  onRename: (oldName: string, newName: string) => void;
  onDelete: (name: string) => void;
}

export const LabelManagerModal: React.FC<LabelManagerModalProps> = ({
  open,
  labels,
  onClose,
  onAdd,
  onRename,
  onDelete,
}) => {
  const [newLabel, setNewLabel] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewLabel('');
  };

  const commitRename = (oldName: string) => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== oldName) {
      onRename(oldName, trimmed);
    }
    setEditing(null);
    setDraft('');
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="cove-glass w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-sky-50">Edit labels</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-900/5 dark:text-sky-200/70 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Create new label"
            className="flex-1 rounded-lg border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-sky-300/20 dark:bg-[#051024]/70 dark:text-sky-50 dark:placeholder:text-sky-300/40"
          />
          <button
            type="submit"
            disabled={!newLabel.trim()}
            className="cove-accent-btn inline-flex items-center justify-center rounded-lg p-2 disabled:opacity-40"
            aria-label="Add label"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>

        <div className="cove-scroll mt-4 max-h-64 space-y-1 overflow-y-auto">
          {labels.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500 dark:text-sky-200/60">
              No labels yet. Add one above or ask the AI sidebar to organize your notes.
            </p>
          ) : (
            labels.map((label) => (
              <div
                key={label}
                className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06]"
              >
                <Tag className="h-4 w-4 shrink-0 text-slate-400 dark:text-cyan-300/60" />
                {editing === label ? (
                  <>
                    <input
                      autoFocus
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(label);
                        if (e.key === 'Escape') setEditing(null);
                      }}
                      className="flex-1 rounded border border-teal-500/50 bg-white px-2 py-0.5 text-sm text-slate-900 dark:bg-[#051024] dark:text-sky-50"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(label)}
                      className="rounded p-1 text-teal-600 hover:bg-teal-500/10 dark:text-teal-300"
                      aria-label="Save label name"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 truncate text-sm text-slate-800 dark:text-sky-50">
                      {label}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(label);
                        setDraft(label);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-slate-900/5 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                      aria-label={`Rename ${label}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(label)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300"
                      aria-label={`Delete ${label}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-sky-100 dark:hover:bg-white/10"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
