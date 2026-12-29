# Architecture

One rule: **a thing exists in one place.**

| Path | What lives there |
| --- | --- |
| `src/tools/registry.ts` | Every tool (live and planned) as data. The app, per-tool HTML, sitemap and headers are all generated from it. Pure: no DOM, no React. |
| `src/tools/<engine>/` | One folder per engine: pure logic (`formats.ts`, `convert.ts`), a worker (`*.worker.ts`), a pool (`runner.ts`) and the UI (`*Tool.tsx`). |
| `src/lib/` | Shared logic with no JSX: `netmeter` (the "0 bytes uploaded" counter), `files` (download, zip, sizes). |
| `src/components/` | Shell, DropZone, TrustBadge. |
| `src/styles/` | `tokens` (roles, not hues) > `base` > `ui`. |
| `build/toolPages.ts` | Vite plugin: emits `/<slug>/index.html` (own title, description, canonical, JSON-LD), `sitemap.xml` and `_headers` (CSP, plus COOP/COEP only on `isolated` tools). |

## The hub (src/hub)
One screen does the job of every tool page: **drop anything, we detect it, we propose what to do with it.**
`Hub.tsx` owns the state; `dropped.ts` reads drops (folders walked) and pastes; `DropArea.tsx` is the drop target plus the window-wide drag overlay; `ChipDeck.tsx` draws the choices; `Privacy.tsx` is the plain-words privacy pill and its "how do we know" panel; `caps.ts` asks this browser what it can really do.

Data flow: files -> `lib/metadata.ts` (sniff by magic bytes, EXIF via exifr, alpha/animation facts from `lib/inspect.ts`) -> `lib/planner.ts` (pure: groups + actions, filtered by browser capabilities) -> chosen action -> `tools/image-convert` pool of workers.
Tool URLs (`/heic-to-jpg/`) are the same hub with an action preselected: matching files start converting as soon as they arrive.

## Remembering (src/lib/history.ts, prefs.ts)
- **Preferences** (quality, size, fill colour) live in `localStorage`.
- **Recent** keeps a small record per conversion in IndexedDB: names, formats, sizes, date, and a ~240px preview stored as raw bytes (Safari private mode cannot store Blobs). It never stores the files themselves; reconverting is cheap. Capped at 200 records, a few MB at most.
- **Crop & rotate** is always on the Stage (Edit view; Result shows the converted picture). It is per file (`Cropper.tsx`, geometry in `cropMath.ts`). The edit is stored as fractions of the turned picture, so it survives any preview size, and the converter (`edit.ts`) turns, crops, then shrinks.
- **Format** is chosen last, after the adjustments: images start with a smart default and one row of pills switches it.
- **Convert again** (the ↻ icon) reads the original through a remembered file handle on Chromium (no copy, one permission tap). Other browsers cannot keep a pointer, so the icon is not shown there.
- Users can remove one item or delete all. Private browsing simply forgets it.

## Adding things
- **Another image pair as its own URL:** one `pair(...)` line in `tools/registry.ts`. The hub already handles the conversion.
- **A new action for a file kind** (e.g. PDF to JPG): replace its `soon(...)` entry in `lib/planner.ts` with a real action, give it an engine under `src/tools/<engine>/`, and run it from `Hub.tsx`. Unavailable-in-this-browser and soon states already render.
- Heavy engines go in a worker and load their WASM lazily (see `heic-to/csp` in `convert.ts`).

## Copy rule
Plain words for non-technical people: "your device", "nothing is uploaded". Never "this device", "local", "client-side" or "bytes" in headline copy (the exact counter lives inside the privacy panel).

## The image pipeline
`sniff` (magic bytes, never the extension) -> decode (native `createImageBitmap` first, WASM only if native fails and the file is HEIC) -> optional resize -> canvas encode -> verify `blob.type`.
Safari returns a PNG when asked for WebP; `convert.ts` turns that into an error instead of a mislabeled file.

## Trust surface
- `connect-src 'self'` in the CSP is the real guarantee: the browser refuses requests to other origins.
- `lib/netmeter.ts` counts what this page and its workers send via fetch/XHR/beacon; the privacy panel shows it.
- Vite inlines nothing (`assetsInlineLimit: 0`) so the CSP never needs `data:`.
- Any engine or model asset must be same-origin (or a deliberately allow-listed host, see docs/engine-audit-spec.md and the HF discussion).

## Known gaps
- EXIF/ICC metadata is not kept in output (canvas); orientation is applied. A keep/strip choice is planned.
- Only image conversion runs; PDF, audio/video, archives and background removal are listed as "coming soon".
- Animated GIF/WebP become one still frame. SVG input is not supported (needs the main thread, not a worker).
- No service worker yet, so no offline claim.
- `SITE_URL` env var sets canonical/sitemap host (default is a placeholder).
