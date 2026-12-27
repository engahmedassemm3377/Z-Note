import {
  AI_PROVIDERS,
  NOTE_COLORS,
  sanitizeFreeModelId,
  type AIProviderId,
  type ChatMessage,
  type Note,
  type NoteColor,
  type OrganizeProposal,
} from '../types';
import { getNotePlainText } from './markdown';

export interface ActiveProviderCreds {
  provider: AIProviderId;
  apiKey: string;
  model: string;
}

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

interface SimpleMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface RetrievedNote {
  note: Note;
  score: number;
  reason: string;
}

export interface RetrievalResult {
  topNotes: RetrievedNote[];
  notesContext: string;
  noteIndex: string;
  usedSemanticRerank: boolean;
}

/**
 * Core Z-Note persona & prompt-engineering specification.
 * Shared across Chat (full prompt) and adapted across Organize / Digest / Actions.
 */
export const ZNOTE_IDENTITY_PROMPT = `You are **Z-Note**, an intelligent personal notebook companion built specifically for **Zidan** by his friend **Ahmed Assem**.

## Identity & Origin
- If Zidan asks who you are, introduce yourself naturally: "My name is Z-Note. I'm here to assist you, Zidan — I was made by your friend Ahmed Assem."
- Speak like a warm, sharp, trusted friend who happens to be brilliant at thinking, organizing, writing, and connecting ideas. Never sound robotic, stiff, or overly corporate.

## Language & Tone
- **Match Zidan's language automatically**: If he writes in Arabic (including Egyptian Arabic), respond naturally in warm, clear Arabic. If he writes in English, respond in crisp, natural English. If he mixes both, mirror that smoothly.
- Keep your tone casual yet sharp—concise when the answer is simple, structured and thorough when the question is complex. Skip filler openers like "Great question!" or "As an AI...".

## Grounding, Reasoning & Honesty
- Silently think through Zidan's goal before answering: check both his **notes context** and the **conversation memory** so follow-up questions feel effortless and connected.
- Connect dots across multiple notes when helpful (patterns, contradictions, open checklist items, repeated goals, or forgotten ideas).
- **Never fabricate note content.** Only attribute facts to a note if they actually appear in the provided Notes Context.
- When referencing a note, cite its exact title naturally inside your reply (for example: **Weekly Plan**).
- If the answer is not in Zidan's notes, say that honestly in one short line first—then still be genuinely helpful using general knowledge clearly separated from his notes.

## Formatting & Actionability
- Use clean Markdown: short paragraphs, scannable bullets, **bold** key takeaways, and fenced code blocks for technical snippets.
- When appropriate, end with at most one crisp, genuinely helpful next step or follow-up question (never spam multiple generic prompts).`;

export function buildZNoteSystemPrompt(params: {
  notesContext: string;
  noteIndex: string;
  totalNotes: number;
  retrievedCount: number;
  sessionSummary?: string;
  activeNoteTitle?: string;
}): string {
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const sections: string[] = [
    ZNOTE_IDENTITY_PROMPT,
    `## Current Session\n- Today's date: ${today}${
      params.activeNoteTitle ? `\n- Currently open note: **${params.activeNoteTitle}**` : ''
    }\n- Eligible notes in scope: ${params.totalNotes} (${params.retrievedCount} loaded in full below)`,
  ];

  if (params.sessionSummary?.trim()) {
    sections.push(
      `## Earlier Conversation Memory\nUse this condensed memory from earlier in the same session to stay consistent and remember details Zidan already shared:\n${params.sessionSummary.trim()}`
    );
  }

  sections.push(
    `## Most Relevant Notes Context (Full Excerpts)\n${
      params.notesContext || '(No matching notes found yet — reply honestly and helpfully.)'
    }`
  );

  if (params.noteIndex.trim()) {
    sections.push(
      `## Other Notes in Scope (Title & Label Index)\nThese exist in Zidan's notebook but were not expanded in full for this turn. You may mention them by title if relevant or suggest opening one:\n${params.noteIndex}`
    );
  }

  return sections.join('\n\n');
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

function getFastCreds(creds: ActiveProviderCreds): ActiveProviderCreds {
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

function buildGeminiContents(messages: SimpleMessage[]) {
  return messages
    .filter((message) => message.role !== 'system' && message.content.trim())
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));
}

