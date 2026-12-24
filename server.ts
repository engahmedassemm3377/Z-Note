import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Allowed server-side Gemini models (mapping any older saved vault presets to current equivalents)
const MODEL_MAP: Record<string, string> = {
  'gemini-3.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-helium': 'gemini-helium',
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-1.5-flash': 'gemini-3.5-flash-lite',
};

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
const ALLOWED_THINKING_LEVELS = new Set<ThinkingLevel>(['minimal', 'low', 'medium', 'high']);

function resolveModel(requested: unknown): string {
  if (typeof requested !== 'string') return DEFAULT_MODEL;
  const key = requested.trim().toLowerCase();
  return MODEL_MAP[key] ?? DEFAULT_MODEL;
}

function resolveThinkingLevel(requested: unknown, model: string): ThinkingLevel {
  if (typeof requested === 'string') {
    const level = requested.trim().toLowerCase() as ThinkingLevel;
    if (ALLOWED_THINKING_LEVELS.has(level)) {
      return level;
    }
  }
  // Both gemini-helium and gemini-3.5-flash-lite support "minimal" for fast, responsive notebook UX
  return model === 'gemini-3.5-flash-lite' || model === 'gemini-helium' ? 'minimal' : 'low';
}

type IncomingRole = 'system' | 'user' | 'assistant';

interface IncomingMessage {
  role: IncomingRole;
  content: string;
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!apiKey) return null;
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function validateMessages(raw: unknown): IncomingMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 60) return null;
  const out: IncomingMessage[] = [];
  let totalChars = 0;
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if (role !== 'system' && role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string') return null;
    totalChars += content.length;
    if (totalChars > 180_000) return null;
    out.push({ role, content });
  }
  return out;
}

/**
 * Converts OpenAI-style { role, content } history into Interactions API parameters.
 * Uses stateless store: false so end-user notes are not retained server-side.
 */
function buildInteractionPayload(messages: IncomingMessage[]) {
  const systemInstruction = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content.trim())
    .filter(Boolean)
    .join('\n\n');

  const turns = messages.filter((m) => m.role !== 'system' && m.content.trim().length > 0);
  if (turns.length === 0) {
    return null;
  }

  let input: string | Array<{ type: 'user_input' | 'model_output'; content: Array<{ type: 'text'; text: string }> }>;
  if (turns.length === 1 && turns[0].role === 'user') {
    input = turns[0].content;
  } else {
    input = turns.map((m) => ({
      type: m.role === 'assistant' ? 'model_output' : 'user_input',
      content: [{ type: 'text', text: m.content }],
    }));
  }

  return {
    systemInstruction: systemInstruction || undefined,
    input,
  };
}

function extractErrorInfo(err: unknown): { status: number; message: string } {
  const raw = err as { status?: number; code?: number; message?: string };
  const msg = typeof raw?.message === 'string' ? raw.message : 'Gemini request failed.';
  const statusCandidate =
    typeof raw?.status === 'number'
      ? raw.status
      : typeof raw?.code === 'number'
        ? raw.code
        : 500;
  const status = statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500;

  if (status === 401 || status === 403 || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Please check the GEMINI_API_KEY configured in Settings > Secrets.',
    };
  }
  if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  return { status, message: msg.slice(0, 240) };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Public health/status check (never exposes any secret value)
  app.get('/api/gemini/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      defaultModel: DEFAULT_MODEL,
    });
  });

  // Non-streaming Gemini Interactions endpoint (text & JSON modes)
  app.post('/api/gemini/generate', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server yet. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const messages = validateMessages(req.body?.messages);
    if (!messages) {
      res.status(400).json({ error: 'Invalid messages payload.' });
      return;
    }

    const payload = buildInteractionPayload(messages);
    if (!payload) {
      res.status(400).json({ error: 'At least one non-empty message is required.' });
      return;
    }

    const model = resolveModel(req.body?.model);
    const thinkingLevel = resolveThinkingLevel(req.body?.thinkingLevel, model);
    const jsonMode = Boolean(req.body?.jsonMode);
    const startedAt = Date.now();

    try {
      const interaction = await ai.interactions.create({
        model,
        input: payload.input,
        ...(payload.systemInstruction ? { system_instruction: payload.systemInstruction } : {}),
        generation_config: {
          thinking_level: thinkingLevel,
        },
        ...(jsonMode
          ? {
              response_format: {
                type: 'text',
                mime_type: 'application/json',
              },
            }
          : {}),
        store: false,
      });

      console.log(
        `[gemini] generate model=${model} thinking=${thinkingLevel} status=200 ms=${Date.now() - startedAt}`
      );
      res.json({
        text: interaction.output_text?.trim() ?? '',
        model,
      });
    } catch (err) {
      const info = extractErrorInfo(err);
      console.log(
        `[gemini] generate model=${model} thinking=${thinkingLevel} status=${info.status} ms=${Date.now() - startedAt}`
      );
      res.status(info.status).json({ error: info.message });
    }
  });

  // Streaming SSE Gemini Interactions endpoint
  app.post('/api/gemini/stream', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server yet. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const messages = validateMessages(req.body?.messages);
    if (!messages) {
      res.status(400).json({ error: 'Invalid messages payload.' });
      return;
    }

    const payload = buildInteractionPayload(messages);
    if (!payload) {
      res.status(400).json({ error: 'At least one non-empty message is required.' });
      return;
    }

    const model = resolveModel(req.body?.model);
    const thinkingLevel = resolveThinkingLevel(req.body?.thinkingLevel, model);
    const startedAt = Date.now();
    let firstTokenMs: number | null = null;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    let closed = false;
    res.on('close', () => {
      closed = true;
    });

    try {
      const stream = await ai.interactions.create({
        model,
        input: payload.input,
        ...(payload.systemInstruction ? { system_instruction: payload.systemInstruction } : {}),
        generation_config: {
          thinking_level: thinkingLevel,
        },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (closed) break;
        if (
          event.event_type === 'step.delta' &&
          event.delta &&
          event.delta.type === 'text' &&
          typeof event.delta.text === 'string' &&
          event.delta.text.length > 0
        ) {
          if (firstTokenMs === null) {
            firstTokenMs = Date.now() - startedAt;
          }
          res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
        }
      }

      if (!closed) {
        res.write('data: [DONE]\n\n');
        res.end();
      }
      console.log(
        `[gemini] stream model=${model} thinking=${thinkingLevel} status=200 ttfb=${firstTokenMs ?? -1}ms total=${Date.now() - startedAt}ms`
      );
    } catch (err) {
      const info = extractErrorInfo(err);
      console.log(
        `[gemini] stream model=${model} thinking=${thinkingLevel} status=${info.status} ms=${Date.now() - startedAt}`
      );
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: info.message })}\n\n`);
        res.end();
      }
    }
  });

  // Never serve SPA HTML for unknown /api/* paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // With HMR disabled in preview, Vite 8's /@vite/client still calls
    // transport.connect(...), which logs "WebSocket closed without opened."
    // Preserve all real client helpers (updateStyle, injectQuery, etc.) without opening a socket.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in preview */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Z-Notes server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
