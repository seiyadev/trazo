import * as React from "react";

import { cn } from "@/lib/cn";
import { APP_NAME } from "@/lib/constants";

// Geometría del kit de marca (trazo-logo/svg): el isotipo mide 5.25t × 4.25t con t = 64.
const SYMBOL_VIEWBOX = "0 0 336 272";
const LOCKUP_VIEWBOX = "0 0 1066.86061 272";

const CAP = "M176 0H208A64 64 0 0 1 272 64V64H112V64A64 64 0 0 1 176 0Z";
const LOBE = "M272 64H272A64 64 0 0 1 336 128V128A64 64 0 0 1 272 192H272V64Z";
const ARM = "M40 80H152A24 24 0 0 1 176 104V144H24A24 24 0 0 1 0 120V120A40 40 0 0 1 40 80Z";
const STEM = "M152 80H152A24 24 0 0 1 176 104V272H176A64 64 0 0 1 112 208V120A40 40 0 0 1 152 80Z";
const TAIL = "M272 192H224A24 24 0 0 0 200 216Q200 244.8 184 264Z";
const WORDMARK_TRANSFORM = "translate(413.41414 192) scale(0.25859)";
const WORDMARK =
  "M315 14C350 14 393 6 418 -10V-137C394 -122 357 -113 328 -113C276 -113 243 -145 243 -200V-375H418V-495H243V-621H101V-495H10V-375H101V-196C101 -72 172 14 315 14ZM652 0V-279C652 -338 686 -374 742 -374C768 -374 797 -367 821 -353V-491C796 -502 761 -508 729 -508C582 -508 510 -411 510 -284V0ZM1100 13C1168 13 1222 -14 1257 -58V0H1392V-249C1392 -398 1278 -510 1123 -510C971 -510 855 -391 855 -249C855 -105 956 13 1100 13ZM1123 -120C1050 -120 997 -178 997 -248C997 -318 1050 -376 1123 -376C1196 -376 1250 -318 1250 -248C1250 -178 1196 -120 1123 -120ZM1925 0V-120H1638C1634 -120 1632 -120 1632 -123C1632 -127 1633 -129 1636 -131L1870 -287C1913 -315 1931 -348 1930 -394C1930 -448 1888 -495 1805 -495H1500V-375H1775C1778 -375 1782 -375 1782 -370C1782 -368 1780 -365 1778 -364L1544 -208C1501 -180 1483 -147 1484 -101C1485 -47 1526 0 1609 0ZM2258 13C2410 13 2527 -105 2527 -249C2527 -391 2411 -510 2258 -510C2107 -510 1990 -392 1990 -249C1990 -105 2106 13 2258 13ZM2258 -120C2185 -120 2132 -178 2132 -248C2132 -318 2185 -376 2258 -376C2331 -376 2385 -318 2385 -248C2385 -178 2331 -120 2258 -120Z";

type LogoProps = Omit<React.ComponentProps<"svg">, "children" | "viewBox"> & {
  /** Junto a un texto que ya nombra la app: se oculta a lectores de pantalla. */
  decorative?: boolean;
};

function accessibility(decorative: boolean) {
  return decorative ? { "aria-hidden": true } : { role: "img", "aria-label": APP_NAME };
}

/** Piezas del isotipo con los colores `brand.*` del tema activo (DESIGN.md "Logo"). */
function BrandSymbol() {
  // useId puede traer caracteres que no valen dentro de url(#…).
  const clipId = `trazo-overlap-${React.useId().replace(/[^\w-]/g, "")}`;

  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <path d={ARM} />
        </clipPath>
      </defs>
      <path className="fill-brand-symbol" d={CAP} />
      <path className="fill-brand-symbol" d={LOBE} />
      <path className="fill-brand-symbol" d={ARM} />
      <path className="fill-brand-symbol" d={STEM} />
      <path className="fill-brand-symbol-overlap" clipPath={`url(#${clipId})`} d={STEM} />
      <path className="fill-brand-symbol-fold" d={TAIL} />
    </>
  );
}

/** Solo el símbolo. Mínimo 32px a color. */
function Isotipo({ decorative = false, className, ...props }: LogoProps) {
  return (
    <svg
      data-slot="isotipo"
      viewBox={SYMBOL_VIEWBOX}
      className={cn("h-8 w-auto shrink-0", className)}
      {...accessibility(decorative)}
      {...props}
    >
      <BrandSymbol />
    </svg>
  );
}

/** Símbolo + logotipo en horizontal (versión principal). Mínimo 96px de ancho. */
function Isologo({ decorative = false, className, ...props }: LogoProps) {
  return (
    <svg
      data-slot="isologo"
      viewBox={LOCKUP_VIEWBOX}
      className={cn("h-7 w-auto shrink-0", className)}
      {...accessibility(decorative)}
      {...props}
    >
      <BrandSymbol />
      <path className="fill-brand-wordmark" transform={WORDMARK_TRANSFORM} d={WORDMARK} />
    </svg>
  );
}

export { Isotipo, Isologo };
