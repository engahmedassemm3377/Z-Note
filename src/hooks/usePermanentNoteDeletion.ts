import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { Note } from '../types';
import {
  deleteAttachmentBlob,
  deleteNoteRecord,
} from '../lib/db';
import { deleteNoteFromFolder } from '../lib/localFolder';
import { getCachedDriveToken } from '../lib/driveAuth';
import { deleteDriveFile } from '../lib/driveSync';

type UsePermanentNoteDeletionOptions = {
  folderHandleRef: MutableRefObject<FileSystemDirectoryHandle | null>;
  activeNoteId: string | null;
  setActiveNoteId: Dispatch<SetStateAction<string | null>>;
  setEditorOpen: Dispatch<SetStateAction<boolean>>;
  setNotes: Dispatch<SetStateAction<Note[]>>;
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
};

async function deleteAttachments(note: Note): Promise<void> {
  for (const attachment of note.attachments) {
    await deleteAttachmentBlob(attachment.id);
  }
}

export function usePermanentNoteDeletion({
  folderHandleRef,
  activeNoteId,
  setActiveNoteId,
  setEditorOpen,
  setNotes,
  notify,
}: UsePermanentNoteDeletionOptions) {
  const deleteNoteForever = async (note: Note) => {
    setNotes((previous) => previous.filter((entry) => entry.id !== note.id));
    await deleteNoteRecord(note.id);
    await deleteAttachments(note);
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
  };

  const emptyTrash = async (trashedNotes: Note[]) => {
    const token = getCachedDriveToken();
    for (const note of trashedNotes) {
      await deleteNoteRecord(note.id);
      await deleteAttachments(note);
      if (token && note.driveFileId) {
        await deleteDriveFile(token, note.driveFileId).catch(() => {});
      }
    }
    setNotes((previous) => previous.filter((note) => !note.isTrashed));
    notify('Trash emptied.', 'info');
  };

  return { deleteNoteForever, emptyTrash };
}
