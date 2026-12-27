# Architecture

## Context

```text
Browser PWA
  |-- IndexedDB and localStorage
  |-- Gemini, OpenRouter, and Groq requests --------> provider APIs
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

The browser sends relevant note content and the selected provider key directly to that provider when an AI feature needs it. Keys are encrypted in the local vault at rest and available to browser code while the vault is unlocked. The app server does not proxy model requests or store a shared provider key.

Drive file contents are encrypted, but Drive file names and normal file metadata remain visible to Google. The current sync uses a `Z-Notes Vault` folder and encrypted file names such as `note_<id>.enc`, `att_<id>.enc`, `manifest.json.enc`, and `keys.enc`.

## Provider requests and application HTTP surface

The browser sends Gemini requests directly to Google's `generateContent` and `streamGenerateContent` endpoints, using the selected model and the user's key. OpenRouter and Groq requests also go directly to their provider APIs. Provider keys are not placed in request URLs.

The Express server has no provider API routes. Unknown `/api/*` paths return a JSON 404 rather than the SPA page.

## Integrations

- **Gemini:** The browser calls Google's Generative Language API directly with the selected model and the user's key.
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
| `server.ts` | Express development middleware and production static serving |
| `src/components/` | UI components, including the assistant and vault modals |

## Trust boundaries

- Provider keys are encrypted at rest by the vault, but are available in browser memory after unlock and are sent directly to the selected provider.
- Users should apply provider-side API-key restrictions and quota controls where available. The app does not proxy or protect provider credentials from code running in the user's browser.
- Browser-local note data is not protected by the vault encryption. The vault encrypts provider keys and the optional Drive copy, not IndexedDB note records.
