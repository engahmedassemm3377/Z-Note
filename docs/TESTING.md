# Testing

## Commands

Run from the project root after installing dependencies; setup details are in [Operations](OPERATIONS.md).

```powershell
npm test
npm run lint
npm run build
```

`npm test` runs `tsx --test src/lib/aiProviders.test.ts`. The suite is offline and does not call provider APIs. `npm run lint` is the TypeScript no-emit check, and `npm run build` creates the Vite/PWA production output.

## Verified coverage

`src/lib/aiProviders.test.ts` covers:

- withholding provider keys while the vault is locked;
- use of the selected provider and its saved model, including key trimming;
- Gemini key selection without a host-provided credential;
- direct Gemini API-key delivery in a header instead of the URL;
- Gemini streaming request format and system/assistant role mapping;
- fallback to a provider default when a saved model is outside the allowlist;
- fallback priority across configured OpenRouter, Groq, and Gemini keys.

On 2026-12-27, all eleven test cases passed, `npm run lint` passed, and `npm run build` completed. The build emitted Vite's warning that the main JavaScript chunk exceeds 500 kB after minification.

## Gaps

There are no project tests for React interactions, IndexedDB persistence, vault encryption, Drive API behavior, local-folder permissions/merge behavior, or live provider API access. The Gemini network boundary is tested with a controlled fetch response, not production credentials. No CI workflow was present in the inspected workspace.

For changes to an external boundary, add focused coverage for the caller-visible behavior and use a controlled local test service or a documented manual integration check. Do not use production credentials in automated tests.
