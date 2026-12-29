import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { modelFiles } from './build/models.ts'
import { ISOLATION, toolPages } from './build/toolPages.ts'

// Absolute base: every tool lives at its own URL (/heic-to-jpg/), so assets must not be relative.
export default defineConfig({
  base: '/',
  plugins: [react(), toolPages(), modelFiles()],
  // The AI models use threads, which need the page to be cross-origin isolated, in development too.
  server: { headers: ISOLATION },
  preview: { headers: ISOLATION },
  worker: { format: 'es' },
  // assetsInlineLimit 0: nothing is inlined as a data: URL, so the CSP can stay strict (no data: in font-src/script-src)
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  test: { environment: 'node' },
})
