# Status

_Last updated: 2026-12-04_

## Where things stand

- Before 2026-12: all tools built, a pick-tool-first flow and the QR code tool added. 2026-12-03: tool audit done, 8 fixes pushed, deploy passed.
- 2026-12-04: QR code tool extended to match the user's favourite generator (commits 56213da..80efb1b, **not pushed**):
  - Content: text/link, Wi-Fi, email, phone number, SMS, contact (vCard), location (Google Maps link).
  - Colors: one color, linear or radial gradient, own colors for the eyes; every color contrast-checked.
  - Logo: None / Upload / Gallery (9 Lucide icons, any color, circle or outline margin), drawn over the whole code with a 1-module margin; default and max size 25%.
  - Design: 6 body shapes, 4 eye frames, 4 eye balls; alignment patterns drawn as small eyes. Error correction is automatic.
- 2026-12-04: app-wide: settings sections (one open at a time, animated); after a complete run the results replace Apply until a setting changes (Apply stays after a cancel or failure).
- 2026-12-04: Add margin became Add or remove margin (1ae15fd, a5e0fc4, **not pushed**): an Add/Remove switch with the same size settings; Remove crops, and its preview shows the whole image with the cut parts dimmed in gray, zoom and handles going by the cropped result. Checked in Chrome.
- /code-review findings fixed (80efb1b).
- 2026-12-04: "Back to ‹tool›" in the home page's ready bar (d69760d, **not pushed**): leaving a tool or using its results as input keeps it (images, settings, results); the button restores it without re-running, until the home images change. Checked in Chrome. Tests: 170 pass.
- 2026-12-04: the user scanned styled QR codes with a real phone: OK.

## Next steps

1. Push when the user says so (14 commits ahead: `git push origin main`, then `gh run watch`).
2. Maybe, if the user wants: a multi-step history (only the last tool left is kept), confirm/undo for Clear, keeping state across reloads.
3. Optional: test the live site on a phone (Safari): Remove background, a very large Scale, OCR, the section animation. Waiting on the user.

## Open questions

- None.

## Decision log

| Date       | Decision                                                                                                 | By                              |
| ---------- | -------------------------------------------------------------------------------------------------------- | ------------------------------- |
| 2026-12-03 | Check large canvases by trying them (any side over 4096 px), not by a fixed per-browser limit            | Claude                          |
| 2026-12-03 | Cap enlarged previews at `PROXY_SIDE` (1600 px), with details at most `DETAIL_PIXELS`                    | Claude                          |
| 2026-12-03 | Run the audit's checks in the user's Chrome through Claude in Chrome                                     | User                            |
| 2026-12-04 | No dynamic QR (statistics/editing) or file hosting: they need a server                                   | Claude, user agreed             |
| 2026-12-04 | Gallery of generic icons only, no brand logos                                                            | User                            |
| 2026-12-04 | ZXing (zxing-wasm, dev dep) is the reference reader for styled codes; diamond eye ball dropped (no scan) | Claude                          |
| 2026-12-04 | Logo max/default 25% of width (+28% with margin, before rounding): largest passing the worst-case sweep  | Claude                          |
| 2026-12-04 | Logo margin uses the background color (cut out when transparent), not always white                       | Claude                          |
| 2026-12-04 | Error correction automatic: M boosted, L for too-long texts, H with a logo                               | User asked, Claude chose levels |
| 2026-12-04 | Location codes as Google Maps links (geo: doesn't open from every phone camera)                          | Claude                          |
| 2026-12-04 | Results replace Apply only after a complete run; sections one open at a time                             | User                            |
| 2026-12-04 | Margin: Remove hides the color settings; size field renamed "Each side"; file suffix stays `-margin`     | Claude                          |
| 2026-12-04 | Margin: removing more than the image is an error, not a clamp to 1 px                                    | Claude                          |
| 2026-12-04 | Margin remove preview: whole image, cut parts under a gray veil, fitted to the cropped result            | User                            |
| 2026-12-04 | Back to tool: only the last tool kept; picking it from the list or Forward still opens it fresh          | User asked, Claude chose scope  |
