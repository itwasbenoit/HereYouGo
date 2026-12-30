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

## Share images and icons

Generated, then committed (the build only copies them). Both need Playwright (not a dependency) and, for the final optimising step, python3 with Pillow.

```
PLAYWRIGHT=/path/to/node_modules/ node scripts/make-og.mjs [slug]   # public/og/*.png, 1200×630, home + one per tool
PLAYWRIGHT=/path/to/node_modules/ node scripts/make-icons.mjs        # public/icons/*.png and public/favicon.ico
```

Run `make-og` after adding a tool or changing a tool's `h1`. The page head (canonical, Open Graph, Twitter, JSON-LD) and `robots.txt` / `sitemap.xml` are written by `build/toolPages.ts`. Set `SITE_URL` for the real domain.

## Languages
Add a text: write `t('Your text')` (or `t('Hi {name}', { name })`), then add it to each file in `src/i18n/catalogs/`. `npm run i18n` shows what is missing and `npm test` refuses to pass until every language has it. Add a language: a row in `src/i18n/locales.ts`, its title and description in `src/i18n/meta.ts`, a catalog file, and a line in `src/i18n/load.ts`. Mark a language `DRAFT` in `meta.ts` to keep it out of the sitemap and `hreflang` until a native speaker has read it. Details in ARCHITECTURE.md (*Languages*).
