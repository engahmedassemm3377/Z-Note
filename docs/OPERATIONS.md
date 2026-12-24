# Operations

## Prerequisites and local setup

Checked 2026-12-24. The installed Vite 8 toolchain declares Node.js `^20.19.0 || >=22.12.0`; Node.js `24.22.3` was used for this workspace's verification. The production `start` script invokes `node server.ts`, so the selected runtime must also support direct TypeScript execution. The package manifest does not declare an overall Node engine requirement.

From the project root in PowerShell:

```powershell
npm install --legacy-peer-deps
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set `GEMINI_API_KEY` in the local `.env` only if local server-side Gemini calls are needed. `server.ts` loads `.env` through `dotenv/config`. Do not commit `.env`.

The legacy peer flag is needed with the current npm resolution: the manifest's direct `esbuild` range is `^0.25.0`, while the resolved Vite 8 release declares an optional esbuild peer range of `^0.27.0 || ^0.28.0`. Plain `npm install` failed with `ERESOLVE` in the checked workspace. Revisit the dependency ranges and lockfile instead of relying on this flag indefinitely.

The workspace contains `bun.lock`, but `package.json` does not declare a `packageManager`. Decide which lockfile is authoritative before the next dependency change; the npm command above was used to install this checked workspace.

## Run and verify

| Command | Effect |
| --- | --- |
| `npm run dev` | Starts Express with Vite middleware. The server defaults to port `3000`; set `PORT` to override. |
| `npm start` | Runs `node server.ts`. Build first; set `NODE_ENV=production` for Express to serve `dist`. |

Build and verification commands are listed in [Testing](TESTING.md).

The server listens on `0.0.0.0`, not only loopback. Do not expose a local or hosted instance without considering the unauthenticated Gemini routes.

## Environment variables

| Name | Required | Actual use |
| --- | --- | --- |
| `GEMINI_API_KEY` | Required for server-side Gemini requests | `server.ts` reads it. The process can start without it; the status route reports `configured: false`, and Gemini generation routes return 503. |
| `PORT` | No | Express listen port; defaults to `3000`. |
| `NODE_ENV` | No | Only the exact value `production` selects static serving from `dist`; other values select Vite middleware. |
| `DISABLE_HMR` | No | `vite.config.ts` sets Vite HMR and file-watch behavior from this flag. `server.ts` also explicitly disables HMR/WebSockets in its middleware server. |
| `APP_URL` | No; currently unused | Present in `.env.example`, but no use was found in the inspected application source. |

Firebase client configuration is read from `firebase-applet-config.json`. Do not copy its contents into docs or treat this client configuration file as the server Gemini secret.

## Secret and data handling

- Hosted Gemini credentials belong in the hosting platform's server-side secret configuration. The source error messages refer to Settings > Secrets; the hosting console itself was not inspected.
- Provider keys for OpenRouter and Groq are entered in the app's vault. They are encrypted in IndexedDB and decrypted in memory while unlocked.
- The optional Drive API key backup is encrypted with the vault key. Drive note and attachment payloads are encrypted before upload.
- Note text in IndexedDB and files in a connected local Markdown folder are not encrypted by the vault.
- Never paste secret values into logs, issue text, or documentation.

## Operational checks and failures

`GET /api/gemini/status` returns whether the server has a Gemini key and the configured default model. It is not a liveness/readiness check. No separate health endpoint is implemented.

| Symptom | Source-backed interpretation / action |
| --- | --- |
| Gemini status says `configured: false`, or generate/stream returns 503 | Set `GEMINI_API_KEY` in the server environment and restart/redeploy the server. |
| Gemini route returns 400 | Check the messages payload; it must contain 1-60 messages with supported roles and stay within the configured content and body-size bounds. |
| Gemini route returns 429 | The provider reported a rate limit; wait or check the provider account/quota. |
| Drive sync reports an expired session | Sign in to Google Drive again. The app clears the cached access token after a 401. |
| Drive vault cannot decrypt | Unlock with the same vault passphrase used for that Drive vault. |
| Markdown folder sync does not run | Reconnect the folder or grant read/write permission in the browser. |

## Deployment and rollback

The deployment state is recorded in [Handover](HANDOVER.md). Before release, establish the hosting target, server-side secret location, access control for `/api/gemini/*`, production start command, health/readiness monitoring, and rollback procedure with the hosting owner. Verify the deployed revision and exercise a Gemini request without logging note contents or credentials.
