<div align="center">

<img src="public/favicon.svg" width="64" height="64" alt="">

# HereYouGo

Free file tools that run in your browser. Your files never leave your device.

[![License: MIT](https://img.shields.io/badge/license-MIT-FDCD3A?style=flat-square&labelColor=1a1a1a)](LICENSE)
[![Buy me a coffee](https://img.shields.io/badge/%E2%98%95-buy%20me%20a%20coffee-FDCD3A?style=flat-square&labelColor=1a1a1a)](https://paypal.me/itwasbenoit)

[**Open the app**](https://hereyougo.pages.dev)

<img src="docs/images/home.png" alt="HereYouGo home page" width="860">

</div>

## Why

Search for "HEIC to JPG" or "merge PDF" and you get sites that want you to upload your files, cap you at a couple of conversions, watermark the output, bury the button under ads, or ask you to sign up first. Their privacy policies say they delete your files after an hour. You can't check that.

These are small jobs, and your browser can do them. So that's what this does. There is no server to upload to.

## What it does

- **Photos:** HEIC, WebP, AVIF, PNG, JPG, GIF and BMP to JPG, PNG or WebP. Resize, crop, rotate, compress.
- **PDF:** merge, split, reorder, rotate, delete pages, compress, PDF to images, images to PDF.
- **Video and sound:** MP4, WebM, GIF, MP3, M4A and WAV. Trim, crop, resize.
- **Archives:** open ZIP, RAR, 7z, TAR, GZ, ISO and CAB. Make ZIPs.
- **AI, on your device:** remove a background, make a picture 2x or 4x bigger. The models download once and are cached.

Drop a mix of files and it offers what fits each one. Common jobs also have their own URL (`/heic-to-jpg/`, `/merge-pdf/`, `/video-to-gif/`), but it's one app.

OCR and transcription are planned.

## Principles

- Nothing is uploaded.
- No accounts, no limits, no watermarks, no ads, no tracking.
- When the browser can't do something (Safari can't encode WebP, no browser makes HEIC), the app says so.
- Free, and MIT licensed.

## Checking the privacy claim

Every page ships a Content Security Policy with `connect-src 'self'`, so the browser blocks requests to other origins. Fonts, WASM and the AI models are all served from the same origin. The "Stays on your device" badge shows how many bytes the page has sent, which is zero. The end-to-end tests run real Chromium and WebKit and fail on any request to another origin, any non-GET request or any CSP violation.

You can also open the network tab, drop a file and watch.

## Under the hood

React 19, TypeScript and Vite. The work runs in Web Workers.

| | |
| --- | --- |
| Pictures | browser codecs, `heic-to`, `upng-js` |
| PDF | `pdf-lib`, PDF.js |
| Video and sound | [Mediabunny](https://mediabunny.dev) on WebCodecs |
| Archives | `libarchive.js`, `fflate` |
| AI | ONNX Runtime Web with BiRefNet-lite and Real-ESRGAN |

Tools are listed as data in [`src/tools/registry.ts`](src/tools/registry.ts), and the app, per-tool pages, sitemap and headers are generated from that list. More in [ARCHITECTURE.md](ARCHITECTURE.md).

## Run it

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build   # static site in dist/
```

The first build downloads the AI models (about 52 MB) and caches them.

The output is static files. It's set up for Cloudflare Pages, which reads the generated `_headers` file for the CSP and the COOP/COEP headers the AI models need for multithreading. Other hosts work if they let you set those headers. Without them the AI tools run single-threaded.

## Support

It's free and stays free. There's nothing to pay for except the domain, since your computer does the work. If it saved you some trouble, you can [buy me a coffee](https://paypal.me/itwasbenoit).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues go through [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). Dependencies keep their own licences (MIT, Apache-2.0, MPL-2.0, OFL-1.1, and LGPL-3.0 for `heic-to`). The models are BiRefNet-lite (MIT) and Real-ESRGAN (BSD-3-Clause).

By [@itwasbenoit](https://github.com/itwasbenoit).