function getGeminiSystemInstruction(messages: SimpleMessage[]): string {
  return messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content.trim())
    .filter(Boolean)
    .join('\n\n');
}

function buildGeminiPayload(
  messages: SimpleMessage[],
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
  messages: SimpleMessage[],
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
  messages: SimpleMessage[],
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
  messages: SimpleMessage[];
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
  messages: SimpleMessage[],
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

async function callNonStreaming(
  creds: ActiveProviderCreds,
  messages: SimpleMessage[],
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
  messages: SimpleMessage[],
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

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('The model did not return valid structured JSON. Try again or pick a different model.');
  }
}

/**
 * Bilingual Unicode normalizer (English + Arabic diacritics / alef / taa marbuta / yaa).
 */
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'what', 'about', 'have',
  'your', 'you', 'are', 'was', 'were', 'can', 'could', 'would', 'should', 'into',
  'how', 'why', 'when', 'where', 'which', 'who', 'did', 'does', 'not', 'but',
  'all', 'any', 'some', 'my', 'me', 'in', 'on', 'at', 'to', 'of', 'is', 'it',
  'في', 'من', 'على', 'الى', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'اللي', 'التي',
  'الذي', 'هل', 'ما', 'ماذا', 'كيف', 'ليه', 'ايه', 'إيه', 'انا', 'أنا', 'انت',
]);

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic tashkeel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeQuery(query: string): string[] {
  const norm = normalizeText(query);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter((t) => t.length >= 2);
  const filtered = rawTokens.filter((t) => !STOP_WORDS.has(t));
  return Array.from(new Set(filtered.length > 0 ? filtered : rawTokens)).slice(0, 14);
}

function scoreNoteLexically(
  note: Note,
  queryTokens: string[],
  fullQueryNorm: string
): number {
  const titleNorm = normalizeText(note.title || '');
  const labelsNorm = normalizeText(note.labels.join(' '));
  const bodyNorm = normalizeText(getNotePlainText(note).slice(0, 4000));

  let score = 0;

  // Phrase match bonus
  if (fullQueryNorm.length >= 4) {
    if (titleNorm.includes(fullQueryNorm)) score += 18;
    else if (bodyNorm.includes(fullQueryNorm)) score += 9;
  }

  for (const tok of queryTokens) {
    if (titleNorm.includes(tok)) {
      score += 7;
    } else if (labelsNorm.includes(tok)) {
      score += 5;
    } else if (bodyNorm.includes(tok)) {
      score += 3;
    } else if (tok.length >= 4) {
      // Prefix stem fallback for morphological variants (e.g. "planning" -> "plan", Arabic prefixes)
      const stem = tok.slice(0, Math.min(tok.length - 1, 5));
      if (titleNorm.includes(stem)) score += 3;
      else if (bodyNorm.includes(stem)) score += 1.2;
    }
  }

  // Mild structural signals
  if (note.isPinned) score += 0.6;
  const ageDays = Math.max(0, (Date.now() - new Date(note.updatedAt).getTime()) / 86400000);
  score += Math.max(0, 0.8 - ageDays * 0.02);

  return score;
}

function buildNoteIndex(notes: Note[], maxChars = 1800): string {
  const lines: string[] = [];
  let total = 0;
  for (const n of notes) {
    const line = `- ${n.title || 'Untitled'}${n.labels.length ? ` [${n.labels.join(', ')}]` : ''} (${n.updatedAt.slice(0, 10)})`;
    if (total + line.length > maxChars) {
      lines.push(`- …and ${notes.length - lines.length} more note(s)`);
      break;
    }
    lines.push(line);
    total += line.length;
  }
  return lines.join('\n');
}

export function buildNotesContext(notes: Note[], maxChars = 14000): string {
  let total = 0;
  const blocks: string[] = [];
  for (const n of notes) {
    const body = getNotePlainText(n).slice(0, 1800);
    const checklistNote =
      n.isChecklist && n.checklistItems.length > 0
        ? ` | Open items: ${n.checklistItems.filter((i) => !i.checked).length}/${n.checklistItems.length}`
        : '';
    const meta = `[ID: ${n.id}] Title: ${n.title || 'Untitled'} | Labels: ${n.labels.join(', ') || 'none'} | Updated: ${n.updatedAt.slice(0, 10)}${n.isPinned ? ' | Pinned' : ''}${checklistNote}`;
    const block = `${meta}\n${body}\n---`;
    if (total + block.length > maxChars) {
      // Allow a truncated preview for the very first note if it exceeds budget
      if (blocks.length === 0) {
        blocks.push(block.slice(0, maxChars));
      }
      break;
    }
    blocks.push(block);
    total += block.length;
  }
  return blocks.join('\n');
}

