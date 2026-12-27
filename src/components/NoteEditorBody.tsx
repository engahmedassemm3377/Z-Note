import type { RefObject } from 'react';
import { Bell, Copy, Plus, X } from 'lucide-react';
import { createId, type Note } from '../types';
import { MarkdownView } from './MarkdownView';
import { NoteAttachmentItem } from './NoteAttachmentItem';

interface NoteEditorBodyProps {
  note: Note;
  mode: 'edit' | 'split' | 'preview';
  editorClass: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  aiPreview: { label: string; text: string } | null;
  onPatch: (partial: Partial<Note>) => void;
  onToggleLabel: (label: string) => void;
  onRemoveAttachment: (attachmentId: string) => void;
  onDismissAiPreview: () => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function NoteEditorBody({
  note,
  mode,
  editorClass,
  textareaRef,
  aiPreview,
  onPatch,
  onToggleLabel,
  onRemoveAttachment,
  onDismissAiPreview,
  onNotify,
}: NoteEditorBodyProps) {
  const imageAttachments = note.attachments.filter((attachment) => attachment.isImage);
  const fileAttachments = note.attachments.filter((attachment) => !attachment.isImage);

  const replaceWithAiResult = (preview: { label: string; text: string }) => {
    if (note.isChecklist) {
      const checklistItems = preview.text
        .split(/\r?\n/)
        .filter((line) => line.trim())
        .map((line) => ({
          id: createId('chk'),
          text: line.replace(/^\s*-\s*\[[ xX]\]\s*/, '').replace(/^\s*[-*]\s+/, '').trim(),
          checked: /^\s*-\s*\[[xX]\]/.test(line),
        }));
      onPatch({ checklistItems });
    } else {
      onPatch({ content: preview.text });
    }
    onDismissAiPreview();
    onNotify('Replaced note content.', 'success');
  };

  const toggleMarkdownCheckbox = (lineIndex: number) => {
    const lines = note.content.split(/\r?\n/);
    const line = lines[lineIndex];
    if (!line) return;
    lines[lineIndex] = line.match(/^\s*-\s*\[[xX]\]/)
      ? line.replace(/^(\s*-\s*\[)[xX](\])/, '$1 $2')
      : line.replace(/^(\s*-\s*\[) (\])/, '$1x$2');
    onPatch({ content: lines.join('\n') });
  };

  return (
    <div className="cove-scroll flex-1 overflow-y-auto px-5 py-4">
      {aiPreview && (
        <div className="mb-4 rounded-xl border border-teal-500/30 bg-teal-500/[0.06] p-3.5 dark:border-teal-300/30 dark:bg-teal-400/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-teal-800 dark:text-teal-200">
              AI Result · {aiPreview.label}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => replaceWithAiResult(aiPreview)}
                className="cove-accent-btn rounded-md px-2.5 py-1 text-xs font-medium"
              >
                Replace
              </button>
              {!note.isChecklist && (
                <button
                  type="button"
                  onClick={() => {
                    onPatch({ content: `${note.content}\n\n${aiPreview.text}`.trim() });
                    onDismissAiPreview();
                    onNotify('Inserted below note.', 'success');
                  }}
                  className="rounded-md border border-slate-300/80 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white/70 dark:border-sky-300/25 dark:text-sky-100"
                >
                  Insert Below
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(aiPreview.text).catch(() => {});
                  onNotify('Copied AI result.', 'info');
                }}
                className="rounded-md p-1 text-slate-600 hover:bg-white/60 dark:text-sky-200"
                title="Copy"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onDismissAiPreview}
                className="rounded-md p-1 text-slate-500 hover:bg-white/60 dark:text-sky-200"
                title="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="mt-2 max-h-52 overflow-y-auto cove-scroll">
            <MarkdownView content={aiPreview.text} sizeClass="text-sm leading-relaxed" />
          </div>
        </div>
      )}

