// Build plugin: one static HTML file per tool (so each URL has its own <title>, description, canonical and
// JSON-LD for search engines and link previews), plus sitemap.xml and the Cloudflare Pages _headers file.
import type { Plugin } from 'vite'
import { liveTools, type ToolDef } from '../src/tools/registry.ts'

const SITE = (process.env.SITE_URL ?? 'https://hereyougo.pages.dev').replace(/\/$/, '')

// connect-src 'self' is the enforceable "no upload" promise: the browser refuses any request to another origin.
// That holds for every page, the AI tools included: their models are served from our own site (build/models.ts).
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

/** Cross-origin isolation (threads for the AI models). Nothing on the site embeds anything from elsewhere, so it costs nothing. */
export const ISOLATION = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

export function seoHead(t: ToolDef): string {
  const url = `${SITE}/${t.slug}/`
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: t.title,
    url,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Web',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    description: t.description,
  }
  return [
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="HereYouGo" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${esc(t.title)}" />`,
    `<meta property="og:description" content="${esc(t.description)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
}

export function toolPages(): Plugin {
  return {
    name: 'hereyougo-tool-pages',
    enforce: 'post', // run after Vite has emitted index.html
    generateBundle(_, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') return
      const src = String(index.source)
      for (const t of liveTools()) {
        const html = src
          .replace(/<title>.*?<\/title>/, `<title>${esc(t.title)}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(t.description)}$2`)
          .replace('<!--seo-->', seoHead(t))
        this.emitFile({ type: 'asset', fileName: `${t.slug}/index.html`, source: html })
      }
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
          `${SITE}/`,
          ...liveTools().map((t) => `${SITE}/${t.slug}/`),
        ].map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`,
      })
      // Headers are the same everywhere (isolation included), plus long caching for files whose names never change.
      const iso = Object.entries(ISOLATION).map(([k, v]) => `  ${k}: ${v}\n`).join('')
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: [
          `/*\n  Content-Security-Policy: ${CSP}\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n${iso}`,
          `/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
          `/models/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
        ].join('\n'),
      })
    },
  }
}