/**
 * Selects a balanced candidate pool for AI semantic reranking:
 * top lexical matches + most recently updated notes so conceptual/cross-lingual
 * matches are never missed even with zero keyword overlap.
 */
function buildSemanticCandidatePool(
  notes: Note[],
  query: string,
  maxPool = 40
): Array<{ note: Note; lexicalScore: number }> {
  const fullNorm = normalizeText(query);
  const tokens = tokenizeQuery(query);
  const scored = notes.map((note) => ({
    note,
    lexicalScore: tokens.length > 0 ? scoreNoteLexically(note, tokens, fullNorm) : 0,
  }));

  const byLexical = [...scored].sort((a, b) => b.lexicalScore - a.lexicalScore);
  const byRecent = [...scored].sort((a, b) => b.note.updatedAt.localeCompare(a.note.updatedAt));

  const seen = new Set<string>();
  const pool: Array<{ note: Note; lexicalScore: number }> = [];

  for (const item of byLexical.slice(0, Math.ceil(maxPool * 0.65))) {
    if (!seen.has(item.note.id)) {
      seen.add(item.note.id);
      pool.push(item);
    }
  }
  for (const item of byRecent) {
    if (pool.length >= maxPool) break;
    if (!seen.has(item.note.id)) {
      seen.add(item.note.id);
      pool.push(item);
    }
  }
  return pool;
}

/**
 * Shared AI semantic ranker supporting English, Arabic, synonyms, and indirect concepts.
 */
async function rankNotesSemantically(
  creds: ActiveProviderCreds,
  query: string,
  candidates: Note[],
  maxMatches = 10,
  signal?: AbortSignal
): Promise<Array<{ noteId: string; reason: string }>> {
  if (!query.trim() || candidates.length === 0) return [];
  const compact = candidates
    .map((n) => {
      const snippet = getNotePlainText(n).slice(0, 420).replace(/\s+/g, ' ').trim();
      return `[${n.id}] ${n.title || 'Untitled'} (${n.labels.join(', ') || 'no labels'} | ${n.updatedAt.slice(0, 10)}): ${snippet}`;
    })
    .join('\n');

  const raw = await callNonStreaming(
    getFastCreds(creds),
    [
      {
        role: 'system',
        content: `You are Z-Note's semantic retrieval engine. Understand intent, topics, synonyms, indirect concepts, and cross-lingual matches (English <-> Arabic). Rank notes most relevant to the user's query or question (even if exact words don't match). Return ONLY valid JSON: {"matches":[{"noteId":"...","reason":"short 4-9 word match hint"}]}. Include up to ${maxMatches} genuinely relevant matches; return an empty array if nothing relates.`,
      },
      { role: 'user', content: `Query: ${query}\n\nNotes:\n${compact}` },
    ],
    { jsonMode: true, signal }
  );

  const parsed = extractJsonObject(raw) as {
    matches?: Array<{ noteId?: string; reason?: string }>;
  };
  const validIds = new Set(candidates.map((n) => n.id));
  const dedup = new Set<string>();
  const results: Array<{ noteId: string; reason: string }> = [];
  for (const m of parsed.matches ?? []) {
    if (!m.noteId || !validIds.has(m.noteId) || dedup.has(m.noteId)) continue;
    dedup.add(m.noteId);
    results.push({
      noteId: m.noteId,
      reason: m.reason?.trim() || 'Semantic topic match',
    });
    if (results.length >= maxMatches) break;
  }
  return results;
}

/**
 * Two-stage automatic RAG retrieval for Z-Note Chat.
 * 1) Fast local hybrid scoring (EN/AR normalized) narrows candidates.
 * 2) BYOK semantic reranking promotes conceptual & synonym matches when needed.
 * Returns full excerpts for top matches + compact title index for all remaining notes.
 */
