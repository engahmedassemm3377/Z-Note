import React, { useEffect, useRef, useState } from 'react';
import {
  Pin,
  X,
} from 'lucide-react';
import {
  getNoteColorClass,
  getTextSizeMeta,
  createId,
  type ChecklistItem,
  type Note,
  type NoteColor,
} from '../types';
import type { TransformKind } from '../lib/aiProviders';
import { NoteEditorBody } from './NoteEditorBody';
import { NoteEditorFooter } from './NoteEditorFooter';
import { NoteEditorToolbar } from './NoteEditorToolbar';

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

        <NoteEditorToolbar
          note={note}
          mode={mode}
          aiLoading={aiLoading}
          aiReady={aiReady}
          onWrapSelection={wrapSelection}
          onInsertLinePrefix={insertLinePrefix}
          onTextSizeChange={(textSize) => patch({ textSize })}
          onAITransform={runAI}
          onAISuggest={runAISuggest}
        />

        <NoteEditorBody
          note={note}
          mode={mode}
          editorClass={sizeMeta.editorClass}
          textareaRef={textareaRef}
          aiPreview={aiPreview}
          onPatch={patch}
          onToggleLabel={toggleLabel}
          onRemoveAttachment={(attachmentId) =>
            onRemoveAttachment(note.id, attachmentId)
          }
          onDismissAiPreview={() => setAiPreview(null)}
          onNotify={onNotify}
        />

        <NoteEditorFooter
          note={note}
          isDark={isDark}
          allLabels={allLabels}
          labelDraft={labelDraft}
          showColors={showColors}
          showLabels={showLabels}
          showReminder={showReminder}
          showExport={showExport}
          imgRef={imgRef}
          fileRef={fileRef}
          setLabelDraft={setLabelDraft}
          setShowColors={setShowColors}
          setShowLabels={setShowLabels}
          setShowReminder={setShowReminder}
          setShowExport={setShowExport}
          onPatch={patch}
          onToggleLabel={toggleLabel}
          onToggleChecklistMode={handleToggleChecklistMode}
          onTrash={() => {
            onTrash(note);
            onClose();
          }}
          onClose={onClose}
          onNotify={onNotify}
        />
      </div>
    </div>
  );
};
