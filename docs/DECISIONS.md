# Decisions and constraints

These entries describe current implementation constraints and the consequences of changing them. They do not claim to be historical ADRs.

## Browser storage is the primary notebook

Notes, attachment blobs, the vault record, and session metadata are stored in IndexedDB. Google Drive and local-folder synchronization are optional integrations, not the primary database. Do not make successful note editing depend on either integration being configured.

## Local note storage and vault encryption are separate

The vault derives an AES-GCM key from a user passphrase and encrypts provider keys. Drive sync encrypts note and attachment payloads with the unlocked key. Local IndexedDB note records remain plaintext. Do not describe local notes as encrypted or make vault locking imply that local note content is protected.

## Gemini is proxied; BYOK providers are called in the browser

Gemini uses a server-side `GEMINI_API_KEY`; OpenRouter and Groq use encrypted local-vault keys and direct browser requests. Changing this boundary affects secret exposure, CORS/network behavior, and the server's quota risk.

## Gemini requests are stateless at the SDK call

Both Gemini generation paths pass `store: false`. Preserve that setting when changing the Interactions API request construction. It does not establish the data-retention policies of external services beyond this request option.

## Provider presets are not a live pricing guarantee

`src/types.ts` defines the selectable provider model presets, and `sanitizeFreeModelId` restricts saved selections to those IDs. The app does not query provider catalogs, pricing, or remaining quota. A preset label is application metadata, not proof that a provider will serve it free or within a particular quota.

## Drive token is ephemeral

`src/lib/driveAuth.ts` retains the Google Drive access token in module memory and clears it on sign-out. Persisting it would change the current credential-storage boundary and must be treated as a security change.

## Deployment access controls are external today

`server.ts` does not authenticate Gemini route callers or apply per-user rate limits. Public deployment requires network restriction or an explicit access-control and quota design; do not treat the request-size checks as protection against quota abuse.