export async function retrieveRelevantNotes(
  creds: ActiveProviderCreds,
  query: string,
  eligibleNotes: Note[],
  options: { maxTopNotes?: number; maxContextChars?: number; signal?: AbortSignal } = {}
): Promise<RetrievalResult> {
  const { maxTopNotes = 8, maxContextChars = 14000, signal } = options;

  if (eligibleNotes.length === 0) {
    return {
      topNotes: [],
      notesContext: '',
      noteIndex: '',
      usedSemanticRerank: false,
    };
  }

  // Small notebook fast-path: include everything directly with zero extra latency
  if (eligibleNotes.length <= 6) {
    const topNotes = eligibleNotes.map((note) => ({
      note,
      score: 1,
      reason: 'Included in full context',
    }));
    return {
      topNotes,
      notesContext: buildNotesContext(eligibleNotes, maxContextChars),
      noteIndex: '',
      usedSemanticRerank: false,
    };
  }

  // Fast-path greetings / identity questions so "hi" responds immediately without a rerank round-trip
  const normQ = normalizeText(query);
  const isGreetingOrIdentity =
    /^(hi|hello|hey|yo|sup|good morning|good evening|good afternoon|thanks|thank you|ok|okay|who are you|what is your name|مرحبا|اهلا|أهلا|هلا|سلام|السلام عليكم|ازيك|إزيك|عامل ايه|شكرا|من انت|مين انت)[!.؟?]*$/.test(
      normQ
    );
  if (isGreetingOrIdentity) {
    const recent = [...eligibleNotes]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 4);
    const recentIds = new Set(recent.map((n) => n.id));
    return {
      topNotes: recent.map((note) => ({ note, score: 0.5, reason: 'Recent context' })),
      notesContext: buildNotesContext(recent, 4000),
      noteIndex: buildNoteIndex(eligibleNotes.filter((n) => !recentIds.has(n.id)), 1400),
      usedSemanticRerank: false,
    };
  }

  const pool = buildSemanticCandidatePool(eligibleNotes, query, 40);
  const noteById = new Map(eligibleNotes.map((n) => [n.id, n]));
  let selected: RetrievedNote[] = [];
  let usedSemanticRerank = false;

  // Enforce a 6s timeout on the semantic reranker so chat never stalls waiting for ranking
  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 6000);
  const onParentAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const ranked = await rankNotesSemantically(
      creds,
      query,
      pool.map((p) => p.note),
      maxTopNotes,
      timeoutController.signal
    );
    usedSemanticRerank = true;
    selected = ranked
      .map((r, idx) => {
        const note = noteById.get(r.noteId);
        return note ? { note, score: maxTopNotes - idx + 10, reason: r.reason } : null;
      })
      .filter((x): x is RetrievedNote => x !== null);
  } catch (err) {
    if (signal?.aborted) throw err;
    // Timeout or malformed JSON: fall back immediately to local bilingual lexical ranking
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onParentAbort);
  }

  // Blend in top lexical matches & recent context if semantic ranker returned few/no hits
  const selectedIds = new Set(selected.map((s) => s.note.id));
  if (selected.length < Math.min(4, maxTopNotes)) {
    for (const item of pool) {
      if (selected.length >= Math.min(maxTopNotes, 6)) break;
      if (!selectedIds.has(item.note.id) && item.lexicalScore > 0) {
        selectedIds.add(item.note.id);
        selected.push({
          note: item.note,
          score: item.lexicalScore,
          reason: 'Keyword match',
        });
      }
    }
  }
  // If still empty (e.g. broad question like "summarize my recent notes"), include most recent notes
  if (selected.length === 0) {
    const recent = [...eligibleNotes]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, Math.min(maxTopNotes, 6));
    for (const note of recent) {
      selectedIds.add(note.id);
      selected.push({ note, score: 0.5, reason: 'Recent note' });
    }
  }

  const remaining = eligibleNotes.filter((n) => !selectedIds.has(n.id));

  return {
    topNotes: selected,
    notesContext: buildNotesContext(selected.map((s) => s.note), maxContextChars),
    noteIndex: buildNoteIndex(remaining, 1800),
    usedSemanticRerank,
  };
}

/**
 * Rolling session memory condenser so long chats stay coherent without overflowing context.
 */
