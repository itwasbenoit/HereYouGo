# Development

## Stack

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
npm run lint
npm run build   # static site in dist/
```

The first build downloads the AI models (about 52 MB) and caches them.

## Deploying

The output is static files. It's set up for Cloudflare Pages, which reads the generated `_headers` file for the CSP and the COOP/COEP headers the AI models need for multithreading. Other hosts work if they let you set those headers. Without them the AI tools run single-threaded.
