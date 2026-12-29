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

## PDF (src/hub/PdfBench.tsx, src/tools/pdf)
Same flow as images: any PDF in a drop (or pictures sent via "Put these pictures in one PDF") swaps the workbench for `PdfBench`, lazy-loaded so the main bundle stays small. It reuses the image pieces: `StageFrame`/`Stats`/`ToolGroup` (`src/ui/Stage.tsx`), `FileList`, `Panel`/`Step`, `Segmented`. A switcher on the stage picks the view (Pages, Split, Pictures); the panel's Format (PDF, JPG, PNG) and Adjust steps only show what applies to that view and file (a one-page PDF has no Split).
`ops.ts` is pure pdf-lib (merge, pick/reorder/turn pages, ranges, page placement; unit-tested). `compress.ts` squeezes the pictures inside a PDF (JPEG, and large RGB/grey Flate ones) with the browser's canvas and swaps them in place, so text stays sharp and searchable; it is the Quality slider in Adjust whenever the output is a PDF (Pages or Join), live like photo quality, and the stats tile shows before → after. It does not yet aim for a target size, rasterise scans, or touch fonts. `render.ts` is PDF.js (page thumbnails, page to picture, finding embedded pictures). PDF.js assets (wasm, fonts, cmaps) are copied to `public/pdfjs` so CSP `connect-src 'self'` still holds. Pictures going into a PDF pass through the image pool first so EXIF turns are applied.
Tool URLs (`/merge-pdf/`, `/split-pdf/`, ...) are the same bench with `tool.action` preselected.

## Video to GIF (src/hub/GifBench.tsx, src/tools/video-gif)
A drop of only videos (or a `/mp4-to-gif/`-style tool page, or the GIF chip) opens `GifBench`, lazy-loaded. Choices are settings (`settings.ts`: trim, width, frame rate, colours, detail, dither, speed, repeat; width capped at 720 px) and three one-tap presets. Editing is the same screen as for photos: the photo `Cropper` wraps the playing video (shape, turn, reset under it), and its turn and crop (`settings.edit`) go straight to Mediabunny's `rotation` and `crop` sink options, so the width is measured against the cropped picture. Any change re-renders after 500 ms in a fresh worker (`runner.ts`), and a newer change ends the older worker.
The pipeline (`render.ts`): Mediabunny decodes frames with the browser's WebCodecs decoder (colours match a normal player, rotation applied, no codec to ship) -> pass 1 builds one palette for the whole clip from ~24 frames (`quantize.ts`: median cut over a 6-bit histogram plus k-means rounds) -> pass 2 maps each frame (4x4 ordered dither, same pattern every frame) and `gif.ts` writes only the rectangle that changed, with an unchanged-pixel slot and a tolerance ("Detail"). Identical frames just lengthen the previous one; delays are never under 2 cs because viewers treat less as 10.
Needs `VideoDecoder` (Chrome, Edge, Safari 16.4+, Firefox 130+); the planner shows the action as unavailable otherwise. A video the browser cannot decode (e.g. HEVC on some Chromium builds) is reported in plain words. Why this and not ffmpeg.wasm: `docs/spikes/video-to-gif/RESULTS.md`. ffmpeg.wasm remains the planned "best quality" and exotic-format fallback (GPL core decision pending).

## The top of the stage (src/hub/FileBar.tsx)
Photos, PDFs and videos share one header (`FileBar` inside `StageFrame`): the open file's picture, its name, one quiet line of facts (`Stats`), and at the right the view switch, "add files" and "remove". With several files a row of small pictures above it switches between them (names are not repeated). Format, size and dimensions are said once, in the facts line, never again on a file card. The panel on the right is only for settings. Finishing is `DownloadBar` (src/hub/DownloadBar.tsx), under the picture, the same for all three: what you will get (before → after, or what is happening) on the left, the one dark button on the right; on phones it is pinned to the bottom of the screen. The header facts never repeat that comparison.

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
No reassurance lines like "Made on your device. Nothing was uploaded." under results or buttons. Privacy is said once, in the privacy pill and its panel, and never repeated.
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
- Images, PDFs and video to GIF run; audio, archives and background removal are listed as "coming soon".
- Video to GIF: no text overlays yet. Videos the browser cannot decode (no ffmpeg fallback yet) are refused. Every setting change re-renders the whole GIF, so very long or large clips make the live update slow. Not tested on real phone footage or in Firefox yet.
- PDF: password-protected files are refused (no unlock yet). PDF tools run on the main thread (pdf-lib), so a very large PDF can make the page stutter. Extracted pictures are re-encoded (JPG/PNG), not the original embedded bytes.
- Animated GIF/WebP become one still frame. SVG input is not supported (needs the main thread, not a worker).
- No service worker yet, so no offline claim.
- `SITE_URL` env var sets canonical/sitemap host (default is a placeholder).
