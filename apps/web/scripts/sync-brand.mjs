// Copia la marca desde el kit de trazo (trazo-logo junto al repo por defecto, o BRAND_DIR) a la app.
// El kit es la fuente de verdad: los tokens y los íconos se copian sin editar y la salida se commitea.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// BRAND_DIR relativo se resuelve desde la raíz del repo (apps/web vive dos niveles abajo).
const repoRoot = resolve(root, '../..')
const brandDir = resolve(repoRoot, process.env.BRAND_DIR ?? '../trazo-logo')

/** Íconos web con los mismos nombres que public/; el manifest lo genera vite-plugin-pwa. */
const WEB_FILES = [
  'favicon.svg',
  'favicon.ico',
  'apple-touch-icon-180x180.png',
  'pwa-64x64.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'maskable-icon-512x512.png',
  'og.png',
]

const TOKENS_HEADER =
  '/* Copiado por scripts/sync-brand.mjs desde trazo-logo/tokens/tokens.css: no editar aquí. */\n'

if (!existsSync(join(brandDir, 'tokens/tokens.css'))) {
  console.error(`[brand] No encuentro el kit de marca en ${brandDir} (define BRAND_DIR).`)
  process.exit(1)
}

const tokens = readFileSync(join(brandDir, 'tokens/tokens.css'), 'utf8')
writeFileSync(join(root, 'src/styles/brand-tokens.css'), TOKENS_HEADER + tokens)

for (const file of WEB_FILES) {
  copyFileSync(join(brandDir, 'web', file), join(root, 'public', file))
}

console.log(`[brand] tokens + ${WEB_FILES.length} íconos copiados desde ${brandDir}`)
