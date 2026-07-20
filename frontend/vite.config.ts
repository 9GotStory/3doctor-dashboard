import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    /**
     * Vite 5+ sets `Cross-Origin-Opener-Policy: same-origin` by default,
     * which breaks GIS / OAuth popup flows (postMessage gets blocked).
     *
     * `same-origin-allow-popups` is the recommended value for apps that
     * use OAuth popups (GIS, Firebase Auth, etc.) — keeps isolation but
     * allows popups opened by us to communicate back.
     *
     * Production (Cloudflare Pages) doesn't set COOP at all → no issue.
     */
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      'Cross-Origin-Embedder-Policy': 'unsafe-none',
    },
  },
})
