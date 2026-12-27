import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  CheckSquare,
  FileDown,
  ImagePlus,
  Paperclip,
  Palette,
  Tag,
  Trash2,
} from 'lucide-react';
import { formatRelativeDate, type Note } from '../types';
import { exportNoteAsDocx, exportNoteAsMarkdown, exportNoteAsPdf } from '../lib/exports';
import { ColorPalettePopover } from './ColorPalettePopover';

interface NoteEditorFooterProps {
  note: Note;
  isDark: boolean;
  allLabels: string[];
  labelDraft: string;
  showColors: boolean;
  showLabels: boolean;
  showReminder: boolean;
  showExport: boolean;
  imgRef: MutableRefObject<HTMLInputElement | null>;
  fileRef: MutableRefObject<HTMLInputElement | null>;
  setLabelDraft: Dispatch<SetStateAction<string>>;
  setShowColors: Dispatch<SetStateAction<boolean>>;
  setShowLabels: Dispatch<SetStateAction<boolean>>;
  setShowReminder: Dispatch<SetStateAction<boolean>>;
  setShowExport: Dispatch<SetStateAction<boolean>>;
  onPatch: (partial: Partial<Note>) => void;
  onToggleLabel: (label: string) => void;
  onToggleChecklistMode: () => void;
  onTrash: () => void;
  onClose: () => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function NoteEditorFooter({
  note,
  isDark,
  allLabels,
  labelDraft,
  showColors,
  showLabels,
  showReminder,
  showExport,
  imgRef,
  fileRef,
  setLabelDraft,
  setShowColors,
  setShowLabels,
  setShowReminder,
  setShowExport,
  onPatch,
  onToggleLabel,
  onToggleChecklistMode,
  onTrash,
  onClose,
  onNotify,
}: NoteEditorFooterProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.07] px-4 py-2.5 dark:border-cyan-300/15">
      <div className="flex flex-wrap items-center gap-0.5">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowColors((current) => !current);
              setShowLabels(false);
              setShowExport(false);
              setShowReminder(false);
            }}
            title="Color"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
          >
            <Palette className="h-4 w-4" />
          </button>
          {showColors && (
            <div className="absolute bottom-11 left-0 z-30">
              <ColorPalettePopover
                value={note.color}
                isDark={isDark}
                onChange={(color) => onPatch({ color })}
                onClose={() => setShowColors(false)}
              />
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowLabels((current) => !current);
              setShowColors(false);
              setShowExport(false);
              setShowReminder(false);
            }}
            title="Labels"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
          >
            <Tag className="h-4 w-4" />
          </button>
          {showLabels && (
            <div className="cove-glass absolute bottom-11 left-0 z-30 w-56 rounded-xl border p-2.5 shadow-xl">
              <input
                type="text"
                value={labelDraft}
                onChange={(event) => setLabelDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && labelDraft.trim()) {
                    event.preventDefault();
                    onToggleLabel(labelDraft.trim());
                    setLabelDraft('');
                  }
                }}
                placeholder="Add label & Enter"
                className="w-full rounded-md border border-slate-200 bg-white/80 px-2 py-1 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024] dark:text-sky-50"
              />
              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                {allLabels.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onToggleLabel(label)}
                    className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-xs text-slate-700 hover:bg-slate-900/5 dark:text-sky-100 dark:hover:bg-white/10"
                  >
                    <input
                      type="checkbox"
                      readOnly
                      checked={note.labels.includes(label)}
                      className="accent-teal-600"
                    />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowReminder((current) => !current);
              setShowColors(false);
              setShowLabels(false);
              setShowExport(false);
            }}
            title="Set reminder"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
          >
            <Bell className="h-4 w-4" />
          </button>
          {showReminder && (
            <div className="cove-glass absolute bottom-11 left-0 z-30 w-60 rounded-xl border p-3 shadow-xl">
              <div className="text-xs font-medium text-slate-700 dark:text-sky-100">Reminder</div>
              <input
                type="datetime-local"
                value={note.reminderAt ? note.reminderAt.slice(0, 16) : ''}
                onChange={(event) => {
                  onPatch({
                    reminderAt: event.target.value
                      ? new Date(event.target.value).toISOString()
                      : undefined,
                  });
                  setShowReminder(false);
                }}
                className="mt-2 w-full rounded-md border border-slate-200 bg-white/80 px-2 py-1.5 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024] dark:text-sky-50"
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleChecklistMode}
          title="Toggle checklist mode"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
        >
          <span className="sr-only">Toggle checklist mode</span>
          <CheckSquare className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => imgRef.current?.click()}
          title="Attach image"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
        >
          <ImagePlus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          title="Attach file"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
        >
          <Paperclip className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onPatch({ isArchived: !note.isArchived, isPinned: false })}
          title={note.isArchived ? 'Unarchive' : 'Archive'}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
        >
          {note.isArchived ? (
            <ArchiveRestore className="h-4 w-4" />
          ) : (
            <Archive className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          onClick={onTrash}
          title="Move to trash"
          className="rounded-lg p-2 text-slate-600 hover:bg-rose-500/10 hover:text-rose-600 dark:text-sky-200/80 dark:hover:text-rose-300"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden text-[11.5px] text-slate-500 dark:text-sky-200/60 sm:inline tabular-nums">
          Edited {formatRelativeDate(note.updatedAt)}
        </span>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowExport((current) => !current);
              setShowColors(false);
              setShowLabels(false);
              setShowReminder(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white/80 dark:border-cyan-300/20 dark:text-sky-100 dark:hover:bg-white/10 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>
          {showExport && (
            <div className="cove-glass absolute bottom-10 right-0 z-30 w-44 rounded-xl border p-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  exportNoteAsMarkdown(note, true);
                  setShowExport(false);
                  onNotify('Exported Markdown file (.md).', 'success');
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-800 hover:bg-slate-900/5 dark:text-sky-100 dark:hover:bg-white/10"
              >
                <span>Markdown</span>
                <span className="font-mono text-[10px] opacity-60">.md</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  exportNoteAsPdf(note);
                  setShowExport(false);
                  onNotify('Exported PDF document (.pdf).', 'success');
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-800 hover:bg-slate-900/5 dark:text-sky-100 dark:hover:bg-white/10"
              >
                <span>PDF Document</span>
                <span className="font-mono text-[10px] opacity-60">.pdf</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await exportNoteAsDocx(note);
                  setShowExport(false);
                  onNotify('Exported Word document (.docx).', 'success');
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-800 hover:bg-slate-900/5 dark:text-sky-100 dark:hover:bg-white/10"
              >
                <span>Word Document</span>
                <span className="font-mono text-[10px] opacity-60">.docx</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="cove-accent-btn rounded-lg px-4 py-1.5 text-xs font-medium whitespace-nowrap"
        >
          Done
        </button>
      </div>
    </div>
  );
}
