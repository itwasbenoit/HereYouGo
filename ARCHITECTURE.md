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

## One pattern for choosing
Everywhere, what you get is picked with grouped pill rows (`Segmented`): pictures (Each picture / All in one file), video (Video / Sound only). No cards, no per-format captions. Where you came from is a breadcrumb (`BenchCrumb`) above the whole bench, with what was left out, never inside a card.

## The hub (src/hub)
One screen does the job of every tool page: **drop anything, we detect it, we propose what to do with it.**
`Hub.tsx` owns the state; `dropped.ts` reads drops (folders walked) and pastes; `DropArea.tsx` is the drop target plus the window-wide drag overlay; `FormatPicker.tsx` and `GroupFormat.tsx` draw the formats (the same grouped pill rows for pictures, video and sound; there are no cards); `Privacy.tsx` is the plain-words privacy pill and its "how do we know" panel; `caps.ts` asks this browser what it can really do.

Data flow: files -> `lib/metadata.ts` (sniff by magic bytes, EXIF via exifr, alpha/animation facts from `lib/inspect.ts`) -> `lib/planner.ts` (pure: groups + actions, filtered by browser capabilities) -> chosen action -> `tools/image-convert` pool of workers.
Tool URLs (`/heic-to-jpg/`) are the same hub with an action preselected: matching files start converting as soon as they arrive.

## Many pictures, one file (src/hub/combine, src/tools/image-gif)
PDF and GIF sit in the photo workbench's Format row next to JPG, PNG and WebP, so pictures turn into one PDF or one GIF **in place**: same stage, same per-picture turn and crop, same file strip. The one idea: an output is either *one file per picture* (`to`) or *all pictures in one file* (`Action.combine`, `'pdf' | 'gif'`, set in `lib/planner.ts`). `Hub` holds `combineKind`; `FormatPicker` emits a `Pick` (`{to}` or `{combine}`).
- `useCombine.ts` is the engine room. It prepares each picture once through the image pool (turn and crop applied, cached per file and settings), then builds the file. PDF is cheap, so it is live like photos (debounced); GIF is slow, so it starts on a button, a change afterwards only marks it out of date, and Cancel ends its worker. Going into PDF/GIF drops the single-file results, coming back remakes them.
- `CombinePanel.tsx` is the panel (Order: drag or arrows, then Adjust). `Stage` takes a `combined` prop so the Result view shows the real PDF (read back with PDF.js, `PdfPreview.tsx`, lazy) or the GIF.
- `tools/image-gif/` is the picture source for the GIF encoder (`settings.ts` pure and tested, `render.ts` + worker + runner). The encoder itself is `tools/video-gif/encode.ts`: pixels in, GIF out, shared with video. Anything that can yield frames (PDF pages next) can use it.
- Tool pages `/images-to-pdf/`, `/jpg-to-pdf/`, `/png-to-pdf/`, `/images-to-gif/`, `/jpg-to-gif/`, `/png-to-gif/` are the photo workbench with `tool.combine` preselected.

## SVG in and out (src/tools/image-convert/svg.ts, src/tools/image-svg)