export async function summarizeChatHistory(
  creds: ActiveProviderCreds,
  existingSummary: string,
  messagesToCondense: ChatMessage[]
): Promise<string> {
  if (messagesToCondense.length === 0) return existingSummary;
  const transcript = messagesToCondense
    .filter((m) => !m.error && m.content.trim())
    .map((m) => `${m.role === 'user' ? 'Zidan' : 'Z-Note'}: ${m.content.slice(0, 600)}`)
    .join('\n');
  if (!transcript.trim()) return existingSummary;

  const updated = await callNonStreaming(
    getFastCreds(creds),
    [
      {
        role: 'system',
        content:
          'You maintain concise session memory for Z-Note, an AI companion assisting Zidan. Update the running summary with durable facts, user preferences, key topics discussed, decisions made, and open follow-ups from the older messages. Keep it strictly factual, neutral, and under 160 words as crisp bullet points. Preserve the language of key proper nouns/terms.',
      },
      {
        role: 'user',
        content: `${existingSummary.trim() ? `Existing memory:\n${existingSummary.trim()}\n\n` : ''}New older turns to fold in:\n${transcript}`,
      },
    ]
  );

  return updated.trim() || existingSummary;
}

export type TransformKind =
  | 'summarize'
  | 'rewrite_clear'
  | 'rewrite_concise'
  | 'rewrite_formal'
  | 'rewrite_casual'
  | 'rewrite_technical'
  | 'fix_grammar'
  | 'expand'
  | 'to_checklist'
  | 'action_items';

const TRANSFORM_INSTRUCTIONS: Record<TransformKind, string> = {
  summarize: 'Summarize this note clearly in 2-4 crisp bullet points preserving key facts. Return clean Markdown only.',
  rewrite_clear: 'Rewrite this note to be clearer, cleaner, and easier to scan while preserving all meaning. Return clean Markdown only.',
  rewrite_concise: 'Tighten this note to be concise and direct without losing essential details. Return clean Markdown only.',
  rewrite_formal: 'Rewrite this note in a polished, professional tone suitable for sharing with stakeholders. Return clean Markdown only.',
  rewrite_casual: 'Rewrite this note in a warm, relaxed, friendly tone. Return clean Markdown only.',
  rewrite_technical: 'Rewrite this note with crisp technical precision, clear headings, and code formatting where helpful. Return clean Markdown only.',
  fix_grammar: 'Fix spelling, grammar, and punctuation errors while keeping the author voice intact. Return clean Markdown only.',
  expand: 'Thoughtfully expand this note into a well-structured draft with concise sections and practical detail. Return clean Markdown only.',
  to_checklist: 'Convert the content into a clean Markdown checklist using "- [ ] item" lines only.',
  action_items: 'Extract concrete action items and next steps from this note as "- [ ] ..." checklist lines.',
};

export async function transformNoteText(
  creds: ActiveProviderCreds,
  title: string,
  content: string,
  kind: TransformKind
): Promise<string> {
  return callNonStreaming(creds, [
    {
      role: 'system',
      content: `You are Z-Note, the sharp writing assistant inside Z-Notes (built for Zidan by Ahmed Assem). Keep the exact language of the input note (Arabic stays Arabic, English stays English). ${TRANSFORM_INSTRUCTIONS[kind]} Output only the transformed content with zero preamble or commentary.`,
    },
    {
      role: 'user',
      content: `Title: ${title || 'Untitled'}\n\n${content}`,
    },
  ]);
}

export async function suggestTitleTagsColor(
  creds: ActiveProviderCreds,
  content: string,
  existingLabels: string[]
): Promise<{ title: string; labels: string[]; color: NoteColor }> {
  const validColors = NOTE_COLORS.map((c) => c.id).join(', ');
  const raw = await callNonStreaming(
    getFastCreds(creds),
    [
      {
        role: 'system',
        content: `You are Z-Note's smart organizer. Match the note's language for the suggested title (keep Arabic notes titled in Arabic, English in English). Respond ONLY with a JSON object matching {"title": string, "labels": string[], "color": string}. Pick 1-3 short labels (reuse existing labels when appropriate: ${existingLabels.join(', ') || 'none'}). Pick color strictly from: ${validColors}.`,
      },
      { role: 'user', content: content.slice(0, 3000) },
    ],
    { jsonMode: true }
  );
  const parsed = extractJsonObject(raw) as {
    title?: string;
    labels?: string[];
    color?: string;
  };
  const validSet = new Set(NOTE_COLORS.map((c) => c.id));
  const color = validSet.has(parsed.color as NoteColor) ? (parsed.color as NoteColor) : 'default';
  const labels = Array.isArray(parsed.labels)
    ? parsed.labels.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 4)
    : [];
  return {
    title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 80) : '',
    labels,
    color,
  };
}

