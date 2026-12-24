import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActiveProviderConfig } from './aiProviders';
import { resolveActiveProviderCreds } from './aiProviders';
import type { AIProviderId } from '../types';

const unlockedVault: NonNullable<ActiveProviderConfig['vaultRecord']> = {
  activeProvider: 'groq',
  providerModels: {
    openrouter: 'openrouter/free',
    google: 'gemini-3.5-flash-lite',
    groq: 'openai/gpt-oss-20b',
  },
};

test('server Gemini is available before vault setup', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: false,
    vaultRecord: null,
    decryptedKeys: {},
    serverGeminiReady: true,
  });

  assert.deepEqual(creds, {
    provider: 'google',
    apiKey: 'server',
    model: 'gemini-3.5-flash-lite',
  });
});

test('locked vault does not expose saved provider keys', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: false,
    vaultRecord: unlockedVault,
    decryptedKeys: { groq: 'gsk-private-key' },
    serverGeminiReady: false,
  });

  assert.equal(creds, null);
});

test('configured active provider is used with its saved free model', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: true,
    vaultRecord: unlockedVault,
    decryptedKeys: { groq: '  gsk-user-key  ', openrouter: 'sk-or-key' },
    serverGeminiReady: true,
  });

  assert.deepEqual(creds, {
    provider: 'groq',
    apiKey: 'gsk-user-key',
    model: 'openai/gpt-oss-20b',
  });
});

test('unsupported saved model falls back to its provider default', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: true,
    vaultRecord: {
      ...unlockedVault,
      providerModels: { ...unlockedVault.providerModels, groq: 'paid-model-id' },
    },
    decryptedKeys: { groq: 'gsk-user-key' },
    serverGeminiReady: false,
  });

  assert.equal(creds?.model, 'openai/gpt-oss-20b');
});

const fallbackScenarios: Array<{
  name: string;
  activeProvider: AIProviderId;
  decryptedKeys: ActiveProviderConfig['decryptedKeys'];
  serverGeminiReady: boolean;
  expected: string;
}> = [
  {
    name: 'prefers OpenRouter when multiple personal providers are configured',
    activeProvider: 'google',
    decryptedKeys: { openrouter: 'sk-or-key', groq: 'gsk-user-key' },
    serverGeminiReady: false,
    expected: 'openrouter',
  },
  {
    name: 'uses Groq before server Gemini when OpenRouter is unavailable',
    activeProvider: 'openrouter',
    decryptedKeys: { groq: 'gsk-user-key' },
    serverGeminiReady: true,
    expected: 'groq',
  },
  {
    name: 'uses server Gemini when no personal provider key is configured',
    activeProvider: 'openrouter',
    decryptedKeys: {},
    serverGeminiReady: true,
    expected: 'google',
  },
];

for (const scenario of fallbackScenarios) {
  test(`provider fallback ${scenario.name}`, () => {
    const creds = resolveActiveProviderCreds({
      cryptoUnlocked: true,
      vaultRecord: { ...unlockedVault, activeProvider: scenario.activeProvider },
      decryptedKeys: scenario.decryptedKeys,
      serverGeminiReady: scenario.serverGeminiReady,
    });

    assert.equal(creds?.provider, scenario.expected);
  });
}
