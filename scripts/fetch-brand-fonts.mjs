// Descarga Chillax y General Sans de Fontshare a public/brand-fonts (gitignored).
// La licencia permite hospedarlas en el propio sitio pero no redistribuir los archivos,
// así que no viven en git: se bajan en cada build y quedan en el precache de la PWA.
// Con --strict (build) falta una fuente = error; sin él (dev) solo avisa y se usa el fallback.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { BRAND_FONTS, fontshareCssUrl, localFontFile, parseFontshareCss } from './lib/fontshare-css.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dest = join(root, 'public/brand-fonts')
const strict = process.argv.includes('--strict')

function missingFiles() {
  return BRAND_FONTS.flatMap((font) =>
    font.weights.map((weight) => localFontFile(font, weight)).filter((file) => !existsSync(join(dest, file))),
  )
}

async function fetchOk(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} ${url}`)
  return response
}

async function download(font) {
  const css = await (await fetchOk(fontshareCssUrl(font))).text()
  const urls = parseFontshareCss(css)
  for (const weight of font.weights) {
    const url = urls.get(weight)
    if (!url) throw new Error(`Fontshare no devolvió ${font.family} ${weight}`)
    const bytes = new Uint8Array(await (await fetchOk(url)).arrayBuffer())
    writeFileSync(join(dest, localFontFile(font, weight)), bytes)
  }
}

if (missingFiles().length === 0) process.exit(0)

mkdirSync(dest, { recursive: true })
try {
  await Promise.all(BRAND_FONTS.map(download))
  console.log('[fonts] Chillax + General Sans → public/brand-fonts')
} catch (error) {
  const message = `[fonts] No se pudieron descargar las fuentes de marca: ${error.message}`
  if (strict) {
    console.error(message)
    process.exit(1)
  }
  console.warn(`${message}. Se usará la fuente de respaldo.`)
}
