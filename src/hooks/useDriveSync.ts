import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { User } from 'firebase/auth';
import {
  createId,
  type DecryptedApiKeys,
  type DriveConflict,
  type Note,
  type StoredVaultRecord,
} from '../types';
import { decryptJson } from '../lib/crypto';
import { putMeta, putNotesBulk, putVaultRecord } from '../lib/db';
import {
  clearCachedDriveToken,
  getCachedDriveToken,
  initDriveAuth,
  signInWithGoogleForDrive,
  signOutGoogleDrive,
} from '../lib/driveAuth';
import {
  downloadEncryptedKeysBackup,
  ensureVaultFolder,
  runEncryptedDriveSync,
} from '../lib/driveSync';
import type { VaultModalState } from './useProviderVault';

type UseDriveSyncOptions = {
  notes: Note[];
  setNotes: (updater: Note[] | ((previous: Note[]) => Note[])) => void;
  persistNote: (note: Note) => Promise<void>;
  cryptoKey: CryptoKey | null;
  vaultRecord: StoredVaultRecord | null;
  setVaultRecord: Dispatch<SetStateAction<StoredVaultRecord | null>>;
  setDecryptedKeys: Dispatch<SetStateAction<DecryptedApiKeys>>;
  setVaultModal: Dispatch<SetStateAction<VaultModalState>>;
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
};

// Google auth, encrypted backup, and conflict resolution form one sync lifecycle.
export function useDriveSync({
  notes,
  setNotes,
  persistNote,
  cryptoKey,
  vaultRecord,
  setVaultRecord,
  setDecryptedKeys,
  setVaultModal,
  notify,
}: UseDriveSyncOptions) {
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveTokenReady, setDriveTokenReady] = useState(false);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<DriveConflict[]>([]);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user) => {
        setDriveUser(user);
        setDriveTokenReady(true);
      },
      (user) => {
        setDriveUser(user);
        setDriveTokenReady(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleSignInDrive = async () => {
    try {
      const result = await signInWithGoogleForDrive();
      setDriveUser(result.user);
      setDriveTokenReady(true);
      notify(`Connected Google Drive for ${result.user.email}.`, 'success');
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
      const encryptedKeys = await downloadEncryptedKeysBackup(token, folderId);
      if (!encryptedKeys) {
        notify('No encrypted key backup found in your Google Drive.', 'info');
        return;
      }
      const keys = await decryptJson<DecryptedApiKeys>(cryptoKey, encryptedKeys);
      const updatedRecord: StoredVaultRecord = {
        ...vaultRecord,
        encryptedKeys,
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

  const handleResolveConflict = async (
    noteId: string,
    choice: 'local' | 'remote' | 'both'
  ) => {
    const conflict = conflicts.find((entry) => entry.noteId === noteId);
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
    setConflicts((previous) => previous.filter((entry) => entry.noteId !== noteId));
    notify('Sync conflict resolved.', 'success');
  };

  return {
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
  };
}
