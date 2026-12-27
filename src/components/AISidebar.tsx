import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  KeyRound,
  Sparkles,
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
import { AIProviderSwitcher } from './AIProviderSwitcher';
import { AIActionPanel } from './AIActionPanel';
import { AIChatPanel } from './AIChatPanel';
import { AIOrganizePanel } from './AIOrganizePanel';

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
      const retrieval = await retrieveRelevantNotes(creds, query, scopedNotes, {
        maxTopNotes: 8,
        maxContextChars: 14000,
        signal: controller.signal,
      });

      setChatPhase('thinking');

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

  const handleApplyAllProposals = () => {
    proposals
      .filter((proposal) => !proposal.applied && !proposal.dismissed)
      .forEach((proposal) => onApplyProposal(proposal));
    setProposals((previousProposals) =>
      previousProposals.map((proposal) => ({ ...proposal, applied: true }))
    );
    onNotify('Applied all organization suggestions.', 'success');
  };

  const handleApplyProposal = (proposal: OrganizeProposal) => {
    onApplyProposal(proposal);
    setProposals((previousProposals) =>
      previousProposals.map((candidate) =>
        candidate.id === proposal.id ? { ...candidate, applied: true } : candidate
      )
    );
  };

  const handleDismissProposal = (proposalId: string) => {
    setProposals((previousProposals) =>
      previousProposals.map((proposal) =>
        proposal.id === proposalId ? { ...proposal, dismissed: true } : proposal
      )
    );
  };

  const handleApplyActionResult = (
    mode: 'replace' | 'insert' | 'new',
    content: string
  ) => {
    onApplyActionResult(mode, content);
    setActionResult(null);
  };

  if (!open) return null;

  return (
    <aside
      className="cove-glass fixed inset-y-0 right-0 z-40 flex w-full max-w-[360px] flex-col border-l shadow-2xl lg:static lg:z-auto lg:w-[360px] lg:shrink-0 lg:shadow-none"
      aria-label="AI Assistant Sidebar"
    >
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
        <AIChatPanel
          notes={notes}
          activeNote={activeNote}
          activeLabelFilter={activeLabelFilter}
          messages={messages}
          chatPhase={chatPhase}
          streaming={streaming}
          scope={scope}
          input={input}
          endRef={endRef}
          onScopeChange={setScope}
          onClearSession={handleClearSession}
          onJumpToNote={onJumpToNote}
          onSend={handleSend}
          onStop={() => abortRef.current?.abort()}
          onInputChange={setInput}
        />
      ) : tab === 'organize' ? (
        <AIOrganizePanel
          proposals={proposals}
          isOrganizing={organizing}
          isDigesting={digesting}
          onOrganize={handleOrganize}
          onDigest={handleDigest}
          onApplyAll={handleApplyAllProposals}
          onApply={handleApplyProposal}
          onDismiss={handleDismissProposal}
          onJumpToNote={onJumpToNote}
        />
      ) : (
        <AIActionPanel
          activeNote={activeNote}
          actionLoading={actionLoading}
          actionResult={actionResult}
          onRunAction={runAction}
          onApplyActionResult={handleApplyActionResult}
          onNotify={onNotify}
        />
      )}
    </aside>
  );
};
