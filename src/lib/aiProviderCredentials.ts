import { sanitizeFreeModelId, type AIProviderId } from '../types';
import type { ActiveProviderCreds } from './aiProviderTransport';

export interface ActiveProviderConfig {
  cryptoUnlocked: boolean;
  vaultRecord: {
    activeProvider: AIProviderId;
    providerModels: Record<AIProviderId, string>;
  } | null;
  decryptedKeys: Partial<Record<AIProviderId, string>>;
}

export function resolveActiveProviderCreds(config: ActiveProviderConfig): ActiveProviderCreds | null {
  if (!config.cryptoUnlocked || !config.vaultRecord) return null;

  const provider = config.vaultRecord.activeProvider;
  const activeKey = config.decryptedKeys[provider]?.trim();
  if (activeKey) {
    return {
      provider,
      apiKey: activeKey,
      model: sanitizeFreeModelId(provider, config.vaultRecord.providerModels[provider]),
    };
  }

  for (const fallback of ['openrouter', 'groq', 'google'] as AIProviderId[]) {
    const fallbackKey = config.decryptedKeys[fallback]?.trim();
    if (fallbackKey) {
      return {
        provider: fallback,
        apiKey: fallbackKey,
        model: sanitizeFreeModelId(fallback, config.vaultRecord.providerModels[fallback]),
      };
    }
  }

  return null;
}
