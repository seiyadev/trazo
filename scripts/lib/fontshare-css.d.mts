export interface BrandFont {
  slug: string;
  family: string;
  weights: number[];
}

export const BRAND_FONTS: BrandFont[];
export function fontshareCssUrl(font: BrandFont): string;
export function localFontFile(font: BrandFont, weight: number): string;
export function parseFontshareCss(css: string): Map<number, string>;