- **In:** SVG is text, sniffed by `formats.ts` (`<svg` is the first real tag). `lib/metadata.ts` draws it once to a transparent PNG on the main thread (`svg.ts`: a 1024 to 4096 px long side, an explicit size and viewBox, loaded through `<img>` so no script runs and nothing is fetched). The item's file becomes that PNG, so crop, resize, PDF and the AI tools work unchanged. Enlarging past 100% is AI on the PNG, not a fresh vector render.
- **Out, tracing:** SVG is an output format beside JPG, PNG and WebP. `convertImage` takes the canvas it already made (so turn, crop and size apply) and `image-svg/trace.ts` hands its pixels to VTracer (`@visioncortex/vtracer` 1.0.0, MIT OR Apache-2.0), a 700 KB WebAssembly file fetched on first use (`vendor/vtracer.ts` is the package's generated loader with the Node `fs` part swapped for `fetch`). What happens to the pixels is pure and tested: `prepare.ts` (see-through made all-or-nothing, a palette from flat areas and snapping to it, grey levels, Otsu, uneven-light detection, upscaling) and `pipeline.ts` (`traceRgba`: per look, which tracer options). `settings.ts` holds the choices (four looks, detail, corners, colours, threshold, lighting, clear background). Pictures over 1800 px are traced at 1800 and the SVG is scaled back. Size > 100% is off for SVG output. The defaults come from a benchmark: `docs/tracing-benchmark.md`, `scripts/trace-bench/`.
- **Out, optimizing:** an SVG going to SVG is not traced. `Item.orig` keeps the file as it came (`file` is its PNG), and `optimize.ts` runs SVGO on it (loaded on first use, about 160 KB gzipped): lossless to the eye, scripts removed, the original returned if nothing got smaller. Turn, crop and size do not apply.

## Markdown and text to PDF (src/hub/TextBench.tsx, src/tools/text-pdf)
- **Detecting:** text has no signature, so `kinds.detectText` lets the name (`.md`, `.markdown`, `.txt`) decide and the bytes agree (no NUL bytes, mostly printable). `read.ts` decodes UTF-8, UTF-16 with a BOM, else Windows-1252.
- **Parsing:** `blocks.ts` turns Markdown (`marked`, GFM) into our own small block model: headings, paragraphs, lists (nested, tasks), quotes, code, tables, rules. Raw HTML is never rendered (tags dropped, words kept), only http(s) and mailto links stay links, pictures are not placed (counted and said). Plain text is one block that keeps every line.
- **Layout:** `layout.ts` is pure: blocks and a `Metrics` (how wide is this text) in, pages of drawing ops out (text, rect, rule, link), y counting down from the top. Greedy line breaking, long words cut, no widows or orphans, headings kept with what follows, code and quote backgrounds continue across pages, table header repeated, column widths by `fitColumns`. Tested with made-up widths.
- **Fonts:** `fonts/` ships Inter, Source Serif 4 and JetBrains Mono (SIL OFL, licences beside them) as WOFF, served from our own origin and fetched on first use. They are stripped of GSUB/GPOS/kerning on purpose: pdf-lib draws glyph ids with their plain advances, so what we measure is exactly what is drawn, and shaping is off the hot path (700 pages in about a second). Other alphabets come from Inter's Latin Extended, Cyrillic, Greek and Vietnamese files, fetched only when the text has them. Characters no font has (CJK, Arabic, most emoji) are left out and listed to the person; a few arrows and ticks are swapped for plain ones. WOFF2 is not used: fontkit's subsetter fails on some WOFF2 glyphs.
- **Output:** `build.ts` embeds subset fonts with pdf-lib + fontkit and writes text as real text (selectable, searchable, links clickable). The preview is that same PDF drawn by PDF.js, so what you see is what you get.

## Slow jobs (src/lib/jobs.ts, src/hub/useJobs.ts)
Video, sound and GIF (and pictures to GIF) all start on a button and run in a worker. `JobBoard` is the one place that knows a job's life: a job per id with progress, cancel (ends the worker), failure in plain words, the result with the settings key it was made from (`fresh` becomes false when they change), object-URL release when a result is replaced or dropped, and an optional screen wake lock. Framework-free and unit-tested; `useJobs` is the thin React wrapper. A bench gives it a `work(ctx)` function and keeps only its own settings. PDF and photos are the other kind (cheap, live while you edit) and do not use it.

## Shared pieces (one copy each)
`lib/names.ts` (base names, padding, clock), `lib/workerRun.ts` (one worker, one run, cancel; every runner is a few lines on top of it), `hub/Fields.tsx` (size, colours, fill colour, GIF look: colours, flicker, dither), `hub/reorder.ts` (drag to reorder), `hub/useWindowDrop.ts`, `hub/Header.tsx`, `hub/ToolsList.tsx`, `tools/pdf/pictures.ts` (a picture ready for a PDF, page sizes).

## PDF (src/hub/PdfBench.tsx, src/tools/pdf)
Any PDF in a drop (alone or with pictures to join) swaps the workbench for `PdfBench`, lazy-loaded so the main bundle stays small. Pictures alone never go here: they use the combine flow above. It reuses the image pieces: `StageFrame`/`Stats`/`ToolGroup` (`src/ui/Stage.tsx`), `FileList`, `Panel`/`Step`, `Segmented`. A switcher on the stage picks the view (Pages, Split, Pictures); the panel's Format (PDF, JPG, PNG) and Adjust steps only show what applies to that view and file (a one-page PDF has no Split).
`ops.ts` is pure pdf-lib (merge, pick/reorder/turn pages, ranges, page placement; unit-tested). `compress.ts` squeezes the pictures inside a PDF (JPEG, and large RGB/grey Flate ones) with the browser's canvas and swaps them in place, so text stays sharp and searchable; it is the Quality slider in Adjust whenever the output is a PDF (Pages or Join), live like photo quality, and the stats tile shows before → after. It does not yet aim for a target size, rasterise scans, or touch fonts. `render.ts` is PDF.js (page thumbnails, page to picture, finding embedded pictures). PDF.js assets (wasm, fonts, cmaps) are copied to `public/pdfjs` so CSP `connect-src 'self'` still holds. Pictures going into a PDF pass through the image pool first (`pictures.ts`) so EXIF turns are applied.
Tool URLs (`/merge-pdf/`, `/split-pdf/`, ...) are the same bench with `tool.action` preselected.

## Video to GIF (src/hub/GifBench.tsx, src/tools/video-gif)
A drop of only videos (or a `/mp4-to-gif/`-style tool page, or the GIF pill) opens `GifBench`, lazy-loaded. Choices are settings (`settings.ts`: trim, width, frame rate, colours, detail, dither, speed, repeat; width capped at 720 px) and three one-tap presets. Editing is the same screen as for photos: the photo `Cropper` wraps the playing video (shape, turn, reset under it), and its turn and crop (`settings.edit`) go straight to Mediabunny's `rotation` and `crop` sink options, so the width is measured against the cropped picture. Making the GIF is slow work, so it starts on the "Make GIF" button, never while choosing (photos stay live). Each run is a fresh worker (`runner.ts`); a change after a result marks it out of date and the button goes back to "Make GIF"; Cancel ends the worker.
The pipeline (`render.ts`): Mediabunny decodes frames with the browser's WebCodecs decoder (colours match a normal player, rotation applied, no codec to ship) -> pass 1 builds one palette for the whole clip from ~24 frames (`quantize.ts`: median cut over a 6-bit histogram plus k-means rounds) -> pass 2 maps each frame (4x4 ordered dither, same pattern every frame) and `gif.ts` writes only the rectangle that changed, with an unchanged-pixel slot and a tolerance ("Detail"). Identical frames just lengthen the previous one; delays are never under 2 cs because viewers treat less as 10.
Needs `VideoDecoder` (Chrome, Edge, Safari 16.4+, Firefox 130+); the planner shows the action as unavailable otherwise. A video the browser cannot decode (e.g. HEVC on some Chromium builds) is reported in plain words. Chosen over ffmpeg.wasm (34 MB, GPL core) for size and licence. ffmpeg.wasm remains the planned "best quality" and exotic-format fallback (GPL core decision pending).

## Video and sound (src/hub/MediaBench.tsx, src/tools/media)
A video or sound file picked from the Format pills (MP4, MP3...), or opened by a tool page (`/compress-video/`, `/mov-to-mp4/`, `/mp4-to-mp3/`, `/extract-audio/`, `/wav-to-mp3/`...; `tool.media` is what starts selected), opens `MediaBench`, lazy-loaded. A drop of only sound files opens it straight away. It makes MP4 (H.264) or WebM (VP9), or M4A, MP3 or WAV, with a trim, a picture size (never above the source), a quality (Small, Balanced, High, Keep) and keeping or removing the sound. `settings.ts` is pure and tested (bitrates, size guess, even dimensions); `convert.ts` is Mediabunny's `Conversion` in a worker (`convert.worker.ts`, `runner.ts`, one worker per run, cancel ends the worker).
- **Keep** copies the picture or sound without re-encoding when the container allows it (fast, lossless); a trim then cuts at key frames and the panel says so. Any other quality, or a smaller picture, re-encodes with the browser's own WebCodecs encoders. The panel only offers formats `canEncodeVideo/Audio` accepts here (Chromium cannot make HEVC; M4A from a non-AAC source needs an AAC encoder). MP3 is a small WASM encoder (`@mediabunny/mp3-encoder`) loaded only when asked.
- **Nothing is converted until the person taps the button** ("Convert to MP4", or "Save MP4…" when the result is big): a long job should be a choice, and video, GIF and sound share this. Photos stay live. After a result, any change brings the button back. Progress, cancel and a screen wake lock are shown for the whole job. The formats sit at the end of the panel in two rows (Video: MP4, WebM, GIF; Sound only: MP3, M4A, WAV); GIF is its own workbench and the pills switch between them.
- **Memory.** Input is read in slices and frames are handled one by one, so a 3 GB input uses a flat ~1.2 GB in the browser. Only the output can grow: when the guess is over 200 MB and the browser has `showSaveFilePicker`, the file is chosen first (inside the tap) and the worker writes straight to it; elsewhere the result is held in memory, and a soft note appears above 1.5 GB. There is no hard limit anywhere.
- The result's size shown before converting is a guess ("About ...") because encoders treat bitrate as a target, not a promise.
- `e2e/media.mjs` (Chromium and WebKit) checks the files with ffprobe; the straight-to-disk path is tested with a stubbed picker backed by the browser's private file system.

## The top of the stage (src/hub/FileBar.tsx)
Photos, PDFs and videos share one header (`FileBar` inside `StageFrame`): the open file's picture, its name, one quiet line of facts (`Stats`), and at the right the view switch, "add files" and "remove". With several files a row of small pictures above it switches between them (names are not repeated). Format, size and dimensions are said once, in the facts line, never again on a file card. The panel on the right is only for settings. Finishing is `DownloadBar` (src/hub/DownloadBar.tsx), under the picture, the same for all three: what you will get (before → after, or what is happening) on the left, the one dark button on the right; on phones it is pinned to the bottom of the screen. The header facts never repeat that comparison.

## AI in the photo workbench (src/tools/ai, src/hub/AiStep.tsx)
There is no separate AI screen: both smart edits are part of the normal drop flow, so crop, size, format, quality, fill colour, several files at once and Recent all work on their result.
- **Background** (Keep / Remove / Blur) is a step of the panel (`AiStep`). **Making bigger is the Size slider going past "Original"** (up to 4x, as far as the picture can go in a browser: `bestScale`). Nothing else to find.
- **How it runs** (`Hub.run`): for each picture, `smartRef` (background) plus `enlargeFactor` of the Size rule (1, 2 or 4) make an `AiJob`. If it does anything, `AiPipeline.make` produces an ordinary PNG (HEIC -> PNG, cutout or blur, then 4x model) and the usual converter carries on with it: turn and crop (stored as fractions, so they survive the bigger picture), the size left to ask for (`scale = asked / factor`), format and quality. The PNG is kept on the item under `aiKey(job)`, so changing crop, quality, format or a size inside the same step (say 110% to 190%) never repeats the slow work. Choosing "Remove" while JPG is picked moves the pick to PNG; a JPG gets the Fill colour, which sits in the Background group.
- **Pipeline** (`pipeline.ts`): one picture at a time through one worker per model (kept between pictures, ended by Cancel/abort). Changing the choice aborts what was running and drops what was waiting. `say()` puts plain words on the stage ("Downloading the cutout model… 40%", "Cutting out…", "Making it bigger… 60%").
- **Models** (`models.ts`, pinned by SHA-256): BiRefNet-lite 512 with INT8 weights computed in FP32 (47 MB, MIT; `pablitoooo/birefnet-lite-onnx-int8`) and Real-ESRGAN general x4 v3 (4.9 MB, BSD-3; `vikasghodke/real-esrgan-onnx`). They are **served from our own site**: `build/models.ts` fetches each pinned file once at build time (kept in `node_modules/.cache`, so later builds are offline), checks it, and emits it as parts of at most 12 MiB (`/models/<id>/<n>.bin`; Pages refuses files over 25 MiB). The dev server serves the same URLs. So `connect-src 'self'` stays true on every page, the AI features included, and the first build needs a network.
- **Getting a model** (`store.ts`): the page downloads the parts with progress, checks the SHA-256, keeps the model in Cache Storage and reads it from there next time (works offline). Private windows forget it and download again.
- **Running** (`client.ts`, `ort.ts`, `*.worker.ts`): ONNX Runtime Web (WASM; no WebGPU, its 28 MB `jsep` file is over the Pages cap). Every page is cross-origin isolated (COOP/COEP on `/*`, also in the Vite dev and preview servers), so the runtime can use up to 4 threads; nothing on the site embeds anything from elsewhere.
- **Remove** (`cutout.ts`): picture at most 4096 px on the long side -> 512x512 input -> sigmoid mask -> `tidy` -> stretched to the picture with the browser's smooth scaling -> PNG with that alpha. **Blur** (`compose.ts`): the picture without its subject is shrunk and stretched (no `ctx.filter`: Safari lacks it), so the subject's colours do not glow around it. **Make bigger** (`upscale.ts`): the model is always 4x, 2x is that halved; 128 px pieces with 10 px of context, only each middle kept; output capped at 16 million pixels; a see-through picture keeps its see-through shape.
- **Known limits:** the picture is enlarged whole (a crop is applied after), so a big photo that is cropped small still counts at full size against the 16 MP cap. The exact-pixels size box is still a cap, never a way to enlarge.
- **Tool addresses** `/remove-background/` and `/upscale-image/` are the same screen with the edit already on (`tool.ai`: `{ background: 'remove' }`, `{ scale: 2 }`). 
- `e2e/serve.mjs` serves `dist/` with `_headers` the way Cloudflare does; `e2e/ai.mjs` runs the whole flow in Chromium and WebKit with the real models. Pick a port WebKit allows (it refuses some, such as 4190).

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
- Any engine or model asset must be same-origin, except the AI models, which the AI tool pages (and only those) may GET from Hugging Face (see AI tools above).

## Known gaps
- EXIF/ICC metadata is not kept in output (canvas); orientation is applied. A keep/strip choice is planned.
- Images, PDFs, video, sound and archives run (`ArchiveBench`: open ZIP, RAR, 7z, TAR, GZ, BZ2, XZ, ISO, CAB with libarchive WASM, pick files, take out or save as ZIP; `ZipBench`: make a ZIP with fflate). RAR and 7z are open-only. `e2e/archive.mjs` covers ZIP, TAR.GZ, GZ, password and ZIP creation; RAR/7z/ISO/CAB are untested (no fixtures made here).
- Video to GIF: no text overlays yet. Videos the browser cannot decode (no ffmpeg fallback yet) are refused. Every setting change re-renders the whole GIF, so very long or large clips make the live update slow. Not tested on real phone footage or in Firefox yet.
- Text to PDF: left to right only (no Arabic or Hebrew shaping), no CJK or emoji, no pictures from Markdown, no syntax colours in code, no footnotes or math. It runs on the main thread (fast, but a multi-megabyte file blocks the page for a moment); files over 4 MB are refused.
- PDF: password-protected files are refused (no unlock yet). PDF tools run on the main thread (pdf-lib), so a very large PDF can make the page stutter. Extracted pictures are re-encoded (JPG/PNG), not the original embedded bytes.
- Animated GIF/WebP become one still frame. SVG input is not supported (needs the main thread, not a worker).
- No service worker yet, so no offline claim.
- `SITE_URL` env var sets canonical/sitemap host (default is a placeholder).
