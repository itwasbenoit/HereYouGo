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

## Adding a tool
- **Another image pair** (e.g. `gif-to-png`): one `pair('gif', 'png')` line in the registry. Done.
- **A new engine** (e.g. PDF): add `src/tools/pdf/`, add its id to `Engine` in the registry, add a lazy entry in `ENGINES` in `App.tsx`. The home page never downloads an engine.
- Heavy engines go in a worker and load their WASM lazily (see `heic-to/csp` in `convert.ts`).

## The image pipeline
`sniff` (magic bytes, never the extension) -> decode (native `createImageBitmap` first, WASM only if native fails and the file is HEIC) -> optional resize -> canvas encode -> verify `blob.type`.
Safari returns a PNG when asked for WebP; `convert.ts` turns that into an error instead of a mislabeled file.

## Trust surface
- `connect-src 'self'` in the CSP is the real guarantee: the browser refuses requests to other origins.
- `lib/netmeter.ts` makes it visible (counts bytes this page and its workers send via fetch/XHR/beacon).
- Any engine or model asset must be same-origin (or a deliberately allow-listed host, see docs/engine-audit-spec.md and the HF discussion).

## Known gaps (spike)
- EXIF/ICC metadata is dropped (canvas). Orientation is applied.
- Animated GIF/WebP become one still frame. SVG input is not supported (needs the main thread, not a worker).
- No service worker yet, so no offline claim.
- `SITE_URL` env var sets canonical/sitemap host (default is a placeholder).
