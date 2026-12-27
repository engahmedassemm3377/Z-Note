import type { RefObject } from 'react';
import { Loader2, Send, Sparkles, Square, Trash2 } from 'lucide-react';
import type { ChatMessage, Note } from '../types';
import { MarkdownView } from './MarkdownView';

interface AIChatPanelProps {
  notes: Note[];
  activeNote: Note | null;
  activeLabelFilter?: string;
  messages: ChatMessage[];
  chatPhase: 'idle' | 'searching' | 'thinking';
  streaming: boolean;
  scope: 'all' | 'current' | 'label';
  input: string;
  endRef: RefObject<HTMLDivElement | null>;
  onScopeChange: (scope: 'all' | 'current' | 'label') => void;
  onClearSession: () => void;
  onJumpToNote: (noteId: string) => void;
  onSend: (prompt?: string) => void;
  onStop: () => void;
  onInputChange: (input: string) => void;
}

const EXAMPLE_PROMPTS = [
  'Who are you and how can you help me?',
  'Summarize my recent notes and key takeaways',
  'What open checklist items do I still need to finish?',
  'Find connections between my ideas and group them',
];

export function AIChatPanel({
  notes,
  activeNote,
  activeLabelFilter,
  messages,
  chatPhase,
  streaming,
  scope,
  input,
  endRef,
  onScopeChange,
  onClearSession,
  onJumpToNote,
  onSend,
  onStop,
  onInputChange,
}: AIChatPanelProps) {
  const activeNotesCount = notes.filter((note) => !note.isTrashed).length;

  return (
    <>
      <div className="flex items-center justify-between border-b border-slate-900/[0.06] px-4 py-2 text-xs dark:border-cyan-300/12">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500 dark:text-sky-200/60">Scope:</span>
          <select
            value={scope}
            onChange={(event) =>
              onScopeChange(event.target.value as 'all' | 'current' | 'label')
            }
            className="rounded-md border border-slate-200 bg-white/70 px-2 py-0.5 text-xs text-slate-800 dark:border-sky-300/20 dark:bg-[#061327] dark:text-sky-100"
          >
            <option value="all">All notes ({activeNotesCount})</option>
            {activeNote && <option value="current">Current note</option>}
            {activeLabelFilter && <option value="label">Label: {activeLabelFilter}</option>}
          </select>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearSession}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
            title="Start a new chat session"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <div className="cove-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="space-y-4 pt-2">
            <div className="rounded-2xl border border-teal-500/20 bg-gradient-to-br from-sky-50/90 to-teal-50/80 p-4 dark:border-cyan-300/20 dark:from-[#0A2546]/70 dark:to-[#0C3A52]/60">
              <div className="flex items-center gap-2 text-teal-700 dark:text-cyan-300">
                <Sparkles className="h-4 w-4" />
                <span className="font-display text-sm font-semibold">Hi Zidan, I&apos;m Z-Note</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-sky-100/80">
                Made by your friend Ahmed Assem to help you think, write, and find anything in your notes—in English or Arabic.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11.5px] font-medium text-slate-500 dark:text-sky-200/65">
                Try asking
              </p>
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSend(prompt)}
                  className="block w-full rounded-xl border border-slate-900/[0.08] bg-white/60 px-3 py-2.5 text-left text-xs text-slate-700 hover:bg-white dark:border-cyan-300/18 dark:bg-white/[0.05] dark:text-sky-100 dark:hover:bg-cyan-400/12 cove-transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={
                message.role === 'user'
                  ? 'ml-8 rounded-2xl rounded-br-sm bg-teal-600/12 px-3.5 py-2.5 text-sm text-slate-900 dark:bg-cyan-400/16 dark:text-sky-50'
                  : `rounded-2xl border px-3.5 py-2.5 text-sm ${
                      message.error
                        ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-400/35 dark:bg-rose-950/50 dark:text-rose-200'
                        : 'border-slate-900/[0.07] bg-white/70 dark:border-cyan-300/15 dark:bg-[#071934]/65'
                    }`
              }
            >
              {message.role === 'user' ? (
                <p className="whitespace-pre-wrap">{message.content}</p>
              ) : message.content ? (
                <MarkdownView content={message.content} sizeClass="text-[13.5px] leading-relaxed" />
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-sky-200/70">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600 dark:text-cyan-300" />
                  <span>
                    {chatPhase === 'searching' ? 'Searching your notes...' : 'Thinking...'}
                  </span>
                </div>
              )}

              {message.citations && message.citations.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-900/[0.06] pt-2 text-[11px] dark:border-cyan-300/12">
                  <span className="text-slate-400 dark:text-sky-300/55">Sources:</span>
                  {message.citations.map((citation) => (
                    <button
                      key={citation.noteId}
                      type="button"
                      onClick={() => onJumpToNote(citation.noteId)}
                      className="font-medium text-teal-700 underline decoration-teal-500/40 underline-offset-2 hover:text-teal-900 dark:text-cyan-300 dark:hover:text-teal-200"
                    >
                      {citation.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
        className="border-t border-slate-900/[0.07] p-3 dark:border-cyan-300/15"
      >
        <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 dark:border-cyan-300/20 dark:bg-[#051024]/75">
          <textarea
            rows={1}
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                onSend();
              }
            }}
            placeholder="Ask Z-Note anything (English or Arabic)..."
            className="max-h-28 flex-1 resize-none bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 dark:placeholder:text-sky-300/45"
          />
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              className="rounded-lg bg-rose-600 p-1.5 text-white hover:bg-rose-700"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message"
              className="cove-accent-btn rounded-lg p-1.5 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </form>
    </>
  );
}
