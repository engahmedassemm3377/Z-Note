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

- server Gemini availability without an unlocked vault;
- withholding personal keys while the vault is locked;
- use of the selected provider and its saved model, including key trimming;
- fallback to a provider default when a saved model is outside the allowlist;
- fallback priority across OpenRouter, Groq, and server Gemini.

On 2026-12-24, all seven test cases passed, `npm run lint` passed, and `npm run build` completed. The build emitted Vite's warning that the main JavaScript chunk exceeds 500 kB after minification.

## Gaps

There are no project tests for React interactions, IndexedDB persistence, vault encryption, Drive API behavior, local-folder permissions/merge behavior, or Gemini HTTP validation/streaming. No CI workflow was present in the inspected workspace. A passing resolver test does not establish that any live provider credentials or deployed integration work.

For changes to an external boundary, add focused coverage for the caller-visible behavior and use a controlled local test service or a documented manual integration check. Do not use production credentials in automated tests.
