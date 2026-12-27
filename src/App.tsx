/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AI_PROVIDERS,
  createId,
  type AIProviderId,
  type AppView,
  type ChatMessage,
  type ChatSessionRecord,
  type Note,
  type ToastItem,
} from './types';
import {
  getAllNotes,
  getMeta,
  getVaultRecord,
  putMeta,
  putNote,
} from './lib/db';
import { getSavedFolderHandle } from './lib/localFolder';
import { exportNotebookAsZip } from './lib/exports';
import { getNotePlainText } from './lib/markdown';
import { BIRTHDAY_NOTE_ID, createBirthdayGiftNote } from './lib/birthdayGift';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useLabelStore } from './hooks/useLabelStore';
import { useDriveSync } from './hooks/useDriveSync';
import { useAiCommands } from './hooks/useAiCommands';
import { useLocalFolderSync } from './hooks/useLocalFolderSync';
import { useNoteStore } from './hooks/useNoteStore';
import { usePermanentNoteDeletion } from './hooks/usePermanentNoteDeletion';
import { useProviderVault, type VaultModalState } from './hooks/useProviderVault';
import { NoteWorkspace } from './components/NoteWorkspace';
import { NoteEditorModal } from './components/NoteEditorModal';
import { AISidebar } from './components/AISidebar';
import { VaultModal } from './components/VaultModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ConflictModal } from './components/ConflictModal';
import { LabelManagerModal } from './components/LabelManagerModal';
import { AppHeader } from './components/AppHeader';
import { AppNavigation } from './components/AppNavigation';
import { ToastHost } from './components/ToastHost';
import { GiftConfirmModal, GiftRevealModal } from './components/BirthdayGiftBox';

const GIFT_TEASE_MESSAGES = [
  'Oh come on, you know you want to open it!',
  "Nice try, Zidan—tap again when you're brave!",
  "Ahmed didn't wrap this for nothing!",
  "Still shy? Your birthday surprise isn't going anywhere.",
];

type ConfirmState = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
} | null;

