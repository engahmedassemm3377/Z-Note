# Architecture

## Context

```text
Browser PWA
  |-- IndexedDB and localStorage
  |-- Gemini requests --> Express server --> Google Gemini API
  |-- OpenRouter and Groq requests ----------------> provider APIs
  |-- Firebase Authentication --> Google Drive API
  `-- File System Access API --> user-selected Markdown folder
```

## Runtime

- `src/main.tsx` mounts the React application and registers the service worker only in production builds.
- `src/App.tsx` is the UI orchestration point: it hydrates IndexedDB, resolves active provider credentials, and connects note, vault, Drive, and local-folder workflows.
- `server.ts` starts Express. In development it serves Vite middleware; when `NODE_ENV` is exactly `production`, it serves `dist` if that directory exists.
- `npm run dev` runs `tsx server.ts`. The server listens on `0.0.0.0`; `PORT` defaults to `3000`.
- `npm run build` produces the Vite/PWA output in `dist`. The PWA plugin is disabled in Vite dev options; production client startup registers the service worker.

## Data ownership and storage

| Data | Location | Protection in this code |
| --- | --- | --- |
| Notes and chat session | IndexedDB database `cove_notebook_db` | Stored as application records; note text is not encrypted locally |
| Attachment blobs | IndexedDB `attachments` store | Stored as blobs; not encrypted locally |
| Vault verifier and encrypted provider keys | IndexedDB `vault` store | PBKDF2-derived AES-GCM vault key; decrypted key values are held in application memory while unlocked |
| Theme and grid/list preference | `localStorage` keys `cove_theme` and `cove_view` | Browser origin storage |
| Google Drive OAuth access token | JavaScript memory in `src/lib/driveAuth.ts` | Not persisted to localStorage or sessionStorage |
| Drive note, attachment, manifest, and optional key-backup contents | User's Google Drive vault | AES-GCM encrypted before upload |
| Local Markdown mirror | User-selected folder | Plain Markdown and attachment files |

The browser sends relevant note content to the selected AI provider when an AI feature needs it. Gemini requests go through `server.ts`; OpenRouter and Groq requests originate in the browser. Gemini Interactions requests set `store: false`, and the server's timing logs do not include request text or API-key values. This is not a claim about provider-side retention outside the request's `store` setting.

Drive file contents are encrypted, but Drive file names and normal file metadata remain visible to Google. The current sync uses a `Z-Notes Vault` folder and encrypted file names such as `note_<id>.enc`, `att_<id>.enc`, `manifest.json.enc`, and `keys.enc`.

## Gemini HTTP surface

All routes below are implemented in `server.ts`. There is no authentication middleware or rate limiter on these routes. The JSON parser limit is 1 MB; message validation allows at most 60 messages and 180,000 combined content characters, with `system`, `user`, and `assistant` roles.

| Method and path | Behavior |
| --- | --- |
| `GET /api/gemini/status` | Returns `{ configured, defaultModel }`, with the current default `gemini-3.5-flash-lite`. It is a configuration check, not a process-health check. |
| `POST /api/gemini/generate` | Accepts `messages` plus optional `model`, `jsonMode`, and `thinkingLevel`. Returns `{ text, model }`; missing server key returns 503, invalid messages return 400. |
| `POST /api/gemini/stream` | Accepts `messages` plus optional `model` and `thinkingLevel`. Streams text as server-sent events and terminates with `[DONE]`. Errors after streaming headers are sent as an SSE `error` field. |
| Other `/api/*` paths | Return JSON 404 rather than the SPA page. |

The server maps known older Gemini model identifiers to the default `gemini-3.5-flash-lite`; unrecognized identifiers also resolve to that default. `GEMINI_API_KEY` is read only by the server. See [Operations](OPERATIONS.md) for configuration.

## Integrations

- **Gemini:** The browser uses the same-origin `/api/gemini/*` server routes. The status response only indicates whether the server key is configured.
- **OpenRouter and Groq:** The browser sends OpenAI-compatible chat requests directly to their provider APIs with the selected key.
- **Google Drive:** `src/lib/driveAuth.ts` signs in using Firebase Authentication and requests the `drive.file` scope. `src/lib/driveSync.ts` encrypts notes, attachments, and the manifest with the unlocked vault key. Sync conflicts are returned to the UI for user selection.
- **Local folder:** `src/lib/localFolder.ts` uses the browser File System Access API when available. Sync imports newer Markdown files by note ID and mirrors non-trashed notes and attachments back to the selected folder.

## Module map

| Path | Responsibility |
| --- | --- |
| `src/App.tsx` | Application orchestration and cross-feature state |
| `src/types.ts` | Note, vault, provider, and sync types and provider presets |
| `src/lib/db.ts` | IndexedDB stores for notes, attachments, vault, and metadata |
| `src/lib/crypto.ts` | Browser Web Crypto helpers for vault and Drive payloads |
| `src/lib/aiProviders.ts` | Provider requests, chat prompts, retrieval, and provider resolution |
| `src/lib/driveAuth.ts`, `src/lib/driveSync.ts` | Google sign-in and Drive sync |
| `src/lib/localFolder.ts`, `src/lib/markdown.ts` | Markdown serialization/import and local-folder sync |
| `server.ts` | Express Gemini proxy and production static serving |
| `src/components/` | UI components, including the assistant and vault modals |

## Trust boundaries

- Treat `/api/gemini/*` as public unless the deployment network restricts it. Request-size and message validation do not provide caller identity or quota protection.
- Local API keys are encrypted at rest by the vault, but are available in browser memory after unlock and are sent directly to OpenRouter or Groq.
- The Gemini server key must remain in server environment configuration; never place it in a frontend build variable or browser storage.
- Browser-local note data is not protected by the vault encryption. The vault encrypts provider keys and the optional Drive copy, not IndexedDB note records.
