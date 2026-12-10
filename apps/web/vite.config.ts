import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defaultClientConditions, defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { API_PATH_PATTERN, SERVER_PATH_PATTERNS, WS_PATH_PATTERN } from './src/lib/server-paths.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

/** Los chunks de locale de Excalidraw se ven como `assets/es-ES-U4NZUMDT-Cpx036xJ.js`. */
const LOCALE_CHUNK = /^assets\/([a-z]{2,3}(?:-[A-Z]{2})?)-[A-Z0-9]{8}-[\w-]{8}\.js$/
const PRECACHED_LOCALES = new Set(['es-ES', 'en'])
/** Los archivos más grandes se cachean en el primer uso (runtime caching) en vez de por adelantado. */
const PRECACHE_MAX_BYTES = 1.5 * 1024 * 1024

/** Mismo origen local que el stack de Docker (compose.local.yml publica Caddy en este puerto). */
const DEV_PORT = 8080
/** En desarrollo la API corre aparte; el proxy mantiene un solo origen, igual que Caddy en producción. */
const API_TARGET = process.env.TRAZO_API_URL ?? 'http://localhost:3000'
const SERVER_PROXY = {
  [API_PATH_PATTERN.source]: { target: API_TARGET },
  [WS_PATH_PATTERN.source]: { target: API_TARGET, ws: true },
}

// https://vite.dev/config/
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // El usuario decide cuándo recargar (nunca en medio de un trazo).
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'trazo',
        short_name: 'trazo',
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
        // El app shell, los chunks del editor, las fuentes de marca y las fuentes latinas de Excalidraw funcionan offline desde la primera visita.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        // Las fuentes CJK (16 MB) se cachean en el primer uso.
        globIgnores: ['fonts/Xiaolai/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.filter((entry) => {
              // El chunk de font-subsetting de 1.8 MB solo lo usan las exportaciones SVG con fuentes incrustadas.
              if (entry.size > PRECACHE_MAX_BYTES) return false
              const locale = entry.url.match(LOCALE_CHUNK)?.[1]
              return !locale || PRECACHED_LOCALES.has(locale)
            }),
            warnings: [],
          }),
        ],
        navigateFallback: '/index.html',
        // Las navegaciones a la API (p. ej. el callback de OAuth) deben llegar al servidor.
        navigateFallbackDenylist: [...SERVER_PATH_PATTERNS],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Lo que queda fuera del precache se cachea la primera vez que se usa.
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
  server: { port: DEV_PORT, strictPort: true, proxy: SERVER_PROXY },
  preview: { proxy: SERVER_PROXY },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    // @trazo/shared se compila desde su código fuente: no hace falta construirlo antes.
    conditions: ['source', ...defaultClientConditions],
  },
})
