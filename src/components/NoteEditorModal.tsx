import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  Bold,
  CheckSquare,
  Code2,
  Copy,
  Download,
  FileDown,
  Heading2,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  Loader2,
  Palette,
  Paperclip,
  Pin,
  Plus,
  Quote,
  Sparkles,
  Strikethrough,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatBytes,
  formatRelativeDate,
  getNoteColorClass,
  getTextSizeMeta,
  TEXT_SIZE_OPTIONS,
  createId,
  type AttachmentMeta,
  type ChecklistItem,
  type Note,
  type NoteColor,
  type TextSize,
} from '../types';
import { getAttachmentBlob } from '../lib/db';
import { exportNoteAsDocx, exportNoteAsMarkdown, exportNoteAsPdf } from '../lib/exports';
import type { TransformKind } from '../lib/aiProviders';
import { ColorPalettePopover } from './ColorPalettePopover';
import { MarkdownView } from './MarkdownView';

interface NoteEditorModalProps {
  note: Note | null;
  isDark: boolean;
  allLabels: string[];
  aiReady: boolean;
  onClose: () => void;
  onUpdate: (updated: Note) => void;
  onAddAttachments: (noteId: string, files: File[]) => Promise<void>;
  onRemoveAttachment: (noteId: string, attId: string) => Promise<void>;
  onTrash: (note: Note) => void;
  onAITransform: (note: Note, kind: TransformKind) => Promise<string | null>;
  onAISuggest: (note: Note) => Promise<{ title: string; labels: string[]; color: NoteColor } | null>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

function AttachmentItem({
  att,
  onRemove,
}: {
  att: AttachmentMeta;
  onRemove: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    getAttachmentBlob(att.id).then((blob) => {
      if (!active || !blob) return;
      objUrl = URL.createObjectURL(blob);
      setUrl(objUrl);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [att.id]);

  if (att.isImage) {
    return (
      <div className="group relative overflow-hidden rounded-xl border border-slate-200/80 dark:border-cyan-300/20">
        {url ? (
          <img src={url} alt={att.name} className="h-36 w-full object-cover" />
        ) : (
          <div className="flex h-36 items-center justify-center bg-slate-100 text-xs text-slate-400 dark:bg-slate-900/50">
            Loading image...
          </div>
        )}
        <div className="flex items-center justify-between gap-2 bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-[#061327]/90 dark:text-sky-200">
          <span className="truncate">{att.name}</span>
          <div className="flex items-center gap-1 shrink-0">
            {url && (
              <a
                href={url}
                download={att.name}
                className="rounded p-0.5 hover:bg-slate-900/10 dark:hover:bg-white/10"
                title="Download"
              >
                <Download className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onRemove}
              className="rounded p-0.5 hover:bg-rose-500/15 hover:text-rose-600"
              title="Remove"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/60 px-3 py-2 text-xs text-slate-700 dark:border-cyan-300/20 dark:bg-[#061327]/60 dark:text-sky-100">
      <div className="flex min-w-0 items-center gap-2">
        <Paperclip className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-300" />
        <span className="truncate font-medium">{att.name}</span>
        <span className="shrink-0 text-slate-400 tabular-nums">{formatBytes(att.size)}</span>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {url && (
          <a
            href={url}
            download={att.name}
            className="rounded p-1 hover:bg-slate-900/5 dark:hover:bg-white/10"
            title="Download file"
          >
            <Download className="h-3.5 w-3.5" />
          </a>
        )}
        <button
          type="button"
          onClick={onRemove}
          className="rounded p-1 hover:bg-rose-500/10 hover:text-rose-600"
          title="Remove file"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export const NoteEditorModal: React.FC<NoteEditorModalProps> = ({
  note,
  isDark,
  allLabels,
  aiReady,
  onClose,
  onUpdate,
  onAddAttachments,
  onRemoveAttachment,
  onTrash,
  onAITransform,
  onAISuggest,
  onNotify,
}) => {
  const [mode, setMode] = useState<'edit' | 'split' | 'preview'>('edit');
  const [showColors, setShowColors] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showReminder, setShowReminder] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  const [aiLoading, setAiLoading] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<{ label: string; text: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAiPreview(null);
    setShowColors(false);
    setShowLabels(false);
    setShowExport(false);
    setShowReminder(false);
  }, [note?.id]);

  if (!note) return null;

  const sizeMeta = getTextSizeMeta(note.textSize);

  const patch = (partial: Partial<Note>) => {
    onUpdate({
      ...note,
      ...partial,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
  };

  const wrapSelection = (before: string, after = before, placeholder = 'text') => {
    const el = textareaRef.current;
    if (!el || note.isChecklist) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = note.content.slice(start, end) || placeholder;
    const next = `${note.content.slice(0, start)}${before}${selected}${after}${note.content.slice(end)}`;
    patch({ content: next });
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 0);
  };

  const insertLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el || note.isChecklist) return;
    const start = el.selectionStart;
    const lineStart = note.content.lastIndexOf('\n', start - 1) + 1;
    const next = `${note.content.slice(0, lineStart)}${prefix}${note.content.slice(lineStart)}`;
    patch({ content: next });
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length);
    }, 0);
  };

  const handleToggleChecklistMode = () => {
    if (!note.isChecklist) {
      const items: ChecklistItem[] = note.content
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => ({
          id: createId('chk'),
          text: l.replace(/^\s*-\s*\[[ xX]\]\s*/, '').trim(),
          checked: /^\s*-\s*\[[xX]\]/.test(l),
        }));
      patch({
        isChecklist: true,
        checklistItems: items.length > 0 ? items : [{ id: createId('chk'), text: '', checked: false }],
      });
    } else {
      const md = note.checklistItems.map((i) => `- [${i.checked ? 'x' : ' '}] ${i.text}`).join('\n');
      patch({ isChecklist: false, content: md });
    }
  };

  const runAI = async (kind: TransformKind, label: string) => {
    setAiLoading(kind);
    try {
      const result = await onAITransform(note, kind);
      if (result) setAiPreview({ label, text: result });
    } finally {
      setAiLoading(null);
    }
  };

  const runAISuggest = async () => {
    setAiLoading('suggest');
    try {
      const result = await onAISuggest(note);
      if (result) {
        patch({
          title: result.title || note.title,
          labels: Array.from(new Set([...note.labels, ...result.labels])),
          color: result.color || note.color,
        });
        onNotify('Updated title, labels, and color suggestion.', 'success');
      }
    } finally {
      setAiLoading(null);
    }
  };

  const toggleLabel = (lbl: string) => {
    const next = note.labels.includes(lbl)
      ? note.labels.filter((x) => x !== lbl)
      : [...note.labels, lbl];
    patch({ labels: next });
  };

  const imageAtts = note.attachments.filter((a) => a.isImage);
  const fileAtts = note.attachments.filter((a) => !a.isImage);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-6 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            await onAddAttachments(note.id, Array.from(e.dataTransfer.files));
          }
        }}
        className={`relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${getNoteColorClass(
          note.color
        )} ${isDragging ? 'ring-2 ring-teal-500' : ''}`}
      >
        <input
          ref={imgRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={async (e) => {
            if (e.target.files?.length) await onAddAttachments(note.id, Array.from(e.target.files));
            e.target.value = '';
          }}
        />
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          onChange={async (e) => {
            if (e.target.files?.length) await onAddAttachments(note.id, Array.from(e.target.files));
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="flex items-center gap-3 border-b border-slate-900/[0.07] px-5 py-3.5 dark:border-cyan-300/15">
          <input
            type="text"
            value={note.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="Untitled note"
            className="flex-1 bg-transparent text-xl font-semibold tracking-tight text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 dark:placeholder:text-sky-300/40"
          />

          <div className="flex items-center gap-1 rounded-lg bg-slate-900/[0.05] p-0.5 dark:bg-white/[0.07]">
            {(['edit', 'split', 'preview'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize cove-transition whitespace-nowrap ${
                  mode === m
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-400/20 dark:text-teal-200'
                    : 'text-slate-600 hover:text-slate-900 dark:text-sky-200/70 dark:hover:text-white'
                } ${m === 'split' ? 'hidden md:inline-flex' : ''}`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => patch({ isPinned: !note.isPinned })}
            title={note.isPinned ? 'Unpin' : 'Pin'}
            className={`rounded-lg p-1.5 cove-transition ${
              note.isPinned
                ? 'bg-teal-600/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300'
                : 'text-slate-500 hover:bg-slate-900/5 dark:text-sky-200/70 dark:hover:bg-white/10'
            }`}
          >
            <Pin className={`h-4 w-4 ${note.isPinned ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Formatting & Text Size Toolbar */}
        {!note.isChecklist && mode !== 'preview' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/[0.06] px-4 py-2 dark:border-cyan-300/12">
            <div className="flex flex-wrap items-center gap-0.5">
              <button type="button" onClick={() => wrapSelection('**')} title="Bold" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
                <Bold className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => wrapSelection('*')} title="Italic" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
                <Italic className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => wrapSelection('~~')} title="Strikethrough" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
                <Strikethrough className="h-4 w-4" />
              </button>
              <span className="mx-1 h-4 w-px bg-slate-300/70 dark:bg-sky-300/20" />
              <button type="button" onClick={() => insertLinePrefix('## ')} title="Heading" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
                <Heading2 className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => insertLinePrefix('> ')} title="Quote" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
                <Quote className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => insertLinePrefix('- [ ] ')} title="Checklist item" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
                <CheckSquare className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => wrapSelection('`', '`', 'code')} title="Inline code" className="rounded-lg px-2 py-1 font-mono text-xs text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
                {'`c`'}
              </button>
              <button
                type="button"
                onClick={() => wrapSelection('```ts\n', '\n```', '// code snippet')}
                title="Code block"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
              >
                <Code2 className="h-4 w-4" />
                <span>Code</span>
              </button>
              <button
                type="button"
                onClick={() => wrapSelection('[', '](https://example.com)', 'link text')}
                title="Link"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
              >
                <LinkIcon className="h-4 w-4" />
              </button>
            </div>

            {/* Text size selector */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-900/[0.05] p-0.5 dark:bg-white/[0.07]" role="group" aria-label="Text size">
              {TEXT_SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ textSize: opt.id as TextSize })}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold cove-transition ${
                    note.textSize === opt.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-400/20 dark:text-teal-200'
                      : 'text-slate-500 hover:text-slate-900 dark:text-sky-200/70'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Inline AI quick bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-900/[0.06] px-4 py-2 cove-scroll dark:border-cyan-300/12">
          <span className="mr-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-teal-700 dark:text-cyan-300 whitespace-nowrap shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
            AI
          </span>
          {(
            [
              { kind: 'summarize', label: 'Summarize' },
              { kind: 'rewrite_clear', label: 'Rewrite' },
              { kind: 'fix_grammar', label: 'Fix Grammar' },
              { kind: 'expand', label: 'Expand' },
              { kind: 'to_checklist', label: 'To Checklist' },
            ] as Array<{ kind: TransformKind; label: string }>
          ).map((action) => (
            <button
              key={action.kind}
              type="button"
              disabled={aiLoading !== null}
              onClick={() => runAI(action.kind, action.label)}
              title={aiReady ? action.label : 'Add an AI key in Vault & Keys'}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-900/10 bg-white/55 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-cyan-300/20 dark:bg-white/[0.06] dark:text-sky-100 dark:hover:bg-cyan-400/15 whitespace-nowrap shrink-0"
            >
              {aiLoading === action.kind && <Loader2 className="h-3 w-3 animate-spin" />}
              {action.label}
            </button>
          ))}
          <button
            type="button"
            disabled={aiLoading !== null}
            onClick={runAISuggest}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-600/25 bg-teal-600/[0.08] px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-600/15 disabled:opacity-50 dark:border-teal-300/30 dark:bg-teal-400/12 dark:text-teal-200 whitespace-nowrap shrink-0"
          >
            {aiLoading === 'suggest' && <Loader2 className="h-3 w-3 animate-spin" />}
            Auto-Title & Tag
          </button>
        </div>

        {/* Body */}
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
                    onClick={() => {
                      if (note.isChecklist) {
                        const nextItems = aiPreview.text
                          .split(/\r?\n/)
                          .filter((l) => l.trim())
                          .map((l) => ({
                            id: createId('chk'),
                            text: l.replace(/^\s*-\s*\[[ xX]\]\s*/, '').replace(/^\s*[-*]\s+/, '').trim(),
                            checked: /^\s*-\s*\[[xX]\]/.test(l),
                          }));
                        patch({ checklistItems: nextItems });
                      } else {
                        patch({ content: aiPreview.text });
                      }
                      setAiPreview(null);
                      onNotify('Replaced note content.', 'success');
                    }}
                    className="cove-accent-btn rounded-md px-2.5 py-1 text-xs font-medium"
                  >
                    Replace
                  </button>
                  {!note.isChecklist && (
                    <button
                      type="button"
                      onClick={() => {
                        patch({ content: `${note.content}\n\n${aiPreview.text}`.trim() });
                        setAiPreview(null);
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
                    onClick={() => setAiPreview(null)}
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
              {note.checklistItems.map((item) => (
                <div key={item.id} className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() =>
                      patch({
                        checklistItems: note.checklistItems.map((x) =>
                          x.id === item.id ? { ...x, checked: !x.checked } : x
                        ),
                      })
                    }
                    className="h-4 w-4 accent-teal-600"
                  />
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) =>
                      patch({
                        checklistItems: note.checklistItems.map((x) =>
                          x.id === item.id ? { ...x, text: e.target.value } : x
                        ),
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        patch({
                          checklistItems: [
                            ...note.checklistItems,
                            { id: createId('chk'), text: '', checked: false },
                          ],
                        });
                      }
                    }}
                    placeholder="List item"
                    className={`flex-1 bg-transparent focus:outline-none ${sizeMeta.editorClass} text-slate-900 dark:text-sky-50 ${
                      item.checked ? 'line-through opacity-55' : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patch({
                        checklistItems: note.checklistItems.filter((x) => x.id !== item.id),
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
                  patch({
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
                  onChange={(e) => patch({ content: e.target.value })}
                  rows={mode === 'split' ? 14 : 12}
                  placeholder="Write in Markdown... Drag and drop images or files anywhere in this window."
                  className={`w-full resize-none bg-transparent focus:outline-none ${sizeMeta.editorClass} text-slate-800 placeholder:text-slate-400 dark:text-sky-50 dark:placeholder:text-sky-300/40`}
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
                      sizeClass={sizeMeta.editorClass}
                      onToggleCheckbox={(lineIdx) => {
                        const lines = note.content.split(/\r?\n/);
                        const line = lines[lineIdx];
                        if (!line) return;
                        lines[lineIdx] = line.match(/^\s*-\s*\[[xX]\]/)
                          ? line.replace(/^(\s*-\s*\[)[xX](\])/, '$1 $2')
                          : line.replace(/^(\s*-\s*\[) (\])/, '$1x$2');
                        patch({ content: lines.join('\n') });
                      }}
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

          {/* Attachments */}
          {(imageAtts.length > 0 || fileAtts.length > 0) && (
            <div className="mt-5 space-y-3 border-t border-slate-900/[0.06] pt-4 dark:border-cyan-300/15">
              {imageAtts.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {imageAtts.map((att) => (
                    <AttachmentItem
                      key={att.id}
                      att={att}
                      onRemove={() => onRemoveAttachment(note.id, att.id)}
                    />
                  ))}
                </div>
              )}
              {fileAtts.length > 0 && (
                <div className="space-y-2">
                  {fileAtts.map((att) => (
                    <AttachmentItem
                      key={att.id}
                      att={att}
                      onRemove={() => onRemoveAttachment(note.id, att.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Labels & Reminder quiet row */}
          {(note.labels.length > 0 || note.reminderAt) && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-sky-200/80">
              {note.labels.map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => toggleLabel(lbl)}
                  className="inline-flex items-center gap-1 hover:text-rose-600 dark:hover:text-rose-300"
                >
                  <span>#{lbl}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
              {note.reminderAt && (
                <button
                  type="button"
                  onClick={() => patch({ reminderAt: undefined })}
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

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.07] px-4 py-2.5 dark:border-cyan-300/15">
          <div className="flex flex-wrap items-center gap-0.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowColors((v) => !v);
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
                    onChange={(color) => patch({ color })}
                    onClose={() => setShowColors(false)}
                  />
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowLabels((v) => !v);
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
                    onChange={(e) => setLabelDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && labelDraft.trim()) {
                        e.preventDefault();
                        toggleLabel(labelDraft.trim());
                        setLabelDraft('');
                      }
                    }}
                    placeholder="Add label & Enter"
                    className="w-full rounded-md border border-slate-200 bg-white/80 px-2 py-1 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024] dark:text-sky-50"
                  />
                  <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                    {allLabels.map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => toggleLabel(lbl)}
                        className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-xs text-slate-700 hover:bg-slate-900/5 dark:text-sky-100 dark:hover:bg-white/10"
                      >
                        <input type="checkbox" readOnly checked={note.labels.includes(lbl)} className="accent-teal-600" />
                        <span className="truncate">{lbl}</span>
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
                  setShowReminder((v) => !v);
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
                    onChange={(e) => {
                      patch({ reminderAt: e.target.value ? new Date(e.target.value).toISOString() : undefined });
                      setShowReminder(false);
                    }}
                    className="mt-2 w-full rounded-md border border-slate-200 bg-white/80 px-2 py-1.5 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024] dark:text-sky-50"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleChecklistMode}
              title="Toggle checklist mode"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
            >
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
              onClick={() => patch({ isArchived: !note.isArchived, isPinned: false })}
              title={note.isArchived ? 'Unarchive' : 'Archive'}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
            >
              {note.isArchived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                onTrash(note);
                onClose();
              }}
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
                  setShowExport((v) => !v);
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
      </div>
    </div>
  );
};
