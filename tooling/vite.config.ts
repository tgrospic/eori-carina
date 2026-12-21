import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Runs in the container, where compose mounts this folder at /app and the app at /app/src.
export default defineConfig({
  root: 'src',
  publicDir: '../public',
  cacheDir: '../node_modules/.vite',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { host: '0.0.0.0' },
  test: { root: 'src' },
})
