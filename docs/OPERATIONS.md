# Operations

## Prerequisites and local setup

Checked 2026-12-24. The installed Vite 8 toolchain declares Node.js `^20.19.0 || >=22.12.0`; Node.js `24.22.3` was used for this workspace's verification. The production `start` script invokes `node server.ts`, so the selected runtime must also support direct TypeScript execution. The package manifest does not declare an overall Node engine requirement.

From the project root in PowerShell:

```powershell
npm install --legacy-peer-deps
```

AI provider credentials are not configured on the app server. Each user enters their own key in the app's **Vault → AI Keys** settings. Keys are encrypted in the local vault; model requests go directly from the browser to the provider. The Express server loads an optional local `.env` with `dotenv/config` for server settings such as `PORT`.

The legacy peer flag is needed with the current npm resolution: the manifest's direct `esbuild` range is `^0.25.0`, while the resolved Vite 8 release declares an optional esbuild peer range of `^0.27.0 || ^0.28.0`. Plain `npm install` failed with `ERESOLVE` in the checked workspace. Revisit the dependency ranges and lockfile instead of relying on this flag indefinitely.

The workspace contains `bun.lock`, but `package.json` does not declare a `packageManager`. Decide which lockfile is authoritative before the next dependency change; the npm command above was used to install this checked workspace.

## Run and verify

| Command | Effect |
| --- | --- |
| `npm run dev` | Starts Express with Vite middleware. The server defaults to port `3000`; set `PORT` to override. |
| `npm start` | Runs `node server.ts`. Build first; set `NODE_ENV=production` for Express to serve `dist`. |

Build and verification commands are listed in [Testing](TESTING.md).

The server listens on `0.0.0.0`, not only loopback. It serves the app and does not expose model-proxy routes or hold a shared provider key.

## Environment variables

| Name | Required | Actual use |
| --- | --- | --- |
| `PORT` | No | Express listen port; defaults to `3000`. |
| `NODE_ENV` | No | Only the exact value `production` selects static serving from `dist`; other values select Vite middleware. |
| `DISABLE_HMR` | No | `vite.config.ts` sets Vite HMR and file-watch behavior from this flag. `server.ts` also explicitly disables HMR/WebSockets in its middleware server. |

Firebase client configuration is read from `firebase-applet-config.json`. Do not copy its contents into docs or treat this client configuration as a provider credential.

## Secret and data handling

- Users enter Gemini, OpenRouter, and Groq keys in the app's vault. They are encrypted in IndexedDB and decrypted in memory while unlocked, then sent directly from the browser to the chosen provider.
- The optional Drive API key backup is encrypted with the vault key. Drive note and attachment payloads are encrypted before upload.
- Note text in IndexedDB and files in a connected local Markdown folder are not encrypted by the vault.
- Do not put a user's provider key in app-server environment variables or the frontend source.
- Never paste secret values into logs, issue text, or documentation.

## Operational checks and failures

No health/readiness endpoint is implemented. Unknown `/api/*` routes return JSON 404.

| Symptom | Source-backed interpretation / action |
| --- | --- |
| A provider cannot be selected in the assistant | Open Vault → AI Keys, enter that provider's key, and save the encrypted vault. |
| Gemini rejects a request | Use **Test Connection** in Vault → AI Keys. Check the user's key, selected model, and Google AI Studio project/key restrictions and quota. |
| A provider returns 429 | The provider reported a rate limit; wait or check the user's provider account and quota. |
| Drive sync reports an expired session | Sign in to Google Drive again. The app clears the cached access token after a 401. |
| Drive vault cannot decrypt | Unlock with the same vault passphrase used for that Drive vault. |
| Markdown folder sync does not run | Reconnect the folder or grant read/write permission in the browser. |

## Deployment and rollback

The deployment state is recorded in [Handover](HANDOVER.md). Before release, establish the hosting target, production start command, monitoring, and rollback procedure with the hosting owner. Provider keys are per-user app settings, not deployment secrets. Verify the deployed revision and test a provider request without logging note contents or credentials.
