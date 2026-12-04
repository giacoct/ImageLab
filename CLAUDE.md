# ImageLab

Image tools whose results can be downloaded or used as the input of another tool, running entirely in the browser: a static Svelte 5 + TypeScript site on GitHub Pages, no backend. What it does is in `README.md`; how it's built is below and in each module's header comment.

## Commands

```bash
npm run dev       # http://localhost:4200
npm run check     # prettier --check, svelte-check, all tests: run after every change
npm run build     # svelte-check + vite build → dist/
npx vitest run --project unit      # pure tests (src/core), Node, fast
npx vitest run --project browser   # engine tests (src/engine), headless Chromium
npx vitest run --project e2e       # the built site in Chromium, as a user would (e2e/); builds it itself
npx vitest run src/core/zip.test.ts  # one file
npm run format    # prettier --write .
```

## Layout

`src/`, each layer importing only from the ones above it (the engine's pipeline also runs the ops):

- `core/`: pure logic (geometry, pixels, params, metadata, EXIF and color profiles, ZIP, QR codes: `qr.ts` modules, `qr-content.ts` texts, `qr-draw.ts` shapes and SVG, `qr-icons.ts`…), no DOM; unit-tested in Node.
- `engine/`: decoding, encoding and canvas primitives, the worker pipeline (`pipeline.ts`, `worker.ts`), its main-thread client (`client.ts`) and the GPU live preview (`live.ts`); browser-tested.
- `ops/`: one file per tool, each an `Op` (`op.ts`) with a settings schema (a tool with many settings groups them in `section`s, shown one open at a time) and a `run`; a create tool (QR code) makes its image from its settings alone, with no images in. `index.ts` lists them in display order. `models/` holds the upscaler's ONNX model (patched, see `upscale.ts`).
- `app/`: app state (`session.svelte.ts`), routing (`#/<tool id>`), previews, file picking, downloads, the share sheet (`share.ts`) and the service worker (`service.ts`; `public/service-worker.js` keeps the build's files for offline use, listed by `vite.config.ts`, isolates the app for threads and receives shares).
- `ui/`: Svelte components; `tools.ts` gives each tool its icon and color, `icons.ts` maps the icon names settings use (`ChoiceOption.icon`) to components.

`e2e/` tests the built site end to end, served as GitHub Pages serves it (`setup.ts`). QR codes are scanned in the browser tests with ZXing (`zxing-wasm`, the reference reader: jsQR is stricter than phones about styled eyes).

Adding a tool: a file in `src/ops/`, its entry in `ops/index.ts` and `ui/tools.ts`, a line in `README.md`.

## Rules

- Always commit, push when told to. "Commit" means: `npm run check` passes commit. "Push" means `git push origin main`, then watch the deploy (`gh run watch`).
- Conventional commits (`feat:`, `fix:`, `refactor:`, `docs:`, `ci:`, ...), one per coherent change.
- Feature-oriented: tools are the core of ImageLab, prefer a simple and clean design that is reliable, efficient and pleasant to use.
- Security: the built page has a content policy (`CONTENT_POLICY` in `vite.config.ts`, the frame rule in the service worker): only the app's own files, nothing sent elsewhere, no `eval`. The e2e tests fail on any violation; check tools the e2e tests don't cover (Upscale, OCR, AVIF, HEIC, SVG) in a build (`npx vite preview`) when changing what they load. CI installs without install scripts.
- Check UI changes in a real browser (`npm run dev`, then http://localhost:4200), not only with tests.
- Keep `README.md` and `CLAUDE.md` in step with the code, in the same commit.
