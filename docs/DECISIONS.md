# Decisions and constraints

These entries describe current implementation constraints and the consequences of changing them. They do not claim to be historical ADRs.

## Browser storage is the primary notebook

Notes, attachment blobs, the vault record, and session metadata are stored in IndexedDB. Google Drive and local-folder synchronization are optional integrations, not the primary database. Do not make successful note editing depend on either integration being configured.

## Local note storage and vault encryption are separate

The vault derives an AES-GCM key from a user passphrase and encrypts provider keys. Drive sync encrypts note and attachment payloads with the unlocked key. Local IndexedDB note records remain plaintext. Do not describe local notes as encrypted or make vault locking imply that local note content is protected.

## Users supply keys for every AI provider

Gemini, OpenRouter, and Groq use keys entered by the user, encrypted in the local vault, and sent directly from the browser to the selected provider. This avoids a shared application-host key and unauthenticated quota-consuming proxy. Keys are available to browser code while the vault is unlocked; users should apply provider-side key restrictions and quota controls where available.

The assistant's provider and model controls use the saved provider presets. A provider cannot be selected until its key is saved; when a key is missing, the UI opens the vault to configure it.

## Provider presets are not a live pricing guarantee

`src/types.ts` defines the selectable provider model presets, and `sanitizeFreeModelId` restricts saved selections to those IDs. The app does not query provider catalogs, pricing, or remaining quota. A preset label is application metadata, not proof that a provider will serve it free or within a particular quota.

## Drive token is ephemeral

`src/lib/driveAuth.ts` retains the Google Drive access token in module memory and clears it on sign-out. Persisting it would change the current credential-storage boundary and must be treated as a security change.

## The app host does not own provider quota

The app server serves the frontend and does not proxy model calls. Each user's provider account, API key, model availability, rate limits, and charges remain governed by that provider.