export default function App() {
  const isOnline = useOnlineStatus();

  // Theme & Layout preferences
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('cove_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('cove_view') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [leftRailOpen, setLeftRailOpen] = useState(true);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [aiSidebarOpen, setAiSidebarOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') return window.innerWidth >= 1024;
    return true;
  });

  // View state stays in the shell; persisted note and vault state lives in feature hooks.
  const [isHydrating, setIsHydrating] = useState(true);
  const [activeView, setActiveView] = useState<AppView>('notes');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [aiSearchMode, setAiSearchMode] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Shared with note persistence for attachment and markdown mirroring.
  const folderHandleRef = useRef<FileSystemDirectoryHandle | null>(null);

  // Modals & notifications
  const [vaultModal, setVaultModal] = useState<VaultModalState>({
    open: false,
    tab: 'keys',
  });
  const [labelModalOpen, setLabelModalOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Interactive Birthday Gift Box state
  const [giftUnwrapped, setGiftUnwrapped] = useState(false);
  const [giftClicks, setGiftClicks] = useState(0);
  const [giftShakeKey, setGiftShakeKey] = useState(0);
  const [giftTeaseIndex, setGiftTeaseIndex] = useState(0);
  const [giftConfirmOpen, setGiftConfirmOpen] = useState(false);
  const [giftRevealOpen, setGiftRevealOpen] = useState(false);
  const giftTimerRef = useRef<number | null>(null);

  // Persistent Z-Note session memory (stored strictly on device in IndexedDB)
  const [chatSession, setChatSession] = useState<ChatSessionRecord>({
    messages: [],
    summary: '',
    summarizedCount: 0,
    updatedAt: '',
  });

  const notify = useCallback(
    (
      message: string,
      tone: 'info' | 'success' | 'error' = 'info',
      action?: { label: string; onAction: () => void }
    ) => {
      const id = createId('toast');
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, message, tone, actionLabel: action?.label, onAction: action?.onAction },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, action ? 5500 : 3500);
    },
    []
  );

  const {
    vaultRecord,
    setVaultRecord,
    cryptoKey,
    decryptedKeys,
    setDecryptedKeys,
    activeCreds,
    handleCreateVault,
    handleUnlockVault,
    handleLockVault,
    handleSaveProviderSettings,
    handleChangeProviderModel,
  } = useProviderVault({ notify, setVaultModal });

  const {
    notes,
    setNotes,
    persistNote,
    handleCreateNote,
    handleAddAttachments,
    handleRemoveAttachment,
    handleTrashNote,
    handleRestoreNote,
    handleArchiveToggle,
  } = useNoteStore({ folderHandleRef, notify });
  const { deleteNoteForever, emptyTrash } = usePermanentNoteDeletion({
    folderHandleRef,
    activeNoteId,
    setActiveNoteId,
    setEditorOpen,
    setNotes,
    notify,
  });
  const {
    customLabels,
    setCustomLabels,
    allLabels,
    handleAddLabel,
    handleRenameLabel,
    handleDeleteLabel,
  } = useLabelStore({ notes, setNotes, activeView, setActiveView });
  const {
    localFolderName,
    setLocalFolderName,
    isSyncingFolder,
    handleConnectLocalFolder,
    handleSyncLocalFolder,
    handleDisconnectLocalFolder,
    handleImportMarkdownFiles,
  } = useLocalFolderSync({ folderHandleRef, notes, setNotes, notify });
  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('cove_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem('cove_view', viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  // Hydrate IndexedDB on boot
  useEffect(() => {
    let mounted = true;
    Promise.all([
      getAllNotes(),
      getVaultRecord(),
      getMeta<string[]>('custom_labels'),
      getMeta<string>('last_synced_at'),
      getMeta<boolean>('zidan_gift_unwrapped'),
      getMeta<ChatSessionRecord>('znote_chat_session'),
      getSavedFolderHandle(),
    ])
      .then(async ([savedNotes, savedVault, savedLabels, savedSync, savedGiftUnwrapped, savedChatSession, savedFolder]) => {
        if (!mounted) return;
        const alreadySeeded = await getMeta<boolean>('zidan_birthday_note_seeded');
        let initialNotes = savedNotes;
        let initialLabels = savedLabels ?? [];

        if (!alreadySeeded) {
          const birthdayNote = createBirthdayGiftNote();
          await putNote(birthdayNote);
          await putMeta('zidan_birthday_note_seeded', true);
          if (!savedNotes.some((n) => n.id === birthdayNote.id)) {
            initialNotes = [birthdayNote, ...savedNotes];
          }
          if (!initialLabels.includes('Personal')) {
            initialLabels = ['Personal', ...initialLabels];
            await putMeta('custom_labels', initialLabels);
          }
        }

        setNotes(initialNotes);
        setVaultRecord(savedVault);
        setCustomLabels(initialLabels);
        setLastSyncedAt(savedSync);
        setGiftUnwrapped(Boolean(savedGiftUnwrapped));
        if (savedChatSession && Array.isArray(savedChatSession.messages)) {
          setChatSession({
            messages: savedChatSession.messages,
            summary: savedChatSession.summary || '',
            summarizedCount: savedChatSession.summarizedCount ?? 0,
            updatedAt: savedChatSession.updatedAt || '',
          });
        }
        if (savedFolder) {
          folderHandleRef.current = savedFolder;
          setLocalFolderName(savedFolder.name);
        }
      })
      .finally(() => {
        if (mounted) setIsHydrating(false);
      });

    return () => {
      mounted = false;
      if (giftTimerRef.current) {
        window.clearTimeout(giftTimerRef.current);
        giftTimerRef.current = null;
      }
    };
  }, []);

  const {
    driveUser,
    driveTokenReady,
    isSyncingDrive,
    lastSyncedAt,
    setLastSyncedAt,
    conflicts,
    setConflicts,
    handleSignInDrive,
    handleSignOutDrive,
    handleSyncDriveNow,
    handleRestoreKeysFromDrive,
    handleResolveConflict,
  } = useDriveSync({
    notes,
    setNotes,
    persistNote,
    cryptoKey,
    vaultRecord,
    setVaultRecord,
    setDecryptedKeys,
    setVaultModal,
    notify,
  });

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (giftRevealOpen) setGiftRevealOpen(false);
        else if (giftConfirmOpen) setGiftConfirmOpen(false);
        else if (confirmState) setConfirmState(null);
        else if (editorOpen) setEditorOpen(false);
        else if (vaultModal.open) {
          setVaultModal((v) => ({ ...v, open: false, providerSelection: undefined }));
        } else if (labelModalOpen) setLabelModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [giftRevealOpen, giftConfirmOpen, confirmState, editorOpen, vaultModal.open, labelModalOpen]);

  // Derived active labels & note
  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId]
  );

  const handleDeleteForever = (note: Note) => {
    setConfirmState({
      title: 'Delete note permanently?',
      description: `“${note.title || 'Untitled note'}” and its local attachments will be permanently removed${
        note.driveFileId && driveTokenReady ? ' (including from your Google Drive vault)' : ''
      }. This cannot be undone.`,
      confirmLabel: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        setConfirmState(null);
        await deleteNoteForever(note);
      },
    });
  };

  const handleEmptyTrash = () => {
    const trashedNotes = notes.filter((n) => n.isTrashed);
    if (trashedNotes.length === 0) return;
    setConfirmState({
      title: `Empty Trash (${trashedNotes.length} notes)?`,
      description:
        'All notes inside Trash and their local attachments will be permanently deleted. This action cannot be undone.',
      confirmLabel: 'Empty Trash',
      destructive: true,
      onConfirm: async () => {
        setConfirmState(null);
        await emptyTrash(trashedNotes);
      },
    });
  };

  const handleRemoveKey = (provider: AIProviderId) => {
    setConfirmState({
      title: `Remove ${AI_PROVIDERS[provider].name} key?`,
      description: 'This key will be deleted from your encrypted local vault.',
      confirmLabel: 'Remove Key',
      destructive: true,
      onConfirm: async () => {
        setConfirmState(null);
        if (!cryptoKey || !vaultRecord) return;
        const nextKeys = { ...decryptedKeys };
        delete nextKeys[provider];
        await handleSaveProviderSettings({
          keys: nextKeys,
          activeProvider: vaultRecord.activeProvider,
          providerModels: vaultRecord.providerModels,
          syncKeysToDrive: vaultRecord.syncKeysToDrive,
        });
        notify(`Removed ${AI_PROVIDERS[provider].name} key.`, 'info');
      },
    });
  };

  // Exclude the wrapped birthday gift note from AI context so it never spoils the surprise
  const aiEligibleNotes = useMemo(
    () => (giftUnwrapped ? notes : notes.filter((n) => n.id !== BIRTHDAY_NOTE_ID)),
    [notes, giftUnwrapped]
  );
  const {
    aiSearching,
    aiMatches,
    setAiMatches,
    runAISmartSearch,
    handleAISuggest,
    handleAITransform,
    handleQuickAIOrganize,
    handleApplyProposal,
  } = useAiCommands({
    notes,
    eligibleNotes: aiEligibleNotes,
    allLabels,
    activeCreds,
    persistNote,
    setVaultModal,
    notify,
  });

  const handleChatSessionChange = useCallback(
    (messages: ChatMessage[], summary: string, summarizedCount: number) => {
      const record: ChatSessionRecord = {
        messages,
        summary,
        summarizedCount,
        updatedAt: new Date().toISOString(),
      };
      setChatSession(record);
      void putMeta('znote_chat_session', record);
    },
    []
  );

  // Filtered notes for current view & search
  const activeLabelFilter = activeView.startsWith('label:')
    ? activeView.slice(6)
    : undefined;

  const filteredNotes = useMemo(() => {
    let list = notes.filter((n) => {
      if (activeView === 'trash') return n.isTrashed;
      if (activeView === 'archive') return !n.isTrashed && n.isArchived;
      if (activeView === 'reminders') return !n.isTrashed && !n.isArchived && Boolean(n.reminderAt);
      if (activeLabelFilter) return !n.isTrashed && n.labels.includes(activeLabelFilter);
      return !n.isTrashed && !n.isArchived;
    });

    const q = searchQuery.trim().toLowerCase();
    if (aiSearchMode && aiMatches) {
      list = list.filter((n) => Boolean(aiMatches[n.id]));
    } else if (q) {
      list = list.filter((n) => {
        const hay = `${n.title} ${getNotePlainText(n)} ${n.labels.join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }

    return list;
  }, [notes, activeView, activeLabelFilter, searchQuery, aiSearchMode, aiMatches]);

  const pinnedNotes = activeView === 'notes' || activeLabelFilter
    ? filteredNotes.filter((n) => n.isPinned)
    : [];
  const otherNotes = activeView === 'notes' || activeLabelFilter
    ? filteredNotes.filter((n) => !n.isPinned)
    : filteredNotes;

  const trashCount = notes.filter((n) => n.isTrashed).length;

  // Birthday gift box handlers
  const handleGiftTap = useCallback(() => {
    if (giftConfirmOpen || giftUnwrapped) return;
    setGiftShakeKey((k) => k + 1);
    const nextClicks = Math.min(giftClicks + 1, 5);
    setGiftClicks(nextClicks);
    if (nextClicks >= 5) {
      if (giftTimerRef.current) window.clearTimeout(giftTimerRef.current);
      giftTimerRef.current = window.setTimeout(() => {
        setGiftConfirmOpen(true);
        giftTimerRef.current = null;
      }, 380);
    }
  }, [giftClicks, giftConfirmOpen, giftUnwrapped]);

  const handleGiftNo = useCallback(() => {
    setGiftConfirmOpen(false);
    setGiftClicks(0);
    const msg = GIFT_TEASE_MESSAGES[giftTeaseIndex % GIFT_TEASE_MESSAGES.length];
    setGiftTeaseIndex((i) => i + 1);
    notify(msg, 'info');
  }, [giftTeaseIndex, notify]);

  const handleGiftYes = useCallback(async () => {
    if (giftTimerRef.current) {
      window.clearTimeout(giftTimerRef.current);
      giftTimerRef.current = null;
    }
    setGiftConfirmOpen(false);
    setGiftUnwrapped(true);
    setGiftRevealOpen(true);
    await putMeta('zidan_gift_unwrapped', true);
  }, []);

  const handleRestoreGift = useCallback(async () => {
    if (giftTimerRef.current) {
      window.clearTimeout(giftTimerRef.current);
      giftTimerRef.current = null;
    }
    const now = new Date().toISOString();
    const existing = notes.find((n) => n.id === BIRTHDAY_NOTE_ID);
    const restored: Note = existing
      ? {
          ...existing,
          title: existing.title?.trim() ? existing.title : 'Happy Birthday, Zidan!',
          isArchived: false,
          isTrashed: false,
          trashedAt: undefined,
          isPinned: true,
          updatedAt: now,
          syncStatus: 'local',
        }
      : createBirthdayGiftNote(now);
    await persistNote(restored);
    if (!customLabels.includes('Personal')) {
      const nextLabels = ['Personal', ...customLabels];
      setCustomLabels(nextLabels);
      await putMeta('custom_labels', nextLabels);
    }
    setGiftUnwrapped(false);
    setGiftClicks(0);
    setGiftShakeKey(0);
    setGiftConfirmOpen(false);
    setGiftRevealOpen(false);
    await putMeta('zidan_gift_unwrapped', false);
    if (activeNoteId === BIRTHDAY_NOTE_ID && editorOpen) {
      setEditorOpen(false);
    }
    setActiveView('notes');
    setSearchQuery('');
    setAiSearchMode(false);
    setAiMatches(null);
    setMobileRailOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    notify('Gift wrapped again—ready to unwrap!', 'success');
  }, [notes, customLabels, persistNote, activeNoteId, editorOpen, notify]);

  const birthdayNoteTitle =
    notes.find((n) => n.id === BIRTHDAY_NOTE_ID)?.title || 'Happy Birthday, Zidan!';

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        isDark={isDark}
        viewMode={viewMode}
        aiSidebarOpen={aiSidebarOpen}
        searchQuery={searchQuery}
        aiSearchMode={aiSearchMode}
        aiSearching={aiSearching}
        searchInputRef={searchInputRef}
        onToggleNavigation={() => {
          if (window.innerWidth < 1024) setMobileRailOpen((open) => !open);
          else setLeftRailOpen((open) => !open);
        }}
        onGoHome={() => {
          setActiveView('notes');
          setSearchQuery('');
          setAiMatches(null);
        }}
        onSearchChange={(value) => {
          setSearchQuery(value);
          if (!value.trim()) setAiMatches(null);
        }}
        onClearSearch={() => {
          setSearchQuery('');
          setAiMatches(null);
        }}
        onToggleAISearch={() => {
          if (!aiSearchMode) {
            if (!activeCreds) {
              setVaultModal({ open: true, tab: 'keys' });
              return;
            }
            setAiSearchMode(true);
            if (searchQuery.trim()) runAISmartSearch(searchQuery);
          } else {
            setAiSearchMode(false);
            setAiMatches(null);
          }
        }}
        onSubmitSearch={() => {
          if (aiSearchMode) runAISmartSearch(searchQuery);
        }}
        onToggleViewMode={() => setViewMode((mode) => (mode === 'grid' ? 'list' : 'grid'))}
        onToggleTheme={() => setIsDark((dark) => !dark)}
        onOpenVault={() => setVaultModal({ open: true, tab: 'keys' })}
        onToggleAISidebar={() => setAiSidebarOpen((open) => !open)}
      />

      {/* Main 3-column workspace */}
      <div className="relative flex flex-1 min-h-0">
        <AppNavigation
          desktopOpen={leftRailOpen}
          mobileOpen={mobileRailOpen}
          activeView={activeView}
          allLabels={allLabels}
          trashCount={trashCount}
          provider={activeCreds?.provider ?? null}
          driveConnected={Boolean(driveUser && driveTokenReady)}
          localFolderName={localFolderName}
          onChangeView={setActiveView}
          onOpenLabels={() => setLabelModalOpen(true)}
          onOpenVault={(tab) => {
            setVaultModal({ open: true, tab });
            setMobileRailOpen(false);
          }}
          onExportAll={async () => {
            await exportNotebookAsZip(notes);
            notify('Exported full notebook (.zip).', 'success');
          }}
          onRestoreGift={handleRestoreGift}
          onCloseMobile={() => setMobileRailOpen(false)}
        />

        <NoteWorkspace
          isDark={isDark}
          isOnline={isOnline}
          isHydrating={isHydrating}
          viewMode={viewMode}
          activeView={activeView}
          activeLabelFilter={activeLabelFilter}
          activeNoteId={activeNoteId}
          searchQuery={searchQuery}
          aiSearchMode={aiSearchMode}
          aiMatches={aiMatches}
          aiReady={Boolean(activeCreds)}
          giftUnwrapped={giftUnwrapped}
          giftClicks={giftClicks}
          giftShakeKey={giftShakeKey}
          allLabels={allLabels}
          filteredNotes={filteredNotes}
          pinnedNotes={pinnedNotes}
          otherNotes={otherNotes}
          trashCount={trashCount}
          persistNote={persistNote}
          setActiveNoteId={setActiveNoteId}
          setEditorOpen={setEditorOpen}
          onCreateNote={handleCreateNote}
          onAISuggest={handleAISuggest}
          onGiftTap={handleGiftTap}
          onEmptyTrash={handleEmptyTrash}
          onOpenVault={(tab) => setVaultModal({ open: true, tab })}
          onArchive={handleArchiveToggle}
          onTrash={handleTrashNote}
          onRestore={handleRestoreNote}
          onDeleteForever={handleDeleteForever}
          onQuickAIOrganize={handleQuickAIOrganize}
          onNotify={notify}
        />

        {/* Docked collapsible AI Sidebar */}
        <AISidebar
          open={aiSidebarOpen}
          onClose={() => setAiSidebarOpen(false)}
          notes={aiEligibleNotes}
          activeNote={
            activeNote && (giftUnwrapped || activeNote.id !== BIRTHDAY_NOTE_ID)
              ? activeNote
              : null
          }
          allLabels={allLabels}
          activeLabelFilter={activeLabelFilter}
          creds={activeCreds}
          vaultExists={Boolean(vaultRecord)}
          isVaultUnlocked={Boolean(cryptoKey)}
          sessionMessages={chatSession.messages}
          sessionSummary={chatSession.summary}
          sessionSummarizedCount={chatSession.summarizedCount ?? 0}
          onSessionChange={handleChatSessionChange}
          onOpenVault={(tab = 'keys') => setVaultModal({ open: true, tab })}
          onChangeProviderModel={handleChangeProviderModel}
          onJumpToNote={(noteId) => {
            setActiveNoteId(noteId);
            setEditorOpen(true);
          }}
          onApplyProposal={handleApplyProposal}
          onCreateDigestNote={async (title, content) => {
            const now = new Date().toISOString();
            await persistNote({
              id: createId('note'),
              title,
              content,
              isChecklist: false,
              checklistItems: [],
              color: 'seafoam',
              labels: ['Digest'],
              isPinned: true,
              isArchived: false,
              isTrashed: false,
              textSize: 'md',
              attachments: [],
              createdAt: now,
              updatedAt: now,
              syncStatus: 'local',
            });
          }}
          onApplyActionResult={async (mode, text) => {
            if (mode === 'new') {
              const now = new Date().toISOString();
              await persistNote({
                id: createId('note'),
                title: activeNote ? `${activeNote.title || 'Note'} — AI` : 'AI Note',
                content: text,
                isChecklist: false,
                checklistItems: [],
                color: 'mist',
                labels: activeNote ? [...activeNote.labels] : [],
                isPinned: false,
                isArchived: false,
                isTrashed: false,
                textSize: 'md',
                attachments: [],
                createdAt: now,
                updatedAt: now,
                syncStatus: 'local',
              });
              notify('Saved as a new note.', 'success');
              return;
            }
            if (!activeNote) return;
            await persistNote({
              ...activeNote,
              content:
                mode === 'replace' ? text : `${activeNote.content}\n\n${text}`.trim(),
              isChecklist: false,
              updatedAt: new Date().toISOString(),
              syncStatus: 'local',
            });
            notify(mode === 'replace' ? 'Replaced note content.' : 'Inserted below note.', 'success');
          }}
          onNotify={(m, t) => notify(m, t)}
        />
      </div>

      {/* Focused Note Editor */}
      <NoteEditorModal
        note={editorOpen ? activeNote : null}
        isDark={isDark}
        allLabels={allLabels}
        aiReady={Boolean(activeCreds)}
        onClose={() => setEditorOpen(false)}
        onUpdate={persistNote}
        onAddAttachments={handleAddAttachments}
        onRemoveAttachment={handleRemoveAttachment}
        onTrash={handleTrashNote}
        onAITransform={handleAITransform}
        onAISuggest={(n) => handleAISuggest(getNotePlainText(n))}
        onNotify={(m, t) => notify(m, t)}
      />

      {/* Vault, Cloud Sync & Local Folder Modal */}
      <VaultModal
        open={vaultModal.open}
        initialTab={vaultModal.tab}
        providerSelection={vaultModal.providerSelection}
        vaultRecord={vaultRecord}
        isUnlocked={Boolean(cryptoKey)}
        decryptedKeys={decryptedKeys}
        driveUser={driveUser}
        isDriveReady={driveTokenReady}
        isSyncingDrive={isSyncingDrive}
        lastSyncedAt={lastSyncedAt}
        conflictCount={conflicts.length}
        localFolderName={localFolderName}
        isSyncingFolder={isSyncingFolder}
        onClose={() => setVaultModal((v) => ({ ...v, open: false, providerSelection: undefined }))}
        onCreateVault={handleCreateVault}
        onUnlockVault={handleUnlockVault}
        onLockVault={handleLockVault}
        onSaveProviderSettings={handleSaveProviderSettings}
        onRemoveKey={handleRemoveKey}
        onSignInDrive={handleSignInDrive}
        onSignOutDrive={handleSignOutDrive}
        onSyncDriveNow={handleSyncDriveNow}
        onRestoreKeysFromDrive={handleRestoreKeysFromDrive}
        onOpenConflicts={() =>
          setVaultModal((v) => ({ ...v, open: false, providerSelection: undefined }))
        }
        onConnectLocalFolder={handleConnectLocalFolder}
        onSyncLocalFolder={handleSyncLocalFolder}
        onDisconnectLocalFolder={handleDisconnectLocalFolder}
        onImportMarkdownFiles={handleImportMarkdownFiles}
        onExportAllZip={async () => {
          await exportNotebookAsZip(notes);
          notify('Exported full notebook (.zip).', 'success');
        }}
        onNotify={(m, t) => notify(m, t)}
      />

      {/* Label Manager */}
      <LabelManagerModal
        open={labelModalOpen}
        labels={allLabels}
        onClose={() => setLabelModalOpen(false)}
        onAdd={handleAddLabel}
        onRename={handleRenameLabel}
        onDelete={handleDeleteLabel}
      />

      {/* Sync Conflicts */}
      <ConflictModal
        conflicts={conflicts}
        onResolve={handleResolveConflict}
        onClose={() => setConflicts([])}
      />

      {/* Explicit Confirmation Modal */}
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        destructive={confirmState?.destructive}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      {/* Birthday Gift Box Confirm & Confetti Reveal */}
      <GiftConfirmModal
        open={giftConfirmOpen}
        onYes={handleGiftYes}
        onNo={handleGiftNo}
      />

      <GiftRevealModal
        open={giftRevealOpen}
        title={birthdayNoteTitle}
        onClose={() => setGiftRevealOpen(false)}
      />

      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