      {note.isChecklist ? (
        <div className="space-y-2">
          {note.checklistItems.map((checklistItem) => (
            <div key={checklistItem.id} className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={checklistItem.checked}
                onChange={() =>
                  onPatch({
                    checklistItems: note.checklistItems.map((item) =>
                      item.id === checklistItem.id
                        ? { ...item, checked: !item.checked }
                        : item
                    ),
                  })
                }
                className="h-4 w-4 accent-teal-600"
              />
              <input
                type="text"
                value={checklistItem.text}
                onChange={(event) =>
                  onPatch({
                    checklistItems: note.checklistItems.map((item) =>
                      item.id === checklistItem.id
                        ? { ...item, text: event.target.value }
                        : item
                    ),
                  })
                }
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    onPatch({
                      checklistItems: [
                        ...note.checklistItems,
                        { id: createId('chk'), text: '', checked: false },
                      ],
                    });
                  }
                }}
                placeholder="List item"
                className={`flex-1 bg-transparent focus:outline-none ${editorClass} text-slate-900 dark:text-sky-50 ${
                  checklistItem.checked ? 'line-through opacity-55' : ''
                }`}
              />
              <button
                type="button"
                onClick={() =>
                  onPatch({
                    checklistItems: note.checklistItems.filter(
                      (item) => item.id !== checklistItem.id
                    ),
                  })
                }
                className="rounded p-1 text-slate-400 hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onPatch({
                checklistItems: [
                  ...note.checklistItems,
                  { id: createId('chk'), text: '', checked: false },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 pt-1 text-xs font-medium text-teal-700 hover:text-teal-900 dark:text-cyan-300"
          >
            <Plus className="h-3.5 w-3.5" />
            Add item
          </button>
        </div>
      ) : (
        <div className={mode === 'split' ? 'grid gap-5 md:grid-cols-2' : ''}>
          {mode !== 'preview' && (
            <textarea
              ref={textareaRef}
              value={note.content}
              onChange={(event) => onPatch({ content: event.target.value })}
              rows={mode === 'split' ? 14 : 12}
              placeholder="Write in Markdown... Drag and drop images or files anywhere in this window."
              className={`w-full resize-none bg-transparent focus:outline-none ${editorClass} text-slate-800 placeholder:text-slate-400 dark:text-sky-50 dark:placeholder:text-sky-300/40`}
            />
          )}
          {mode !== 'edit' && (
            <div
              className={
                mode === 'split'
                  ? 'rounded-xl border border-slate-900/[0.06] bg-white/40 p-4 dark:border-cyan-300/15 dark:bg-[#051126]/40'
                  : ''
              }
            >
              {note.content.trim() ? (
                <MarkdownView
                  content={note.content}
                  sizeClass={editorClass}
                  onToggleCheckbox={toggleMarkdownCheckbox}
                />
              ) : (
                <p className="text-sm italic text-slate-400 dark:text-sky-300/40">
                  Nothing to preview yet.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {(imageAttachments.length > 0 || fileAttachments.length > 0) && (
        <div className="mt-5 space-y-3 border-t border-slate-900/[0.06] pt-4 dark:border-cyan-300/15">
          {imageAttachments.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {imageAttachments.map((attachment) => (
                <NoteAttachmentItem
                  key={attachment.id}
                  attachment={attachment}
                  onRemove={() => onRemoveAttachment(attachment.id)}
                />
              ))}
            </div>
          )}
          {fileAttachments.length > 0 && (
            <div className="space-y-2">
              {fileAttachments.map((attachment) => (
                <NoteAttachmentItem
                  key={attachment.id}
                  attachment={attachment}
                  onRemove={() => onRemoveAttachment(attachment.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {(note.labels.length > 0 || note.reminderAt) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-sky-200/80">
          {note.labels.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => onToggleLabel(label)}
              className="inline-flex items-center gap-1 hover:text-rose-600 dark:hover:text-rose-300"
            >
              <span>#{label}</span>
              <X className="h-3 w-3" />
            </button>
          ))}
          {note.reminderAt && (
            <button
              type="button"
              onClick={() => onPatch({ reminderAt: undefined })}
              className="inline-flex items-center gap-1 text-amber-700 hover:text-rose-600 dark:text-amber-300"
              title="Clear reminder"
            >
              <Bell className="h-3 w-3" />
              <span>{new Date(note.reminderAt).toLocaleString()}</span>
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
