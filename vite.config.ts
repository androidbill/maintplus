import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

// e.g. "1.1.0 (20261229.1830)": every build is a new version.
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '.').slice(0, 13)
const version = `${pkg.version} (${stamp})`

// Relative base so the build works under any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    {
      // Published next to the app so running copies can tell they're out of date.
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) })
      },
    },
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Maint+',
        short_name: 'Maint+',
        description: 'Report and track building maintenance issues',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#1f4e79',
        background_color: '#f3f5f8',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 1200 },
  test: { fileParallelism: false, testTimeout: 30000, hookTimeout: 30000 },
} as Parameters<typeof defineConfig>[0])
