import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AI_PROVIDERS,
  sanitizeFreeModelId,
  type AIProviderId,
  type DecryptedApiKeys,
  type StoredVaultRecord,
} from '../types';
import { testProviderConnection } from '../lib/aiProviders';

interface UseVaultSettingsOptions {
  open: boolean;
  initialTab: 'keys' | 'sync' | 'folder';
  providerSelection?: { provider: AIProviderId; model: string };
  vaultRecord: StoredVaultRecord | null;
  decryptedKeys: DecryptedApiKeys;
  onCreateVault: (passphrase: string) => Promise<void>;
  onUnlockVault: (passphrase: string) => Promise<boolean>;
  onSaveProviderSettings: (params: {
    keys: DecryptedApiKeys;
    activeProvider: AIProviderId;
    providerModels: Record<AIProviderId, string>;
    syncKeysToDrive: boolean;
  }) => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export function useVaultSettings({
  open,
  initialTab,
  providerSelection,
  vaultRecord,
  decryptedKeys,
  onCreateVault,
  onUnlockVault,
  onSaveProviderSettings,
  onNotify,
}: UseVaultSettingsOptions) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [passError, setPassError] = useState('');
  const [busyPass, setBusyPass] = useState(false);
  const [draftKeys, setDraftKeys] = useState<DecryptedApiKeys>(decryptedKeys);
  const [draftActive, setDraftActive] = useState<AIProviderId>(
    vaultRecord?.activeProvider ?? 'openrouter'
  );
  const [draftModels, setDraftModels] = useState<Record<AIProviderId, string>>(
    vaultRecord?.providerModels ?? {
      openrouter: AI_PROVIDERS.openrouter.defaultModel,
      google: AI_PROVIDERS.google.defaultModel,
      groq: AI_PROVIDERS.groq.defaultModel,
    }
  );
  const [draftSyncKeys, setDraftSyncKeys] = useState(
    vaultRecord?.syncKeysToDrive ?? false
  );
  const [testing, setTesting] = useState<AIProviderId | null>(null);
  const [savingKeys, setSavingKeys] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraftKeys(decryptedKeys);
    if (vaultRecord) {
      setDraftActive(providerSelection?.provider ?? vaultRecord.activeProvider);
      const models = {
        openrouter: sanitizeFreeModelId('openrouter', vaultRecord.providerModels.openrouter),
        google: sanitizeFreeModelId('google', vaultRecord.providerModels.google),
        groq: sanitizeFreeModelId('groq', vaultRecord.providerModels.groq),
      };
      if (providerSelection) {
        models[providerSelection.provider] = sanitizeFreeModelId(
          providerSelection.provider,
          providerSelection.model
        );
      }
      setDraftModels(models);
      setDraftSyncKeys(vaultRecord.syncKeysToDrive);
    } else if (providerSelection) {
      setDraftActive(providerSelection.provider);
      setDraftModels((current) => ({
        ...current,
        [providerSelection.provider]: sanitizeFreeModelId(
          providerSelection.provider,
          providerSelection.model
        ),
      }));
    }
    setPassError('');
  }, [open, initialTab, decryptedKeys, vaultRecord, providerSelection]);

  const handleCreateOrUnlock = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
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
        const isUnlocked = await onUnlockVault(passphrase);
        if (!isUnlocked) {
          setPassError('Incorrect passphrase. Please try again.');
        } else {
          setPassphrase('');
        }
      }
    } catch (error) {
      setPassError((error as Error).message || 'Could not open vault.');
    } finally {
      setBusyPass(false);
    }
  };

  const handleSave = async () => {
    if (!draftKeys[draftActive]?.trim()) {
      onNotify(`Enter your ${AI_PROVIDERS[draftActive].name} key before saving.`, 'info');
      return;
    }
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
    } catch (error) {
      onNotify((error as Error).message || 'Failed to save keys.', 'error');
    } finally {
      setSavingKeys(false);
    }
  };

  const handleTest = async (providerId: AIProviderId) => {
    const providerApiKey = draftKeys[providerId]?.trim() ?? '';
    if (!providerApiKey) {
      onNotify(`Enter your ${AI_PROVIDERS[providerId].name} key first.`, 'info');
      return;
    }
    setTesting(providerId);
    try {
      await testProviderConnection({
        provider: providerId,
        apiKey: providerApiKey,
        model: sanitizeFreeModelId(providerId, draftModels[providerId]),
      });
      onNotify(`${AI_PROVIDERS[providerId].name} connected successfully.`, 'success');
    } catch (error) {
      onNotify((error as Error).message || 'Connection test failed.', 'error');
    } finally {
      setTesting(null);
    }
  };

  const handleProviderApiKeyChange = (providerId: AIProviderId, apiKey: string) => {
    setDraftKeys((previousKeys) => ({ ...previousKeys, [providerId]: apiKey }));
    if (!draftKeys[draftActive]?.trim()) setDraftActive(providerId);
  };

  const handleProviderModelChange = (providerId: AIProviderId, model: string) => {
    setDraftModels((previousModels) => ({ ...previousModels, [providerId]: model }));
  };

  return {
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
  };
}
