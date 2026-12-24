import type { DriveConflict, EncryptedPayload, Note, StoredVaultRecord } from '../types';
import {
  base64ToBytes,
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  sha256Hex,
} from './crypto';
import { getAttachmentBlob, putAttachmentBlob } from './db';
import { getNotePlainText } from './markdown';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const VAULT_FOLDER_NAME = 'Z-Notes Vault';
const MANIFEST_NAME = 'manifest.json.enc';
const KEYS_BACKUP_NAME = 'keys.enc';

interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
}

interface RemoteManifest {
  version: 1;
  salt: string;
  updatedAt: string;
  notes: Array<{
    id: string;
    driveFileId: string;
    updatedAt: string;
    contentHash: string;
    isTrashed: boolean;
  }>;
}

async function driveFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new Error('DRIVE_UNAUTHORIZED');
  }
  return res;
}

async function findFile(
  token: string,
  name: string,
  parentId?: string,
  isFolder = false
): Promise<DriveFileMeta | null> {
  const parts = [`name = '${name.replace(/'/g, "\\'")}'`, 'trashed = false'];
  if (isFolder) {
    parts.push(`mimeType = 'application/vnd.google-apps.folder'`);
  }
  if (parentId) {
    parts.push(`'${parentId}' in parents`);
  }
  const q = encodeURIComponent(parts.join(' and '));
  const res = await driveFetch(
    `${DRIVE_API}/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=10`,
    token
  );
  if (!res.ok) {
    throw new Error(`Google Drive lookup failed (${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files?.[0] ?? null;
}

export async function ensureVaultFolder(token: string): Promise<string> {
  const existing = await findFile(token, VAULT_FOLDER_NAME, undefined, true);
  if (existing) return existing.id;

  const res = await driveFetch(`${DRIVE_API}/files`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: VAULT_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!res.ok) {
    throw new Error(`Could not create Cove Vault folder in Google Drive (${res.status}).`);
  }
  const created = (await res.json()) as { id: string };
  return created.id;
}

async function uploadJsonFile(
  token: string,
  folderId: string,
  name: string,
  payload: EncryptedPayload,
  existingId?: string
): Promise<string> {
  const boundary = `cove_${Date.now().toString(36)}`;
  const metadata = existingId
    ? { name }
    : { name, parents: [folderId], mimeType: 'application/json' };
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const url = existingId
    ? `${DRIVE_UPLOAD}/files/${existingId}?uploadType=multipart&fields=id`
    : `${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id`;

  const res = await driveFetch(url, token, {
    method: existingId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) {
    throw new Error(`Failed to upload ${name} to Google Drive (${res.status}).`);
  }
  const json = (await res.json()) as { id: string };
  return json.id;
}

async function downloadJsonFile(token: string, fileId: string): Promise<EncryptedPayload> {
  const res = await driveFetch(`${DRIVE_API}/files/${fileId}?alt=media`, token);
  if (!res.ok) {
    throw new Error(`Failed to download file from Google Drive (${res.status}).`);
  }
  return (await res.json()) as EncryptedPayload;
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API}/files/${fileId}`, token, { method: 'DELETE' });
}

export async function uploadEncryptedKeysBackup(
  token: string,
  folderId: string,
  vaultRecord: StoredVaultRecord
): Promise<void> {
  if (!vaultRecord.encryptedKeys) return;
  const existing = await findFile(token, KEYS_BACKUP_NAME, folderId);
  const envelope: EncryptedPayload = {
    version: 1,
    iv: vaultRecord.encryptedKeys.iv,
    data: vaultRecord.encryptedKeys.data,
  };
  await uploadJsonFile(token, folderId, KEYS_BACKUP_NAME, envelope, existing?.id);
}

export async function downloadEncryptedKeysBackup(
  token: string,
  folderId: string
): Promise<EncryptedPayload | null> {
  const existing = await findFile(token, KEYS_BACKUP_NAME, folderId);
  if (!existing) return null;
  return downloadJsonFile(token, existing.id);
}

export async function computeNoteHash(note: Note): Promise<string> {
  return sha256Hex(
    JSON.stringify({
      title: note.title,
      content: note.content,
      isChecklist: note.isChecklist,
      checklistItems: note.checklistItems,
      color: note.color,
      labels: note.labels,
      isPinned: note.isPinned,
      isArchived: note.isArchived,
      isTrashed: note.isTrashed,
      textSize: note.textSize,
      reminderAt: note.reminderAt,
      attachments: note.attachments.map((a) => a.id),
    })
  );
}

export async function runEncryptedDriveSync(params: {
  token: string;
  cryptoKey: CryptoKey;
  salt: string;
  localNotes: Note[];
  vaultRecord?: StoredVaultRecord | null;
}): Promise<{
  mergedNotes: Note[];
  conflicts: DriveConflict[];
  uploadedCount: number;
  downloadedCount: number;
  folderId: string;
}> {
  const { token, cryptoKey, salt, localNotes, vaultRecord } = params;
  const folderId = await ensureVaultFolder(token);

  // Pull existing manifest if present
  const manifestMeta = await findFile(token, MANIFEST_NAME, folderId);
  let remoteManifest: RemoteManifest = {
    version: 1,
    salt,
    updatedAt: new Date(0).toISOString(),
    notes: [],
  };

  if (manifestMeta) {
    try {
      const encManifest = await downloadJsonFile(token, manifestMeta.id);
      remoteManifest = await decryptJson<RemoteManifest>(cryptoKey, encManifest);
    } catch {
      throw new Error(
        'Unable to decrypt your Google Drive vault. Verify your encryption passphrase matches the one used on your other device.'
      );
    }
  }

  const remoteById = new Map(remoteManifest.notes.map((n) => [n.id, n]));
  const localById = new Map(localNotes.map((n) => [n.id, n]));
  const allIds = new Set([...remoteById.keys(), ...localById.keys()]);

  const mergedById = new Map<string, Note>();
  const conflicts: DriveConflict[] = [];
  let uploadedCount = 0;
  let downloadedCount = 0;

  for (const id of allIds) {
    const local = localById.get(id);
    const remoteEntry = remoteById.get(id);

    if (local && !remoteEntry) {
      // Upload new local note + its attachments
      const updatedAttachments = [...local.attachments];
      for (let i = 0; i < updatedAttachments.length; i++) {
        const att = updatedAttachments[i];
        if (!att.driveFileId) {
          const blob = await getAttachmentBlob(att.id);
          if (blob) {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const encAtt = await encryptBytes(cryptoKey, bytes);
            const driveAttId = await uploadJsonFile(
              token,
              folderId,
              `att_${att.id}.enc`,
              encAtt
            );
            updatedAttachments[i] = { ...att, driveFileId: driveAttId };
          }
        }
      }
      const hash = await computeNoteHash({ ...local, attachments: updatedAttachments });
      const prepared: Note = {
        ...local,
        attachments: updatedAttachments,
        contentHash: hash,
        syncStatus: 'synced',
      };
      const encNote = await encryptJson(cryptoKey, prepared);
      const driveFileId = await uploadJsonFile(
        token,
        folderId,
        `note_${local.id}.enc`,
        encNote,
        local.driveFileId
      );
      prepared.driveFileId = driveFileId;
      mergedById.set(id, prepared);
      uploadedCount++;
    } else if (!local && remoteEntry) {
      // Download new remote note
      const encNote = await downloadJsonFile(token, remoteEntry.driveFileId);
      const remoteNote = await decryptJson<Note>(cryptoKey, encNote);
      // Download any missing attachments
      for (const att of remoteNote.attachments) {
        const exists = await getAttachmentBlob(att.id);
        if (!exists && att.driveFileId) {
          try {
            const encAtt = await downloadJsonFile(token, att.driveFileId);
            const plain = await decryptBytes(cryptoKey, encAtt);
            await putAttachmentBlob(att.id, new Blob([plain as BlobPart], { type: att.mimeType }));
          } catch {
            // Attachment download skipped if missing
          }
        }
      }
      mergedById.set(id, {
        ...remoteNote,
        driveFileId: remoteEntry.driveFileId,
        contentHash: remoteEntry.contentHash,
        syncStatus: 'synced',
      });
      downloadedCount++;
    } else if (local && remoteEntry) {
      const localHash = await computeNoteHash(local);
      if (localHash === remoteEntry.contentHash) {
        mergedById.set(id, {
          ...local,
          driveFileId: remoteEntry.driveFileId,
          contentHash: localHash,
          syncStatus: 'synced',
        });
      } else {
        const localTime = new Date(local.updatedAt).getTime();
        const remoteTime = new Date(remoteEntry.updatedAt).getTime();
        const bothChangedSignificantly =
          local.contentHash &&
          local.contentHash !== remoteEntry.contentHash &&
          Math.abs(localTime - remoteTime) > 1000 &&
          getNotePlainText(local).length > 0;

        if (bothChangedSignificantly) {
          const encRemote = await downloadJsonFile(token, remoteEntry.driveFileId);
          const remoteNote = await decryptJson<Note>(cryptoKey, encRemote);
          conflicts.push({ noteId: id, localNote: local, remoteNote });
          mergedById.set(id, { ...local, driveFileId: remoteEntry.driveFileId, syncStatus: 'conflict' });
        } else if (remoteTime > localTime) {
          const encRemote = await downloadJsonFile(token, remoteEntry.driveFileId);
          const remoteNote = await decryptJson<Note>(cryptoKey, encRemote);
          mergedById.set(id, {
            ...remoteNote,
            driveFileId: remoteEntry.driveFileId,
            contentHash: remoteEntry.contentHash,
            syncStatus: 'synced',
          });
          downloadedCount++;
        } else {
          // Upload newer local note
          const updatedAttachments = [...local.attachments];
          for (let i = 0; i < updatedAttachments.length; i++) {
            const att = updatedAttachments[i];
            if (!att.driveFileId) {
              const blob = await getAttachmentBlob(att.id);
              if (blob) {
                const bytes = new Uint8Array(await blob.arrayBuffer());
                const encAtt = await encryptBytes(cryptoKey, bytes);
                const driveAttId = await uploadJsonFile(token, folderId, `att_${att.id}.enc`, encAtt);
                updatedAttachments[i] = { ...att, driveFileId: driveAttId };
              }
            }
          }
          const prepared: Note = {
            ...local,
            attachments: updatedAttachments,
            driveFileId: remoteEntry.driveFileId,
            contentHash: localHash,
            syncStatus: 'synced',
          };
          const encNote = await encryptJson(cryptoKey, prepared);
          await uploadJsonFile(token, folderId, `note_${local.id}.enc`, encNote, remoteEntry.driveFileId);
          mergedById.set(id, prepared);
          uploadedCount++;
        }
      }
    }
  }

  // Persist updated encrypted manifest
  const nextManifest: RemoteManifest = {
    version: 1,
    salt,
    updatedAt: new Date().toISOString(),
    notes: Array.from(mergedById.values())
      .filter((n) => Boolean(n.driveFileId))
      .map((n) => ({
        id: n.id,
        driveFileId: n.driveFileId!,
        updatedAt: n.updatedAt,
        contentHash: n.contentHash || '',
        isTrashed: n.isTrashed,
      })),
  };

  const encManifest = await encryptJson(cryptoKey, nextManifest);
  await uploadJsonFile(token, folderId, MANIFEST_NAME, encManifest, manifestMeta?.id);

  // Optional encrypted API keys backup
  if (vaultRecord?.syncKeysToDrive && vaultRecord.encryptedKeys) {
    await uploadEncryptedKeysBackup(token, folderId, vaultRecord);
  }

  // Keep reference to base64ToBytes cleanly utilized by other modules
  void base64ToBytes;

  return {
    mergedNotes: Array.from(mergedById.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    ),
    conflicts,
    uploadedCount,
    downloadedCount,
    folderId,
  };
}
