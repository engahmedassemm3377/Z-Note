import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  Check,
  Cloud,
  FileDown,
  Gift,
  Palette,
  Paperclip,
  Pin,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getAttachmentBlob } from '../lib/db';
import {
  formatRelativeDate,
  getNoteColorClass,
  getTextSizeMeta,
  type Note,
  type NoteColor,
} from '../types';
import { ColorPalettePopover } from './ColorPalettePopover';
import { MarkdownView } from './MarkdownView';

interface NoteCardProps {
  note: Note;
  isDark: boolean;
  isSelected?: boolean;
  listView?: boolean;
  aiReason?: string;
  aiReady: boolean;
  showGiftSeal?: boolean;
  onOpen: (note: Note) => void;
  onTogglePin: (note: Note) => void;
  onColorChange: (note: Note, color: NoteColor) => void;
  onArchive: (note: Note) => void;
  onTrash: (note: Note) => void;
  onRestore: (note: Note) => void;
  onDeleteForever: (note: Note) => void;
  onToggleChecklistItem: (note: Note, itemId: string) => void;
  onToggleMarkdownCheckbox: (note: Note, lineIndex: number) => void;
  onQuickAIOrganize: (note: Note) => void;
  onExportMd: (note: Note) => void;
}

export const NoteCard: React.FC<NoteCardProps> = ({
  note,
  isDark,
  isSelected = false,
  listView = false,
  aiReason,
  aiReady,
  showGiftSeal = false,
  onOpen,
  onTogglePin,
  onColorChange,
  onArchive,
  onTrash,
  onRestore,
  onDeleteForever,
  onToggleChecklistItem,
  onToggleMarkdownCheckbox,
  onQuickAIOrganize,
  onExportMd,
}) => {
  const [showColors, setShowColors] = useState(false);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  const firstImage = note.attachments.find((a) => a.isImage);
  useEffect(() => {
    let active = true;
    let url: string | null = null;
    if (firstImage) {
      getAttachmentBlob(firstImage.id).then((blob) => {
        if (!active || !blob) return;
        url = URL.createObjectURL(blob);
        setCoverUrl(url);
      });
    } else {
      setCoverUrl(null);
    }
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [firstImage?.id]);

  const sizeMeta = getTextSizeMeta(note.textSize);
  const fileCount = note.attachments.length;
  const completedCount = note.checklistItems.filter((i) => i.checked).length;

  return (
    <article
      onClick={() => onOpen(note)}
      className={`group relative rounded-2xl border cove-transition cursor-pointer break-inside-avoid ${getNoteColorClass(
        note.color
      )} ${
        isSelected
          ? 'ring-2 ring-teal-500/60 dark:ring-cyan-300/60'
          : 'hover:border-slate-300 dark:hover:border-cyan-300/35'
      } ${listView ? 'w-full' : 'mb-4'}`}
    >
      {coverUrl && (
        <div className="overflow-hidden rounded-t-2xl border-b border-slate-900/[0.06] dark:border-cyan-300/15">
          <img
            src={coverUrl}
            alt={firstImage?.name || 'Attached image'}
            className="max-h-52 w-full object-cover"
          />
        </div>
      )}

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          {note.title ? (
            <h3 className="flex items-center gap-1.5 text-[15.5px] font-semibold leading-snug text-slate-900 dark:text-sky-50 break-words">
              {showGiftSeal && (
                <span
                  title="Birthday gift from Ahmed Assem"
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-red-500 to-rose-700 text-white shadow-sm"
                >
                  <Gift className="h-3 w-3" />
                </span>
              )}
              <span>{note.title}</span>
            </h3>
          ) : (
            <span className="text-xs font-medium text-slate-400 dark:text-sky-300/45">
              Untitled note
            </span>
          )}

          {!note.isTrashed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(note);
              }}
              aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
              title={note.isPinned ? 'Unpin note' : 'Pin note'}
              className={`-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 cove-transition ${
                note.isPinned
                  ? 'text-teal-700 hover:bg-teal-600/10 dark:text-teal-300 dark:hover:bg-teal-400/15'
                  : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-slate-900/5 hover:text-slate-700 dark:text-sky-200/60 dark:hover:bg-white/10 dark:hover:text-white'
              }`}
            >
              <Pin className={`h-4 w-4 ${note.isPinned ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>

        {aiReason && (
          <p className="mt-1.5 text-xs font-medium text-teal-700 dark:text-teal-300">
            Match: {aiReason}
          </p>
        )}

        <div className="mt-2">
          {note.isChecklist ? (
            <div className="space-y-1.5">
              {note.checklistItems.slice(0, 8).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleChecklistItem(note, item.id);
                  }}
                  className={`flex w-full items-start gap-2 text-left ${sizeMeta.previewClass} text-slate-700 dark:text-sky-50/90`}
                >
                  <span
                    className={`mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border cove-transition ${
                      item.checked
                        ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-400 dark:bg-teal-400 dark:text-slate-950'
                        : 'border-slate-400/70 dark:border-sky-300/40'
                    }`}
                  >
                    {item.checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </span>
                  <span className={item.checked ? 'line-through opacity-55' : ''}>
                    {item.text || <span className="opacity-40">Empty item</span>}
                  </span>
                </button>
              ))}
              {note.checklistItems.length > 8 && (
                <p className="text-xs text-slate-500 dark:text-sky-200/60 tabular-nums">
                  +{note.checklistItems.length - 8} more items
                </p>
              )}
            </div>
          ) : note.content.trim() ? (
            <div className="max-h-60 overflow-hidden">
              <MarkdownView
                content={note.content}
                sizeClass={sizeMeta.previewClass}
                compact
                maxLines={9}
                onToggleCheckbox={(lineIdx) => onToggleMarkdownCheckbox(note, lineIdx)}
              />
            </div>
          ) : (
            <p className="text-xs text-slate-400 dark:text-sky-300/40 italic">Empty note</p>
          )}
        </div>

        {/* Unboxed quiet metadata line with dot separators */}
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500 dark:text-sky-200/65 tabular-nums">
          {note.labels.length > 0 && (
            <>
              <span>{note.labels.slice(0, 3).join(', ')}{note.labels.length > 3 ? ` +${note.labels.length - 3}` : ''}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{formatRelativeDate(note.updatedAt)}</span>
          {note.isChecklist && note.checklistItems.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {completedCount}/{note.checklistItems.length} done
              </span>
            </>
          )}
          {fileCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Paperclip className="h-3 w-3" />
                {fileCount}
              </span>
            </>
          )}
          {note.reminderAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <Bell className="h-3 w-3" />
                {new Date(note.reminderAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            </>
          )}
          {note.syncStatus === 'synced' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1" title="Synced encrypted to Google Drive">
                <Cloud className="h-3 w-3" />
                Synced
              </span>
            </>
          )}
          {note.syncStatus === 'conflict' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-rose-600 dark:text-rose-300">Conflict</span>
            </>
          )}
        </div>

        {/* Hover action toolbar */}
        <div
          className="mt-2.5 flex items-center justify-between gap-1 border-t border-slate-900/[0.06] pt-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 cove-transition dark:border-cyan-300/12"
          onClick={(e) => e.stopPropagation()}
        >
          {note.isTrashed ? (
            <div className="flex w-full items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => onRestore(note)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200 dark:hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore
              </button>
              <button
                type="button"
                onClick={() => onDeleteForever(note)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-0.5">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowColors((v) => !v)}
                    aria-label="Change color"
                    title="Color"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <Palette className="h-3.5 w-3.5" />
                  </button>
                  {showColors && (
                    <div className="absolute bottom-9 left-0 z-30">
                      <ColorPalettePopover
                        value={note.color}
                        isDark={isDark}
                        onChange={(color) => onColorChange(note, color)}
                        onClose={() => setShowColors(false)}
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onArchive(note)}
                  aria-label={note.isArchived ? 'Unarchive note' : 'Archive note'}
                  title={note.isArchived ? 'Unarchive' : 'Archive'}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  {note.isArchived ? (
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onExportMd(note)}
                  aria-label="Download Markdown"
                  title="Download .md"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/[0.06] hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <FileDown className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onTrash(note)}
                  aria-label="Move to trash"
                  title="Move to trash"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-600 dark:text-sky-200/75 dark:hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onQuickAIOrganize(note)}
                aria-label="AI name and organize"
                title={aiReady ? 'AI name, label & tint' : 'Add an AI key to auto-organize'}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-600/10 dark:text-cyan-300 dark:hover:bg-cyan-400/12 whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Organize</span>
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
};
