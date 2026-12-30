// Build plugin: one static HTML file per tool (so each URL has its own <title>, description, canonical and
// JSON-LD for search engines and link previews), plus sitemap.xml and the Cloudflare Pages _headers file.
import type { Plugin } from 'vite'
import { liveTools, type ToolDef } from '../src/tools/registry.ts'
import { DRAFT, HOME_META } from '../src/i18n/meta.ts'
import { LOCALES, localeInfo, type LocaleCode } from '../src/i18n/locales.ts'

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

/** Everything a link preview, a search result and a crawler read from the head of one page. `<title>` and the description are set where the page is made. */
function head(p: { url: string; title: string; description: string; image: string; alt: string; ld: object; locale?: string; alternates?: string[] }): string {
  const img = `${SITE}${p.image}`
  return [
    `<link rel="canonical" href="${p.url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="HereYouGo" />`,
    `<meta property="og:locale" content="${p.locale ?? 'en_US'}" />`,
    ...(p.alternates ?? []),
    `<meta property="og:url" content="${p.url}" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:image" content="${img}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(p.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(p.title)}" />`,
    `<meta name="twitter:description" content="${esc(p.description)}" />`,
    `<meta name="twitter:image" content="${img}" />`,
    `<meta name="twitter:image:alt" content="${esc(p.alt)}" />`,
    `<script type="application/ld+json">${JSON.stringify(p.ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
}

const app = (name: string, url: string, description: string, image: string) => ({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name,
  url,
  image,
  applicationCategory: 'UtilitiesApplication',
  operatingSystem: 'Web',
  browserRequirements: 'Requires JavaScript',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  description,
})

export function seoHead(t: ToolDef): string {
  const url = `${SITE}/${t.slug}/`
  const image = `/og/${t.slug}.png`
  return head({ url, title: t.title, description: t.description, image, alt: `${t.h1}: free and private. HereYouGo runs on your device and uploads nothing.`, ld: app(t.title, url, t.description, `${SITE}${image}`) })
}

/** Languages that have a published home page. */
const published = (): LocaleCode[] => LOCALES.map((l) => l.code).filter((c) => c === 'en' || !DRAFT.includes(c))
const homeUrl = (code: LocaleCode) => `${SITE}${code === 'en' ? '/' : `/${code}/`}`

/** The links that tell search engines the home page exists in every language (each page lists all of them, itself included). */
function hreflangs(): string[] {
  return [
    ...published().map((c) => `<link rel="alternate" hreflang="${localeInfo(c).tag}" href="${homeUrl(c)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${homeUrl('en')}" />`,
  ]
}

/** The home page in one language. English is /, every other language is /<code>/. */
export function homeHead(code: LocaleCode = 'en', title = HOME_META[code].title, description = HOME_META[code].description): string {
  const url = homeUrl(code)
  const alt = code === 'en' ? "That HEIC your email won't take? Here you go. HereYouGo converts photos, PDFs, video and more on your device, with no uploads." : HOME_META[code].alt
  return head({
    url, title, description, image: '/og/home.png', alt, locale: localeInfo(code).og, alternates: hreflangs(),
    ld: { ...app('HereYouGo', url, description, `${SITE}/og/home.png`), alternateName: 'Here You Go', inLanguage: localeInfo(code).tag },
  })
}

export function toolPages(): Plugin {
  return {
    name: 'hereyougo-tool-pages',
    enforce: 'post', // run after Vite has emitted index.html
    generateBundle(_, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') return
      const src = String(index.source)
      // the home page gets the same care as every tool page
      const title = src.match(/<title>(.*?)<\/title>/)?.[1] ?? 'HereYouGo'
      const desc = src.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ''
      index.source = src.replace('<!--seo-->', homeHead('en', title.replace(/&amp;/g, '&'), desc.replace(/&quot;/g, '"')))
      // one home page per language: its own title, description, canonical, hreflang alternates and <html lang>
      for (const l of LOCALES) {
        if (l.code === 'en') continue
        const m = HOME_META[l.code]
        // a draft language still works (the picker goes there) but is kept out of search: noindex, no hreflang, not in the sitemap
        const draft = DRAFT.includes(l.code)
        const html = src
          .replace(/<meta name="robots" content="[^"]*" \/>/, (tag) => (draft ? '<meta name="robots" content="noindex, nofollow" />' : tag))
          .replace('<html lang="en">', `<html lang="${l.tag}">`)
          .replace(/<title>.*?<\/title>/, `<title>${esc(m.title)}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(m.description)}$2`)
          .replace('<!--seo-->', draft ? '' : homeHead(l.code))
        this.emitFile({ type: 'asset', fileName: `${l.code}/index.html`, source: html })
      }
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
          ...published().map(homeUrl),
          ...liveTools().map((t) => `${SITE}/${t.slug}/`),
        ].map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`,
      })
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n` })
      // Headers are the same everywhere (isolation included), plus long caching for files whose names never change.
      const iso = Object.entries(ISOLATION).map(([k, v]) => `  ${k}: ${v}\n`).join('')
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: [
          `/*\n  Content-Security-Policy: ${CSP}\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n${iso}`,
          `/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
          `/models/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
          `/og/*\n  Cache-Control: public, max-age=604800\n`,
          `/icons/*\n  Cache-Control: public, max-age=604800\n`,
        ].join('\n'),
      })
    },
  }
}
