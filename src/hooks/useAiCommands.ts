import { useState, type Dispatch, type SetStateAction } from 'react';
import type { Note, OrganizeProposal, NoteColor } from '../types';
import {
  semanticSearchNotes,
  suggestTitleTagsColor,
  transformNoteText,
  type ActiveProviderCreds,
  type TransformKind,
} from '../lib/aiProviders';
import { getNotePlainText } from '../lib/markdown';
import type { VaultModalState } from './useProviderVault';

type UseAiCommandsOptions = {
  notes: Note[];
  eligibleNotes: Note[];
  allLabels: string[];
  activeCreds: ActiveProviderCreds | null;
  persistNote: (note: Note) => Promise<void>;
  setVaultModal: Dispatch<SetStateAction<VaultModalState>>;
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
};

export function useAiCommands({
  notes,
  eligibleNotes,
  allLabels,
  activeCreds,
  persistNote,
  setVaultModal,
  notify,
}: UseAiCommandsOptions) {
  const [aiSearching, setAiSearching] = useState(false);
  const [aiMatches, setAiMatches] = useState<Record<string, string> | null>(null);

  const runAISmartSearch = async (query: string) => {
    if (!activeCreds) {
      setVaultModal({ open: true, tab: 'keys' });
      return;
    }
    if (!query.trim()) {
      setAiMatches(null);
      return;
    }
    setAiSearching(true);
    try {
      const matches = await semanticSearchNotes(activeCreds, query, eligibleNotes);
      const reasonsByNoteId: Record<string, string> = {};
      for (const match of matches) reasonsByNoteId[match.noteId] = match.reason;
      setAiMatches(reasonsByNoteId);
      if (matches.length === 0) notify('No semantic matches found.', 'info');
    } catch (error) {
      notify((error as Error).message || 'AI search failed.', 'error');
    } finally {
      setAiSearching(false);
    }
  };

  const handleAISuggest = async (
    content: string
  ): Promise<{ title: string; labels: string[]; color: NoteColor } | null> => {
    if (!activeCreds) {
      setVaultModal({ open: true, tab: 'keys' });
      return null;
    }
    try {
      return await suggestTitleTagsColor(activeCreds, content, allLabels);
    } catch (error) {
      notify((error as Error).message || 'AI suggestion failed.', 'error');
      return null;
    }
  };

  const handleAITransform = async (note: Note, kind: TransformKind) => {
    if (!activeCreds) {
      setVaultModal({ open: true, tab: 'keys' });
      return null;
    }
    const body = note.isChecklist
      ? note.checklistItems.map((entry) => `- [${entry.checked ? 'x' : ' '}] ${entry.text}`).join('\n')
      : note.content;
    if (!body.trim() && !note.title.trim()) {
      notify('Add some text first.', 'info');
      return null;
    }
    try {
      return await transformNoteText(activeCreds, note.title, body, kind);
    } catch (error) {
      notify((error as Error).message || 'AI transform failed.', 'error');
      return null;
    }
  };

  const handleQuickAIOrganize = async (note: Note) => {
    const suggestion = await handleAISuggest(getNotePlainText(note));
    if (!suggestion) return;
    await persistNote({
      ...note,
      title: suggestion.title || note.title,
      labels: Array.from(new Set([...note.labels, ...suggestion.labels])),
      color: suggestion.color || note.color,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify(`Organized “${suggestion.title || note.title || 'note'}”.`, 'success');
  };

  const handleApplyProposal = async (proposal: OrganizeProposal) => {
    const target = notes.find((note) => note.id === proposal.noteId);
    if (!target) return;
    await persistNote({
      ...target,
      title: proposal.suggestedTitle || target.title,
      labels: proposal.suggestedLabels
        ? Array.from(new Set([...target.labels, ...proposal.suggestedLabels]))
        : target.labels,
      color: proposal.suggestedColor || target.color,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
  };

  return {
    aiSearching,
    aiMatches,
    setAiMatches,
    runAISmartSearch,
    handleAISuggest,
    handleAITransform,
    handleQuickAIOrganize,
    handleApplyProposal,
  };
}
