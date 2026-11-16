import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

/** Excalidraw locale chunks look like `assets/es-ES-U4NZUMDT-Cpx036xJ.js`. */
const LOCALE_CHUNK = /^assets\/([a-z]{2,3}(?:-[A-Z]{2})?)-[A-Z0-9]{8}-[\w-]{8}\.js$/
const PRECACHED_LOCALES = new Set(['es-ES', 'en'])
/** Bigger files are cached on first use (runtime caching) instead of up front. */
const PRECACHE_MAX_BYTES = 1.5 * 1024 * 1024

// https://vite.dev/config/
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // The user decides when to reload (never in the middle of a stroke).
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Trazo',
        short_name: 'Trazo',
        description: 'Tus tableros de Excalidraw, guardados en este dispositivo.',
        lang: 'es',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#0d0d15',
        theme_color: '#0d0d15',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell, editor chunks, brand fonts and Excalidraw's Latin fonts work offline from the first visit.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        // CJK fonts (16 MB) are cached on first use instead.
        globIgnores: ['fonts/Xiaolai/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.filter((entry) => {
              // The 1.8 MB font-subsetting chunk is only used by SVG exports with embedded fonts.
              if (entry.size > PRECACHE_MAX_BYTES) return false
              const locale = entry.url.match(LOCALE_CHUNK)?.[1]
              return !locale || PRECACHED_LOCALES.has(locale)
            }),
            warnings: [],
          }),
        ],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Anything left out of the precache is cached the first time it's used.
            urlPattern: ({ url }) => url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'trazo-lazy-assets',
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
