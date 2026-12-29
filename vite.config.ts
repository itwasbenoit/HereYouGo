import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { toolPages } from './build/toolPages.ts'

// Absolute base: every tool lives at its own URL (/heic-to-jpg/), so assets must not be relative.
export default defineConfig({
  base: '/',
  plugins: [react(), toolPages()],
  worker: { format: 'es' },
  // assetsInlineLimit 0: nothing is inlined as a data: URL, so the CSP can stay strict (no data: in font-src/script-src)
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  test: { environment: 'node' },
})
