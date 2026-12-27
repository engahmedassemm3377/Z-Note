import { AI_PROVIDERS, type AIProviderId } from '../types';

export interface ActiveProviderCreds {
  provider: AIProviderId;
  apiKey: string;
  model: string;
}

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function formatProviderError(provider: AIProviderId, status: number, bodyText: string): string {
  const name = AI_PROVIDERS[provider].name;
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText);
    detail =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.error ||
      '';
  } catch {
    detail = bodyText.slice(0, 160);
  }
  if (status === 401 || status === 403) {
    return `${name} rejected your API key (${status}). Double-check the key in Vault & Keys.`;
  }
  if (status === 404) {
    return `Model not found on ${name} (${status}). Choose another model preset in Vault & Keys.`;
  }
  if (status === 429) {
    return `${name} rate limit reached (429). Wait a moment or switch to a smaller model.`;
  }
  return `${name} returned an error (${status})${detail ? `: ${String(detail).slice(0, 180)}` : '.'}`;
}

export function getFastCreds(creds: ActiveProviderCreds): ActiveProviderCreds {
  if (creds.provider === 'google') {
    return { ...creds, model: 'gemini-3.5-flash-lite' };
  }
  return creds;
}

interface ProviderRequestOptions {
  jsonMode?: boolean;
  streaming?: boolean;
  signal?: AbortSignal;
}

function buildGeminiContents(messages: ProviderMessage[]) {
  return messages
    .filter((message) => message.role !== 'system' && message.content.trim())
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));
}

function getGeminiSystemInstruction(messages: ProviderMessage[]): string {
  return messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content.trim())
    .filter(Boolean)
    .join('\n\n');
}

function buildGeminiPayload(
  messages: ProviderMessage[],
  options: Pick<ProviderRequestOptions, 'jsonMode'> = {}
): Record<string, unknown> {
  const systemInstruction = getGeminiSystemInstruction(messages);
  const payload: Record<string, unknown> = {
    contents: buildGeminiContents(messages),
    ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
  };
  if (options.jsonMode) payload.generationConfig = { responseMimeType: 'application/json' };
  return payload;
}

function getGeminiEndpoint(model: string, options: ProviderRequestOptions = {}): string {
  const method = options.streaming ? 'streamGenerateContent?alt=sse' : 'generateContent';
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${method}`;
}

function getGeminiText(response: {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
}): string {
  return (
    response.candidates?.[0]?.content?.parts
      ?.filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('') ?? ''
  );
}

function getOpenAIEndpoint(provider: Exclude<AIProviderId, 'google'>): string {
  return provider === 'openrouter'
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://api.groq.com/openai/v1/chat/completions';
}

function getOpenAIHeaders(provider: Exclude<AIProviderId, 'google'>, apiKey: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'Z-Notes AI Notebook';
  }
  return headers;
}

function buildOpenAIBody(
  model: string,
  messages: ProviderMessage[],
  options: ProviderRequestOptions
) {
  const body: Record<string, unknown> = {
    model,
    messages,
    stream: Boolean(options.streaming),
  };
  if (options.jsonMode) body.response_format = { type: 'json_object' };
  return body;
}

function sendGeminiRequest(
  creds: ActiveProviderCreds,
  messages: ProviderMessage[],
  options: ProviderRequestOptions = {}
): Promise<Response> {
  return fetch(getGeminiEndpoint(creds.model, options), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': creds.apiKey.trim() },
    body: JSON.stringify(buildGeminiPayload(messages, options)),
    signal: options.signal,
  });
}

interface OpenAIProviderRequest {
  provider: Exclude<AIProviderId, 'google'>;
  apiKey: string;
  model: string;
  messages: ProviderMessage[];
  options: ProviderRequestOptions;
}

function sendOpenAIRequest(request: OpenAIProviderRequest): Promise<Response> {
  return fetch(getOpenAIEndpoint(request.provider), {
    method: 'POST',
    headers: getOpenAIHeaders(request.provider, request.apiKey.trim()),
    body: JSON.stringify(buildOpenAIBody(request.model, request.messages, request.options)),
    signal: request.options.signal,
  });
}

function sendProviderRequest(
  creds: ActiveProviderCreds,
  messages: ProviderMessage[],
  options: ProviderRequestOptions = {}
): Promise<Response> {
  if (!creds.apiKey.trim()) {
    throw new Error(`Add your ${AI_PROVIDERS[creds.provider].name} API key first.`);
  }
  if (creds.provider === 'google') return sendGeminiRequest(creds, messages, options);
  return sendOpenAIRequest({
    provider: creds.provider,
    apiKey: creds.apiKey,
    model: creds.model,
    messages,
    options,
  });
}

export async function callNonStreaming(
  creds: ActiveProviderCreds,
  messages: ProviderMessage[],
  options: ProviderRequestOptions = {}
): Promise<string> {
  const response = await sendProviderRequest(creds, messages, options);
  if (!response.ok) {
    throw new Error(formatProviderError(creds.provider, response.status, await response.text()));
  }
  if (creds.provider === 'google') {
    const responseBody = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    return getGeminiText(responseBody).trim();
  }
  const responseBody = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return responseBody.choices?.[0]?.message?.content?.trim() ?? '';
}

function getStreamDelta(provider: AIProviderId, payload: string): string {
  const event = JSON.parse(payload) as {
    text?: string;
    error?: string | { message?: string };
    choices?: Array<{ delta?: { content?: string } }>;
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  if (event.error) {
    const message =
      typeof event.error === 'string' ? event.error : event.error.message ?? 'Provider stream failed.';
    throw new Error(message);
  }
  return provider === 'google'
    ? event.text ?? getGeminiText(event)
    : event.choices?.[0]?.delta?.content ?? '';
}

function parseSseDataLine(rawLine: string): string | null {
  const line = rawLine.trim();
  if (!line.startsWith('data:')) return null;
  const payload = line.slice(5).trim();
  return payload && payload !== '[DONE]' ? payload : null;
}

async function* readSsePayloads(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const payload = parseSseDataLine(line);
      if (payload) yield payload;
    }
  }
  buffer += decoder.decode();
  const finalPayload = parseSseDataLine(buffer);
  if (finalPayload) yield finalPayload;
}

async function readCompletionStream(
  response: Response,
  provider: AIProviderId,
  onToken: (delta: string) => void
): Promise<string> {
  let fullText = '';
  for await (const payload of readSsePayloads(response)) {
    const delta = getStreamDelta(provider, payload);
    if (!delta) continue;
    fullText += delta;
    onToken(delta);
  }
  return fullText;
}

export async function streamCompletion(
  creds: ActiveProviderCreds,
  messages: ProviderMessage[],
  onToken: (delta: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const response = await sendProviderRequest(creds, messages, { streaming: true, signal });
  if (!response.ok) {
    throw new Error(
      formatProviderError(creds.provider, response.status, await response.text())
    );
  }
  if (!response.body) {
    const fallback = await callNonStreaming(creds, messages, { signal });
    onToken(fallback);
    return fallback;
  }
  return readCompletionStream(response, creds.provider, onToken);
}

export async function testProviderConnection(creds: ActiveProviderCreds): Promise<string> {
  const out = await callNonStreaming(creds, [
    { role: 'user', content: 'Reply with only the single word: OK' },
  ]);
  return out || 'Connected';
}
