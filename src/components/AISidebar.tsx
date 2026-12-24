import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Send,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AI_PROVIDERS,
  createId,
  type AIProviderId,
  type ChatMessage,
  type Note,
  type OrganizeProposal,
} from '../types';
import {
  buildZNoteSystemPrompt,
  generateWeeklyDigest,
  organizeNotesWithAI,
  retrieveRelevantNotes,
  streamCompletion,
  summarizeChatHistory,
  transformNoteText,
  type ActiveProviderCreds,
  type TransformKind,
} from '../lib/aiProviders';
import { MarkdownView } from './MarkdownView';
import { AIProviderSwitcher } from './AIProviderSwitcher';

const VERBATIM_HISTORY_LIMIT = 20;
const CONDENSE_THRESHOLD = 24;
const CONDENSE_BATCH_SIZE = 6;

interface AISidebarProps {
  open: boolean;
  onClose: () => void;
  notes: Note[];
  activeNote: Note | null;
  allLabels: string[];
  activeLabelFilter?: string;
  creds: ActiveProviderCreds | null;
  vaultExists: boolean;
  isVaultUnlocked: boolean;
  sessionMessages: ChatMessage[];
  sessionSummary: string;
  sessionSummarizedCount: number;
  onSessionChange: (messages: ChatMessage[], summary: string, summarizedCount: number) => void;
  onOpenVault: (tab?: 'keys' | 'sync' | 'folder') => void;
  onChangeProviderModel: (provider: AIProviderId, model: string) => Promise<void>;
  onJumpToNote: (noteId: string) => void;
  onApplyProposal: (proposal: OrganizeProposal) => void;
  onCreateDigestNote: (title: string, content: string) => void;
  onApplyActionResult: (mode: 'replace' | 'insert' | 'new', content: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const AISidebar: React.FC<AISidebarProps> = ({
  open,
  onClose,
  notes,
  activeNote,
  allLabels,
  activeLabelFilter,
  creds,
  vaultExists,
  isVaultUnlocked,
  sessionMessages,
  sessionSummary,
  sessionSummarizedCount,
  onSessionChange,
  onOpenVault,
  onChangeProviderModel,
  onJumpToNote,
  onApplyProposal,
  onCreateDigestNote,
  onApplyActionResult,
  onNotify,
}) => {
  const [tab, setTab] = useState<'chat' | 'organize' | 'actions'>('chat');
  const [scope, setScope] = useState<'all' | 'current' | 'label'>('all');
  const [messages, setMessages] = useState<ChatMessage[]>(sessionMessages);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [chatPhase, setChatPhase] = useState<'idle' | 'searching' | 'thinking'>('idle');
  const [proposals, setProposals] = useState<OrganizeProposal[]>([]);
  const [organizing, setOrganizing] = useState(false);
  const [digesting, setDigesting] = useState(false);
  const [actionResult, setActionResult] = useState<{ label: string; text: string } | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>(sessionMessages);
  const summaryRef = useRef<string>(sessionSummary);
  const summarizedCountRef = useRef<number>(sessionSummarizedCount);
  const condensingRef = useRef(false);

  // Sync hydrated session memory when App finishes reading IndexedDB
  useEffect(() => {
    if (streaming) return;
    setMessages(sessionMessages);
    messagesRef.current = sessionMessages;
  }, [sessionMessages, streaming]);

  useEffect(() => {
    summaryRef.current = sessionSummary;
  }, [sessionSummary]);

  useEffect(() => {
    summarizedCountRef.current = sessionSummarizedCount;
  }, [sessionSummarizedCount]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streaming]);

  const commitMessages = (
    updater: (prev: ChatMessage[]) => ChatMessage[],
    persist = false
  ) => {
    const next = updater(messagesRef.current);
    messagesRef.current = next;
    setMessages(next);
    if (persist) {
      onSessionChange(next, summaryRef.current, summarizedCountRef.current);
    }
    return next;
  };

  const maybeCondenseOlderTurns = async (allMsgs: ChatMessage[]) => {
    if (!creds || condensingRef.current) return;
    const targetCutoff = allMsgs.length - VERBATIM_HISTORY_LIMIT;
    if (
      allMsgs.length < CONDENSE_THRESHOLD ||
      targetCutoff - summarizedCountRef.current < CONDENSE_BATCH_SIZE
    ) {
      return;
    }
    condensingRef.current = true;
    try {
      const sliceToFold = allMsgs.slice(summarizedCountRef.current, targetCutoff);
      const nextSummary = await summarizeChatHistory(creds, summaryRef.current, sliceToFold);
      if (nextSummary && nextSummary !== summaryRef.current) {
        summaryRef.current = nextSummary;
        summarizedCountRef.current = targetCutoff;
        onSessionChange(messagesRef.current, nextSummary, targetCutoff);
      }
    } catch {
      // Non-critical background maintenance; retry on a later turn
    } finally {
      condensingRef.current = false;
    }
  };

  const scopedNotes = (() => {
    const clean = notes.filter((n) => !n.isTrashed);
    if (scope === 'current' && activeNote) return [activeNote];
    if (scope === 'label' && activeLabelFilter) {
      return clean.filter((n) => n.labels.includes(activeLabelFilter));
    }
    return clean;
  })();

  const handleSend = async (promptText?: string) => {
    const query = (promptText ?? input).trim();
    if (!query || streaming) return;
    if (!creds) {
      onOpenVault('keys');
      return;
    }

    const priorMessages = messagesRef.current.filter((m) => !m.error && m.content.trim());
    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: query,
      createdAt: new Date().toISOString(),
    };
    const assistantId = createId('msg');
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    };

