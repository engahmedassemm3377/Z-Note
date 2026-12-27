import React, { useState } from 'react';
import {
  Cloud,
  FolderOpen,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  type AIProviderId,
  type DecryptedApiKeys,
  type StoredVaultRecord,
} from '../types';
import { VaultDrivePanel } from './VaultDrivePanel';
import { VaultFolderPanel } from './VaultFolderPanel';
import { VaultPassphraseForm } from './VaultPassphraseForm';
import { VaultProviderCard } from './VaultProviderCard';
import { VaultProviderOverview } from './VaultProviderOverview';
import { useVaultSettings } from '../hooks/useVaultSettings';

interface VaultModalProps {
  open: boolean;
  initialTab: 'keys' | 'sync' | 'folder';
  providerSelection?: { provider: AIProviderId; model: string };
  vaultRecord: StoredVaultRecord | null;
  isUnlocked: boolean;
  decryptedKeys: DecryptedApiKeys;
  driveUser: User | null;
  isDriveReady: boolean;
  isSyncingDrive: boolean;
  lastSyncedAt: string | null;
  conflictCount: number;
  localFolderName: string | null;
  isSyncingFolder: boolean;
  onClose: () => void;
  onCreateVault: (passphrase: string) => Promise<void>;
  onUnlockVault: (passphrase: string) => Promise<boolean>;
  onLockVault: () => void;
  onSaveProviderSettings: (params: {
    keys: DecryptedApiKeys;
    activeProvider: AIProviderId;
    providerModels: Record<AIProviderId, string>;
    syncKeysToDrive: boolean;
  }) => Promise<void>;
  onRemoveKey: (provider: AIProviderId) => void;
  onSignInDrive: () => Promise<void>;
  onSignOutDrive: () => Promise<void>;
  onSyncDriveNow: () => Promise<void>;
  onRestoreKeysFromDrive: () => Promise<void>;
  onOpenConflicts: () => void;
  onConnectLocalFolder: () => Promise<void>;
  onSyncLocalFolder: () => Promise<void>;
  onDisconnectLocalFolder: () => Promise<void>;
  onImportMarkdownFiles: (files: FileList) => Promise<void>;
  onExportAllZip: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const VaultModal: React.FC<VaultModalProps> = ({
  open,
  initialTab,
  providerSelection,
  vaultRecord,
  isUnlocked,
  decryptedKeys,
  driveUser,
  isDriveReady,
  isSyncingDrive,
  lastSyncedAt,
  conflictCount,
  localFolderName,
  isSyncingFolder,
  onClose,
  onCreateVault,
  onUnlockVault,
  onLockVault,
  onSaveProviderSettings,
  onRemoveKey,
  onSignInDrive,
  onSignOutDrive,
  onSyncDriveNow,
  onRestoreKeysFromDrive,
  onOpenConflicts,
  onConnectLocalFolder,
  onSyncLocalFolder,
  onDisconnectLocalFolder,
  onImportMarkdownFiles,
  onExportAllZip,
  onNotify,
}) => {
  const [tab, setTab] = useState<'keys' | 'sync' | 'folder'>(initialTab);
  const {
    passphrase,
    setPassphrase,
    confirmPassphrase,
    setConfirmPassphrase,
    passError,
    busyPass,
    draftKeys,
    draftActive,
    setDraftActive,
    draftModels,
    draftSyncKeys,
    setDraftSyncKeys,
    testing,
    savingKeys,
    handleCreateOrUnlock,
    handleSave,
    handleTest,
    handleProviderApiKeyChange,
    handleProviderModelChange,
  } = useVaultSettings({
    open,
    initialTab,
    providerSelection,
    vaultRecord,
    decryptedKeys,
    onCreateVault,
    onUnlockVault,
    onSaveProviderSettings,
    onNotify,
  });
  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-6 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="cove-glass flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-900/[0.07] px-6 py-4 dark:border-cyan-300/15">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-sky-50">
              Vault, Cloud Sync & Storage
            </h2>
            <p className="text-xs text-slate-500 dark:text-sky-200/65">
              The app server only serves Z-Notes; AI requests go directly from your browser to the selected provider.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-900/5 dark:text-sky-200/75 dark:hover:bg-white/10"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-900/[0.06] px-6 py-2.5 dark:border-cyan-300/12">
          <div className="inline-flex rounded-lg bg-slate-900/[0.05] p-1 dark:bg-white/[0.06]">
            {(
              [
                { id: 'keys', label: 'AI Keys', icon: KeyRound },
                { id: 'sync', label: 'Google Drive', icon: Cloud },
                { id: 'folder', label: 'Local Folder', icon: FolderOpen },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cove-transition whitespace-nowrap ${
                    tab === t.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-400/20 dark:text-teal-200'
                      : 'text-slate-600 hover:text-slate-900 dark:text-sky-200/70 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="cove-scroll flex-1 overflow-y-auto p-6">
          {tab === 'keys' && (
            <>
              {!isUnlocked ? (
                <div className="space-y-6 py-2">
                  <VaultProviderOverview />

                  <VaultPassphraseForm
                    vaultRecord={vaultRecord}
                    passphrase={passphrase}
                    confirmPassphrase={confirmPassphrase}
                    error={passError}
                    isBusy={busyPass}
                    onPassphraseChange={setPassphrase}
                    onConfirmPassphraseChange={setConfirmPassphrase}
                    onSubmit={handleCreateOrUnlock}
                  />
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center justify-between rounded-xl border border-teal-600/20 bg-teal-600/[0.06] px-4 py-2.5 dark:border-teal-300/20 dark:bg-teal-400/[0.08]">
                    <div className="flex items-center gap-2 text-xs font-medium text-teal-800 dark:text-teal-200">
                      <ShieldCheck className="h-4 w-4" />
                      <span>Free-tier models only · simplest &amp; highest quota listed first</span>
                    </div>
                    <button
                      type="button"
                      onClick={onLockVault}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white/60 dark:text-sky-100 dark:hover:bg-white/10"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Lock
                    </button>
                  </div>

                  <div className="space-y-4">
                    {(['openrouter', 'google', 'groq'] as AIProviderId[]).map((providerId) => (
                      <VaultProviderCard
                        key={providerId}
                        providerId={providerId}
                        isActive={draftActive === providerId}
                        apiKey={draftKeys[providerId] ?? ''}
                        model={draftModels[providerId]}
                        isTesting={testing === providerId}
                        hasSavedKey={Boolean(decryptedKeys[providerId])}
                        onSelect={() => setDraftActive(providerId)}
                        onApiKeyChange={(apiKey) =>
                          handleProviderApiKeyChange(providerId, apiKey)
                        }
                        onModelChange={(model) =>
                          handleProviderModelChange(providerId, model)
                        }
                        onTest={() => handleTest(providerId)}
                        onRemoveKey={() => onRemoveKey(providerId)}
                      />
                    ))}
                  </div>

                  <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-sky-100">
                    <input
                      type="checkbox"
                      checked={draftSyncKeys}
                      onChange={(e) => setDraftSyncKeys(e.target.checked)}
                      className="h-4 w-4 accent-teal-600"
                    />
                    <span>Back up encrypted API keys inside my own Google Drive vault</span>
                  </label>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-sky-300/20 dark:text-sky-100 dark:hover:bg-white/10"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={savingKeys}
                      className="cove-accent-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
                    >
                      {savingKeys && <Loader2 className="h-4 w-4 animate-spin" />}
                      Save Encrypted Keys
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'sync' && (
            <VaultDrivePanel
              isUnlocked={isUnlocked}
              driveUser={driveUser}
              isDriveReady={isDriveReady}
              isSyncingDrive={isSyncingDrive}
              lastSyncedAt={lastSyncedAt}
              conflictCount={conflictCount}
              onSignInDrive={onSignInDrive}
              onSignOutDrive={onSignOutDrive}
              onSyncDriveNow={onSyncDriveNow}
              onRestoreKeysFromDrive={onRestoreKeysFromDrive}
              onOpenConflicts={onOpenConflicts}
            />
          )}

          {tab === 'folder' && (
            <VaultFolderPanel
              localFolderName={localFolderName}
              isSyncingFolder={isSyncingFolder}
              onConnectLocalFolder={onConnectLocalFolder}
              onSyncLocalFolder={onSyncLocalFolder}
              onDisconnectLocalFolder={onDisconnectLocalFolder}
              onImportMarkdownFiles={onImportMarkdownFiles}
              onExportAllZip={onExportAllZip}
            />
          )}
        </div>
      </div>
    </div>
  );
};
