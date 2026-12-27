import { useState, type MutableRefObject } from 'react';
import type { Note } from '../types';
import { putNotesBulk } from '../lib/db';
import {
  clearSavedFolderHandle,
  ensureFolderPermission,
  importMarkdownFiles,
  pickLocalFolder,
  syncNotesWithLocalFolder,
} from '../lib/localFolder';

type UseLocalFolderSyncOptions = {
  folderHandleRef: MutableRefObject<FileSystemDirectoryHandle | null>;
  notes: Note[];
  setNotes: (updater: Note[] | ((previous: Note[]) => Note[])) => void;
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
};

// Local-folder import and sync share permission, merge, and status behavior, so they stay one feature boundary.
export function useLocalFolderSync({
  folderHandleRef,
  notes,
  setNotes,
  notify,
}: UseLocalFolderSyncOptions) {
  const [localFolderName, setLocalFolderName] = useState<string | null>(null);
  const [isSyncingFolder, setIsSyncingFolder] = useState(false);

  const handleSyncLocalFolder = async () => {
    const handle = folderHandleRef.current;
    if (!handle) return;
    setIsSyncingFolder(true);
    try {
      const ok = await ensureFolderPermission(handle, true);
      if (!ok) {
        notify('Please grant folder write access to sync .md files.', 'info');
        return;
      }
      const result = await syncNotesWithLocalFolder(handle, notes);
      await putNotesBulk(result.mergedNotes);
      setNotes(result.mergedNotes);
      notify(
        `Local folder synced · ${result.writtenCount} saved, ${result.importedCount} imported.`,
        'success'
      );
    } catch (err) {
      notify((err as Error).message || 'Local folder sync failed.', 'error');
    } finally {
      setIsSyncingFolder(false);
    }
  };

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
    setNotes((previous) => {
      const byId = new Map(previous.map((note) => [note.id, note]));
      imported.forEach((note) => byId.set(note.id, note));
      return Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
    notify(`Imported ${imported.length} Markdown note${imported.length > 1 ? 's' : ''}.`, 'success');
  };

  return {
    localFolderName,
    setLocalFolderName,
    isSyncingFolder,
    handleConnectLocalFolder,
    handleSyncLocalFolder,
    handleDisconnectLocalFolder,
    handleImportMarkdownFiles,
  };
}
