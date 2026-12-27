import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActiveProviderConfig } from './aiProviders';
import {
  resolveActiveProviderCreds,
  streamCompletion,
  testProviderConnection,
} from './aiProviders';
import type { AIProviderId } from '../types';

const unlockedVault: NonNullable<ActiveProviderConfig['vaultRecord']> = {
  activeProvider: 'groq',
  providerModels: {
    openrouter: 'openrouter/free',
    google: 'gemini-3.5-flash-lite',
    groq: 'openai/gpt-oss-20b',
  },
};

test('AI is unavailable until a provider key is saved and the vault is unlocked', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: false,
    vaultRecord: null,
    decryptedKeys: {},
  });

  assert.equal(creds, null);
});

test('unlocked vault without provider keys cannot resolve an active provider', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: true,
    vaultRecord: unlockedVault,
    decryptedKeys: {},
  });

  assert.equal(creds, null);
});

test('locked vault does not expose saved provider keys', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: false,
    vaultRecord: unlockedVault,
    decryptedKeys: { groq: 'gsk-private-key' },
  });

  assert.equal(creds, null);
});

test('configured active provider is used with its saved model', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: true,
    vaultRecord: unlockedVault,
    decryptedKeys: { groq: '  gsk-user-key  ', openrouter: 'sk-or-key' },
  });

  assert.deepEqual(creds, {
    provider: 'groq',
    apiKey: 'gsk-user-key',
    model: 'openai/gpt-oss-20b',
  });
});

test('saved Gemini key resolves after the vault is unlocked', () => {
  const creds = resolveActiveProviderCreds({
    cryptoUnlocked: true,
    vaultRecord: { ...unlockedVault, activeProvider: 'google' },
    decryptedKeys: { google: 'AIza-user-key' },
  });

  assert.deepEqual(creds, {
    provider: 'google',
    apiKey: 'AIza-user-key',
    model: 'gemini-3.5-flash-lite',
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
  });

  assert.equal(creds?.model, 'openai/gpt-oss-20b');
});

test('Gemini test connection sends the user key directly to Google', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return Response.json({
      candidates: [{ content: { parts: [{ text: 'OK' }] } }],
    });
  };

  try {
    const responseText = await testProviderConnection({
      provider: 'google',
      apiKey: 'AIza-user-key',
      model: 'gemini-3.5-flash-lite',
    });

    assert.equal(responseText, 'OK');
    assert.equal(
      requestUrl,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
    );
    assert.equal(new Headers(requestInit?.headers).get('x-goog-api-key'), 'AIza-user-key');
    assert.equal(requestUrl.includes('AIza-user-key'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Gemini streaming maps roles and emits only user-facing text', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(
      `data: ${JSON.stringify({
        candidates: [{
          content: {
            parts: [
              { text: 'internal thought', thought: true },
              { text: 'Hello ' },
              { text: 'there' },
            ],
          },
        }],
      })}\n\n`,
      { headers: { 'Content-Type': 'text/event-stream' } }
    );
  };

  try {
    const tokens: string[] = [];
    const streamedText = await streamCompletion(
      { provider: 'google', apiKey: 'AIza-user-key', model: 'gemini-3.5-flash-lite' },
      [
        { role: 'system', content: 'Be concise.' },
        { role: 'assistant', content: 'Previous answer' },
        { role: 'user', content: 'Continue' },
      ],
      (token) => tokens.push(token)
    );
    const requestBody = JSON.parse(String(requestInit?.body));

    assert.equal(
      requestUrl,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse'
    );
    assert.equal(new Headers(requestInit?.headers).get('x-goog-api-key'), 'AIza-user-key');
    assert.deepEqual(requestBody.systemInstruction, { parts: [{ text: 'Be concise.' }] });
    assert.deepEqual(requestBody.contents, [
      { role: 'model', parts: [{ text: 'Previous answer' }] },
      { role: 'user', parts: [{ text: 'Continue' }] },
    ]);
    assert.equal(streamedText, 'Hello there');
    assert.deepEqual(tokens, ['Hello there']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const fallbackScenarios: Array<{
  name: string;
  activeProvider: AIProviderId;
  decryptedKeys: ActiveProviderConfig['decryptedKeys'];
  expected: string;
}> = [
  {
    name: 'prefers OpenRouter when multiple personal providers are configured',
    activeProvider: 'google',
    decryptedKeys: { openrouter: 'sk-or-key', groq: 'gsk-user-key' },
    expected: 'openrouter',
  },
  {
    name: 'uses Groq when OpenRouter is unavailable',
    activeProvider: 'openrouter',
    decryptedKeys: { groq: 'gsk-user-key' },
    expected: 'groq',
  },
  {
    name: 'uses Gemini when it is the only configured provider',
    activeProvider: 'openrouter',
    decryptedKeys: { google: 'AIza-user-key' },
    expected: 'google',
  },
];

for (const scenario of fallbackScenarios) {
  test(`provider fallback ${scenario.name}`, () => {
    const creds = resolveActiveProviderCreds({
      cryptoUnlocked: true,
      vaultRecord: { ...unlockedVault, activeProvider: scenario.activeProvider },
      decryptedKeys: scenario.decryptedKeys,
    });

    assert.equal(creds?.provider, scenario.expected);
  });
}
