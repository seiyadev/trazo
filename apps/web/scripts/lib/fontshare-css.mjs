// Lógica pura del descargador de fuentes de marca (testeada en Node, sin red).

/** Fuentes de marca que sirve Fontshare (licencia ITF FFL: se hospedan, no se redistribuyen). */
export const BRAND_FONTS = [
  { slug: 'chillax', family: 'Chillax', weights: [600, 700] },
  { slug: 'general-sans', family: 'General Sans', weights: [400, 500] },
]

const FONTSHARE_CSS_URL = 'https://api.fontshare.com/v2/css'

/** Fontshare no devuelve dos familias en una sola petición: una URL por familia. */
export function fontshareCssUrl(font) {
  return `${FONTSHARE_CSS_URL}?f[]=${font.slug}@${font.weights.join(',')}&display=swap`
}

/** Nombre local estable: los @font-face de globals.css apuntan a estas rutas. */
export function localFontFile(font, weight) {
  return `${font.slug}-${weight}.woff2`
}

const FONT_FACE = /@font-face\s*{([^}]*)}/g
const WOFF2_URL = /url\(['"]?([^'")]+\.woff2)['"]?\)\s*format\(['"]woff2['"]\)/
const WEIGHT = /font-weight:\s*(\d+)/
const STYLE = /font-style:\s*(\w+)/

/**
 * Extrae `peso → URL woff2` del CSS de Fontshare. Solo estilos normales.
 * Las URLs llegan sin protocolo (`//cdn.fontshare.com/...`): se fuerzan a https.
 */
export function parseFontshareCss(css) {
  const urls = new Map()
  for (const [, block] of css.matchAll(FONT_FACE)) {
    const url = block.match(WOFF2_URL)?.[1]
    const weight = Number(block.match(WEIGHT)?.[1])
    const style = block.match(STYLE)?.[1] ?? 'normal'
    if (!url || !weight || style !== 'normal') continue
    urls.set(weight, url.startsWith('//') ? `https:${url}` : url)
  }
  return urls
}
