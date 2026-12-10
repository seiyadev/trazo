import { describe, expect, it } from "vitest";

import { BRAND_FONTS, fontshareCssUrl, localFontFile, parseFontshareCss } from "../scripts/lib/fontshare-css.mjs";

const CSS = `/* Chillax */
@font-face {
  font-family: 'Chillax';
  src: url('//cdn.fontshare.com/wf/A/B/SEMI.woff2') format('woff2'),
       url('//cdn.fontshare.com/wf/A/B/SEMI.woff') format('woff');
  font-weight: 600;
  font-display: swap;
  font-style: normal;
}
@font-face {
  font-family: 'Chillax';
  src: url('//cdn.fontshare.com/wf/C/D/BOLD-ITALIC.woff2') format('woff2');
  font-weight: 700;
  font-style: italic;
}
@font-face {
  font-family: 'Chillax';
  src: url('https://cdn.fontshare.com/wf/E/F/BOLD.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
}`;

describe("fontshare css", () => {
  it("maps each normal weight to its woff2 url, forcing https", () => {
    const urls = parseFontshareCss(CSS);
    expect([...urls.entries()]).toEqual([
      [600, "https://cdn.fontshare.com/wf/A/B/SEMI.woff2"],
      [700, "https://cdn.fontshare.com/wf/E/F/BOLD.woff2"],
    ]);
  });

  it("ignores faces without a woff2 source", () => {
    const css = "@font-face { src: url('//x/a.ttf') format('truetype'); font-weight: 400; }";
    expect(parseFontshareCss(css).size).toBe(0);
  });

  it("asks Fontshare for one family per request", () => {
    const [chillax] = BRAND_FONTS;
    expect(fontshareCssUrl(chillax)).toBe("https://api.fontshare.com/v2/css?f[]=chillax@600,700&display=swap");
    expect(localFontFile(chillax, 600)).toBe("chillax-600.woff2");
  });
});
