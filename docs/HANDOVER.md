# Handover

## System

Z-Notes is a browser-based, local-first notebook PWA. The browser owns note storage and UI state. An Express server proxies Gemini requests; the browser can also call OpenRouter or Groq directly using keys from the local encrypted vault. Optional integrations synchronize encrypted data with Google Drive or Markdown files with a user-selected local folder.

## Current state

Checked 2026-12-24 against the workspace files.

| Item | State |
| --- | --- |
| Source snapshot | `z-notes.zip` was extracted into this workspace. No Git metadata is present, so branch, commit, and default-branch status are unknown. |
| Local verification | See [Testing](TESTING.md) for the checked commands and latest results. |
| Deployment | Not verified. The workspace contains an AI Studio project reference, but no deployment manifest, live runtime URL, release revision, or rollback procedure was verified. |
| Health/readiness | No dedicated liveness or readiness endpoint is implemented. `/api/gemini/status` reports Gemini configuration only; see [Architecture](ARCHITECTURE.md). |

## Open risks

1. The Gemini routes have no caller authentication or rate limiting. If the server is network-accessible, callers can consume the configured Gemini quota. Restrict access or add abuse controls before public exposure; see [Architecture](ARCHITECTURE.md).
2. Notes and attachment blobs in browser IndexedDB are not encrypted. Clearing browser site data can remove the local copy. Google Drive sync encrypts its file contents; details are in [Architecture](ARCHITECTURE.md).
3. Deployment, production secret provisioning, and rollback are outside the verified workspace. Confirm them with the hosting owner before treating this snapshot as deployed; see [Operations](OPERATIONS.md).
4. Automated coverage is limited to provider credential resolution. Drive, browser storage, UI flows, and live model calls have no project tests in this snapshot; see [Testing](TESTING.md).
5. The provider preset list is a static application list, not a live price or quota check. Verify provider terms before relying on a model being free; see [Decisions](DECISIONS.md).

## Ownership boundaries

This workspace contains the React/Vite client, Express Gemini proxy, IndexedDB persistence, browser-side encryption, and Google Drive and local-folder integration code. Firebase Authentication and the Google Drive API are external services. The actual hosting account and its deployment configuration were not available for inspection.

## First-day path

1. Read [Architecture](ARCHITECTURE.md) and [Decisions](DECISIONS.md) before changing storage, encryption, or provider behavior.
2. Follow [Operations](OPERATIONS.md) to install, configure, and run the local app.
3. Run all checks listed in [Testing](TESTING.md).
4. Do not expose the Gemini proxy publicly until its access and quota controls are addressed.
5. Confirm the deployed revision and rollback procedure with the host; this workspace alone cannot establish either.
