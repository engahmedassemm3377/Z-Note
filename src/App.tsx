/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  Bell,
  Cloud,
  FileArchive,
  FolderOpen,
  Gift,
  KeyRound,
  LayoutGrid,
  List,
  Loader2,
  Menu,
  Moon,
  Pencil,
  Search,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AI_PROVIDERS,
  createId,
  sanitizeFreeModelId,
  type AIProviderId,
  type AppView,
  type AttachmentMeta,
  type ChatMessage,
  type ChatSessionRecord,
  type ChecklistItem,
  type DecryptedApiKeys,
  type DriveConflict,
  type Note,
  type NoteColor,
  type OrganizeProposal,
  type StoredVaultRecord,
  type ToastItem,
} from './types';
import {
  createVerifier,
  decryptJson,
  deriveAesKey,
  encryptJson,
  generateSalt,
  verifyKey,
} from './lib/crypto';
import {
  deleteAttachmentBlob,
  deleteNoteRecord,
  getAllNotes,
  getMeta,
  getVaultRecord,
  putAttachmentBlob,
  putMeta,
  putNote,
  putNotesBulk,
  putVaultRecord,
} from './lib/db';
import {
  clearSavedFolderHandle,
  deleteNoteFromFolder,
  ensureFolderPermission,
  getSavedFolderHandle,
  importMarkdownFiles,
  pickLocalFolder,
  syncNotesWithLocalFolder,
  writeAttachmentToFolder,
  writeNoteToFolder,
} from './lib/localFolder';
import {
  clearCachedDriveToken,
  getCachedDriveToken,
  initDriveAuth,
  signInWithGoogleForDrive,
  signOutGoogleDrive,
} from './lib/driveAuth';
import {
  deleteDriveFile,
  downloadEncryptedKeysBackup,
  ensureVaultFolder,
  runEncryptedDriveSync,
} from './lib/driveSync';
import {
  checkServerGeminiStatus,
  resolveActiveProviderCreds,
  semanticSearchNotes,
  suggestTitleTagsColor,
  transformNoteText,
  type ActiveProviderCreds,
  type TransformKind,
} from './lib/aiProviders';
import { exportNotebookAsZip, exportNoteAsMarkdown } from './lib/exports';
import { getNotePlainText } from './lib/markdown';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { Composer } from './components/Composer';
import { NoteCard } from './components/NoteCard';
import { NoteEditorModal } from './components/NoteEditorModal';
import { AISidebar } from './components/AISidebar';
import { VaultModal } from './components/VaultModal';
import { ConfirmModal } from './components/ConfirmModal';
import { ConflictModal } from './components/ConflictModal';
import { LabelManagerModal } from './components/LabelManagerModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ToastHost } from './components/ToastHost';
import {
  GiftConfirmModal,
  GiftRevealModal,
  WrappedGiftCard,
} from './components/BirthdayGiftBox';

const BIRTHDAY_NOTE_ID = 'note_zidan_birthday';

const GIFT_TEASE_MESSAGES = [
  'Oh come on, you know you want to open it!',
  "Nice try, Zidan—tap again when you're brave!",
  "Ahmed didn't wrap this for nothing!",
  "Still shy? Your birthday surprise isn't going anywhere.",
];

