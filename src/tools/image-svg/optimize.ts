// Make an SVG file smaller without changing how it looks (SVGO, loaded on first use).
import type { Config } from 'svgo/browser'

export interface OptimizeSettings {
  /** digits after the decimal point kept in numbers: fewer = smaller, 3 is invisible at normal sizes */
  precision: number
  /** drop width and height so the SVG fills whatever box it is put in (needs a viewBox) */
  responsive: boolean
  /** keep id names as they are, for CSS or scripts that point at them */
  keepIds: boolean
}
export const DEFAULT_OPTIMIZE: OptimizeSettings = { precision: 3, responsive: false, keepIds: false }

/** What SVGO is asked to do. Pure, so it is tested. */
export function svgoConfig(s: OptimizeSettings): Config {
  const off = (...names: string[]) => Object.fromEntries(names.map((n) => [n, false]))
  return {
    multipass: true,
    floatPrecision: s.precision,
    plugins: [
      {
        name: 'preset-default',
        params: { overrides: {
          ...(s.keepIds ? off('cleanupIds') : {}),
        } },
      },
      'removeScripts', // a file made to be shared should not carry scripts or on-click handlers
      ...(s.responsive ? [{ name: 'removeDimensions' as const }] : []),
    ],
  }
}

export interface Optimized { svg: string; before: number; after: number }

export async function optimizeSvg(text: string, s: OptimizeSettings = DEFAULT_OPTIMIZE): Promise<Optimized> {
  const { optimize } = await import('svgo/browser')
  const out = optimize(text, svgoConfig(s))
  const enc = new TextEncoder()
  const before = enc.encode(text).length, after = enc.encode(out.data).length
  // never hand back something bigger or broken: the original is the better answer
  return after < before && out.data.includes('<svg') ? { svg: out.data, before, after } : { svg: text, before, after: before }
}
