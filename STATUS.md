# Status

_Last updated: 2026-12-03_

## Where things stand

- Before 2026-12: all tools built. A pick-tool-first flow (c70c605) and the QR code tool (e7d2821) were added.
- 2026-12-03: the tool audit is done. Every tool was swept in Chrome with one photo, and all produce correct results. The 8 fixes were pushed (37dedb4..d285cf0), and the deploy passed:
  - Remove background now detects the background when images are loaded into it.
  - Canvases past the browser's limits now give a "Too large" error instead of a blank image.
  - Upscale rounding is fixed.
  - Tools that enlarge the image are previewed at the result's size (`MapOp.size`).
  - ws was updated, and `npm audit` is clean.
  - The HEIC decoder and the SVG tracer retry loading after a failure.
  - OCR works on the dev server, and its errors now say what went wrong.
- Tests: 144 unit/browser tests and 8 e2e tests pass.

## Next steps

1. Nothing is pending. Wait for the user's next feature request or bug report.
2. Optional: test the live site on a phone (Safari) after the audit fixes: Remove background, a very large Scale, OCR. This is waiting on the user.

## Open questions

- None.

## Decision log

| Date       | Decision                                                                                      | By     |
| ---------- | --------------------------------------------------------------------------------------------- | ------ |
| 2026-12-03 | Check large canvases by trying them (any side over 4096 px), not by a fixed per-browser limit | Claude |
| 2026-12-03 | Cap enlarged previews at `PROXY_SIDE` (1600 px), with details at most `DETAIL_PIXELS`         | Claude |
| 2026-12-03 | Run the audit's checks in the user's Chrome through Claude in Chrome                          | User   |