function createBirthdayGiftNote(now = new Date().toISOString()): Note {
  return {
    id: BIRTHDAY_NOTE_ID,
    title: 'Happy Birthday, Zidan!',
    content:
      "Happy birthday, my man!\n\nThis notebook is a gift just for you. I hope you're always happy, that we stay close friends, stay in touch, and keep supporting each other through everything ahead.\n\nWishing you an amazing year filled with great ideas, success, and joy.\n\n**Ahmed Assem**",
    isChecklist: false,
    checklistItems: [],
    color: 'seafoam',
    labels: ['Personal'],
    isPinned: true,
    isArchived: false,
    isTrashed: false,
    textSize: 'md',
    attachments: [],
    createdAt: now,
    updatedAt: now,
    syncStatus: 'local',
  };
}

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

  // Notebook data
  const [notes, setNotes] = useState<Note[]>([]);
  const [customLabels, setCustomLabels] = useState<string[]>([]);
  const [isHydrating, setIsHydrating] = useState(true);
  const [activeView, setActiveView] = useState<AppView>('notes');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [aiSearchMode, setAiSearchMode] = useState(false);
  const [aiSearching, setAiSearching] = useState(false);
  const [aiMatches, setAiMatches] = useState<Record<string, string> | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Vault & Encryption (cryptoKey + decryptedKeys held strictly in React/JS memory)
  const [vaultRecord, setVaultRecord] = useState<StoredVaultRecord | null>(null);
  const [cryptoKey, setCryptoKey] = useState<CryptoKey | null>(null);
  const [decryptedKeys, setDecryptedKeys] = useState<DecryptedApiKeys>({});
  const [serverGeminiReady, setServerGeminiReady] = useState(false);

  // Google Drive per-user auth & sync
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveTokenReady, setDriveTokenReady] = useState(false);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<DriveConflict[]>([]);

  // Local .md folder sync
  const folderHandleRef = useRef<FileSystemDirectoryHandle | null>(null);
  const [localFolderName, setLocalFolderName] = useState<string | null>(null);
  const [isSyncingFolder, setIsSyncingFolder] = useState(false);

  // Modals & notifications
  const [vaultModal, setVaultModal] = useState<{ open: boolean; tab: 'keys' | 'sync' | 'folder' }>({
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

  // Firebase Auth listener for per-user Google Drive
  useEffect(() => {
    const unsub = initDriveAuth(
      (user) => {
        setDriveUser(user);
        setDriveTokenReady(true);
      },
      (user) => {
        setDriveUser(user);
        setDriveTokenReady(false);
      }
    );
    return unsub;
  }, []);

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
        else if (vaultModal.open) setVaultModal((v) => ({ ...v, open: false }));
        else if (labelModalOpen) setLabelModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [giftRevealOpen, giftConfirmOpen, confirmState, editorOpen, vaultModal.open, labelModalOpen]);

  // Derived active labels & note
  const allLabels = useMemo(() => {
    const set = new Set<string>(customLabels);
    for (const n of notes) {
      if (!n.isTrashed) {
        n.labels.forEach((l) => set.add(l));
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [notes, customLabels]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId]
  );

  // Check whether server-side Gemini is configured for out-of-the-box access
  useEffect(() => {
    let active = true;
    checkServerGeminiStatus().then((ready) => {
      if (active) setServerGeminiReady(ready);
    });
    return () => {
      active = false;
    };
  }, []);

  // Active AI credentials (uses server-side Gemini when available, or unlocked BYOK provider keys; free-tier models only)
  const activeCreds: ActiveProviderCreds | null = useMemo(
    () =>
      resolveActiveProviderCreds({
        cryptoUnlocked: Boolean(cryptoKey),
        vaultRecord,
        decryptedKeys,
        serverGeminiReady,
      }),
    [cryptoKey, vaultRecord, decryptedKeys, serverGeminiReady]
  );

  // Persist a note update locally + mirror to disk folder if granted
  const persistNote = useCallback(async (updated: Note) => {
    setNotes((prev) => {
      const exists = prev.some((n) => n.id === updated.id);
      const next = exists
        ? prev.map((n) => (n.id === updated.id ? updated : n))
        : [updated, ...prev];
      return next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
    await putNote(updated);
    if (folderHandleRef.current && !updated.isTrashed) {
      writeNoteToFolder(folderHandleRef.current, updated).catch(() => {});
    }
  }, []);

  const handleCreateNote = async (draft: {
    title: string;
    content: string;
    isChecklist: boolean;
    checklistItems: ChecklistItem[];
    color: NoteColor;
    labels: string[];
    isPinned: boolean;
    files: Array<{ meta: AttachmentMeta; blob: Blob }>;
  }) => {
    const now = new Date().toISOString();
    const id = createId('note');
    const attachments: AttachmentMeta[] = [];

    for (const f of draft.files) {
      const meta: AttachmentMeta = { ...f.meta, noteId: id };
      await putAttachmentBlob(meta.id, f.blob);
      attachments.push(meta);
      if (folderHandleRef.current) {
        writeAttachmentToFolder(folderHandleRef.current, meta, f.blob).catch(() => {});
      }
    }

    const note: Note = {
      id,
      title: draft.title,
      content: draft.content,
      isChecklist: draft.isChecklist,
      checklistItems: draft.checklistItems,
      color: draft.color,
      labels: draft.labels,
      isPinned: draft.isPinned,
      isArchived: false,
      isTrashed: false,
      textSize: 'md',
      attachments,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'local',
    };

    await persistNote(note);
    notify('Note saved.', 'success');
  };

  const handleAddAttachments = async (noteId: string, files: File[]) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const added: AttachmentMeta[] = [];
    for (const file of files) {
      const meta: AttachmentMeta = {
        id: createId('att'),
        noteId,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        isImage: file.type.startsWith('image/'),
        createdAt: new Date().toISOString(),
      };
      await putAttachmentBlob(meta.id, file);
      added.push(meta);
      if (folderHandleRef.current) {
        writeAttachmentToFolder(folderHandleRef.current, meta, file).catch(() => {});
      }
    }
    await persistNote({
      ...target,
      attachments: [...target.attachments, ...added],
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify(`Attached ${added.length} file${added.length > 1 ? 's' : ''}.`, 'success');
  };

  const handleRemoveAttachment = async (noteId: string, attId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    await deleteAttachmentBlob(attId);
    await persistNote({
      ...target,
      attachments: target.attachments.filter((a) => a.id !== attId),
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
  };

  const handleTrashNote = async (note: Note) => {
    const trashed: Note = {
      ...note,
      isTrashed: true,
      isPinned: false,
      trashedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    };
    await persistNote(trashed);
    if (folderHandleRef.current) {
      deleteNoteFromFolder(folderHandleRef.current, note).catch(() => {});
    }
    notify('Moved note to Trash.', 'info', {
      label: 'Undo',
      onAction: () => {
        persistNote({
          ...note,
          isTrashed: false,
          trashedAt: undefined,
          updatedAt: new Date().toISOString(),
        });
      },
    });
  };

  const handleRestoreNote = async (note: Note) => {
    await persistNote({
      ...note,
      isTrashed: false,
      trashedAt: undefined,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify('Note restored.', 'success');
  };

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
        setNotes((prev) => prev.filter((n) => n.id !== note.id));
        await deleteNoteRecord(note.id);
        for (const att of note.attachments) {
          await deleteAttachmentBlob(att.id);
        }
        if (folderHandleRef.current) {
          await deleteNoteFromFolder(folderHandleRef.current, note).catch(() => {});
        }
        const token = getCachedDriveToken();
        if (token && note.driveFileId) {
          await deleteDriveFile(token, note.driveFileId).catch(() => {});
        }
        if (activeNoteId === note.id) {
          setActiveNoteId(null);
          setEditorOpen(false);
        }
        notify('Note deleted permanently.', 'info');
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
        const token = getCachedDriveToken();
        for (const n of trashedNotes) {
          await deleteNoteRecord(n.id);
          for (const att of n.attachments) {
            await deleteAttachmentBlob(att.id);
          }
          if (token && n.driveFileId) {
            await deleteDriveFile(token, n.driveFileId).catch(() => {});
          }
        }
        setNotes((prev) => prev.filter((n) => !n.isTrashed));
        notify('Trash emptied.', 'info');
      },
    });
  };

  const handleArchiveToggle = async (note: Note) => {
    const nextArchived = !note.isArchived;
    await persistNote({
      ...note,
      isArchived: nextArchived,
      isPinned: false,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify(nextArchived ? 'Note archived.' : 'Note unarchived.', 'info', {
      label: 'Undo',
      onAction: () => persistNote(note),
    });
  };

  // Vault handlers
  const handleCreateVault = async (passphrase: string) => {
    const salt = generateSalt();
    const key = await deriveAesKey(passphrase, salt);
    const verifier = await createVerifier(key);
    const record: StoredVaultRecord = {
      id: 'primary',
      salt,
      verifier,
      syncKeysToDrive: false,
      activeProvider: 'openrouter',
      providerModels: {
        openrouter: AI_PROVIDERS.openrouter.defaultModel,
        google: AI_PROVIDERS.google.defaultModel,
        groq: AI_PROVIDERS.groq.defaultModel,
      },
      updatedAt: new Date().toISOString(),
    };
    await putVaultRecord(record);
    setVaultRecord(record);
    setCryptoKey(key);
    setDecryptedKeys({});
    notify('Encrypted vault created on this device.', 'success');
  };

  const handleUnlockVault = async (passphrase: string): Promise<boolean> => {
    if (!vaultRecord) return false;
    const key = await deriveAesKey(passphrase, vaultRecord.salt);
    const ok = await verifyKey(key, vaultRecord.verifier);
    if (!ok) return false;
    let keys: DecryptedApiKeys = {};
    if (vaultRecord.encryptedKeys) {
      keys = await decryptJson<DecryptedApiKeys>(key, vaultRecord.encryptedKeys);
    }
    setCryptoKey(key);
    setDecryptedKeys(keys);
    notify('Vault unlocked.', 'success');
    return true;
  };

  const handleLockVault = () => {
    setCryptoKey(null);
    setDecryptedKeys({});
    notify('Vault locked. Decrypted keys cleared from memory.', 'info');
  };

  const handleSaveProviderSettings = async (params: {
    keys: DecryptedApiKeys;
    activeProvider: AIProviderId;
    providerModels: Record<AIProviderId, string>;
    syncKeysToDrive: boolean;
  }) => {
    if (!cryptoKey || !vaultRecord) return;
    const cleanedKeys: DecryptedApiKeys = {};
    for (const pid of ['openrouter', 'google', 'groq'] as AIProviderId[]) {
      const v = params.keys[pid]?.trim();
      if (v) cleanedKeys[pid] = v;
    }
    const encryptedKeys = await encryptJson(cryptoKey, cleanedKeys);
    const nextRecord: StoredVaultRecord = {
      ...vaultRecord,
      encryptedKeys,
      activeProvider: params.activeProvider,
      providerModels: params.providerModels,
      syncKeysToDrive: params.syncKeysToDrive,
      updatedAt: new Date().toISOString(),
    };
    await putVaultRecord(nextRecord);
    setVaultRecord(nextRecord);
    setDecryptedKeys(cleanedKeys);
  };

  const handleChangeProviderModel = async (provider: AIProviderId, model: string): Promise<void> => {
    if (!(['openrouter', 'google', 'groq'] as AIProviderId[]).includes(provider)) {
      notify('Unknown AI provider.', 'error');
      return;
    }
    if (!cryptoKey || !vaultRecord) {
      setVaultModal({ open: true, tab: 'keys' });
      notify('Unlock your vault to change the AI provider or model.', 'info');
      return;
    }
    if (provider !== 'google' && !decryptedKeys[provider]?.trim()) {
      setVaultModal({ open: true, tab: 'keys' });
      notify(`Add a free ${AI_PROVIDERS[provider].name} API key first.`, 'info');
      return;
    }
    try {
      await handleSaveProviderSettings({
        keys: decryptedKeys,
        activeProvider: provider,
        providerModels: {
          ...vaultRecord.providerModels,
          [provider]: sanitizeFreeModelId(provider, model),
        },
        syncKeysToDrive: vaultRecord.syncKeysToDrive,
      });
      notify(`${AI_PROVIDERS[provider].name} selected.`, 'success');
    } catch (err) {
      notify((err as Error).message || 'Could not change AI provider.', 'error');
    }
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

  // Google Drive Auth & Sync
  const handleSignInDrive = async () => {
    try {
      const res = await signInWithGoogleForDrive();
      setDriveUser(res.user);
      setDriveTokenReady(true);
      notify(`Connected Google Drive for ${res.user.email}.`, 'success');
    } catch (err) {
      notify((err as Error).message || 'Google sign-in was cancelled.', 'error');
    }
  };

  const handleSignOutDrive = async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setDriveTokenReady(false);
    notify('Signed out of Google Drive.', 'info');
  };

  const handleSyncDriveNow = async () => {
    const token = getCachedDriveToken();
    if (!token) {
      setVaultModal({ open: true, tab: 'sync' });
      notify('Please sign in with Google to refresh Drive access.', 'info');
      return;
    }
    if (!cryptoKey || !vaultRecord) {
      setVaultModal({ open: true, tab: 'keys' });
      notify('Create or unlock your encryption vault first.', 'info');
      return;
    }
    setIsSyncingDrive(true);
    try {
      const result = await runEncryptedDriveSync({
        token,
        cryptoKey,
        salt: vaultRecord.salt,
        localNotes: notes,
        vaultRecord,
      });
      await putNotesBulk(result.mergedNotes);
      setNotes(result.mergedNotes);
      setConflicts(result.conflicts);
      const stamp = new Date().toISOString();
      setLastSyncedAt(stamp);
      await putMeta('last_synced_at', stamp);
      notify(
        `Encrypted sync complete · ${result.uploadedCount} up, ${result.downloadedCount} down${
          result.conflicts.length ? ` · ${result.conflicts.length} conflict(s)` : ''
        }`,
        result.conflicts.length ? 'info' : 'success'
      );
    } catch (err) {
      if ((err as Error).message === 'DRIVE_UNAUTHORIZED') {
        clearCachedDriveToken();
        setDriveTokenReady(false);
        notify('Google Drive session expired. Please sign in again.', 'error');
      } else {
        notify((err as Error).message || 'Encrypted Drive sync failed.', 'error');
      }
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleRestoreKeysFromDrive = async () => {
    const token = getCachedDriveToken();
    if (!token || !cryptoKey || !vaultRecord) {
      notify('Sign in to Google Drive and unlock your vault first.', 'info');
      return;
    }
    setIsSyncingDrive(true);
    try {
      const folderId = await ensureVaultFolder(token);
      const encKeys = await downloadEncryptedKeysBackup(token, folderId);
      if (!encKeys) {
        notify('No encrypted key backup found in your Google Drive.', 'info');
        return;
      }
      const keys = await decryptJson<DecryptedApiKeys>(cryptoKey, encKeys);
      const updatedRecord: StoredVaultRecord = {
        ...vaultRecord,
        encryptedKeys: encKeys,
        syncKeysToDrive: true,
        updatedAt: new Date().toISOString(),
      };
      await putVaultRecord(updatedRecord);
      setVaultRecord(updatedRecord);
      setDecryptedKeys(keys);
      notify('Restored encrypted API keys from your Google Drive.', 'success');
    } catch {
      notify('Could not decrypt keys backup. Check your vault passphrase.', 'error');
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleResolveConflict = async (noteId: string, choice: 'local' | 'remote' | 'both') => {
    const conflict = conflicts.find((c) => c.noteId === noteId);
    if (!conflict) return;
    if (choice === 'local') {
      await persistNote({
        ...conflict.localNote,
        updatedAt: new Date().toISOString(),
        syncStatus: 'local',
      });
    } else if (choice === 'remote') {
      await persistNote({
        ...conflict.remoteNote,
        driveFileId: conflict.localNote.driveFileId,
        syncStatus: 'synced',
      });
    } else {
      await persistNote({
        ...conflict.remoteNote,
        driveFileId: conflict.localNote.driveFileId,
        syncStatus: 'synced',
      });
      await persistNote({
        ...conflict.localNote,
        id: createId('note'),
        title: `${conflict.localNote.title || 'Untitled'} (Local Copy)`,
        driveFileId: undefined,
        contentHash: undefined,
        updatedAt: new Date().toISOString(),
        syncStatus: 'local',
      });
    }
    setConflicts((prev) => prev.filter((c) => c.noteId !== noteId));
    notify('Sync conflict resolved.', 'success');
  };

  // Local folder sync
  const handleConnectLocalFolder = async () => {
    try {
      const handle = await pickLocalFolder();
      folderHandleRef.current = handle;
      setLocalFolderName(handle.name);
      await handleSyncLocalFolder();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        notify((err as Error).message || 'Could not connect folder.', 'error');
      }
    }
  };

  const handleSyncLocalFolder = async () => {
    if (!folderHandleRef.current) return;
    setIsSyncingFolder(true);
    try {
      const ok = await ensureFolderPermission(folderHandleRef.current, true);
      if (!ok) {
        notify('Please grant folder write access to sync .md files.', 'info');
        return;
      }
      const res = await syncNotesWithLocalFolder(folderHandleRef.current, notes);
      await putNotesBulk(res.mergedNotes);
      setNotes(res.mergedNotes);
      notify(
        `Local folder synced · ${res.writtenCount} saved, ${res.importedCount} imported.`,
        'success'
      );
    } catch (err) {
      notify((err as Error).message || 'Local folder sync failed.', 'error');
    } finally {
      setIsSyncingFolder(false);
    }
  };

  const handleDisconnectLocalFolder = async () => {
    folderHandleRef.current = null;
    setLocalFolderName(null);
    await clearSavedFolderHandle();
    notify('Disconnected local folder (notes remain saved in browser).', 'info');
  };

  const handleImportMarkdownFiles = async (files: FileList) => {
    const imported = await importMarkdownFiles(files);
    if (imported.length === 0) {
      notify('No Markdown files found.', 'info');
      return;
    }
    await putNotesBulk(imported);
    setNotes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      imported.forEach((n) => byId.set(n.id, n));
      return Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
    notify(`Imported ${imported.length} Markdown note${imported.length > 1 ? 's' : ''}.`, 'success');
  };

  // Label management
  const saveCustomLabels = async (next: string[]) => {
    setCustomLabels(next);
    await putMeta('custom_labels', next);
  };

  const handleAddLabel = (name: string) => {
    if (!allLabels.includes(name)) {
      saveCustomLabels([...customLabels, name]);
    }
  };

  const handleRenameLabel = async (oldName: string, newName: string) => {
    const nextLabels = customLabels.map((l) => (l === oldName ? newName : l));
    if (!nextLabels.includes(newName)) nextLabels.push(newName);
    await saveCustomLabels(nextLabels);
    const updatedNotes = notes.map((n) =>
      n.labels.includes(oldName)
        ? {
            ...n,
            labels: Array.from(new Set(n.labels.map((l) => (l === oldName ? newName : l)))),
            updatedAt: new Date().toISOString(),
          }
        : n
    );
    setNotes(updatedNotes);
    await putNotesBulk(updatedNotes.filter((n) => n.labels.includes(newName)));
    if (activeView === `label:${oldName}`) setActiveView(`label:${newName}`);
  };

  const handleDeleteLabel = async (name: string) => {
    await saveCustomLabels(customLabels.filter((l) => l !== name));
    const affected = notes.filter((n) => n.labels.includes(name));
    const updated = notes.map((n) =>
      n.labels.includes(name)
        ? { ...n, labels: n.labels.filter((l) => l !== name), updatedAt: new Date().toISOString() }
        : n
    );
    setNotes(updated);
    if (affected.length) {
      await putNotesBulk(updated.filter((n) => affected.some((a) => a.id === n.id)));
    }
    if (activeView === `label:${name}`) setActiveView('notes');
  };

  // Exclude the wrapped birthday gift note from AI context so it never spoils the surprise
  const aiEligibleNotes = useMemo(
    () => (giftUnwrapped ? notes : notes.filter((n) => n.id !== BIRTHDAY_NOTE_ID)),
    [notes, giftUnwrapped]
  );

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

  // AI helpers
  const runAISmartSearch = async () => {
    if (!activeCreds) {
      setVaultModal({ open: true, tab: 'keys' });
      return;
    }
    if (!searchQuery.trim()) {
      setAiMatches(null);
      return;
    }
    setAiSearching(true);
    try {
      const results = await semanticSearchNotes(activeCreds, searchQuery, aiEligibleNotes);
      const map: Record<string, string> = {};
      for (const r of results) map[r.noteId] = r.reason;
      setAiMatches(map);
      if (results.length === 0) notify('No semantic matches found.', 'info');
    } catch (err) {
      notify((err as Error).message || 'AI search failed.', 'error');
    } finally {
      setAiSearching(false);
    }
  };

  const handleAISuggest = async (content: string) => {
    if (!activeCreds) {
      setVaultModal({ open: true, tab: 'keys' });
      return null;
    }
    try {
      return await suggestTitleTagsColor(activeCreds, content, allLabels);
    } catch (err) {
      notify((err as Error).message || 'AI suggestion failed.', 'error');
      return null;
    }
  };

  const handleAITransform = async (note: Note, kind: TransformKind) => {
    if (!activeCreds) {
      setVaultModal({ open: true, tab: 'keys' });
      return null;
    }
    const body = note.isChecklist
      ? note.checklistItems.map((i) => `- [${i.checked ? 'x' : ' '}] ${i.text}`).join('\n')
      : note.content;
    if (!body.trim() && !note.title.trim()) {
      notify('Add some text first.', 'info');
      return null;
    }
    try {
      return await transformNoteText(activeCreds, note.title, body, kind);
    } catch (err) {
      notify((err as Error).message || 'AI transform failed.', 'error');
      return null;
    }
  };

  const handleQuickAIOrganize = async (note: Note) => {
    const res = await handleAISuggest(getNotePlainText(note));
    if (!res) return;
    await persistNote({
      ...note,
      title: res.title || note.title,
      labels: Array.from(new Set([...note.labels, ...res.labels])),
      color: res.color || note.color,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify(`Organized “${res.title || note.title || 'note'}”.`, 'success');
  };

  const handleApplyProposal = async (p: OrganizeProposal) => {
    const target = notes.find((n) => n.id === p.noteId);
    if (!target) return;
    await persistNote({
      ...target,
      title: p.suggestedTitle || target.title,
      labels: p.suggestedLabels
        ? Array.from(new Set([...target.labels, ...p.suggestedLabels]))
        : target.labels,
      color: p.suggestedColor || target.color,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
  };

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

  const renderGrid = (list: Note[]) => (
    <div
      className={
        viewMode === 'list'
          ? 'mx-auto flex w-full max-w-2xl flex-col gap-3'
          : 'columns-1 gap-4 sm:columns-2 xl:columns-3'
      }
    >
      {list.map((note) =>
        !giftUnwrapped &&
        note.id === BIRTHDAY_NOTE_ID &&
        !note.isTrashed &&
        !note.isArchived ? (
          <WrappedGiftCard
            key={note.id}
            clicks={giftClicks}
            shakeKey={giftShakeKey}
            listView={viewMode === 'list'}
            onTap={handleGiftTap}
          />
        ) : (
        <NoteCard
          key={note.id}
          note={note}
          isDark={isDark}
          isSelected={activeNoteId === note.id}
          listView={viewMode === 'list'}
          showGiftSeal={note.id === BIRTHDAY_NOTE_ID}
          aiReason={aiSearchMode && aiMatches ? aiMatches[note.id] : undefined}
          aiReady={Boolean(activeCreds)}
          onOpen={(n) => {
            setActiveNoteId(n.id);
            setEditorOpen(true);
          }}
          onTogglePin={(n) =>
            persistNote({
              ...n,
              isPinned: !n.isPinned,
              updatedAt: new Date().toISOString(),
              syncStatus: 'local',
            })
          }
          onColorChange={(n, color) =>
            persistNote({ ...n, color, updatedAt: new Date().toISOString(), syncStatus: 'local' })
          }
          onArchive={handleArchiveToggle}
          onTrash={handleTrashNote}
          onRestore={handleRestoreNote}
          onDeleteForever={handleDeleteForever}
          onToggleChecklistItem={(n, itemId) =>
            persistNote({
              ...n,
              checklistItems: n.checklistItems.map((i) =>
                i.id === itemId ? { ...i, checked: !i.checked } : i
              ),
              updatedAt: new Date().toISOString(),
              syncStatus: 'local',
            })
          }
          onToggleMarkdownCheckbox={(n, lineIdx) => {
            const lines = n.content.split(/\r?\n/);
            const line = lines[lineIdx];
            if (!line) return;
            lines[lineIdx] = line.match(/^\s*-\s*\[[xX]\]/)
              ? line.replace(/^(\s*-\s*\[)[xX](\])/, '$1 $2')
              : line.replace(/^(\s*-\s*\[) (\])/, '$1x$2');
            persistNote({
              ...n,
              content: lines.join('\n'),
              updatedAt: new Date().toISOString(),
              syncStatus: 'local',
            });
          }}
          onQuickAIOrganize={handleQuickAIOrganize}
          onExportMd={(n) => {
            exportNoteAsMarkdown(n, true);
            notify('Downloaded Markdown file.', 'success');
          }}
        />
        )
      )}
    </div>
  );

  const navContent = (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-1">
        {[
          { id: 'notes' as AppView, label: 'Notes', icon: LayoutGrid },
          { id: 'reminders' as AppView, label: 'Reminders', icon: Bell },
          { id: 'archive' as AppView, label: 'Archive', icon: Archive },
          { id: 'trash' as AppView, label: trashCount ? `Trash (${trashCount})` : 'Trash', icon: Trash2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileRailOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium cove-transition whitespace-nowrap ${
                active
                  ? 'bg-teal-600/12 text-teal-900 dark:bg-gradient-to-r dark:from-cyan-500/20 dark:to-teal-400/15 dark:text-teal-200'
                  : 'text-slate-600 hover:bg-slate-900/[0.04] hover:text-slate-900 dark:text-sky-100/75 dark:hover:bg-white/[0.06] dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate tabular-nums">{item.label}</span>
            </button>
          );
        })}

        <div className="my-3 border-t border-slate-900/[0.07] pt-3 dark:border-cyan-300/12">
          <div className="flex items-center justify-between px-3 pb-1.5">
            <span className="text-[11.5px] font-medium text-slate-500 dark:text-sky-200/60">
              Labels
            </span>
            <button
              type="button"
              onClick={() => setLabelModalOpen(true)}
              aria-label="Edit labels"
              className="rounded p-1 text-slate-400 hover:bg-slate-900/5 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Pencil className="h-3 w-3" />
            </button>
          </div>
          {allLabels.length === 0 ? (
            <button
              type="button"
              onClick={() => setLabelModalOpen(true)}
              className="w-full rounded-xl px-3 py-1.5 text-left text-xs text-slate-400 hover:text-slate-700 dark:text-sky-300/50 dark:hover:text-sky-100"
            >
              + Create a label
            </button>
          ) : (
            allLabels.map((lbl) => {
              const active = activeView === `label:${lbl}`;
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => {
                    setActiveView(`label:${lbl}`);
                    setMobileRailOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-1.5 text-sm cove-transition ${
                    active
                      ? 'bg-teal-600/12 font-medium text-teal-900 dark:bg-cyan-400/15 dark:text-teal-200'
                      : 'text-slate-600 hover:bg-slate-900/[0.04] dark:text-sky-100/75 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5 shrink-0 opacity-75" />
                  <span className="truncate">{lbl}</span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="space-y-1 border-t border-slate-900/[0.07] pt-3 dark:border-cyan-300/12">
        <button
          type="button"
          onClick={() => {
            setVaultModal({ open: true, tab: 'keys' });
            setMobileRailOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-900/[0.04] dark:text-sky-100/85 dark:hover:bg-white/[0.06]"
        >
          <KeyRound className="h-4 w-4 text-teal-600 dark:text-cyan-300" />
          <span className="truncate">
            Vault & Keys{activeCreds ? ` · ${AI_PROVIDERS[activeCreds.provider].name}` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setVaultModal({ open: true, tab: 'sync' });
            setMobileRailOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-900/[0.04] dark:text-sky-100/85 dark:hover:bg-white/[0.06]"
        >
          <Cloud className="h-4 w-4 text-sky-600 dark:text-sky-300" />
          <span className="truncate">
            {driveUser && driveTokenReady ? 'Drive Connected' : 'Connect Google Drive'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setVaultModal({ open: true, tab: 'folder' });
            setMobileRailOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-900/[0.04] dark:text-sky-100/85 dark:hover:bg-white/[0.06]"
        >
          <FolderOpen className="h-4 w-4 text-slate-500 dark:text-teal-300" />
          <span className="truncate">
            {localFolderName ? `Folder: ${localFolderName}` : 'Local .md Folder'}
          </span>
        </button>

        <button
          type="button"
          onClick={async () => {
            await exportNotebookAsZip(notes);
            notify('Exported full notebook (.zip).', 'success');
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-900/[0.04] dark:text-sky-200/75 dark:hover:bg-white/[0.06]"
        >
          <FileArchive className="h-4 w-4" />
          <span>Export All (.zip)</span>
        </button>

        <div className="pt-1.5">
          <PWAInstallButton />
        </div>

        <button
          type="button"
          onClick={handleRestoreGift}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/15 cove-transition"
        >
          <Gift className="h-4 w-4 shrink-0" />
          <span className="truncate">Restore Gift Note</span>
        </button>

        <p className="px-3 pt-1.5 text-[11.5px] font-medium text-slate-500/85 dark:text-sky-200/55">
          By Ahmed Assem
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Bar */}
      <header className="cove-glass sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-3 sm:gap-6 sm:px-5">
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) setMobileRailOpen((v) => !v);
              else setLeftRailOpen((v) => !v);
            }}
            aria-label="Toggle navigation"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-100/80 dark:hover:bg-white/10"
          >
            <Menu className="h-5 w-5" />
          </button>
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('notes');
              setSearchQuery('');
              setAiMatches(null);
            }}
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-sky-50 whitespace-nowrap shrink-0"
          >
            Z-Notes
          </a>
        </div>

        {/* Search + AI Smart Search */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (aiSearchMode) runAISmartSearch();
          }}
          className="relative flex max-w-xl flex-1 items-center gap-2 rounded-xl border border-slate-900/[0.08] bg-slate-900/[0.035] px-3 py-1.5 focus-within:border-teal-600/40 focus-within:bg-white dark:border-cyan-300/18 dark:bg-[#051024]/60 dark:focus-within:border-teal-300/45 dark:focus-within:bg-[#06152D]/85"
        >
          <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-sky-300/60" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (!e.target.value.trim()) setAiMatches(null);
            }}
            placeholder={aiSearchMode ? 'Search by idea or meaning (press Enter)...' : 'Search notes...'}
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-sky-50 dark:placeholder:text-sky-300/45"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setAiMatches(null);
              }}
              aria-label="Clear search"
              className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!aiSearchMode) {
                if (!activeCreds) {
                  setVaultModal({ open: true, tab: 'keys' });
                  return;
                }
                setAiSearchMode(true);
                if (searchQuery.trim()) runAISmartSearch();
              } else {
                setAiSearchMode(false);
                setAiMatches(null);
              }
            }}
            title={aiSearchMode ? 'Disable AI Smart Search' : 'Enable AI Smart Search'}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium cove-transition whitespace-nowrap shrink-0 ${
              aiSearchMode
                ? 'bg-teal-600/15 text-teal-800 dark:bg-cyan-400/20 dark:text-teal-200'
                : 'text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-200/70 dark:hover:bg-white/10'
            }`}
          >
            {aiSearching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">AI Search</span>
          </button>
        </form>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="hidden md:block mr-1">
            <PWAInstallButton compact />
          </div>

          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))}
            aria-label={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
            title={viewMode === 'grid' ? 'List view' : 'Grid view'}
            className="hidden sm:inline-flex rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-100/80 dark:hover:bg-white/10"
          >
            {viewMode === 'grid' ? <List className="h-4.5 w-4.5" /> : <LayoutGrid className="h-4.5 w-4.5" />}
          </button>

          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Light mode' : 'Dark mode'}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-cyan-200 dark:hover:bg-white/10"
          >
            {isDark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
          </button>

          <button
            type="button"
            onClick={() => setVaultModal({ open: true, tab: 'keys' })}
            aria-label="Open Vault & Keys"
            title="Vault, Keys & Sync"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-sky-100/80 dark:hover:bg-white/10"
          >
            <KeyRound className="h-4.5 w-4.5" />
          </button>

          <button
            type="button"
            onClick={() => setAiSidebarOpen((v) => !v)}
            aria-label="Toggle AI Sidebar"
            title="AI Assistant"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium cove-transition whitespace-nowrap shrink-0 ${
              aiSidebarOpen
                ? 'bg-teal-600/12 text-teal-800 dark:bg-cyan-400/18 dark:text-teal-200'
                : 'text-slate-700 hover:bg-slate-900/5 dark:text-sky-100/85 dark:hover:bg-white/10'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span className="hidden sm:inline">Assistant</span>
          </button>
        </div>
      </header>

      {/* Main 3-column workspace */}
      <div className="relative flex flex-1 min-h-0">
        {/* Desktop left rail */}
        {leftRailOpen && (
          <aside className="cove-glass hidden w-[236px] shrink-0 border-r lg:block">
            <div className="sticky top-16 h-[calc(100vh-4rem)] cove-scroll overflow-y-auto">
              {navContent}
            </div>
          </aside>
        )}

        {/* Mobile left rail drawer */}
        {mobileRailOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
              onClick={() => setMobileRailOpen(false)}
            />
            <aside className="cove-glass relative h-full w-64 border-r shadow-2xl">
              {navContent}
            </aside>
          </div>
        )}

        {/* Fluid Notes Canvas */}
        <main className="flex-1 min-w-0 px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-5xl">
            {!isOnline && (
              <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-300/25 dark:bg-amber-400/10 dark:text-amber-200">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>You are offline. All notes remain editable locally and will sync when you reconnect.</span>
              </div>
            )}

            {/* Section title for secondary views */}
            {activeView !== 'notes' && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-sky-50">
                  {activeLabelFilter
                    ? activeLabelFilter
                    : activeView === 'archive'
                    ? 'Archive'
                    : activeView === 'reminders'
                    ? 'Reminders'
                    : 'Trash'}
                </h1>
                {activeView === 'trash' && trashCount > 0 && (
                  <button
                    type="button"
                    onClick={handleEmptyTrash}
                    className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-400/35 dark:text-rose-300 dark:hover:bg-rose-500/15"
                  >
                    Empty Trash
                  </button>
                )}
              </div>
            )}

            {/* Quick composer */}
            {(activeView === 'notes' || Boolean(activeLabelFilter)) && (
              <Composer
                isDark={isDark}
                allLabels={allLabels}
                activeLabel={activeLabelFilter}
                aiReady={Boolean(activeCreds)}
                onCreate={handleCreateNote}
                onAISuggest={handleAISuggest}
              />
            )}

            {isHydrating ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-36 animate-pulse rounded-2xl border border-slate-200/70 bg-white/50 dark:border-cyan-300/10 dark:bg-white/[0.04]"
                  />
                ))}
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="mx-auto mt-12 max-w-md text-center">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-sky-50">
                  {searchQuery
                    ? 'No matching notes'
                    : activeView === 'trash'
                    ? 'Trash is empty'
                    : activeView === 'archive'
                    ? 'No archived notes'
                    : activeView === 'reminders'
                    ? 'No reminders scheduled'
                    : 'Your notebook is ready'}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-sky-200/70">
                  {searchQuery
                    ? 'Try a different keyword or turn on AI Search to match ideas by meaning.'
                    : 'Write your first note above. Everything saves on your device as Markdown—and stays private with optional encrypted Google Drive sync.'}
                </p>
                {!searchQuery && activeView === 'notes' && (
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setVaultModal({ open: true, tab: 'folder' })}
                      className="rounded-lg border border-slate-200 bg-white/75 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-white dark:border-cyan-300/20 dark:bg-white/[0.07] dark:text-sky-100"
                    >
                      Connect .md Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => setVaultModal({ open: true, tab: 'keys' })}
                      className="cove-accent-btn rounded-lg px-4 py-2 text-xs font-medium"
                    >
                      Configure AI Keys
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-8">
                {pinnedNotes.length > 0 && (
                  <section>
                    <h2 className="mb-3 text-xs font-medium text-slate-500 dark:text-sky-200/65">
                      Pinned
                    </h2>
                    {renderGrid(pinnedNotes)}
                  </section>
                )}

                {otherNotes.length > 0 && (
                  <section>
                    {pinnedNotes.length > 0 && (
                      <h2 className="mb-3 text-xs font-medium text-slate-500 dark:text-sky-200/65">
                        Others
                      </h2>
                    )}
                    {renderGrid(otherNotes)}
                  </section>
                )}
              </div>
            )}
          </div>
        </main>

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
        onClose={() => setVaultModal((v) => ({ ...v, open: false }))}
        onCreateVault={handleCreateVault}
        onUnlockVault={handleUnlockVault}
        onLockVault={handleLockVault}
        onSaveProviderSettings={handleSaveProviderSettings}
        onRemoveKey={handleRemoveKey}
        onSignInDrive={handleSignInDrive}
        onSignOutDrive={handleSignOutDrive}
        onSyncDriveNow={handleSyncDriveNow}
        onRestoreKeysFromDrive={handleRestoreKeysFromDrive}
        onOpenConflicts={() => setVaultModal((v) => ({ ...v, open: false }))}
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
