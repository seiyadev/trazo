// Copia las fuentes de Excalidraw a public/fonts para que las sirva la propia
// app (window.EXCALIDRAW_ASSET_PATH = "/") en lugar del CDN esm.sh.
// Necesario para uso sin conexión (PWA). Omite la copia si el marcador de versión coincide.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkgDir = join(root, 'node_modules/@excalidraw/excalidraw')
const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
const src = join(pkgDir, 'dist/prod/fonts')
const dest = join(root, 'public/fonts')
const marker = join(dest, '.excalidraw-version')

if (existsSync(marker) && readFileSync(marker, 'utf8').trim() === version) {
  process.exit(0)
}

rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
cpSync(src, dest, { recursive: true })
writeFileSync(marker, `${version}\n`)
console.log(`[fonts] Excalidraw ${version} fonts → public/fonts`)