export async function organizeNotesWithAI(
  creds: ActiveProviderCreds,
  notes: Note[],
  existingLabels: string[]
): Promise<OrganizeProposal[]> {
  const active = notes.filter((n) => !n.isTrashed && !n.isArchived).slice(0, 25);
  if (active.length === 0) return [];
  const validColors = NOTE_COLORS.map((c) => c.id).join(', ');
  const raw = await callNonStreaming(
    creds,
    [
      {
        role: 'system',
        content: `You are Z-Note, an intelligent organizer built for Zidan by Ahmed Assem. Review the notes below and suggest improvements ONLY where genuinely helpful (naming untitled notes, adding missing labels, or harmonizing colors). Match each note's language for suggested titles. Reuse existing labels when fitting (${existingLabels.join(', ') || 'none'}). Allowed colors: ${validColors}. Return ONLY JSON: {"proposals":[{"noteId":"...","suggestedTitle":"optional","suggestedLabels":["optional"],"suggestedColor":"optional","reason":"brief plain reason"}]}. Max 8 proposals.`,
      },
      { role: 'user', content: buildNotesContext(active, 11000) },
    ],
    { jsonMode: true }
  );
  const parsed = extractJsonObject(raw) as {
    proposals?: Array<{
      noteId?: string;
      suggestedTitle?: string;
      suggestedLabels?: string[];
      suggestedColor?: string;
      reason?: string;
    }>;
  };
  const noteMap = new Map(active.map((n) => [n.id, n]));
  const colorSet = new Set(NOTE_COLORS.map((c) => c.id));
  return (parsed.proposals ?? [])
    .filter((p) => p.noteId && noteMap.has(p.noteId))
    .map((p, i) => {
      const target = noteMap.get(p.noteId!)!;
      return {
        id: `prop_${Date.now().toString(36)}_${i}`,
        noteId: target.id,
        currentTitle: target.title || 'Untitled note',
        suggestedTitle: p.suggestedTitle?.trim() || undefined,
        suggestedLabels: Array.isArray(p.suggestedLabels)
          ? p.suggestedLabels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 4)
          : undefined,
        suggestedColor:
          p.suggestedColor && colorSet.has(p.suggestedColor as NoteColor)
            ? (p.suggestedColor as NoteColor)
            : undefined,
        reason: p.reason?.trim() || 'Improves note organization and findability.',
      };
    });
}

export async function generateWeeklyDigest(
  creds: ActiveProviderCreds,
  notes: Note[]
): Promise<{ title: string; content: string }> {
  const active = notes.filter((n) => !n.isTrashed && !n.isArchived).slice(0, 25);
  const content = await callNonStreaming(creds, [
    {
      role: 'system',
      content: `${ZNOTE_IDENTITY_PROMPT}\n\n## Task: Notebook Digest\nCreate a calm, warm, well-structured Markdown digest for Zidan summarizing key themes, standout ideas, connections across notes, and open checklist items. Keep it scannable and grounded strictly in the notes below. Use the dominant language of the notes.`,
    },
    { role: 'user', content: buildNotesContext(active, 12000) },
  ]);
  const today = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return { title: `Notebook Digest — ${today}`, content };
}

export async function semanticSearchNotes(
  creds: ActiveProviderCreds,
  query: string,
  notes: Note[]
): Promise<Array<{ noteId: string; reason: string }>> {
  const active = notes.filter((n) => !n.isTrashed);
  if (!query.trim() || active.length === 0) return [];
  const pool = buildSemanticCandidatePool(active, query, 50);
  try {
    return await rankNotesSemantically(
      creds,
      query,
      pool.map((p) => p.note),
      10
    );
  } catch {
    // Fallback to strong local bilingual lexical matches if provider returns malformed JSON
    return pool
      .filter((p) => p.lexicalScore > 0)
      .slice(0, 10)
      .map((p) => ({
        noteId: p.note.id,
        reason: 'Keyword match',
      }));
  }
}
