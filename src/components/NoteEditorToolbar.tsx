import {
  Bold,
  CheckSquare,
  Code2,
  Heading2,
  Italic,
  Link as LinkIcon,
  Loader2,
  Quote,
  Sparkles,
  Strikethrough,
} from 'lucide-react';
import { TEXT_SIZE_OPTIONS, type Note, type TextSize } from '../types';
import type { TransformKind } from '../lib/aiProviders';

interface NoteEditorToolbarProps {
  note: Note;
  mode: 'edit' | 'split' | 'preview';
  aiLoading: string | null;
  aiReady: boolean;
  onWrapSelection: (before: string, after?: string, placeholder?: string) => void;
  onInsertLinePrefix: (prefix: string) => void;
  onTextSizeChange: (textSize: TextSize) => void;
  onAITransform: (kind: TransformKind, label: string) => void;
  onAISuggest: () => void;
}

const AI_ACTIONS: Array<{ kind: TransformKind; label: string }> = [
  { kind: 'summarize', label: 'Summarize' },
  { kind: 'rewrite_clear', label: 'Rewrite' },
  { kind: 'fix_grammar', label: 'Fix Grammar' },
  { kind: 'expand', label: 'Expand' },
  { kind: 'to_checklist', label: 'To Checklist' },
];

export function NoteEditorToolbar({
  note,
  mode,
  aiLoading,
  aiReady,
  onWrapSelection,
  onInsertLinePrefix,
  onTextSizeChange,
  onAITransform,
  onAISuggest,
}: NoteEditorToolbarProps) {
  return (
    <>
      {!note.isChecklist && mode !== 'preview' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/[0.06] px-4 py-2 dark:border-cyan-300/12">
          <div className="flex flex-wrap items-center gap-0.5">
            <button type="button" onClick={() => onWrapSelection('**')} title="Bold" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
              <Bold className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => onWrapSelection('*')} title="Italic" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
              <Italic className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => onWrapSelection('~~')} title="Strikethrough" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
              <Strikethrough className="h-4 w-4" />
            </button>
            <span className="mx-1 h-4 w-px bg-slate-300/70 dark:bg-sky-300/20" />
            <button type="button" onClick={() => onInsertLinePrefix('## ')} title="Heading" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
              <Heading2 className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => onInsertLinePrefix('> ')} title="Quote" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
              <Quote className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => onInsertLinePrefix('- [ ] ')} title="Checklist item" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
              <CheckSquare className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => onWrapSelection('`', '`', 'code')} title="Inline code" className="rounded-lg px-2 py-1 font-mono text-xs text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10">
              {'`c`'}
            </button>
            <button
              type="button"
              onClick={() => onWrapSelection('```ts\n', '\n```', '// code snippet')}
              title="Code block"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
            >
              <Code2 className="h-4 w-4" />
              <span>Code</span>
            </button>
            <button
              type="button"
              onClick={() => onWrapSelection('[', '](https://example.com)', 'link text')}
              title="Link"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-900/5 dark:text-sky-200/80 dark:hover:bg-white/10"
            >
              <LinkIcon className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-900/[0.05] p-0.5 dark:bg-white/[0.07]" role="group" aria-label="Text size">
            {TEXT_SIZE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => onTextSizeChange(option.id)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold cove-transition ${
                  note.textSize === option.id
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-400/20 dark:text-teal-200'
                    : 'text-slate-500 hover:text-slate-900 dark:text-sky-200/70'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-900/[0.06] px-4 py-2 cove-scroll dark:border-cyan-300/12">
        <span className="mr-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-teal-700 dark:text-cyan-300 whitespace-nowrap shrink-0">
          <Sparkles className="h-3.5 w-3.5" />
          AI
        </span>
        {AI_ACTIONS.map((action) => (
          <button
            key={action.kind}
            type="button"
            disabled={aiLoading !== null}
            onClick={() => onAITransform(action.kind, action.label)}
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
          onClick={onAISuggest}
          className="inline-flex items-center gap-1 rounded-lg border border-teal-600/25 bg-teal-600/[0.08] px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-600/15 disabled:opacity-50 dark:border-teal-300/30 dark:bg-teal-400/12 dark:text-teal-200 whitespace-nowrap shrink-0"
        >
          {aiLoading === 'suggest' && <Loader2 className="h-3 w-3 animate-spin" />}
          Auto-Title & Tag
        </button>
      </div>
    </>
  );
}
