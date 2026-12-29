import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { toolPages } from './build/toolPages.ts'

// Absolute base: every tool lives at its own URL (/heic-to-jpg/), so assets must not be relative.
export default defineConfig({
  base: '/',
  plugins: [react(), toolPages()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  test: { environment: 'node' },
})
