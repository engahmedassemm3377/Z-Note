import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function disableViteWebSocket(code: string): string {
  return code
    .replace(
      'transport.connect(createHMRHandler(handleMessage));',
      '/* HMR WebSocket disabled in preview */'
    )
    .replace(
      'else throw new SendBeforeConnectError("send was called before connect");',
      'else return;'
    );
}

async function sendPatchedViteClient(
  vite: { transformRequest: (url: string) => Promise<{ code?: string } | null> },
  response: Response,
  next: (error?: unknown) => void
): Promise<void> {
  try {
    const result = await vite.transformRequest('/@vite/client');
    if (!result?.code) {
      next();
      return;
    }
    response.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache');
    response.send(disableViteWebSocket(result.code));
  } catch {
    next();
  }
}

async function serveDevelopment(app: ReturnType<typeof express>): Promise<void> {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'spa',
  });
  // With HMR disabled in preview, Vite 8's /@vite/client still opens a WebSocket.
  // Keep its browser helpers while suppressing that connection.
  app.get('/@vite/client', (_req: Request, res: Response, next) => {
    void sendPatchedViteClient(vite, res, next);
  });
  app.use(vite.middlewares);
}

function serveProduction(app: ReturnType<typeof express>): void {
  const distDir = path.resolve(__dirname, 'dist');
  if (!fs.existsSync(distDir)) return;
  app.use(express.static(distDir));
  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (IS_PROD) serveProduction(app);
  else await serveDevelopment(app);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Z-Notes server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
