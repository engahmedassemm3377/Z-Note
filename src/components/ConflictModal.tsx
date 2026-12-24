import React from 'react';
import { X } from 'lucide-react';
import { getNotePlainText } from '../lib/markdown';
import type { DriveConflict } from '../types';

interface ConflictModalProps {
  conflicts: DriveConflict[];
  onResolve: (noteId: string, choice: 'local' | 'remote' | 'both') => void;
  onClose: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  conflicts,
  onResolve,
  onClose,
}) => {
  if (conflicts.length === 0) return null;
  const active = conflicts[0];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="cove-glass w-full max-w-2xl rounded-2xl border p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-sky-50">
              Sync conflict detected ({conflicts.length} remaining)
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-sky-200/75">
              This note changed both on this device and in your Google Drive. Choose which version to keep.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-900/5 dark:text-sky-200/70 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-sky-300/20 dark:bg-[#061327]/70">
            <div className="text-xs font-medium text-slate-500 dark:text-sky-300/70">
              This device · {new Date(active.localNote.updatedAt).toLocaleString()}
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-sky-50">
              {active.localNote.title || 'Untitled note'}
            </div>
            <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-xs text-slate-600 dark:text-sky-100/75">
              {getNotePlainText(active.localNote).slice(0, 600) || '(empty)'}
            </p>
          </div>

          <div className="rounded-xl border border-teal-500/25 bg-teal-500/[0.04] p-4 dark:border-teal-300/25 dark:bg-teal-400/[0.06]">
            <div className="text-xs font-medium text-teal-700 dark:text-teal-300">
              Google Drive · {new Date(active.remoteNote.updatedAt).toLocaleString()}
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-sky-50">
              {active.remoteNote.title || 'Untitled note'}
            </div>
            <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-xs text-slate-600 dark:text-sky-100/75">
              {getNotePlainText(active.remoteNote).slice(0, 600) || '(empty)'}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onResolve(active.noteId, 'both')}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-sky-300/20 dark:text-sky-100 dark:hover:bg-white/10 whitespace-nowrap"
          >
            Keep Both Copies
          </button>
          <button
            type="button"
            onClick={() => onResolve(active.noteId, 'remote')}
            className="rounded-lg border border-teal-600/30 bg-teal-600/10 px-3.5 py-2 text-sm font-medium text-teal-800 hover:bg-teal-600/15 dark:border-teal-300/30 dark:bg-teal-400/15 dark:text-teal-200 whitespace-nowrap"
          >
            Use Cloud Version
          </button>
          <button
            type="button"
            onClick={() => onResolve(active.noteId, 'local')}
            className="cove-accent-btn rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap"
          >
            Keep This Device
          </button>
        </div>
      </div>
    </div>
  );
};
