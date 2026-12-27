import { useCallback, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  createId,
  type AttachmentMeta,
  type ChecklistItem,
  type Note,
  type NoteColor,
} from '../types';
import {
  deleteAttachmentBlob,
  putAttachmentBlob,
  putNote,
} from '../lib/db';
import {
  deleteNoteFromFolder,
  writeAttachmentToFolder,
  writeNoteToFolder,
} from '../lib/localFolder';

interface NoteDraft {
  title: string;
  content: string;
  isChecklist: boolean;
  checklistItems: ChecklistItem[];
  color: NoteColor;
  labels: string[];
  isPinned: boolean;
  files: Array<{ meta: AttachmentMeta; blob: Blob }>;
}

type Notify = (
  message: string,
  tone?: 'info' | 'success' | 'error',
  action?: { label: string; onAction: () => void | Promise<void> }
) => void;

interface UseNoteStoreOptions {
  folderHandleRef: MutableRefObject<FileSystemDirectoryHandle | null>;
  notify: Notify;
}

interface NoteStore {
  notes: Note[];
  setNotes: Dispatch<SetStateAction<Note[]>>;
  persistNote: (updated: Note) => Promise<void>;
  handleCreateNote: (draft: NoteDraft) => Promise<void>;
  handleAddAttachments: (noteId: string, files: File[]) => Promise<void>;
  handleRemoveAttachment: (noteId: string, attachmentId: string) => Promise<void>;
  handleTrashNote: (note: Note) => Promise<void>;
  handleRestoreNote: (note: Note) => Promise<void>;
  handleArchiveToggle: (note: Note) => Promise<void>;
}

function createAttachmentMeta(file: File, noteId: string): AttachmentMeta {
  return {
    id: createId('att'),
    noteId,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    isImage: file.type.startsWith('image/'),
    createdAt: new Date().toISOString(),
  };
}

async function saveDraftAttachments(
  files: NoteDraft['files'],
  noteId: string,
  folderHandle: FileSystemDirectoryHandle | null
): Promise<AttachmentMeta[]> {
  const attachments: AttachmentMeta[] = [];
  for (const file of files) {
    const metadata = { ...file.meta, noteId };
    await putAttachmentBlob(metadata.id, file.blob);
    attachments.push(metadata);
    if (folderHandle) writeAttachmentToFolder(folderHandle, metadata, file.blob).catch(() => {});
  }
  return attachments;
}

function createNoteRecord(
  draft: NoteDraft,
  id: string,
  attachments: AttachmentMeta[],
  createdAt: string
): Note {
  return {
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
    createdAt,
    updatedAt: createdAt,
    syncStatus: 'local',
  };
}

// Keep local persistence beside note mutations so App composes note workflows without storage details.
export function useNoteStore({
  folderHandleRef,
  notify,
}: UseNoteStoreOptions): NoteStore {
  const [notes, setNotes] = useState<Note[]>([]);

  const persistNote = useCallback(async (updated: Note) => {
    setNotes((previous) => {
      const exists = previous.some((note) => note.id === updated.id);
      const next = exists
        ? previous.map((note) => (note.id === updated.id ? updated : note))
        : [updated, ...previous];
      return next.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    });
    await putNote(updated);
    if (folderHandleRef.current && !updated.isTrashed) {
      writeNoteToFolder(folderHandleRef.current, updated).catch(() => {});
    }
  }, [folderHandleRef]);

  const handleCreateNote = useCallback(async (draft: NoteDraft) => {
    const createdAt = new Date().toISOString();
    const noteId = createId('note');
    const attachments = await saveDraftAttachments(draft.files, noteId, folderHandleRef.current);
    await persistNote(createNoteRecord(draft, noteId, attachments, createdAt));
    notify('Note saved.', 'success');
  }, [folderHandleRef, notify, persistNote]);

  const handleAddAttachments = useCallback(async (noteId: string, files: File[]) => {
    const target = notes.find((note) => note.id === noteId);
    if (!target) return;

    const added: AttachmentMeta[] = [];
    for (const file of files) {
      const metadata = createAttachmentMeta(file, noteId);
      await putAttachmentBlob(metadata.id, file);
      added.push(metadata);
      if (folderHandleRef.current) {
        writeAttachmentToFolder(folderHandleRef.current, metadata, file).catch(() => {});
      }
    }
    await persistNote({
      ...target,
      attachments: [...target.attachments, ...added],
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify(`Attached ${added.length} file${added.length > 1 ? 's' : ''}.`, 'success');
  }, [folderHandleRef, notes, notify, persistNote]);

  const handleRemoveAttachment = useCallback(async (noteId: string, attachmentId: string) => {
    const target = notes.find((note) => note.id === noteId);
    if (!target) return;
    await deleteAttachmentBlob(attachmentId);
    await persistNote({
      ...target,
      attachments: target.attachments.filter((attachment) => attachment.id !== attachmentId),
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
  }, [notes, persistNote]);

  const handleTrashNote = useCallback(async (note: Note) => {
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
      onAction: () => persistNote({
        ...note,
        isTrashed: false,
        trashedAt: undefined,
        updatedAt: new Date().toISOString(),
      }),
    });
  }, [folderHandleRef, notify, persistNote]);

  const handleRestoreNote = useCallback(async (note: Note) => {
    await persistNote({
      ...note,
      isTrashed: false,
      trashedAt: undefined,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify('Note restored.', 'success');
  }, [notify, persistNote]);

  const handleArchiveToggle = useCallback(async (note: Note) => {
    const archived = !note.isArchived;
    await persistNote({
      ...note,
      isArchived: archived,
      isPinned: false,
      updatedAt: new Date().toISOString(),
      syncStatus: 'local',
    });
    notify(archived ? 'Note archived.' : 'Note unarchived.', 'info', {
      label: 'Undo',
      onAction: () => persistNote(note),
    });
  }, [notify, persistNote]);

  return {
    notes,
    setNotes,
    persistNote,
    handleCreateNote,
    handleAddAttachments,
    handleRemoveAttachment,
    handleTrashNote,
    handleRestoreNote,
    handleArchiveToggle,
  };
}
