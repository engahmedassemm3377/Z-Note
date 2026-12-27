import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  AI_PROVIDERS,
  sanitizeFreeModelId,
  type AIProviderId,
  type DecryptedApiKeys,
  type StoredVaultRecord,
} from '../types';
import {
  createVerifier,
  decryptJson,
  deriveAesKey,
  encryptJson,
  generateSalt,
  verifyKey,
} from '../lib/crypto';
import { putVaultRecord } from '../lib/db';
import { resolveActiveProviderCreds, type ActiveProviderCreds } from '../lib/aiProviders';

export type VaultModalState = {
  open: boolean;
  tab: 'keys' | 'sync' | 'folder';
  providerSelection?: { provider: AIProviderId; model: string };
};

type ProviderSettings = {
  keys: DecryptedApiKeys;
  activeProvider: AIProviderId;
  providerModels: Record<AIProviderId, string>;
  syncKeysToDrive: boolean;
};

type UseProviderVaultOptions = {
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  setVaultModal: Dispatch<SetStateAction<VaultModalState>>;
};

// Keep key handling and provider configuration together so the app shell only coordinates UI and persistence hydration.
export function useProviderVault({ notify, setVaultModal }: UseProviderVaultOptions) {
  const [vaultRecord, setVaultRecord] = useState<StoredVaultRecord | null>(null);
  const [cryptoKey, setCryptoKey] = useState<CryptoKey | null>(null);
  const [decryptedKeys, setDecryptedKeys] = useState<DecryptedApiKeys>({});

  const activeCreds: ActiveProviderCreds | null = useMemo(
    () =>
      resolveActiveProviderCreds({
        cryptoUnlocked: Boolean(cryptoKey),
        vaultRecord,
        decryptedKeys,
      }),
    [cryptoKey, vaultRecord, decryptedKeys]
  );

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

  const handleSaveProviderSettings = async (params: ProviderSettings) => {
    if (!cryptoKey || !vaultRecord) return;
    const cleanedKeys: DecryptedApiKeys = {};
    for (const provider of ['openrouter', 'google', 'groq'] as AIProviderId[]) {
      const providerApiKey = params.keys[provider]?.trim();
      if (providerApiKey) cleanedKeys[provider] = providerApiKey;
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
    setVaultModal((current) => ({ ...current, providerSelection: undefined }));
  };

  const handleChangeProviderModel = async (provider: AIProviderId, model: string): Promise<void> => {
    if (!(['openrouter', 'google', 'groq'] as AIProviderId[]).includes(provider)) {
      notify('Unknown AI provider.', 'error');
      return;
    }
    if (!cryptoKey || !vaultRecord) {
      setVaultModal({ open: true, tab: 'keys', providerSelection: { provider, model } });
      notify('Unlock your vault to add this provider key.', 'info');
      return;
    }
    if (!decryptedKeys[provider]?.trim()) {
      setVaultModal({ open: true, tab: 'keys', providerSelection: { provider, model } });
      notify(`Enter your ${AI_PROVIDERS[provider].name} API key in the Vault to continue.`, 'info');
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

  return {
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
  };
}
