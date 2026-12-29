# Contributing

Before you start, read the [principles in the README](README.md#principles). Contributions that break them (uploads, tracking, ads, accounts, limits, third-party requests) will not be merged, however good the code is.

## Setup

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests
npm run lint
npm run build    # static site in dist/ (the first build downloads the AI models once)
```

## Ground rules

- **One place per thing.** Read [ARCHITECTURE.md](ARCHITECTURE.md). Tools are data in `src/tools/registry.ts`; pages, sitemap and headers are generated from it.
- **Same-origin only.** No CDN, no analytics, no fonts from elsewhere. The e2e suite fails on any third-party request or CSP violation.
- **Licences.** New dependencies must be permissive (MIT, Apache-2.0, BSD, ISC, MPL-2.0 at a stretch). No GPL or AGPL.
- **Be honest about limits.** If a browser cannot do something, the UI says so in plain words.
- **Plain copy.** "Your device", "nothing is uploaded". No jargon in headlines.
- Add a unit test for pure logic. For flows, extend the e2e scripts in `e2e/`.

## Pull requests

Keep them small and focused, and say what you checked and in which browsers (Chromium, Safari and Firefox behave differently). By contributing you agree your work is released under the [MIT licence](LICENSE).
