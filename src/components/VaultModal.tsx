import React, { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  ExternalLink,
  FolderOpen,
  FolderSync,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AI_PROVIDERS,
  sanitizeFreeModelId,
  type AIProviderId,
  type DecryptedApiKeys,
  type StoredVaultRecord,
} from '../types';
import { testProviderConnection } from '../lib/aiProviders';
import { isFileSystemAccessSupported } from '../lib/localFolder';

interface VaultModalProps {
  open: boolean;
  initialTab: 'keys' | 'sync' | 'folder';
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

const GoogleGlyph = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export const VaultModal: React.FC<VaultModalProps> = ({
  open,
  initialTab,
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
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [passError, setPassError] = useState('');
  const [busyPass, setBusyPass] = useState(false);

  const [draftKeys, setDraftKeys] = useState<DecryptedApiKeys>(decryptedKeys);
  const [draftActive, setDraftActive] = useState<AIProviderId>(vaultRecord?.activeProvider ?? 'openrouter');
  const [draftModels, setDraftModels] = useState<Record<AIProviderId, string>>(
    vaultRecord?.providerModels ?? {
      openrouter: AI_PROVIDERS.openrouter.defaultModel,
      google: AI_PROVIDERS.google.defaultModel,
      groq: AI_PROVIDERS.groq.defaultModel,
    }
  );
  const [draftSyncKeys, setDraftSyncKeys] = useState<boolean>(vaultRecord?.syncKeysToDrive ?? false);
  const [testing, setTesting] = useState<AIProviderId | null>(null);
  const [savingKeys, setSavingKeys] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setDraftKeys(decryptedKeys);
      if (vaultRecord) {
        setDraftActive(vaultRecord.activeProvider);
        setDraftModels({
          openrouter: sanitizeFreeModelId('openrouter', vaultRecord.providerModels.openrouter),
          google: sanitizeFreeModelId('google', vaultRecord.providerModels.google),
          groq: sanitizeFreeModelId('groq', vaultRecord.providerModels.groq),
        });
        setDraftSyncKeys(vaultRecord.syncKeysToDrive);
      }
      setPassError('');
    }
  }, [open, initialTab, decryptedKeys, vaultRecord]);

  if (!open) return null;

  const handleCreateOrUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    if (!passphrase || passphrase.length < 6) {
      setPassError('Use a passphrase of at least 6 characters.');
      return;
    }
    setBusyPass(true);
    try {
      if (!vaultRecord) {
        if (passphrase !== confirmPassphrase) {
          setPassError('Passphrases do not match.');
          return;
        }
        await onCreateVault(passphrase);
        setPassphrase('');
        setConfirmPassphrase('');
      } else {
        const ok = await onUnlockVault(passphrase);
        if (!ok) {
          setPassError('Incorrect passphrase. Please try again.');
        } else {
          setPassphrase('');
        }
      }
    } catch (err) {
      setPassError((err as Error).message || 'Could not open vault.');
    } finally {
      setBusyPass(false);
    }
  };

  const handleSave = async () => {
    setSavingKeys(true);
    try {
      await onSaveProviderSettings({
        keys: draftKeys,
        activeProvider: draftActive,
        providerModels: {
          openrouter: sanitizeFreeModelId('openrouter', draftModels.openrouter),
          google: sanitizeFreeModelId('google', draftModels.google),
          groq: sanitizeFreeModelId('groq', draftModels.groq),
        },
        syncKeysToDrive: draftSyncKeys,
      });
      onNotify('Encrypted API keys saved locally.', 'success');
    } catch (err) {
      onNotify((err as Error).message || 'Failed to save keys.', 'error');
    } finally {
      setSavingKeys(false);
    }
  };

  const handleTest = async (providerId: AIProviderId) => {
    const key = draftKeys[providerId]?.trim() ?? '';
    if (providerId !== 'google' && !key) {
      onNotify(`Enter your ${AI_PROVIDERS[providerId].name} key first.`, 'info');
      return;
    }
    setTesting(providerId);
    try {
      await testProviderConnection({
        provider: providerId,
        apiKey: providerId === 'google' ? 'server' : key,
        model: sanitizeFreeModelId(providerId, draftModels[providerId]),
      });
      onNotify(`${AI_PROVIDERS[providerId].name} connected successfully.`, 'success');
    } catch (err) {
      onNotify((err as Error).message || 'Connection test failed.', 'error');
    } finally {
      setTesting(null);
    }
  };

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
              Free-tier models only—Gemini runs on the server; OpenRouter &amp; Groq keys stay encrypted on your device.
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
                  {/* Supported Providers Overview + Direct Links */}
                  <div className="rounded-xl border border-sky-200/80 bg-white/60 p-4 dark:border-cyan-300/20 dark:bg-[#071934]/65">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-sky-50">
                        Z-Notes supports 3 AI providers
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-sky-200/70">
                        Free-tier models only
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-sky-200/75">
                      Google Gemini works out of the box via the server. Or add your own free OpenRouter or Groq key—keys stay encrypted on your device.
                    </p>
                    <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
                      {(['openrouter', 'google', 'groq'] as AIProviderId[]).map((pid) => {
                        const meta = AI_PROVIDERS[pid];
                        return (
                          <div
                            key={pid}
                            className="flex flex-col justify-between rounded-xl border border-sky-200/70 bg-white/75 p-3 dark:border-cyan-300/18 dark:bg-white/[0.04]"
                          >
                            <div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-sky-50">
                                {meta.name}
                              </div>
                              <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-sky-200/70">
                                {meta.freeQuota}
                              </p>
                              <ul className="mt-2 space-y-0.5 text-[10.5px] text-slate-600 dark:text-sky-100/75">
                                {meta.presetModels.map((m) => (
                                  <li key={m.id} className="truncate">
                                    • {m.label}
                                  </li>
                                ))}
                              </ul>
                            </div>
                            {pid === 'google' ? (
                              <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300">
                                Server-powered · no key needed
                              </span>
                            ) : (
                              <a
                                href={meta.docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-teal-700 hover:underline dark:text-cyan-300 dark:hover:text-teal-200"
                              >
                                <span>Get API Key</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <form onSubmit={handleCreateOrUnlock} className="mx-auto max-w-sm space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-teal-600/20 bg-teal-600/10 text-teal-700 dark:border-cyan-300/25 dark:bg-cyan-400/12 dark:text-cyan-300">
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-sky-50">
                          {vaultRecord ? 'Unlock your encrypted vault' : 'Create your encryption passphrase'}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-sky-200/75">
                          {vaultRecord
                            ? 'Enter your passphrase to decrypt your saved API keys and sync with Google Drive.'
                            : 'This passphrase derives an AES-256-GCM key locally in your browser to protect your API keys and synced Drive notes. It is never sent anywhere.'}
                        </p>
                      </div>
                    </div>
                    <div className="space-y-2.5">
                      <input
                        type="password"
                        value={passphrase}
                        onChange={(e) => setPassphrase(e.target.value)}
                        placeholder={vaultRecord ? 'Enter passphrase' : 'Create passphrase (min 6 chars)'}
                        className="w-full rounded-lg border border-sky-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
                      />
                      {!vaultRecord && (
                        <input
                          type="password"
                          value={confirmPassphrase}
                          onChange={(e) => setConfirmPassphrase(e.target.value)}
                          placeholder="Confirm passphrase"
                          className="w-full rounded-lg border border-sky-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
                        />
                      )}
                    </div>
                    {passError && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-300">{passError}</p>
                    )}
                    <button
                      type="submit"
                      disabled={busyPass}
                      className="cove-accent-btn inline-flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-medium disabled:opacity-50"
                    >
                      {busyPass ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
                      <span>{vaultRecord ? 'Unlock Vault' : 'Create Encrypted Vault'}</span>
                    </button>
                  </form>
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
                    {(['openrouter', 'google', 'groq'] as AIProviderId[]).map((pid) => {
                      const meta = AI_PROVIDERS[pid];
                      const isActive = draftActive === pid;
                      const keyVal = draftKeys[pid] ?? '';
                      return (
                        <div
                          key={pid}
                          className={`rounded-xl border p-4 cove-transition ${
                            isActive
                              ? 'border-teal-600/40 bg-teal-600/[0.04] dark:border-cyan-300/40 dark:bg-cyan-400/[0.07]'
                              : 'border-slate-200 bg-white/50 dark:border-sky-300/15 dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <input
                                type="radio"
                                name="active-provider"
                                checked={isActive}
                                onChange={() => setDraftActive(pid)}
                                className="h-4 w-4 accent-teal-600"
                              />
                              <div>
                                <div className="text-sm font-semibold text-slate-900 dark:text-sky-50">
                                  {meta.name}
                                </div>
                                <div className="text-[11.5px] text-slate-500 dark:text-sky-200/65">
                                  {meta.description}
                                </div>
                              </div>
                            </div>
                            {pid !== 'google' && (
                              <a
                                href={meta.docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-cyan-300"
                              >
                                <span>Get key</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>

                          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-sky-200/70">
                                {pid === 'google' ? 'API Key (managed on server)' : 'API Key (stored encrypted)'}
                              </label>
                              {pid === 'google' ? (
                                <div className="flex w-full items-center gap-2 rounded-lg border border-teal-600/20 bg-teal-600/[0.06] px-3 py-2 text-xs text-teal-800 dark:border-teal-300/25 dark:bg-teal-400/10 dark:text-teal-200">
                                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                                  <span>Powered securely by server key</span>
                                </div>
                              ) : (
                                <input
                                  type="password"
                                  autoComplete="off"
                                  value={keyVal}
                                  onChange={(e) =>
                                    setDraftKeys((prev) => ({ ...prev, [pid]: e.target.value }))
                                  }
                                  placeholder={meta.placeholder}
                                  className="w-full rounded-lg border border-slate-200 bg-white/85 px-3 py-2 font-mono text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
                                />
                              )}
                            </div>

                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-sky-200/70">
                                Free-tier model (recommended first)
                              </label>
                              <select
                                value={sanitizeFreeModelId(pid, draftModels[pid])}
                                onChange={(e) =>
                                  setDraftModels((prev) => ({ ...prev, [pid]: e.target.value }))
                                }
                                className="w-full rounded-lg border border-slate-200 bg-white/85 px-3 py-2 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#051024]/80 dark:text-sky-50"
                              >
                                {meta.presetModels.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                              <p className="mt-1 text-[10.5px] text-slate-500 dark:text-sky-200/65">
                                {(
                                  meta.presetModels.find(
                                    (m) => m.id === sanitizeFreeModelId(pid, draftModels[pid])
                                  ) ?? meta.presetModels[0]
                                ).quota}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleTest(pid)}
                              disabled={testing === pid || (pid !== 'google' && !keyVal.trim())}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-45 dark:border-cyan-300/20 dark:text-sky-100 dark:hover:bg-white/10"
                            >
                              {testing === pid ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              Test Connection
                            </button>
                            {decryptedKeys[pid] && (
                              <button
                                type="button"
                                onClick={() => onRemoveKey(pid)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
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
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white/60 p-5 dark:border-cyan-300/18 dark:bg-[#071934]/65">
                <h3 className="text-base font-semibold text-slate-900 dark:text-sky-50">
                  Your own Google Drive vault
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-sky-200/75">
                  Each user signs in with their own Google account. Z-Notes creates a private{' '}
                  <span className="font-mono text-xs">Z-Notes Vault</span> folder and only stores files encrypted with your passphrase on your device.
                </p>

                {!driveUser || !isDriveReady ? (
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={onSignInDrive}
                      className="gsi-material-button"
                    >
                      <GoogleGlyph />
                      <span>Sign in with Google</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-900/[0.08] bg-white/70 px-3.5 py-2.5 dark:border-cyan-300/18 dark:bg-white/[0.05]">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-sky-50">
                          {driveUser.displayName || driveUser.email}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-sky-200/65">
                          {driveUser.email}
                          {lastSyncedAt && ` · Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onSignOutDrive}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-900/5 dark:text-sky-200 dark:hover:bg-white/10"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                    </div>

                    {!isUnlocked && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-300/30 dark:text-amber-200">
                        Unlock your encryption vault in the <strong>AI Keys</strong> tab before syncing with Google Drive.
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!isUnlocked || isSyncingDrive}
                        onClick={onSyncDriveNow}
                        className="cove-accent-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
                      >
                        <RefreshCw className={`h-4 w-4 ${isSyncingDrive ? 'animate-spin' : ''}`} />
                        <span>{isSyncingDrive ? 'Syncing...' : 'Sync Encrypted Vault Now'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!isUnlocked || isSyncingDrive}
                        onClick={onRestoreKeysFromDrive}
                        className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-50 dark:border-cyan-300/20 dark:text-sky-100 dark:hover:bg-white/10"
                      >
                        Restore Encrypted Keys
                      </button>
                      {conflictCount > 0 && (
                        <button
                          type="button"
                          onClick={onOpenConflicts}
                          className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
                        >
                          Resolve {conflictCount} Conflict{conflictCount > 1 ? 's' : ''}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'folder' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white/60 p-5 dark:border-cyan-300/18 dark:bg-[#071934]/65">
                <h3 className="text-base font-semibold text-slate-900 dark:text-sky-50">
                  Local Markdown Folder Sync
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-sky-200/75">
                  Save every note as a real <span className="font-mono text-xs">.md</span> file with YAML frontmatter and an <span className="font-mono text-xs">attachments/</span> subfolder directly on your computer—compatible with Obsidian, VS Code, and any Markdown editor.
                </p>

                {isFileSystemAccessSupported() ? (
                  <div className="mt-4 space-y-3">
                    {localFolderName ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-600/25 bg-teal-600/[0.06] px-3.5 py-2.5 dark:border-teal-300/25 dark:bg-teal-400/[0.08]">
                        <span className="text-sm font-medium text-teal-800 dark:text-teal-200">
                          Linked folder: {localFolderName}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isSyncingFolder}
                            onClick={onSyncLocalFolder}
                            className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-1 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                          >
                            <FolderSync className={`h-3.5 w-3.5 ${isSyncingFolder ? 'animate-spin' : ''}`} />
                            Sync Now
                          </button>
                          <button
                            type="button"
                            onClick={onDisconnectLocalFolder}
                            className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white/60 dark:text-sky-200"
                          >
                            Disconnect
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={onConnectLocalFolder}
                        className="cove-accent-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                      >
                        <FolderOpen className="h-4 w-4" />
                        <span>Connect Local Folder</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
                    Live folder sync is available in Chrome, Edge, and desktop Chromium browsers. Use Markdown import and ZIP backup below on this browser.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white/50 p-4 dark:border-cyan-300/15 dark:bg-white/[0.03]">
                <input
                  ref={importRef}
                  type="file"
                  accept=".md,text/markdown,text/plain"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    if (e.target.files?.length) {
                      await onImportMarkdownFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-white dark:border-cyan-300/20 dark:bg-white/[0.07] dark:text-sky-100 dark:hover:bg-white/10"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import .md Files
                </button>
                <button
                  type="button"
                  onClick={onExportAllZip}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-white dark:border-cyan-300/20 dark:bg-white/[0.07] dark:text-sky-100 dark:hover:bg-white/10"
                >
                  <FolderSync className="h-3.5 w-3.5" />
                  Export Full Notebook (.zip)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