    commitMessages((prev) => [...prev, userMsg, placeholder], false);
    setInput('');
    setStreaming(true);
    setChatPhase(scopedNotes.length > 6 ? 'searching' : 'thinking');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Stage 1: Automatic hybrid semantic note retrieval
      const retrieval = await retrieveRelevantNotes(creds, query, scopedNotes, {
        maxTopNotes: 8,
        maxContextChars: 14000,
        signal: controller.signal,
      });

      setChatPhase('thinking');

      // Stage 2: Build engineered Z-Note system prompt + deep session history
      const systemPrompt = buildZNoteSystemPrompt({
        notesContext: retrieval.notesContext,
        noteIndex: retrieval.noteIndex,
        totalNotes: scopedNotes.length,
        retrievedCount: retrieval.topNotes.length,
        sessionSummary: summaryRef.current,
        activeNoteTitle: activeNote?.title || undefined,
      });

      const history = priorMessages.slice(-VERBATIM_HISTORY_LIMIT).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

      const fullReply = await streamCompletion(
        creds,
        [
          { role: 'system', content: systemPrompt },
          ...history,
          { role: 'user', content: query },
        ],
        (delta) => {
          commitMessages(
            (prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)),
            false
          );
        },
        controller.signal
      );

      // Match clickable citations across ALL retrieved candidates (plus any titled note in scope)
      const replyLower = fullReply.toLowerCase();
      const citationCandidates = [
        ...retrieval.topNotes.map((r) => r.note),
        ...scopedNotes.filter((n) => !retrieval.topNotes.some((r) => r.note.id === n.id)),
      ];
      const matchedCitations = citationCandidates
        .filter((n) => {
          const title = (n.title || '').trim().toLowerCase();
          return title.length >= 3 && title !== 'untitled note' && replyLower.includes(title);
        })
        .slice(0, 5)
        .map((n) => ({ noteId: n.id, title: n.title || 'Untitled note' }));

      const completed = commitMessages(
        (prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: fullReply || 'No response received.',
                  citations: matchedCitations,
                }
              : m
          ),
        true
      );

      // Condense older turns in the background once the conversation gets long
      void maybeCondenseOlderTurns(completed);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        commitMessages(
          (prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content || 'Stopped.' } : m
            ),
          true
        );
      } else {
        commitMessages(
          (prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: (err as Error).message || 'AI request failed.', error: true }
                : m
            ),
          true
        );
      }
    } finally {
      setStreaming(false);
      setChatPhase('idle');
      abortRef.current = null;
    }
  };

  const handleClearSession = () => {
    abortRef.current?.abort();
    messagesRef.current = [];
    summaryRef.current = '';
    summarizedCountRef.current = 0;
    setMessages([]);
    setChatPhase('idle');
    onSessionChange([], '', 0);
    onNotify('Started a fresh Z-Note conversation.', 'info');
  };

  const handleOrganize = async () => {
    if (!creds) {
      onOpenVault('keys');
      return;
    }
    setOrganizing(true);
    try {
      const list = await organizeNotesWithAI(creds, notes, allLabels);
      setProposals(list);
      if (list.length === 0) {
        onNotify('Your notes already look well organized.', 'info');
      }
    } catch (err) {
      onNotify((err as Error).message || 'Could not organize notes.', 'error');
    } finally {
      setOrganizing(false);
    }
  };

  const handleDigest = async () => {
    if (!creds) {
      onOpenVault('keys');
      return;
    }
    setDigesting(true);
    try {
      const digest = await generateWeeklyDigest(creds, notes);
      onCreateDigestNote(digest.title, digest.content);
      onNotify('Created digest note in your board.', 'success');
    } catch (err) {
      onNotify((err as Error).message || 'Could not generate digest.', 'error');
    } finally {
      setDigesting(false);
    }
  };

  const runAction = async (kind: TransformKind, label: string) => {
    if (!creds) {
      onOpenVault('keys');
      return;
    }
    if (!activeNote) {
      onNotify('Open or select a note first.', 'info');
      return;
    }
    const text = activeNote.isChecklist
      ? activeNote.checklistItems.map((i) => `- [${i.checked ? 'x' : ' '}] ${i.text}`).join('\n')
      : activeNote.content;
    if (!text.trim() && !activeNote.title.trim()) {
      onNotify('Selected note is empty.', 'info');
      return;
    }
    setActionLoading(kind);
    try {
      const out = await transformNoteText(creds, activeNote.title, text, kind);
      setActionResult({ label, text: out });
    } catch (err) {
      onNotify((err as Error).message || 'AI action failed.', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  if (!open) return null;

  return (
    <aside
      className="cove-glass fixed inset-y-0 right-0 z-40 flex w-full max-w-[360px] flex-col border-l shadow-2xl lg:static lg:z-auto lg:w-[360px] lg:shrink-0 lg:shadow-none"
      aria-label="AI Assistant Sidebar"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-900/[0.07] px-4 py-3 dark:border-cyan-300/15">
        <div className="min-w-0 flex-1 pr-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-600 dark:text-cyan-300" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-sky-50">Z-Note</h2>
          </div>
          {creds ? (
            <AIProviderSwitcher
              creds={creds}
              onChange={onChangeProviderModel}
              onConfigure={() => onOpenVault('keys')}
            />
          ) : (
            <button
              type="button"
              onClick={() => onOpenVault('keys')}
              className="mt-1 text-[11px] font-medium text-teal-700 hover:underline dark:text-cyan-300"
            >
              Configure AI provider
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse AI sidebar"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/75 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode tabs */}
      <div className="border-b border-slate-900/[0.06] px-3 py-2 dark:border-cyan-300/12">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900/[0.05] p-1 dark:bg-white/[0.06]">
          {(
            [
              { id: 'chat', label: 'Chat' },
              { id: 'organize', label: 'Organize' },
              { id: 'actions', label: 'Actions' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-md py-1.5 text-xs font-medium cove-transition whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-400/20 dark:text-teal-200'
                  : 'text-slate-600 hover:text-slate-900 dark:text-sky-200/70 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Keyless / Locked state */}
      {!creds ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-600/20 bg-teal-600/10 text-teal-700 dark:border-cyan-300/25 dark:bg-cyan-400/12 dark:text-cyan-300">
            <KeyRound className="h-5 w-5" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-sky-50">
            {vaultExists && !isVaultUnlocked ? 'Unlock your key vault' : 'Bring your own AI key'}
          </h3>
          <p className="mt-2 max-w-[270px] text-sm leading-relaxed text-slate-600 dark:text-sky-200/75">
            {vaultExists && !isVaultUnlocked
              ? 'Your encrypted API keys are saved on this device. Unlock your vault to use AI features.'
              : 'Z-Notes supports 3 providers. Add any 1 API key—requests go straight from your browser.'}
          </p>

          <div className="mt-4 w-full max-w-[270px] space-y-1.5 text-left">
            {(['openrouter', 'google', 'groq'] as AIProviderId[]).map((pid) => {
              const meta = AI_PROVIDERS[pid];
              return (
                <a
                  key={pid}
                  href={meta.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-sky-200/80 bg-white/65 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-white dark:border-cyan-300/18 dark:bg-white/[0.04] dark:text-sky-100 dark:hover:bg-cyan-400/12 cove-transition"
                >
                  <span>{meta.name}</span>
                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-cyan-300">
                    Get key
                    <ExternalLink className="h-3 w-3" />
                  </span>
                </a>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onOpenVault('keys')}
            className="cove-accent-btn mt-4 w-full max-w-[270px] rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap"
          >
            {vaultExists && !isVaultUnlocked ? 'Unlock Vault' : 'Add AI Key'}
          </button>
          <p className="mt-3 text-xs text-slate-500 dark:text-sky-300/55">
            All note editing, Markdown sync, and exports work free without a key.
          </p>
        </div>
      ) : tab === 'chat' ? (
        <>
          {/* Scope bar */}
          <div className="flex items-center justify-between border-b border-slate-900/[0.06] px-4 py-2 text-xs dark:border-cyan-300/12">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-sky-200/60">Scope:</span>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as 'all' | 'current' | 'label')}
                className="rounded-md border border-slate-200 bg-white/70 px-2 py-0.5 text-xs text-slate-800 dark:border-sky-300/20 dark:bg-[#061327] dark:text-sky-100"
              >
                <option value="all">All notes ({notes.filter((n) => !n.isTrashed).length})</option>
                {activeNote && <option value="current">Current note</option>}
                {activeLabelFilter && <option value="label">Label: {activeLabelFilter}</option>}
              </select>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearSession}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                title="Start a new chat session"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {/* Messages */}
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
                  {[
                    'Who are you and how can you help me?',
                    'Summarize my recent notes and key takeaways',
                    'What open checklist items do I still need to finish?',
                    'Find connections between my ideas and group them',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="block w-full rounded-xl border border-slate-900/[0.08] bg-white/60 px-3 py-2.5 text-left text-xs text-slate-700 hover:bg-white dark:border-cyan-300/18 dark:bg-white/[0.05] dark:text-sky-100 dark:hover:bg-cyan-400/12 cove-transition"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.role === 'user'
                      ? 'ml-8 rounded-2xl rounded-br-sm bg-teal-600/12 px-3.5 py-2.5 text-sm text-slate-900 dark:bg-cyan-400/16 dark:text-sky-50'
                      : `rounded-2xl border px-3.5 py-2.5 text-sm ${
                          m.error
                            ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-400/35 dark:bg-rose-950/50 dark:text-rose-200'
                            : 'border-slate-900/[0.07] bg-white/70 dark:border-cyan-300/15 dark:bg-[#071934]/65'
                        }`
                  }
                >
                  {m.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  ) : m.content ? (
                    <MarkdownView content={m.content} sizeClass="text-[13.5px] leading-relaxed" />
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-sky-200/70">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600 dark:text-cyan-300" />
                      <span>
                        {chatPhase === 'searching'
                          ? 'Searching your notes...'
                          : 'Thinking...'}
                      </span>
                    </div>
                  )}

                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-900/[0.06] pt-2 text-[11px] dark:border-cyan-300/12">
                      <span className="text-slate-400 dark:text-sky-300/55">Sources:</span>
                      {m.citations.map((c) => (
                        <button
                          key={c.noteId}
                          type="button"
                          onClick={() => onJumpToNote(c.noteId)}
                          className="font-medium text-teal-700 underline decoration-teal-500/40 underline-offset-2 hover:text-teal-900 dark:text-cyan-300 dark:hover:text-teal-200"
                        >
                          {c.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="border-t border-slate-900/[0.07] p-3 dark:border-cyan-300/15"
          >
            <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 dark:border-cyan-300/20 dark:bg-[#051024]/75">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask Z-Note anything (English or Arabic)..."
                className="max-h-28 flex-1 resize-none bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 dark:placeholder:text-sky-300/45"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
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
      ) : tab === 'organize' ? (
        <div className="cove-scroll flex-1 space-y-4 overflow-y-auto p-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-sky-200/75">
            Scan your active notes to suggest better titles, consistent labels, and calm color groupings. Nothing changes until you apply.
          </p>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={organizing}
              onClick={handleOrganize}
              className="cove-accent-btn inline-flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium disabled:opacity-50"
            >
              {organizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              <span>{organizing ? 'Analyzing notes...' : 'Suggest Organization'}</span>
            </button>
            <button
              type="button"
              disabled={digesting}
              onClick={handleDigest}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white/60 py-2 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-cyan-300/20 dark:bg-white/[0.06] dark:text-sky-100 dark:hover:bg-white/10"
            >
              {digesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>Create Digest Note</span>
            </button>
          </div>

          {proposals.filter((p) => !p.applied && !p.dismissed).length > 0 && (
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-sky-100">
                  Suggested updates
                </span>
                <button
                  type="button"
                  onClick={() => {
                    proposals
                      .filter((p) => !p.applied && !p.dismissed)
                      .forEach((p) => onApplyProposal(p));
                    setProposals((prev) => prev.map((p) => ({ ...p, applied: true })));
                    onNotify('Applied all organization suggestions.', 'success');
                  }}
                  className="font-medium text-teal-700 hover:underline dark:text-cyan-300"
                >
                  Apply all
                </button>
              </div>
              {proposals
                .filter((p) => !p.applied && !p.dismissed)
                .map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-900/[0.08] bg-white/70 p-3 text-xs dark:border-cyan-300/18 dark:bg-[#071934]/65"
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToNote(p.noteId)}
                      className="font-semibold text-slate-900 hover:underline dark:text-sky-50"
                    >
                      {p.currentTitle}
                    </button>
                    <p className="mt-1 text-slate-500 dark:text-sky-200/70">{p.reason}</p>
                    <div className="mt-2 space-y-1 text-slate-700 dark:text-sky-100">
                      {p.suggestedTitle && (
                        <div>
                          <span className="text-slate-400">Title:</span> {p.suggestedTitle}
                        </div>
                      )}
                      {p.suggestedLabels && p.suggestedLabels.length > 0 && (
                        <div>
                          <span className="text-slate-400">Labels:</span> {p.suggestedLabels.join(', ')}
                        </div>
                      )}
                      {p.suggestedColor && (
                        <div>
                          <span className="text-slate-400">Color:</span> {p.suggestedColor}
                        </div>
                      )}
                    </div>
                    <div className="mt-2.5 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setProposals((prev) =>
                            prev.map((x) => (x.id === p.id ? { ...x, dismissed: true } : x))
                          )
                        }
                        className="rounded-md px-2.5 py-1 text-slate-500 hover:bg-slate-900/5 dark:hover:bg-white/10"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyProposal(p);
                          setProposals((prev) =>
                            prev.map((x) => (x.id === p.id ? { ...x, applied: true } : x))
                          );
                        }}
                        className="cove-accent-btn inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium"
                      >
                        <Check className="h-3 w-3" />
                        Apply
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : (
        <div className="cove-scroll flex-1 space-y-3 overflow-y-auto p-4">
          <div className="rounded-xl border border-slate-900/[0.08] bg-white/60 p-3 text-xs dark:border-cyan-300/18 dark:bg-white/[0.05]">
            <span className="text-slate-500 dark:text-sky-200/60">Active note</span>
            <p className="mt-0.5 truncate font-semibold text-slate-900 dark:text-sky-50">
              {activeNote ? activeNote.title || 'Untitled note' : 'Open a note to run quick actions'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            {(
              [
                { kind: 'summarize', label: 'TL;DR Summary' },
                { kind: 'action_items', label: 'Extract Action Items' },
                { kind: 'rewrite_concise', label: 'Make More Concise' },
                { kind: 'rewrite_clear', label: 'Polish for Clarity' },
                { kind: 'rewrite_formal', label: 'Formal / Professional Tone' },
                { kind: 'rewrite_casual', label: 'Casual / Friendly Tone' },
                { kind: 'rewrite_technical', label: 'Technical Documentation Style' },
              ] as Array<{ kind: TransformKind; label: string }>
            ).map((item) => (
              <button
                key={item.kind}
                type="button"
                disabled={!activeNote || actionLoading !== null}
                onClick={() => runAction(item.kind, item.label)}
                className="flex items-center justify-between rounded-xl border border-slate-900/[0.07] bg-white/65 px-3 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-white disabled:opacity-45 dark:border-cyan-300/15 dark:bg-white/[0.05] dark:text-sky-100 dark:hover:bg-cyan-400/12"
              >
                <span>{item.label}</span>
                {actionLoading === item.kind && <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600 dark:text-cyan-300" />}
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
                  onClick={() => {
                    onApplyActionResult('replace', actionResult.text);
                    setActionResult(null);
                  }}
                  className="cove-accent-btn rounded-md px-2.5 py-1 text-xs font-medium"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyActionResult('insert', actionResult.text);
                    setActionResult(null);
                  }}
                  className="rounded-md border border-slate-300/80 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white/70 dark:border-sky-300/25 dark:text-sky-100"
                >
                  Insert
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyActionResult('new', actionResult.text);
                    setActionResult(null);
                  }}
                  className="rounded-md border border-slate-300/80 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white/70 dark:border-sky-300/25 dark:text-sky-100"
                >
                  Save as Note
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
