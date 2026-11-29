# 0032. The website's mono subset carries weight 700

Status: accepted. Extends [0017](0017-website-font-subsets.md), which keeps its decision and its text.

## Context

[0017](0017-website-font-subsets.md) subsets JetBrains Mono to weights 400 to 500, as the design system's type sheet
says ("JetBrains Mono 400 / 500", `Main.dc.html`). The landing page's boards draw the terminal's bold in 700: the
demo's turn header (`TURN 7`), the receipt's `DONE`, the pane's current tab and the callout keys (`font-weight:700` on
the export's own terminal spans; handoff-vs-export row 24, "Keep 700 working"). With the axis cut at 500, the browser
synthesises that bold, which smears the glyphs and breaks the look of the cell grid.

## Decision

The instancer keeps JetBrains Mono's weight axis from 400 to 700 (`INSTANCER_AXES.jetbrains` is `wght=400:700` in
`site/build/fonts/inputs.ts`), and its `@font-face` declares `font-weight: 400 700`. The glyph face (`Julia Glyphs`)
declares the same range, so a ✓ in a bold run uses JuliaMono's Regular and is never synthesised, as 0017 intends for
400 to 500.

The same regeneration points the glyph lists at the site's own content files (`site/src/content/words.ts`,
`session.ts` and `faq.ts`) instead of the handoff's, and adds ◆ (U+25C6), which the demo's turn header draws.

Bytes of each subset, before and after `mise -C site run fonts` (the after sizes also hold the landing page's new
characters):

| File                      | Before (bytes) | After (bytes) | Change |
| ------------------------- | -------------- | ------------- | ------ |
| `jetbrains-mono.woff2`    | 11,288         | 11,984        | +696   |
| `hanken-grotesk.woff2`    | 15,544         | 15,716        | +172   |
| `julia-mono-glyphs.woff2` | 908            | 908           | 0      |

## Consequences

- The mono file grows by under 1 KB, and the page fetches no second mono file for bold.
- `site/build/fonts/fonts.spec.ts` holds the range: the instancer's axis and the face's `font-weight` both say 700.
- A weight above 700, or a mono weight in a token below 400, is still synthesised; a new weight needs this range
  widened and the fonts regenerated.
