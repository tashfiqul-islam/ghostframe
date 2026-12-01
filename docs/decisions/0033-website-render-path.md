# 0033. The website inlines the first viewport's styles and links each below-fold section's in its body

Status: accepted.

## Context

The site's budget is Lighthouse 100 with every scored audit at 1 (`site/tests/lighthouse.spec.ts`). On the mobile run,
first contentful paint scores 1 only up to about 1074 ms. Its median is 3000 ms and its p10 1800 ms, and the score
is rounded to two decimals.

Lighthouse simulates that run with Lantern: 150 ms round trips, 1.6 Mbps, HTTP/1.1 on the local test server, and TCP
slow start from 10 segments. First paint waits for these:

- the page itself;
- every stylesheet linked in `<head>`;
- any script whose callback runs inside the first paint.

The page itself arrives in about 600 ms up to 14.6 KB, about 750 ms up to 43.8 KB, and 150 ms later for each further
30 KB.

Measured on `/`:

- Three stylesheets linked in `<head>` put `/` at 1203 ms (median of three, Lighthouse 13.6.0 on the built site).
- Inlining every style brought it to 911 ms, but the page then carried all of the CSS. At 37 KB of 40 KB, it had no
  room for the sections still to build.
- A stylesheet linked in `<body>` loads at Medium priority (`in_body_parser_blocking`). Chrome holds back only the
  content after it, and Lantern leaves it out of the first-paint graph, which counts a body stylesheet only at
  VeryHigh. A saved Lantern graph of the built page showed this: the body links are absent from its first-paint graph.

## Decision

- **The first viewport's styles are inline.** These are the tokens, fonts, page shell, nav, hero, frame, stage and
  status rail.
  A token only one page's first viewport uses is in that page's own token file
  (`site/src/styles/page-tokens/<page>.css`), inline on that page alone.
- **Each below-fold section's styles are their own hashed stylesheet.** That covers the anatomy, demo, Cockpit
  features, status line section and footer. Each is linked in `<body>` just before its section. `astro.config.ts`
  builds each group into its own chunk. `site/build/css/below-fold.ts` names the groups and moves their links out of
  `<head>`.
- **The footer is hidden until its stylesheet shows it.** Firefox and Safari draw the content after a body stylesheet
  before the file arrives (Consequences). In both, the footer was the one section shown before its stylesheet.
- **A piece's own values merge into one inline `<style>` per page.** These are the custom properties a meter, stage,
  demo or footer sets on its `[data-*]` attribute, which the CSP will not allow as a style attribute. The merge is in
  `site/build/css/value-styles.ts`, and it gives one CSP hash per page.
- **No script work runs inside the first paint.** Scripts whose observers would call back there (the docked bar, the
  title blocks) start after the first frame, which the inline head script marks (`site/src/page/first-frame.ts`).
- **The site checks hold the budgets.** The check is `site/build/checks/checks.ts`:
  - no stylesheet linked in `<head>`;
  - each page at most 40 KB gzipped;
  - its inline styles at most 14 KB;
  - the CSP line at most 1,400 characters.

## Consequences

- First paint on `/`, `/404.html` and `/releases/` waits for the page alone: about 760 ms in Lantern, against the
  1074 ms edge.
- A new section's styles go in a new below-fold group, not in the first viewport's inline CSS.
- The below-fold stylesheets are cached immutably and shared across pages ([0020](0020-website-on-workers-static-assets.md)).
- In Chrome, content after a body stylesheet waits for that file, so a visitor sees it styled or not yet drawn, never
  unstyled. Firefox and Safari do not wait: they parse the whole page while the body stylesheets load. The footer is
  therefore hidden until its own stylesheet shows it. Its inline style (`site/src/footer/Footer.astro`) sets
  `[data-footer]{visibility:hidden}`, and `footer.*.css` sets `visibility: visible`. If that file never loads, a CSS
  fail-safe in the same inline style shows the footer after `--enter-fail-safe`, as the sections' fail-safe does
  (`site/src/pages/index.astro`). `footer.*.css` cancels it (`animation: none`), and `site/src/footer/footer.e2e.ts`
  aborts the file to check it. Chrome is unchanged, because it never draws the footer before the file anyway.
- Checked with `mise -C site run e2e-engines` (`site/tests/engines.e2e.ts`; Playwright 1.65.1's Firefox 159.0 and WebKit
  27.2 on Windows; each stylesheet 300 ms late). A section counts as shown when it is laid out in the viewport and
  painted, meaning not hidden and not transparent.
  - On 2026-12-02, before the change, both engines showed the footer while its stylesheet was still loading, on all
    three pages. Every other section waited for its stylesheet.
  - After the change (also 2026-12-02), no section is shown before its stylesheet, in either engine, on any page. With
    every stylesheet held, a screenshot of the page's end shows no part of the footer.
  - The glyph field (`site/src/mascot/glyph-field.ts`) now stays unpainted, without an error, where a canvas cannot be
    handed to a worker. Before, Playwright's WebKit threw `transferControlToOffscreen is not a function` on every page.
- The page still grows with every section's markup. If it nears 40 KB, the next lever is the inline mascot SVG
  ([0018](0018-website-brand-art-as-exported.md)), and that is a new decision.
