# Handover

## System

Z-Notes is a browser-based, local-first notebook PWA. The browser owns note storage and UI state. Users configure their own Gemini, OpenRouter, or Groq key in the encrypted local vault; the browser calls the selected provider directly. Optional integrations synchronize encrypted data with Google Drive or Markdown files with a user-selected local folder.

## Current state

Checked 2026-12-27 against the workspace, repository, and user-provided deployment screenshots.

| Item | State |
| --- | --- |
| Source | Public GitHub repository `engahmedassemm3377/Z-Note`, branch `main`. The per-user provider-key release is commit `17e97b8`; sync and re-publish this revision to update AI Studio. |
| Local verification | See [Testing](TESTING.md) for the checked commands and latest results. |
| Deployment | The user reports an AI Studio deployment and provided screenshots of the running app. Its URL and deployed source revision are not verified in this workspace. |
| Health/readiness | No dedicated liveness or readiness endpoint is implemented. Unknown `/api/*` routes return JSON 404; see [Architecture](ARCHITECTURE.md). |

## Open risks

1. The deployed app must be synced/re-published to receive the per-user Gemini key flow in this source. Its current revision is unknown.
2. Notes and attachment blobs in browser IndexedDB are not encrypted. Clearing browser site data can remove the local copy. Google Drive sync encrypts its file contents; details are in [Architecture](ARCHITECTURE.md).
3. Provider keys are in browser memory while the vault is unlocked and are sent directly to the provider. Users should configure provider-side key restrictions and quotas where available.
4. Deployment monitoring and rollback are outside the verified workspace; confirm them with the hosting owner before relying on them.
5. The provider preset list is a static application list, not a live price or quota check. Verify provider terms before relying on a model being free; see [Decisions](DECISIONS.md).

## Ownership boundaries

This workspace contains the React/Vite client, Express static/development server, IndexedDB persistence, browser-side encryption, and Google Drive and local-folder integration code. AI provider APIs, Firebase Authentication, and Google Drive are external services. The actual hosting account and deployed revision were not available for inspection.

## First-day path

1. Read [Architecture](ARCHITECTURE.md) and [Decisions](DECISIONS.md) before changing storage, encryption, or provider behavior.
2. Follow [Operations](OPERATIONS.md) to install, configure, and run the local app.
3. Run all checks listed in [Testing](TESTING.md).
4. Configure a provider key through the local vault UI; do not add user keys to deployment secrets.
5. Confirm the deployed revision and rollback procedure with the host; this workspace alone cannot establish either.
