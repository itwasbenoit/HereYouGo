# HereYouGo

Convert anything. It never leaves your device.

HereYouGo is a free file converter and utilities suite that runs entirely in your browser: images, PDF, audio, video and archives, plus AI tools like background removal, OCR and transcription. Everything is processed on your device with WebAssembly and on-device AI models.

No uploads. No accounts. No limits. No watermarks.

## Status

Early build. Drop anything: files are detected, grouped and offered the right actions for what your browser can do. The image converter (HEIC, WebP, AVIF, PNG, JPG, GIF, BMP to JPG, PNG or WebP), the PDF tools video to GIF (trim, crop, turn, size, frame rate, colours, detail, speed), video to MP4/WebM (compress, resize, trim) and sound extraction/conversion (MP3, M4A, WAV) are live; AI runs on the device too, inside the same photo flow: remove or blur the background, and drag Size past Original to make a picture bigger (each model comes down from this site once, then works offline). The rest is listed as coming soon. Research and the verified engine audit live in `docs/`:

- `docs/research-top10.md` — the feature set: the top 10 converters and tools, ranked by demand and feasibility, plus archives.
- `docs/engine-audit-spec.md` — the engine audit: every library and model checked for 2026 maintenance, size, browser support and license, with a primary engine chosen per feature and the build order for v1.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests
npm run build    # then see e2e/ for the real-browser check
npm run build    # static site in dist/, one page per tool (the first build downloads the AI models once, then they are cached)
```

See `ARCHITECTURE.md` for how tools, engines and the trust surface fit together.

## Principles

- Local first: a file is never sent to a server, because there is no server.
- Free forever, optional donations. The subscription model is the thing we are replacing.
- Permissive licenses only, so the tool stays free for everyone.
- Honest limits, labeled in the open: what a browser cannot do well, we say so.

By [itwasbenoit](https://github.com/itwasbenoit). Here you go.

## Checking it in real browsers
`e2e/make-fixtures.py` makes test files with real EXIF; `e2e/e2e.mjs` drives Chromium and WebKit through the whole flow and fails on any console error, CSP violation, non-GET or third-party request. See the header of each file for how to run them.
