import type { AttachmentMeta, Note } from '../types';
import { getAttachmentBlob, getMeta, putAttachmentBlob, putMeta } from './db';
import { getNoteFileName, parseMarkdownToNote, serializeNoteToMarkdown } from './markdown';

const FOLDER_HANDLE_KEY = 'local_folder_handle';

type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>;
};

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as Record<string, unknown>).showDirectoryPicker === 'function';
}

export async function getSavedFolderHandle(): Promise<DirHandle | null> {
  try {
    const handle = await getMeta<DirHandle>(FOLDER_HANDLE_KEY);
    return handle ?? null;
  } catch {
    return null;
  }
}

export async function clearSavedFolderHandle(): Promise<void> {
  await putMeta(FOLDER_HANDLE_KEY, null);
}

export async function pickLocalFolder(): Promise<DirHandle> {
  const picker = (window as unknown as {
    showDirectoryPicker: (opts?: { mode?: string; id?: string }) => Promise<DirHandle>;
  }).showDirectoryPicker;
  const handle = await picker({ mode: 'readwrite', id: 'cove-notes-folder' });
  await putMeta(FOLDER_HANDLE_KEY, handle);
  return handle;
}

export async function ensureFolderPermission(handle: DirHandle, request = true): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
    }
    if (request && handle.requestPermission) {
      const state = await handle.requestPermission({ mode: 'readwrite' });
      return state === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

function safeAttachmentFileName(att: AttachmentMeta): string {
  const cleaned = att.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${att.id}_${cleaned}`;
}

export async function writeNoteToFolder(handle: DirHandle, note: Note): Promise<void> {
  const ok = await ensureFolderPermission(handle, false);
  if (!ok) return;
  const fileName = getNoteFileName(note);
  const fileHandle = await handle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(serializeNoteToMarkdown(note, true));
  await writable.close();
}

export async function deleteNoteFromFolder(handle: DirHandle, note: Note): Promise<void> {
  const ok = await ensureFolderPermission(handle, false);
  if (!ok) return;
  try {
    const fileName = getNoteFileName(note);
    await handle.removeEntry(fileName);
  } catch {
    // file may already be removed
  }
}

export async function writeAttachmentToFolder(
  handle: DirHandle,
  att: AttachmentMeta,
  blob: Blob
): Promise<void> {
  const ok = await ensureFolderPermission(handle, false);
  if (!ok) return;
  const sub = await handle.getDirectoryHandle('attachments', { create: true });
  const fileHandle = await sub.getFileHandle(safeAttachmentFileName(att), { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function syncNotesWithLocalFolder(
  handle: DirHandle,
  localNotes: Note[]
): Promise<{ mergedNotes: Note[]; importedCount: number; writtenCount: number }> {
  const ok = await ensureFolderPermission(handle, true);
  if (!ok) throw new Error('Folder write permission was not granted.');

  const byId = new Map<string, Note>();
  for (const n of localNotes) {
    byId.set(n.id, n);
  }

  let importedCount = 0;
  let writtenCount = 0;

  if (handle.entries) {
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind === 'file' && name.endsWith('.md')) {
        const fileHandle = entry as FileSystemFileHandle;
        const file = await fileHandle.getFile();
        const text = await file.text();
        const parsed = parseMarkdownToNote(text, name);
        const existing = byId.get(parsed.id);
        if (!existing) {
          byId.set(parsed.id, parsed);
          importedCount++;
        } else if (new Date(parsed.updatedAt).getTime() > new Date(existing.updatedAt).getTime()) {
          byId.set(parsed.id, { ...parsed, driveFileId: existing.driveFileId });
          importedCount++;
        }
      }
    }
  }

  // Try loading referenced attachments from attachments/ subfolder if missing in IndexedDB
  try {
    const attDir = await handle.getDirectoryHandle('attachments', { create: false });
    for (const note of byId.values()) {
      for (const att of note.attachments) {
        const existingBlob = await getAttachmentBlob(att.id);
        if (!existingBlob) {
          try {
            const fh = await attDir.getFileHandle(safeAttachmentFileName(att));
            const f = await fh.getFile();
            await putAttachmentBlob(att.id, f);
          } catch {
            // missing attachment file on disk
          }
        }
      }
    }
  } catch {
    // attachments/ folder does not exist yet
  }

  const mergedNotes = Array.from(byId.values()).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );

  // Mirror all non-trashed notes and attachments back to disk
  for (const note of mergedNotes) {
    if (!note.isTrashed) {
      await writeNoteToFolder(handle, note);
      writtenCount++;
      for (const att of note.attachments) {
        const blob = await getAttachmentBlob(att.id);
        if (blob) {
          await writeAttachmentToFolder(handle, att, blob);
        }
      }
    }
  }

  return { mergedNotes, importedCount, writtenCount };
}

export async function importMarkdownFiles(files: FileList | File[]): Promise<Note[]> {
  const imported: Note[] = [];
  for (const file of Array.from(files)) {
    if (file.name.toLowerCase().endsWith('.md') || file.type.includes('markdown') || file.type.startsWith('text/')) {
      const text = await file.text();
      imported.push(parseMarkdownToNote(text, file.name));
    }
  }
  return imported;
}
