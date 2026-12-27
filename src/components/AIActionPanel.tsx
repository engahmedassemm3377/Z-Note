import { Copy, Loader2 } from 'lucide-react';
import type { Note } from '../types';
import type { TransformKind } from '../lib/aiProviders';
import { MarkdownView } from './MarkdownView';

interface AIActionPanelProps {
  activeNote: Note | null;
  actionLoading: string | null;
  actionResult: { label: string; text: string } | null;
  onRunAction: (kind: TransformKind, label: string) => void;
  onApplyActionResult: (mode: 'replace' | 'insert' | 'new', content: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const QUICK_ACTIONS: Array<{ kind: TransformKind; label: string }> = [
  { kind: 'summarize', label: 'TL;DR Summary' },
  { kind: 'action_items', label: 'Extract Action Items' },
  { kind: 'rewrite_concise', label: 'Make More Concise' },
  { kind: 'rewrite_clear', label: 'Polish for Clarity' },
  { kind: 'rewrite_formal', label: 'Formal / Professional Tone' },
  { kind: 'rewrite_casual', label: 'Casual / Friendly Tone' },
  { kind: 'rewrite_technical', label: 'Technical Documentation Style' },
];

export function AIActionPanel({
  activeNote,
  actionLoading,
  actionResult,
  onRunAction,
  onApplyActionResult,
  onNotify,
}: AIActionPanelProps) {
  return (
    <div className="cove-scroll flex-1 space-y-3 overflow-y-auto p-4">
      <div className="rounded-xl border border-slate-900/[0.08] bg-white/60 p-3 text-xs dark:border-cyan-300/18 dark:bg-white/[0.05]">
        <span className="text-slate-500 dark:text-sky-200/60">Active note</span>
        <p className="mt-0.5 truncate font-semibold text-slate-900 dark:text-sky-50">
          {activeNote ? activeNote.title || 'Untitled note' : 'Open a note to run quick actions'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-1.5">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action.kind}
            type="button"
            disabled={!activeNote || actionLoading !== null}
            onClick={() => onRunAction(action.kind, action.label)}
            className="flex items-center justify-between rounded-xl border border-slate-900/[0.07] bg-white/65 px-3 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-white disabled:opacity-45 dark:border-cyan-300/15 dark:bg-white/[0.05] dark:text-sky-100 dark:hover:bg-cyan-400/12"
          >
            <span>{action.label}</span>
            {actionLoading === action.kind && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600 dark:text-cyan-300" />
            )}
          </button>
        ))}
      </div>

      {actionResult && (
        <div className="rounded-xl border border-teal-500/30 bg-teal-500/[0.06] p-3 dark:border-teal-300/30 dark:bg-teal-400/[0.08]">
          <div className="flex items-center justify-between text-xs font-semibold text-teal-800 dark:text-teal-200">
            <span>{actionResult.label}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(actionResult.text).catch(() => {});
                onNotify('Copied result.', 'info');
              }}
              className="rounded p-1 hover:bg-white/50"
              title="Copy"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 max-h-56 overflow-y-auto cove-scroll">
            <MarkdownView content={actionResult.text} sizeClass="text-[13px] leading-relaxed" />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onApplyActionResult('replace', actionResult.text)}
              className="cove-accent-btn rounded-md px-2.5 py-1 text-xs font-medium"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => onApplyActionResult('insert', actionResult.text)}
              className="rounded-md border border-slate-300/80 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white/70 dark:border-sky-300/25 dark:text-sky-100"
            >
              Insert
            </button>
            <button
              type="button"
              onClick={() => onApplyActionResult('new', actionResult.text)}
              className="rounded-md border border-slate-300/80 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white/70 dark:border-sky-300/25 dark:text-sky-100"
            >
              Save as Note
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
