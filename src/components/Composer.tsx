import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  ImagePlus,
  Loader2,
  Palette,
  Paperclip,
  Pin,
  Plus,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  createId,
  getNoteColorClass,
  type AttachmentMeta,
  type ChecklistItem,
  type NoteColor,
} from '../types';
import { ColorPalettePopover } from './ColorPalettePopover';

interface ComposerProps {
  isDark: boolean;
  allLabels: string[];
  activeLabel?: string;
  aiReady: boolean;
  onCreate: (draft: {
    title: string;
    content: string;
    isChecklist: boolean;
    checklistItems: ChecklistItem[];
    color: NoteColor;
    labels: string[];
    isPinned: boolean;
    files: Array<{ meta: AttachmentMeta; blob: Blob }>;
  }) => Promise<void>;
  onAISuggest: (content: string) => Promise<{
    title: string;
    labels: string[];
    color: NoteColor;
  } | null>;
}

export const Composer: React.FC<ComposerProps> = ({
  isDark,
  allLabels,
  activeLabel,
  aiReady,
  onCreate,
  onAISuggest,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isChecklist, setIsChecklist] = useState(false);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [newItemText, setNewItemText] = useState('');
  const [color, setColor] = useState<NoteColor>('default');
  const [labels, setLabels] = useState<string[]>([]);
  const [isPinned, setIsPinned] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<Array<{ meta: AttachmentMeta; blob: Blob }>>([]);
  const [showColors, setShowColors] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  const [isSuggesting, setIsSuggesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setTitle('');
    setContent('');
    setIsChecklist(false);
    setItems([]);
    setNewItemText('');
    setColor('default');
    setLabels([]);
    setIsPinned(false);
    setPendingFiles([]);
    setShowColors(false);
    setShowLabels(false);
    setLabelDraft('');
    setExpanded(false);
  };

  const handleOpen = (checklistMode = false) => {
    if (!expanded) {
      setExpanded(true);
      setIsChecklist(checklistMode);
      if (activeLabel && !labels.includes(activeLabel)) {
        setLabels([activeLabel]);
      }
      if (checklistMode && items.length === 0) {
        setItems([{ id: createId('chk'), text: '', checked: false }]);
      }
    }
  };

  const handleSave = async () => {
    const hasContent =
      title.trim() ||
      content.trim() ||
      items.some((i) => i.text.trim()) ||
      pendingFiles.length > 0;
    if (!hasContent) {
      reset();
      return;
    }
    const cleanItems = items.filter((i) => i.text.trim());
    if (newItemText.trim()) {
      cleanItems.push({ id: createId('chk'), text: newItemText.trim(), checked: false });
    }
    await onCreate({
      title: title.trim(),
      content,
      isChecklist,
      checklistItems: cleanItems,
      color,
      labels,
      isPinned,
      files: pendingFiles,
    });
    reset();
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: Array<{ meta: AttachmentMeta; blob: Blob }> = [];
    for (const file of Array.from(fileList)) {
      added.push({
        meta: {
          id: createId('att'),
          noteId: '',
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          isImage: file.type.startsWith('image/'),
          createdAt: new Date().toISOString(),
        },
        blob: file,
      });
    }
    setPendingFiles((prev) => [...prev, ...added]);
    setExpanded(true);
  };

  const handleAISuggestClick = async () => {
    const text = isChecklist
      ? items.map((i) => i.text).join('\n')
      : content;
    if (!text.trim() && !title.trim()) return;
    setIsSuggesting(true);
    try {
      const result = await onAISuggest(`${title}\n${text}`);
      if (result) {
        if (result.title && !title.trim()) setTitle(result.title);
        if (result.labels.length > 0) {
          setLabels((prev) => Array.from(new Set([...prev, ...result.labels])));
        }
        if (result.color) setColor(result.color);
      }
    } finally {
      setIsSuggesting(false);
    }
  };

  const toggleLabel = (lbl: string) => {
    setLabels((prev) => (prev.includes(lbl) ? prev.filter((x) => x !== lbl) : [...prev, lbl]));
  };

  return (
    <div className="mx-auto mb-7 w-full max-w-2xl">
      <input
        ref={imgRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={fileRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      <div
        className={`rounded-2xl border cove-transition ${getNoteColorClass(color)} ${
          expanded ? 'p-4 shadow-md' : 'px-4 py-2.5'
        }`}
      >
        {!expanded ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleOpen(false)}
              className="flex-1 text-left text-[15px] text-slate-500 dark:text-sky-200/70"
            >
              Take a note...
            </button>
            <button
              type="button"
              onClick={() => handleOpen(true)}
              aria-label="New checklist"
              title="New checklist"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <CheckSquare className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={() => imgRef.current?.click()}
              aria-label="Attach image"
              title="Attach image"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <ImagePlus className="h-4.5 w-4.5" />
            </button>
          </div>
        ) : (
          <div>
            <div className="flex items-start gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title"
                className="flex-1 bg-transparent text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 dark:placeholder:text-sky-300/45"
              />
              <button
                type="button"
                onClick={() => setIsPinned((p) => !p)}
                aria-label={isPinned ? 'Unpin' : 'Pin'}
                title={isPinned ? 'Unpin' : 'Pin'}
                className={`rounded-lg p-1.5 cove-transition ${
                  isPinned
                    ? 'text-teal-700 bg-teal-600/10 dark:text-teal-300 dark:bg-teal-400/15'
                    : 'text-slate-400 hover:bg-slate-900/5 hover:text-slate-800 dark:text-sky-200/60 dark:hover:bg-white/10'
                }`}
              >
                <Pin className={`h-4 w-4 ${isPinned ? 'fill-current' : ''}`} />
              </button>
            </div>

            {isChecklist ? (
              <div className="mt-3 space-y-2">
                {items.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={() =>
                        setItems((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, checked: !x.checked } : x))
                        )
                      }
                      className="h-4 w-4 accent-teal-600"
                    />
                    <input
                      type="text"
                      value={item.text}
                      autoFocus={idx === items.length - 1 && !item.text}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x))
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setItems((prev) => [
                            ...prev,
                            { id: createId('chk'), text: '', checked: false },
                          ]);
                        }
                      }}
                      placeholder="List item"
                      className={`flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 ${
                        item.checked ? 'line-through opacity-55' : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                      aria-label="Remove item"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [...prev, { id: createId('chk'), text: '', checked: false }])
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 dark:text-cyan-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add item
                </button>
              </div>
            ) : (
              <textarea
                autoFocus
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write in Markdown... (**bold**, `code`, - [ ] checklist)"
                className="mt-2.5 w-full resize-none bg-transparent text-[14.5px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 dark:placeholder:text-sky-300/45"
              />
            )}

            {(pendingFiles.length > 0 || labels.length > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-sky-200/80">
                {labels.map((lbl) => (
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
                {pendingFiles.map((f) => (
                  <span key={f.meta.id} className="inline-flex items-center gap-1">
                    <Paperclip className="h-3 w-3" />
                    <span className="max-w-[160px] truncate">{f.meta.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingFiles((prev) => prev.filter((x) => x.meta.id !== f.meta.id))
                      }
                      aria-label={`Remove ${f.meta.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.06] pt-2.5 dark:border-cyan-300/12">
              <div className="flex items-center gap-0.5">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowColors((v) => !v);
                      setShowLabels(false);
                    }}
                    title="Color"
                    aria-label="Color"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10"
                  >
                    <Palette className="h-4 w-4" />
                  </button>
                  {showColors && (
                    <div className="absolute left-0 top-9 z-30">
                      <ColorPalettePopover
                        value={color}
                        isDark={isDark}
                        onChange={setColor}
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
                    }}
                    title="Labels"
                    aria-label="Labels"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10"
                  >
                    <Tag className="h-4 w-4" />
                  </button>
                  {showLabels && (
                    <div
                      className="cove-glass absolute left-0 top-9 z-30 w-52 rounded-xl border p-2.5 shadow-lg"
                      onClick={(e) => e.stopPropagation()}
                    >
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
                        placeholder="Add label & press Enter"
                        className="w-full rounded-md border border-slate-200 bg-white/80 px-2 py-1 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024] dark:text-sky-50"
                      />
                      <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                        {allLabels.map((lbl) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() => toggleLabel(lbl)}
                            className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-xs text-slate-700 hover:bg-slate-900/5 dark:text-sky-100 dark:hover:bg-white/10"
                          >
                            <input type="checkbox" readOnly checked={labels.includes(lbl)} className="accent-teal-600" />
                            <span className="truncate">{lbl}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!isChecklist) {
                      const nextItems = content
                        .split(/\r?\n/)
                        .filter((l) => l.trim())
                        .map((l) => ({
                          id: createId('chk'),
                          text: l.replace(/^\s*-\s*\[[ xX]\]\s*/, '').trim(),
                          checked: /^\s*-\s*\[[xX]\]/.test(l),
                        }));
                      setItems(nextItems.length > 0 ? nextItems : [{ id: createId('chk'), text: '', checked: false }]);
                    } else {
                      setContent(items.map((i) => `- [${i.checked ? 'x' : ' '}] ${i.text}`).join('\n'));
                    }
                    setIsChecklist((v) => !v);
                  }}
                  title="Toggle checklist"
                  aria-label="Toggle checklist"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10"
                >
                  <CheckSquare className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => imgRef.current?.click()}
                  title="Attach image"
                  aria-label="Attach image"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10"
                >
                  <ImagePlus className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  title="Attach file"
                  aria-label="Attach file"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10"
                >
                  <Paperclip className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={handleAISuggestClick}
                  disabled={isSuggesting}
                  title={aiReady ? 'AI auto-title, label & color' : 'Add an AI key in Vault & Keys'}
                  className="ml-1 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-600/10 disabled:opacity-50 dark:text-cyan-300 dark:hover:bg-cyan-400/12 whitespace-nowrap shrink-0"
                >
                  {isSuggesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  <span>AI Name & Tint</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={reset}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10 whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="cove-accent-btn rounded-lg px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                >
                  Save Note
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
