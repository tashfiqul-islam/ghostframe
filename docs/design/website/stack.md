# The website stack

Status: accepted, 2026-11-28. The decision records are ADRs 0013 to 0028 in [docs/decisions](../../decisions/README.md);
this file holds the evidence, the plan and the structure. Words for the site's parts are in [GLOSSARY.md](GLOSSARY.md).

## The recommendation

| Layer           | Choice                                                                            | Version (npm, checked 2026-11-28)                                                                                                                | ADR                                                                    |
| --------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Framework       | Astro, static output, no adapter, no client router                                | `astro` 7.4.13 (2026-11-18)                                                                                                                      | [0013](../../decisions/0013-website-on-astro.md)                       |
| Interactivity   | Plain TypeScript modules over finished HTML; native controls                      | none                                                                                                                                             | [0014](../../decisions/0014-website-islands-without-a-ui-framework.md) |
| Styling         | Plain CSS, `tokens.css` and per-section token files, cascade layers               | none (Lightning CSS ships in Vite)                                                                                                               | [0015](../../decisions/0015-website-plain-css-with-tokens.md)          |
| Motion          | CSS transitions and keyframes, scroll-driven animations, WAAPI                    | none                                                                                                                                             | [0016](../../decisions/0016-website-motion-without-a-library.md)       |
| Fonts           | Own subsets of the variable fonts, with the terminal's glyphs                     | fontTools, installed by the site's `fonts` task only (`site/mise.toml`)                                                                          | [0017](../../decisions/0017-website-font-subsets.md)                   |
| Type checking   | `tsc` over `.ts`/`.tsx` as the reference; tsrs over everything, `.astro` included | `typescript` 7.0.2 (2026-07-08); `tsrs` 7.1.0-beta.tsrs2 (the repo's pin); `@astrojs/ts-content-mapper` 0.2.0 (2026-09-22)                       | [0023](../../decisions/0023-website-typescript-only.md)                |
| Schemas         | zod, as Astro ships it (`astro/zod`)                                              | 4.6.7 (bundled)                                                                                                                                  | [0013](../../decisions/0013-website-on-astro.md)                       |
| Lint and format | The repo's oxlint (type-aware on tsrs-lint) and oxfmt                             | `oxlint` 1.93.0, `oxfmt` 0.78.0 (the repo's pins)                                                                                                | [0023](../../decisions/0023-website-typescript-only.md)                |
| Tests           | `bun test` specs, Playwright with axe, Lighthouse as a spec                       | Bun 1.4.4 (the repo's pin); `@playwright/test` 1.65.1 (2026-11-13); `@axe-core/playwright` 4.14.1 (2026-11-24); `lighthouse` 13.6.0 (2026-10-27) | below                                                                  |
| Hosting         | An assets-only Cloudflare Worker, `_headers` written at build                     | `wrangler` 4.168.0 (2026-11-24; 4.169.0 is newer than the repo's three-day release-age rule)                                                     | [0020](../../decisions/0020-website-on-workers-static-assets.md)       |
| Analytics       | None on the page; Cloudflare zone HTTP analytics                                  | none                                                                                                                                             | [0024](../../decisions/0024-website-analytics-without-a-script.md)     |
| Agents          | `/llms.txt` from site data; no `ard.json`, no WebMCP tools                        | none (Lighthouse 13.6.0 audits it)                                                                                                               | [0028](../../decisions/0028-website-agentic-browsing.md)               |

What changed from the current choices:

- **Astro 5 becomes Astro 7.** 7 is the current major (6.0 shipped 2026-03-10, 7.0 on 2026-06-22).
- **React islands are dropped.** The design has no stateful piece. React costs 71.9 KB gzipped for the demo alone, against 3.1 KB of plain TypeScript for the nav, hero, copy button and demo together.
- **shadcn/ui and Base UI are dropped.** React plus Base UI for the five controls is 127.4 KB gzipped, over the ceiling; native HTML covers four of the five.
- **Tailwind v4 is dropped.** Its main reason was shadcn. The artboards are raw pixel values on the cell grid, which would become arbitrary-value utilities.
- **Cloudflare Web Analytics is dropped.** It always loads a third-party script.
- **Bun and Workers static assets stay.**

## Decision criteria

Set before the research (brainstorming), weights sum to 100. Each option scores 1 to 5 per criterion.

| #   | Criterion           | Weight | Scores high when                                                                |
| --- | ------------------- | -----: | ------------------------------------------------------------------------------- |
| C1  | Design fidelity     |     20 | it builds every artboard and the motion spec exactly, without fighting the tool |
| C2  | Performance ceiling |     20 | least JS on first load, nothing blocks the hero text, Lighthouse 100 reachable  |
| C3  | Solo maintenance    |     15 | few dependencies, rare breaking majors, no server, database or paid plan        |
| C4  | Stability           |     10 | stable today, long support of the major                                         |
| C5  | Agent-friendliness  |     10 | obvious conventions, typed, colocated, well documented                          |
| C6  | SEO and AEO control |      8 | full control of head, status codes, sitemap, feeds, Markdown copies             |
| C7  | Content pipeline    |      7 | typed, validated build-time data; a wrong fact fails the build                  |
| C8  | Repo fit            |      5 | Bun, TypeScript only, oxlint and oxfmt, mise and hk, Cloudflare                 |
| C9  | Exit cost           |      5 | output is plain HTML, CSS and TS that survives leaving the tool                 |

Framework and runtime, scored (out of 100; [framework research](research/01-framework-runtime-tooling.md), spikes below):

| Option                                   |  C1 |  C2 |  C3 |  C4 |  C5 |  C6 |  C7 |  C8 |  C9 |  Score |
| ---------------------------------------- | --: | --: | --: | --: | --: | --: | --: | --: | --: | -----: |
| Astro 7 + plain TypeScript               |   5 |   5 |   4 |   4 |   5 |   5 |   5 |   4 |   4 | **93** |
| Astro 7 + Preact for one stateful island |   5 |   4 |   4 |   4 |   4 |   5 |   5 |   4 |   3 |     86 |
| Eleventy 3 + plain TypeScript            |   4 |   5 |   4 |   5 |   3 |   5 |   3 |   4 |   5 |     85 |
| Plain Vite multi-page                    |   4 |   5 |   4 |   5 |   3 |   4 |   2 |   5 |   5 |     83 |
| SvelteKit 3 + Svelte 5                   |   4 |   3 |   3 |   3 |   4 |   4 |   4 |   2 |   3 |     68 |
| Astro + React islands + shadcn (current) |   4 |   3 |   3 |   4 |   4 |   5 |   5 |   3 |   3 |     74 |
| React Router 8 / TanStack Start static   |   3 |   2 |   3 |   3 |   3 |   4 |   4 |   3 |   2 |     58 |

SvelteKit and the current choice are scored down after the spikes: SvelteKit failed the LCP budget and needs TypeScript 6;
the React island is 23 times the JavaScript of the plain version for the same behaviour.

## Spikes

The same page (the nav with its frame, label decode and docked bar; the hero with the lens, pupils and crosshair; the
demo with five pane tabs, Pause, Replay and Read as text) was built three ways on shared markup and CSS, so the numbers
compare runtimes. Kept outside the repository, in a local throwaway repo, so a reviewer here cannot rerun them; the
numbers are as measured on 2026-11-28 on Windows 11. The measurements were written first: a budget spec of the hard
constraints, then each spike until it passed or failed for a reason.

How measured: Lighthouse 13.6.0 CLI with Chrome 158, default mobile (simulated slow 4G, 4× CPU) and `--preset=desktop`,
against a local Bun server with gzip, cache headers and a real 404. JS is Lighthouse's transfer size of scripts.
INP is the slowest interaction in a Playwright run at 4× CPU throttling (21 interactions: every tab, the controls,
nav hovers, 20 pointer moves); every spike read 40 ms, which is the floor of that measurement, so INP tells the spikes
apart by nothing except that all three are far under 200 ms. Build is the median of three warm builds. Packages from
`bun pm ls --all`.

| Spike                                      |                        JS, first load (gz) | Lighthouse mobile and desktop |                Mobile LCP | CLS |   INP |                Build | Packages | Matching the design                                  |
| ------------------------------------------ | -----------------------------------------: | ----------------------------- | ------------------------: | --: | ----: | -------------------: | -------: | ---------------------------------------------------- |
| A: Astro 7.4.13 + plain TS                 |                                     3.1 KB | 100 / 100 / 100 / 100 both    | 1,655 ms (mascot `<img>`) |   0 | 40 ms |               1.06 s |      188 | the reference pages' own scripts port as they are    |
| A, mascot inline                           |                                     3.1 KB | 100 × 4 both                  |     **757 ms (the lede)** |   0 | 40 ms |               1.06 s |      188 | HTML +4.9 KB gz                                      |
| A, full-page boot curtain                  |                                     3.1 KB | Performance **99** both       |                  1,653 ms |   0 | 40 ms |                      |          | Speed Index 759 → 3,451 ms                           |
| A, curtain on the stage only               |                                     3.1 KB | 100 × 4 both                  |                  1,578 ms |   0 |       |                      |          | Speed Index 1,808 ms                                 |
| B: Astro 7.4.13 + React 19.3.1 demo island | 0 KB, **71.9 KB** once the demo is in view | 100 × 4 both                  |                  1,502 ms |   0 | 40 ms |               1.15 s |      197 | easy; one fight over `?pane=` on mount               |
| C: SvelteKit 3.4.1 + Svelte 5.59.2         |                                **47.9 KB** | 100 × 4 both                  | **1,909 ms, over budget** |   0 | 40 ms | 1.29 s (`bun --bun`) |       47 | `svelte.config.ts` rejected; needed TypeScript 6.0.3 |

What the spikes settled: no runtime earns its weight (ADR 0014); the mascot goes inline so LCP is text (ADR 0018); the
curtain covers the stage only (ADR 0025, the owner's call).

## Requirements the design sets

The sources: the 17 artboards in this folder (the export, newest), the brief at
[docs/development/website-brief.md](../../development/website-brief.md), and the designer's handoff in
[handoff/](handoff/README.md) (its text and `build/` data only). The handoff's rendered reference pages, screenshots and
filmstrips are not in the repository; the owner's main checkout keeps them, untracked, in `docs/design/website/`.

All 51 moving, interactive and responsive pieces are in the [design inventory](research/13-design-inventory.md), each
with its artboard evidence, implementation, JS cost, reduced-motion and no-JS behaviour. The ones the prompt named:

| Piece                                         | Implementation                                                                                                                                                                                                |                            JS (gz, est.) | Reduced motion            | No JS                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------: | ------------------------- | -------------------------------------------- |
| Boot curtain                                  | CSS keyframes over the stage; a head script gates it once per session (`sessionStorage` in `try`/`catch`: blocked storage means no curtain); any key skips                                                    |                                   0.7 KB | none                      | none (shown only when a script set the gate) |
| Eye pupils                                    | pointer handler writing `transform`, CSS transition with a `linear()` spring                                                                                                                                  |       0.7 KB with the lens and crosshair | centred, still            | centred                                      |
| Ruler and col/row readouts                    | same handler, no easing                                                                                                                                                                                       |                             in the above | hidden                    | "ptr · off grid"                             |
| Frame that docks on scroll                    | a scroll timeline from script (`journey.ts`: Web Animations on a `ScrollTimeline`) moving one fixed frame; static frames per section underneath                                                               |     2.4 KB with section enters, measured | static frames, crossfade  | static frames                                |
| Demo: play, pause, replay, Read as text, tabs | build-time HTML of the finished turn; the script only reveals steps; shared `tabs.ts`                                                                                                                         | 2.2 KB measured, with the crop (task 10) | finished turn at once     | finished turn, readable                      |
| Cropped swipeable terminal at 390             | CSS scroll-snap box, a tap or swipe syncs the two-tab switch                                                                                                                                                  |           in the demo's 2.2 KB (task 10) | instant scroll            | still swipes                                 |
| Nav sliding frame                             | small TS, `transform` 240 ms, instant from the keyboard                                                                                                                                                       |                     1.1 KB with the dock | jumps                     | rests on the current page                    |
| Label decode                                  | stepped glyph resolve, 4 frames, real text kept for screen readers                                                                                                                                            |                                   shared | none                      | plain labels                                 |
| Docked bar and progress line                  | IntersectionObserver plus CSS transition; progress by `scaleX`                                                                                                                                                |                               in the nav | appears                   | never docks                                  |
| Menu sheet at 390                             | native `<dialog>`, `@starting-style` entry, 30 ms stagger                                                                                                                                                     |                                   0.2 KB | appears                   | a link to the menu list in the footer        |
| Copy button, three states                     | one delegated listener; idle, copied, blocked (selects the command, announces it)                                                                                                                             |                                   0.4 KB | same                      | command selectable                           |
| Footer light                                  | pointer handler, two radial lights by `transform`                                                                                                                                                             |                                  0.24 KB | parked at centre          | parked                                       |
| 404 find-the-ghost                            | the search frame follows the pointer; the hidden link activates when found                                                                                                                                    |                              1.9 KB page | frame starts on the ghost | three plain exits                            |
| Release notes filters, `f`, rail marker       | toggle buttons, `?show=`, `f` with an off control beside the hint, remembered per browser (`localStorage` in `try`/`catch`; with storage blocked the control still works for the visit), IntersectionObserver |     1.64 KB measured (0.74 KB estimated) | jumps                     | all groups shown                             |
| Per-day chart                                 | build-time HTML and CSS from git                                                                                                                                                                              |                                        0 | static                    | static                                       |

Landing page total, one bundle: about 12.1 KB gzipped, 6.7 KB of which is the glyph field's data.

Design gaps found and how they are settled: the Performance group gets its own filter chip (owner); the clipboard-blocked
state is "SELECTED" plus an announcement (owner); a phone string is an optional `short` variant (owner, content model
below); the 147 broken colour values are resolved below; the handoff's 29 disagreements with the export are listed in
[handoff vs export](research/handoff-vs-export.md) (the export wins unless the handoff says otherwise).

### The broken colour values

147 values in the export (and the same in the handoff's rendered pages) are a Python `<function <lambda>>` repr where a
colour belongs. Resolved by the owner's rules ([full mapping](research/broken-colours.md)):

| Rule                                                                                                                   | Values | Resolves to                                                                       |
| ---------------------------------------------------------------------------------------------------------------------- | -----: | --------------------------------------------------------------------------------- |
| Each Components swatch takes its labelled token (the broken value is the swatch's 1 px inset ring; its fill is intact) |     18 | the swatch's own token (the ring then disappears into the fill: owner to confirm) |
| Tick patterns and borders on surface-1 cards                                                                           |     80 | `--line-2` `#2A2A34`                                                              |
| Secondary buttons, COPY buttons, the version chip, the tooltip, the process chips (same element intact elsewhere)      |     23 | `--line-2`                                                                        |
| Not placed with confidence                                                                                             |     26 | `--line-2` by default; check in the build's screenshot review (below)             |

The rule "every intact tick uses `--line-2`" holds for minor ticks only. Major ticks use `#3A3A47` (10 places), and the
hero frame's ticks use 30% and 42% white. `#3A3A47` is not on the token sheet but draws major ticks and schematic lines,
so `tokens.css` adds `--line-3: #3a3a47` (the handoff's own `tokens.css` names it the same way).

Check in the build's screenshot review. These 26 values take `--line-2` until the screenshots say otherwise; each is
quoted with its file in [broken-colours.md](research/broken-colours.md#c-not-placed-with-confidence-26):

- the inset outlines on the "Docs" and "Source" buttons of the menu sheet (2), and on the Atom and GitHub links of the
  release notes header at 1440 and 390 (4): `--line-1` is the alternative;
- the amber release state chip's outline at 1440 and 390 (3): `--busy-eye` or `--busy` are the alternatives;
- the joined filter chips, ALL to INTERNAL, at 1440 and 390 (10): `--line-1`, like the nav's joined pair, is the
  alternative;
- the `f` keycap in "press f to filter" (1);
- the release rail's version frame at 1440 and 390 (2): the frame's 18% white is the alternative;
- the 390 demo's two-tab switch (2), the 390 pager's inactive bar (1) and the boot timeline's baseline (1).

## Findings by area

Each area's research file holds the sources, with dates, and the options compared in a table. Only the decisions and the
facts that drove them are repeated here.

### 1, 2, 16 · Framework, interactivity, tooling ([research](research/01-framework-runtime-tooling.md), [TypeScript 7](research/16-typescript-7.md))

- Astro 7 ships 0 KB of JS on a page with no scripts; `astro.config.ts` works; `bun run build` works. Server islands:
  not needed, nothing is per-request. Client router: 5.6 KB, not used; cross-document `@view-transition` is the
  enhancement (limited availability, 0 KB).
- Majors: Astro 5.0 2024-12-03, 6.0 2026-03-10, 7.0 2026-06-22 (three in nineteen months); security fixes for one
  previous major only. SvelteKit 3.0 2026-10-01. React Router 8.0 2026-06-17.
- Hello-island runtime, gzipped: React 19 67.8 KB, Svelte 5 20.3 KB, Solid 2 13.3 KB, Preact 11 5.5 KB, plain TS 0.2 KB.
- TypeScript 7.0.2 has no `contentMappers` (a 7.1 option) and passes a type error in an `.astro` file; tsrs with the
  content mapper catches it. `astro check` and the Astro language server need TypeScript 6. tsrs is the repo's checker
  already (`tools/package.json:34`, `hk.pkl:18`).
- Config formats: TypeScript for Astro, Playwright and oxlint; JSONC for Wrangler (it reads JSONC, JSON or TOML);
  Lighthouse CI reads only JSON, YAML or JavaScript, which is one reason it is not used (Lighthouse runs as a spec).

### 3, 5 · Platform CSS and motion ([research](research/03-platform-css-and-motion.md))

Baseline from web-features 3.48.0 (2026-11-26). Widely available: container size queries, `:has()`, cascade layers,
nesting, `color-mix()`, `text-wrap: balance`, `linear()` easing, `<dialog>`, `inert`, `clipboard.writeText`. Newly
available (used with a fallback): scroll-driven animations (2026-10-27, Firefox 159; fallback the static frames),
`@property`, `@starting-style`, `transition-behavior: allow-discrete`, popover, invoker commands, `<details name>`,
same-document view transitions. Limited (enhancement or not used): anchor positioning, cross-document view
transitions, `closedby`, `interpolate-size`, `text-wrap: pretty`, scroll-state queries, Speculation Rules.

All 29 motion moments map to the platform: 15 CSS transitions, 7 CSS keyframes, 3 scroll timelines, 4 small TS loops.
Motion 14.14.0 mini is 3.5 KB, hybrid 27.7 KB; GSAP 3.15.1 with ScrollTrigger 45.5 KB under Webflow's licence.

Judged with emil-design-eng: transform and opacity only, ease-out, instant from the keyboard, transitions (not
keyframes) for anything the pointer drives — the platform does all of it. The one place it may fight the design is the
lens and pupils: decorative pointer tracking, where a spring that keeps its velocity when the pointer moves again
reads more alive. CSS `linear()` copies the spring's shape but restarts its velocity. If the build shows it, Motion's
mini build (3.5 KB) is the measured upgrade (risk 3).

### 4, 6 · Styling, fonts, images ([research](research/04-styling-fonts-and-images.md))

- Tailwind 4.3.5 (2026-11-06) output for the landing page's declarations: 9.5 KB gz against 7.3 KB hand-written; 935
  unique inline declarations, mostly raw pixel values.
- The Fontsource `latin` files lack the terminal's glyphs (checked: no U+2500, U+2580, U+276F or U+2713). Own subsets:
  Hanken Grotesk 400–800 15.7 KB, JetBrains Mono 400–500 with box and block ranges and no code ligatures 11.7 KB.
  `✓ ↻ ∴ ▮` are in neither font: a third woff2 holds only those four, subset from JuliaMono v0.63.2 (SIL Open Font
  License 1.1, every glyph 0.600 em like JetBrains Mono's cell, 908 bytes), loaded through `unicode-range` so it is
  fetched only on a page that draws one ([ADR 0017](../../decisions/0017-website-font-subsets.md)). It is its own family,
  `Julia Glyphs`, listed after JetBrains Mono in `--mono`; the font coverage test counts it.
  Fallbacks: metric overrides from Capsize; Courier New has JetBrains Mono's 0.6 em advance, so the grid holds while the
  font loads. Preload both woff2 files, `font-display: swap`.
- Images: brand SVGs as exported (ADR 0018), the hero mascot inline, other copies lazy `<img>` with sizes; the glyph
  field is canvas from `field.json`; the static `og-image.png`; no satori (0.63, pre-1.0) and no resvg (last release
  2024-03). The README's animated WebP is not used: the demo is live DOM.

### 7, 8 · SEO and AEO ([research](research/07-seo-and-aeo.md))

- Hand-written, 0 dependencies: titles and descriptions from `words.ts`, a canonical on every page from the site
  origin, `sitemap.xml` (accurate `lastmod` only), `robots.txt`, Open Graph and X tags with the static 1200 × 630 card,
  the Atom feed (RFC 4287) with an autodiscovery link.
- JSON-LD: `WebSite` (Google shows the site name) and `SoftwareApplication` (no rich result without ratings, which
  ghostframe will not fake; kept as honest data for other readers). No `FAQPage`: FAQ rich results were deprecated
  2026-05-07.
- The 404: a real 404 status, checked by a browser test; Lighthouse audits `/404.html` (ADR 0027). The research's
  "SEO 92 on a 404" was wrong: Lighthouse does not score a 404 response at all.
- AEO: `/llms.txt` and a Markdown copy of each page, linked with `rel="alternate"`. Evidence of effect is weak (Google
  says the files are not needed for Search, 2026-06-15; Ahrefs logs, 2026-06-15: 97% of llms.txt files got no requests); kept because it is cheap
  and the readers are coding agents. Answer-first copy and real FAQ answers are written for people; no evidence they
  move AI citations, so they are not justified that way. No `llms-full.txt`: not in the spec, and `index.md` holds the
  whole landing page. Lighthouse's Agentic Browsing category audits `llms.txt`: see [agentic browsing](#agentic-browsing).
- Crawlers: all allowed, training included (ADR 0026). Cloudflare's AI bot blocking and managed robots.txt off.
- Trailing slash: directory-format pages, `/releases/` everywhere, `html_handling: "auto-trailing-slash"`.

### 10, 11 · Delivery and security ([research](research/10-cloudflare-delivery-and-security.md))

- Cloudflare's Pages docs (2026-11-28) send new static sites to Workers. Assets-only Worker: `assets.directory`,
  `not_found_handling: "404-page"`, `html_handling: "auto-trailing-slash"`; asset requests free and unlimited; 20,000
  files, 25 MiB each; `_headers` 100 rules, 2,000 characters a line.
- Compression: Cloudflare serves zstd where the browser asks (Baseline newly available, Safari 26.3) and Brotli
  otherwise; HTTP/3 is a zone toggle. Early Hints on Workers needs a workaround and gains little on cacheable pages: not
  used. Speculation Rules: one inline `prefetch` rule for `/releases/` (Chromium only, harmless elsewhere), hashed in
  the CSP. bfcache: nothing sets `no-store`, no `unload` handlers.
- Render path. First paint waits for the page alone; fonts are preloaded, and the hero text is the LCP. On
  Lighthouse's mobile run a page arrives in about 600 ms up to 14.6 KB and 750 ms up to 43.8 KB, against an FCP that
  scores 1 only up to about 1074 ms. Three stylesheets linked in `<head>` had pushed `/` to 1203 ms.
  - Inline: the first viewport's styles, that is the tokens in `tokens.css`, fonts, page shell, nav, hero, frame, stage
    and status rail. `/` carries 11.9 KB of them, gzipped.
  - In `<body>`: each below-fold section's styles, as its own hashed, immutably cached stylesheet, linked just before
    its section (`build/css/below-fold.ts`). The groups are `BELOW_FOLD` there, one per below-fold section, the footer
    and the journey's frame. Chrome loads such a link at Medium priority and holds back only the content after it. Lighthouse's
    simulation leaves it out of first paint.
  - Where tokens live. `src/styles/tokens.css` holds the first viewport's tokens and those two or more sections share;
    it is inline on every page. A token only one page's first viewport uses lives in
    `src/styles/page-tokens/<page>.css`, which that page's component imports, so it is inline on that page alone; the
    page and the modules that build it are listed in `PAGE_TOKENS` (`build/tokens/tokens.ts`). A token only one
    below-fold section uses lives in `src/styles/tokens/<group>.css`, which that section's component imports, so it
    rides in the group's stylesheet. The site checks name any module outside the group or page that uses one, a token
    file no group carries, a page token file for no listed page, and one no component imports.
  - A new section's styles join a below-fold group, not the inline styles.
  - A piece's own values (meter, stage, demo beats, footer lattice) are custom properties, which the CSP will not allow
    as a style attribute. They merge into one `<style>` per page (`build/css/value-styles.ts`): one CSP hash per page.
  - No script work runs inside the first paint. The inline head script marks the first frame, and scripts whose
    observers would call back there wait for it (`src/page/first-frame.ts`). Otherwise Lighthouse's simulation makes
    first paint wait for those scripts' downloads.
  - The site checks hold the budgets: no stylesheet in `<head>`; each page at most 40 KB gzipped; its inline styles
    at most 14 KB; the CSP line at most 1,400 characters. `mise run checks` prints each page against its budgets.
- Headers, written by the build (`build/headers`, checked in the walking skeleton):

| Header                       | Value                                                                                                                                                                                                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content-Security-Policy      | `default-src 'self'; script-src 'self' <sha256 of each inline script>; style-src 'self' <sha256 of each inline style>; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'` |
| X-Content-Type-Options       | `nosniff`                                                                                                                                                                                                                                                         |
| Referrer-Policy              | `strict-origin-when-cross-origin`                                                                                                                                                                                                                                 |
| Cross-Origin-Opener-Policy   | `same-origin`                                                                                                                                                                                                                                                     |
| Permissions-Policy           | `camera=(), microphone=(), geolocation=()`                                                                                                                                                                                                                        |
| Cache-Control on `/_astro/*` | `public, max-age=31536000, immutable` (everything else keeps the revalidating default)                                                                                                                                                                            |
| Strict-Transport-Security    | on the zone: `max-age=31536000`, no `preload`, no `includeSubDomains`                                                                                                                                                                                             |

Lighthouse 13.6 weights `csp-xss`, `has-hsts`, COOP, clickjacking and Trusted Types at 0: they never cost Best
Practices, but a CSP violation logs a console error, which does. Trusted Types (`require-trusted-types-for 'script'`)
is left for the build to try: the site writes `textContent`, not `innerHTML`, so it should cost nothing; no evidence
yet. COEP and CORP: not needed, nothing needs cross-origin isolation.

### 9, 12, 14 · Repo fit, tests, content ([research](research/09-repo-fit-tests-and-content.md))

- `site/` is its own package beside `tools/` (ADR 0022). `claude plugin test .` runs every `*.test.ts` under the repo
  (checked: it skips `node_modules` and `*.spec.ts`), so site unit tests are `*.spec.ts` and browser tests `*.e2e.ts`.
- Release text from release-please only, git for counts (ADR 0019). The pending 1.0.0 changelog leaks "(7.14)" in the
  #56 Docs entry; the internal-name check fails on it.
- Repo changes the build needs, each noted, none made here: a `site` commitlint scope; a Dependabot entry for `/site`
  with majors split out; `exclude-paths: ["site"]` in release-please; `site/**/fixtures/**` in `.oxfmtrc.json` (oxfmt
  rewrites Markdown fixtures); the website's jobs in `ci.yml`.

## The module map

In codebase-design terms. Each module is named with the glossary's words, holds a lot behind a small interface, and is
tested through that interface.

| Module                                                         | Interface                                                                                                                                                                                                              | What it hides                                                                                                                 | Tested by                                                                                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **site data** (`build/site-data`)                              | `siteData()` for the build, `readSiteData(repo)` for checks and specs → facts, releases, brand bytes; `SITE_INPUTS`, `BRAND_FILES`; `readGlyphInputs(repo)` (`GLYPH_INPUTS`, for the font subsets), `readBunPin(repo)` | which files hold which fact, the one rule for a missing input, finding the repo; the only module that opens a repository file | specs over a fixture repo; a spec ties `SITE_INPUTS` to the CI job's list                      |
| **facts** (`build/facts`), inside site data                    | `readFacts(repo)` → version, Claude Code range, install commands and the one to show, eye thresholds, what the status line needs; `checkFacts(html, facts)`                                                            | parsing plugin.json, the README and the status line's tone rule; naming the fact and file on failure                          | specs with literal expectations                                                                |
| **release notes** (`build/release-notes`)                      | `readReleases(changelog)` (called by site data), `releaseNotesPage(releases)` → chips with counts, feed path; `atomFeed(releases, origin)`                                                                             | both heading forms, change-row parsing, counting, escaping                                                                    | specs on the real pending 1.0.0 changelog                                                      |
| **page text** (`build/page-text`)                              | `pageText(html, { demo })`, `pageCode(html)`, `builtPages(dist)`, `builtFile(dist, page)`                                                                                                                              | what counts as visible text, the demo exclusion, where each page is served                                                    | specs                                                                                          |
| **llms.txt** (`build/llms`)                                    | `llmsTxt(siteData, { origin, summary })` → the `/llms.txt` text                                                                                                                                                        | the llmstxt.org layout; which facts and links it carries                                                                      | specs with literal expectations and Lighthouse's own rule; the site checks read the built file |
| **SEO** (`build/seo`)                                          | `SITEMAP_PAGES`, `sitemapPages(repo)` → each page with its lastmod; `sitemapXml(pages, origin)`                                                                                                                        | which inputs date which page (from `SITE_INPUTS`), the sitemaps.org layout                                                    | specs with literal expectations                                                                |
| **brand copy** (`build/brand`)                                 | `bun build/brand/copy.ts`: writes site data's brand bytes into `public/brand`                                                                                                                                          | nothing beyond the copy; the site check proves the bytes                                                                      | the site check                                                                                 |
| **font subsets** (`build/fonts`)                               | `bun build/fonts/subset.ts`: runs fontTools on the upstream fonts with the glyph list                                                                                                                                  | the glyph list and the fontTools arguments                                                                                    | the font coverage browser test (see Test strategy)                                             |
| **tokens** (`build/tokens`)                                    | `readTokens(css)`, `undeclaredTokens`, `undeclaredBreakpoints`, `rawValues`                                                                                                                                            | CSS parsing; the token files are the only token source                                                                        | specs hold `tokens.css` to the Components artboard                                             |
| **headers** (`build/headers`)                                  | `siteHeaders(dist)` → the `_headers` text; `inlineScripts(html)`, which the script budget counts too                                                                                                                   | hashing inline scripts and styles, the line limit, rule joining                                                               | specs; browser tests run under the result                                                      |
| **site checks** (`build/checks`)                               | `checkSite({ site, repo })` → findings, each naming its file                                                                                                                                                           | facts, internal names, hand-written JS, brand bytes, tokens, breakpoints, raw design values; checker and lint proofs          | specs per rule over throwaway sites                                                            |
| **words** (`src/content/words.ts` + `src/content/Words.astro`) | one `Wording` per string: text, or text and `short`                                                                                                                                                                    | showing one variant by CSS                                                                                                    | browser test at 1440 and 390                                                                   |
| each **piece** (`src/<area>/`)                                 | `wire<Piece>(root)` over the finished HTML                                                                                                                                                                             | its pointer, scroll and keyboard handling                                                                                     | its own `*.e2e.ts` beside it                                                                   |

Seams: the repository is the one real seam (a fixture repo in specs, the real one in the build: two adapters). Pages
are thin: they ask site data and words, and render. Nothing else opens a repository file.

## The site/ tree

```text
site/
  README.md                    local dev, build and deploy, for a person
  AGENTS.md                    what an agent needs that the tree and configs cannot say; CLAUDE.md imports it
  mise.toml                    the site's tasks, the one place its commands live
  package.json  bun.lock  bunfig.toml
  tsconfig.json                Astro's strictest, then the repo's tsconfig.base.json; the .astro content mapper
  astro.config.ts              static output, directory pages, trailing slash
  playwright.config.ts         runs src/**/*.e2e.ts and tests/**/*.e2e.ts against the built site
  oxlint.config.ts             extends tools/oxlint.config.ts; type-aware on tsrs-lint
  wrangler.jsonc               the assets-only Worker
  src/
    site.ts                    the site origin, from the repository variable SITE_ORIGIN, or a stand-in the deploy refuses
    pages/                     routes only: each file picks its layout and renders its area's module
      index.astro  404.astro  releases/index.astro  releases/feed.xml.ts
      llms.txt.ts  robots.txt.ts  sitemap.xml.ts  index.md.ts  releases/index.md.ts
    layouts/Page.astro         head, canonical, skip link, the head script (motion switch, boot gate)
    styles/                    tokens.css, tokens/<group>.css and page-tokens/<page>.css (the only token sources), base.css, motion.css
    content/                   the site's words (words.ts, Words.astro) and data: session.ts, faq.ts, status-line.ts
    page/                      pieces of the page itself: sections' title blocks, ruler, section label, heading echo, the
                               stage scaling, and the shared controls every area uses (tabs, tooltip, press)
    nav/                       the nav, nav frame, label decode, docked bar, progress line, menu sheet
    frame/                     the frame: the lens, the crosshair, the journey, the slot
    mascot/                    the mascot, the eyes and eye state, the eye slip, the glyph field, the scan band, the ghost
    demo/                      the demo: session player, pane tabs, text version, the 390 crop
    features/                  Cockpit features
    status-line/               the status line: tiles, meters, the usage slider, the status rail
    install/                   command blocks and the copy button, terminal tabs, meters boot
    compatibility/             the compatibility matrix
    how-it-works/              the how-it-works diagram
    privacy/                   the privacy statement
    faq/                       the FAQ (native <details>)
    motion/                    the boot curtain and the ambient motion switch
    release-notes/             releases, filter chips, the release rail, the road to 1.0.0
    not-found/                 the search frame
    footer/                    the footer and the footer light
  build/                       build-time modules, never shipped; each folder holds its module, its spec and fixtures
    site-data/  facts/  release-notes/  page-text/  llms/  seo/  tokens/  headers/  brand/  fonts/  checks/
  tests/                       whole-site tests: landing, headers, Lighthouse; serve.ts, the local stand-in for Workers
  public/                      served as they are: fonts/ (the committed subsets); brand/ (copied at build, gitignored)
```

Rules behind it:

- **A folder per glossary section.** Each section of GLOSSARY.md is a folder in `src/`, and a piece lives in the folder
  of the section that defines it, named with the glossary's word; a piece two areas use (tabs, tooltip) lives in
  `page/`. `Piece.astro` holds its markup and scoped style, `piece.ts` its behaviour, `piece.e2e.ts` its browser test,
  side by side. An `.astro` script only imports its module and calls it; type-aware lint sees `.ts` files only.
- **Pages are routes.** A file in `pages/` has no logic beyond picking data and an area module.
- **Build-time code lives in `build/`**, one folder per module. Every spec (`*.spec.ts`) and fixture sits beside the
  module it tests, wherever that module is (`src/site.spec.ts` tests `src/site.ts`). Browser code never imports `build/`
  at runtime; pages import it at build time.
- **Names:** PascalCase for `.astro` files, kebab-case for `.ts`, the glossary's words for both.
- **Beside the plugin:** `site/` is its own package (ADR 0022), shares the repo's oxlint and oxfmt configs and commit
  rules, and is invisible to `claude plugin test` by its spec suffixes.

## Test strategy

Every piece of logic is built test-first, and tested at the cheapest level that sees the behaviour.

| Level      | Tool                                                                                                                                                 | What it holds                                                                                                                                                                                                                                                                                                                               | Why this level                                                                                            |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Spec       | `bun test`, `*.spec.ts` beside the module                                                                                                            | site data, facts, release notes and the page model, page text, `llms.txt`, tokens and breakpoints, headers, every site-check rule, the site origin                                                                                                                                                                                          | pure build-time logic; fast; literal expectations from the design or the real changelog, never recomputed |
| Proof      | `bun test`                                                                                                                                           | both type checkers fail on four planted errors (`.ts`, `.astro` frontmatter, `.astro` script, `.tsx`); oxlint reports the planted floating promise                                                                                                                                                                                          | a checker that silently stops checking fails the build                                                    |
| Site check | `bun build/checks/run.ts` over `dist/`                                                                                                               | facts and internal names on every page and in `llms.txt`, hand-written JS, brand bytes, undeclared tokens and breakpoints                                                                                                                                                                                                                   | properties of the built output as a whole                                                                 |
| Browser    | Playwright with Chrome, `*.e2e.ts` beside each piece; `@axe-core/playwright` on every built page                                                     | each piece's behaviour, keyboard use, no-JS, the real 404 status, the shipped CSP, words at 1440 and 390; on every page: no axe violation at WCAG 2.2 AA, no running animation under reduced motion; font coverage: each text node's computed first family against `coverage.json`, which the subset script writes with each woff2's sha256 | behaviour needs a real browser; tests import words and facts instead of pasting them                      |
| Budget     | `lighthouse` 13.6.0 as a spec, every built page, mobile and desktop, three runs each and the median asserted, Chrome with `--enable-features=WebMCP` | no scored audit below 1 in the four categories; Agentic Browsing: exactly the accessibility tree, CLS and `llms-txt` count, and all pass; scripts under 120 KB gzipped; CLS 0; LCP under 1.8 s on the mobile run (simulated slow 4G, 4× CPU: the mid-range phone)                                                                           | the hard constraints, as assertions; INP is held by the browser tests' interactions, not Lighthouse       |
| Design     | `bunx impeccable detect` and the Web Interface Guidelines audit (web-design-guidelines) on the built pages                                           | the brief makes both a gate on the built site; Impeccable's CLI exists on this machine but was not run here, so its fit as a CI step is unverified                                                                                                                                                                                          | the brief's quality bar, checked by the tools it names                                                    |
| Visual     | Playwright screenshots, generated on Linux CI                                                                                                        | a report against the artboards; gating waits on the owner's install-size decision                                                                                                                                                                                                                                                           | artboards are not pixel baselines; committed PNGs reach every user today                                  |
| Links      | lychee, already in the repo                                                                                                                          | the docs and the built pages' internal links                                                                                                                                                                                                                                                                                                |                                                                                                           |

## The CI job

Three jobs in `ci.yml` (ADR 0029, which supersedes 0021), all on the `site` decision in `tools/ci/map.ts`: a change
under `site/`, to a site input (the `site-input` area) or to the workflow turns them on. Together they run what
`mise -C site run check` runs, task for task (`build/checks/tasks.spec.ts` holds the two together); each step calls the
site's tasks as a person at the repository root does. Actions are pinned by hash, and no checkout keeps credentials.

**Website build** builds once and checks everything but Lighthouse:

1. **Check out code**, with `fetch-depth: 0` (the sitemap and the road to 1.0.0 read git history).
2. **Fetch the pending changelog**, when `CHANGELOG.md` is missing: the open release pull request's branch holds it
   until 1.0.0 is tagged.
3. **Install the toolchain**: Bun and lychee from `mise.toml`, and `tools/` too, because the site's lint extends
   `tools/oxlint.config.ts`.
4. **Install site packages**: `bun install --cwd site --frozen-lockfile --ignore-scripts`.
5. **Check the site code**: `typecheck`, `lint`, `fmt-check` and `test`, together.
6. **Build the site**: `build`, the one build; the later tasks find its sources unchanged and skip it.
7. **Check the built site**: `checks` and `links`.
8. **Run the browser tests**: `e2e`, with the runner's own Chrome; no browser download.
9. **Upload the built site**: `site/dist` as the `site-dist` artifact, kept one day.

**Website Lighthouse · Mobile** and **· Desktop**, one matrix job that needs the build: check out code, install the
toolchain and the site packages, **Download the built site**, then **Run Lighthouse on mobile** (`lighthouse-mobile`,
the LCP budget included) or **on desktop** (`lighthouse-desktop`). The spec audits the one preset `LIGHTHOUSE_PRESET`
names and stops on a missing or unknown one; each task sets it, and `mise run lighthouse` runs both. Every page and
preset still takes the median of three runs, at the owner's request.

The budget is 4 minutes per job, and each job's `timeout-minutes: 8` stands. The single job before the split took
5 min 1 s on Linux (run 46248286208, 4 min 44 s in the check step), over the budget, because the three Lighthouse runs
per page and preset roughly tripled the Lighthouse step. The split jobs' times on Linux (run 46306149863): Website
build 1 min 34 s, Website Lighthouse · Mobile 2 min 8 s, Website Lighthouse · Desktop 2 min 28 s, each under the
budget.

## The walking skeleton

Built test-first in a scratch git repo outside this one (28 commits), to prove the structure before any build. Every
slice went red for the right reason before its code existed; tests that passed at once were proved by breaking the code
they guard (the canonical link, the axe and reduced-motion checks, the LCP budget, the Agentic Browsing budget with
`llms.txt` moved aside).

What it holds: the build; `tokens.css` held to the artboard; the copy button in its three states; the release notes,
page model and feed from the real pending 1.0.0 changelog; facts read from plugin.json, the README and the status line;
the site checks; both checker proofs and the lint proof; the site origin; `_headers` with CSP hashes; words with phone
variants; axe and reduced motion on every page; `llms.txt` from site data; the CI job. Result: 78 specs, 19 browser
tests and 21 Lighthouse tests (6 runs: 100 in all four categories, Agentic Browsing 3 of 3, scripts under the ceiling,
CLS 0, LCP under 1.8 s), in 74 s.

The documents' review (a standards reviewer and a spec reviewer, fresh) then found and fixed: site data was not yet the
only module opening repository files (the brand check and one spec read them directly); `src/page` and `build/page`,
and `release-notes` and `build/releases`, shared names; the budget spec did not assert the JS ceiling or LCP; axe and
reduced motion were claimed but not tested; several sections and shared pieces had no folder.

What it found that research had missed: Lighthouse refuses to score a 404 response; oxfmt rewrites Markdown fixtures;
the plugin's test runner would run site tests named `*.test.ts`; Cloudflare joins a header two rules set; tsc and tsrs
agree on every `.ts` diagnostic and differ only in exit code (1 against 2); tsrs caught a real `aria-pressed` type error
in an `.astro` template.

What the architecture review changed (improve-codebase-architecture; the owner adopted 1 to 11, and 12 as a fact):

| #    | Before                                                                                                    | After                                                                                |
| ---- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1, 3 | pages and checks each read repo files, two ways of finding the repo, the CI list restated in three places | one site-data module owns the inputs; a spec ties the CI job to them                 |
| 2    | two checks each stripped tags their own way (already drifted once)                                        | one page-text module every text check reads                                          |
| 4    | chip counts computed in a template, seen only by a browser test                                           | the release notes module returns the page model; counts in a spec                    |
| 5    | the test server sent its own CSP with `'unsafe-inline'`; Lighthouse slept 600 ms                          | the build writes `_headers`; tests and Lighthouse run under it; health-checked start |
| 6    | the brand list in three places; a missing copy went unnoticed                                             | one list in site data; the check walks it both ways                                  |
| 7    | Lighthouse's page list by hand                                                                            | taken from `dist/`                                                                   |
| 8    | flat `parts/` and `tests/`; "copy" meant three things                                                     | a folder per glossary area, each test beside its piece; site strings are "words"     |
| 9    | the phone breakpoint written once in one file                                                             | `--bp-*` tokens; every `@media` width checked against them                           |
| 10   | lint fixtures nothing ran                                                                                 | a spec requires the type-aware finding                                               |
| 11   | browser tests pasted content                                                                              | they import words and facts                                                          |
| 12   | 60 and 85 would be copied into the site                                                                   | read from `statusline/render.ts`'s tone rule; the site is held to it                 |

## SEO, AEO and security plans in one place

- Every page: title and description from `words.ts`; canonical from `site.ts`; OG and X tags; one `h1`; landmarks; skip
  link. The landing page: `WebSite` and `SoftwareApplication` JSON-LD; a JSON-LD block is data, which CSP does not check.
- Social cards: the brand kit's `og-image.png` for Open Graph and `twitter-card.png` for X, both static, from
  `docs/design/brand/social/`; the favicon and app icon from `docs/design/brand/icons/`, all listed in `BRAND_FILES`
  and shipped as exported. The brand kit's `site.webmanifest` does not ship (below: no web app manifest).
- Files: `sitemap.xml`, `robots.txt` (all crawlers, the sitemap), `/llms.txt`, `index.md` and `releases/index.md`
  copies, `releases/feed.xml`; `_headers` sets their content types.
- Headers: the table in areas 10 and 11. HSTS on the zone.

## Agentic browsing

Lighthouse 13.6.0 already runs a fifth category, Agentic Browsing, in its default config: experimental, Chrome 150 or
later, scored as the fraction of audits that count and pass ([research](research/17-agentic-browsing.md),
[ADR 0028](../../decisions/0028-website-agentic-browsing.md)). The bar: every audit that counts passes on every page,
mobile and desktop, beside 100 in the other four. No upgrade was needed, so nothing changed in the other four or the
harness.

Measured in the skeleton on 2026-11-29 (Chrome 158 headless with `--enable-features=WebMCP`), the same on `/`,
`/releases/` and `/404.html`, mobile and desktop, with 100 in all four other categories on each:

| Audit                      | Result         | Why                                                                                     |
| -------------------------- | -------------- | --------------------------------------------------------------------------------------- |
| `agent-accessibility-tree` | pass           | no failure among its 33 axe rules (names, labels, ARIA); the same pages pass axe AA     |
| `cumulative-layout-shift`  | pass           | CLS 0                                                                                   |
| `llms-txt`                 | pass           | `/llms.txt` from `build/llms`: an H1, a blockquote, the commands, links at the origin   |
| `webmcp-registered-tools`  | informative    | WebMCP on, no tools registered (ADR 0028); informative audits never count               |
| `webmcp-form-coverage`     | not applicable | no forms                                                                                |
| `webmcp-schema-validity`   | not applicable | no tools and no form issues                                                             |
| `ard-schema`               | not applicable | `/.well-known/ard.json` answers 404 and nothing advertises one; no ARD entry to publish |

Agentic Browsing: 3 of 3 on every page.

Decisions, from the source rather than the docs (which describe neither weights nor "not applicable"):

- **`llms.txt` is site data, not a hand-written file.** `build/llms` writes it from the facts and the landing page's
  words; the site checks read it as they read a page, so a wrong version or an internal name in it fails the build.
  No `llms-full.txt`.
- **No `ard.json`.** ARD v0.91 is a proposal that catalogues agents, MCP servers and APIs; the site has none.
- **No WebMCP tools.** Three read-only tools (install commands, compatibility with a Claude Code version, the latest
  release) measured 755 bytes gzipped, but they repeat static facts an agent already reads in the HTML and
  `llms.txt`; the origin trial ends with Chrome 162 (stable 2027-02-02) and its token covers one origin, not chosen yet;
  the API moved from `navigator` to `document` this year. Without WebMCP, a guard on `document.modelContext` is the
  whole fallback. Registered tools would be informative: no gain in the category.
- **The spec turns WebMCP on.** `--enable-features=WebMCP` exposes it without a token, verified on Chrome 158: the
  WebMCP audits then run, so a form or tool added later is audited. The spec asserts the flag took.
- **Never `--only-categories=agentic-browsing`:** its CLS audit then errors, as the trace does not run.
- **CI:** the runner's Chrome is 158.0.8127.36 on `ubuntu-24.04`, past the minimum; the category needs nothing the other
  four do not. The Lighthouse jobs run it in the same Lighthouse spec. On Linux: 3 of 3 in every run (see What the
  build changed).

## Risks

| #   | Risk                                                                  | If it happens                                                                                                                                    |
| --- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | tsrs, a month-old beta port, misses an error or blocks the build      | the checker proof fails first; tsc 7.0.2 still checks every `.ts`; drop tsrs sooner on the triggers in ADR 0023; tsc 7.1 replaces it when stable |
| 2   | Astro's yearly major breaks the build                                 | the output is static HTML; upgrades stay on a branch until the full chain passes; one previous major gets security fixes                         |
| 3   | the CSS spring on the lens and pupils feels dead when retargeted      | Motion mini (3.5 KB) for those two pieces only                                                                                                   |
| 4   | Lighthouse 100 flakes on shared runners (simulated throttling varies) | the spec already takes the median of three runs; a crashed run fails with no rerun                                                               |
| 5   | scroll-driven animations misbehave in a newly supporting browser      | the journey sits inside `@supports`; turning it off leaves the static frames                                                                     |
| 6   | the 2,000-character CSP line fills with hashes                        | the build fails and says so; move inline scripts into files, which need no hash                                                                  |
| 7   | the status line's tone rule changes shape                             | the facts check fails, naming the file; update the pattern with it                                                                               |
| 8   | the release-please override for "(7.14)" is missed before tagging     | the internal-name check fails the site build; the release itself is unaffected                                                                   |
| 9   | Cloudflare's zone settings (AI blocking, managed robots.txt) turn on  | curl checks after the first deploy; they are on the owner's settings list                                                                        |
| 10  | a Lighthouse upgrade changes the experimental Agentic Browsing audits | the spec names the audits that count, so it fails by name; review against ADR 0028, then update the list                                         |

## Deliberately left out

| Left out                                         | Why                                                                                                       |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| React, Preact, Svelte, any UI runtime            | no piece holds shared state; 3.1 KB against 47.9–71.9 KB                                                  |
| shadcn/ui, Base UI                               | native controls cover four of five; Base UI with React is over the ceiling                                |
| Tailwind                                         | no component library to serve; the design is raw cell-grid values                                         |
| Motion, GSAP                                     | the platform covers all 29 moments; GSAP's licence is proprietary                                         |
| Three.js / WebGL                                 | the brief allows one piece at most; the chosen direction has none                                         |
| Astro content collections                        | the checks run outside Astro and need the same data                                                       |
| `astro check`, TypeScript 6                      | tsrs checks `.astro` files on TypeScript 7                                                                |
| `@lhci/cli`                                      | 294 packages against `lighthouse`'s 106; budgets read better as a TypeScript spec; it reads no TS config  |
| Server islands, SSR, an adapter, a client router | nothing per-request; cross-document view transitions cost 0 KB                                            |
| Cloudflare Web Analytics                         | its beacon is a third-party script; no self-hosting                                                       |
| A live GitHub star count                         | a runtime third-party request; the nav artboard draws no count                                            |
| FAQPage markup, satori OG images                 | no rich result since 2026-05-07; satori is pre-1.0 and resvg unreleased since 2024-03                     |
| A light theme, i18n                              | dark only for 1.0.0; one language, with no hard-coded locale paths, so room is left                       |
| `ard.json`, WebMCP tools, `llms-full.txt`        | nothing to catalogue; tools would repeat static facts behind a trial; not in the llms.txt spec (ADR 0028) |

## The owner's list

Decisions and settings only the owner can make, carried out of this research:

1. **Installing the plugin from a subfolder: investigate before 1.0.** Every plugin install downloads the whole repo
   (`source: "./"`): a shallow clone is 26 MB on disk (17 MB working tree, 13 MB of it `docs/`), a full clone 29 MB,
   measured 2026-11-28. `site/` adds an estimated under 1 MB without screenshot baselines (the skeleton commits 55 KB of
   source and a 127 KB lockfile; fonts 28 KB). Moving the plugin to a subfolder would ship neither `docs/` nor `site/`.
   Committing visual baselines waits on this.
2. **The domain.** The owner's repository variable `SITE_ORIGIN` (`https://<SITE_HOST>`) holds the origin, and
   `site/src/site.ts` reads it at build time. It must be a repository variable, not an environment one: every website
   job builds with it, and the deploy's rebuild must equal the tested build. Until it is set, builds use a workers.dev
   stand-in, which the deploy refuses. `tools/scripts/site-deploy-wizard.sh` sets it.
3. **The "(7.14)" leak.** A commit override on #56 before 1.0.0 is tagged, rewriting that Docs entry without the spec
   number.
4. **Cloudflare settings when the domain is set up:** AI bot blocking off, managed robots.txt off, HTTP/3 on, HSTS on
   the zone as in ADR 0020. Later: HSTS preload. The deploy wizard walks them, with Cloudflare's menu names as its docs
   gave them on 2026-12-02.
5. **The 18 swatch rings.** Whether the Components swatches' 1 px rings may vanish into their fills. The 26 unplaced
   colours are settled (`--line-2`, checked in the build's screenshot review) and `#3A3A47` is `--line-3`.
6. **The plugin's own thresholds.** `statusline/render.ts` repeats 60 and 85 as literals at lines 313, 325, 326 and 342
   besides the tone rule the site reads; one constant there would keep them together.

## Skills used

brainstorming (criteria and candidates), dispatching-parallel-agents and Matt Pocock's research (one background agent
per group of areas, findings in `research/`), prototype with tdd and test-driven-development (the spikes, budgets
first), grilling and domain-modeling (two rounds; ADRs and the glossary), codebase-design (the module map),
improve-codebase-architecture (the review above), writing-for-agents (this file and the AGENTS.md below),
emil-design-eng and web-design-guidelines (the motion judgement and the quality bar), verification-before-completion,
requesting-code-review and Matt Pocock's code-review (a fresh reviewer on these documents). Not available: Impeccable is
not installed as a skill (only its CLI is on this machine), so its critique and audit did not run; wayfinder was
dropped at the owner's request. The research agents covered areas in groups (1, 2, 16; 3, 5; 4, 6; 7, 8; 9, 12, 14;
10, 11; 13), not one agent per area.

## site/AGENTS.md

The build wrote it from the draft that stood here: [site/AGENTS.md](../../../site/AGENTS.md) is the one source for
agents working in `site/`, and `site/CLAUDE.md` imports it. Run everything with `mise run check` from `site/`.

## What the build changed

Where the build settled something this file states otherwise, the build's choice holds:

- **Commands are mise tasks.** `site/mise.toml` holds every site command (`setup`, `typecheck`, `lint`, `test`,
  `build`, `checks`, `e2e`, `lighthouse`, `check` and more), with sources so unchanged work is skipped;
  `package.json` has no scripts.
- **Isolated installs.** `site/bunfig.toml` sets `linker = "isolated"`: a package sees only what it declares.
- **The repo's TypeScript options.** `site/tsconfig.json` extends `tsconfig.base.json` after Astro's strictest preset,
  with three overrides, each with its reason beside it.
- **`#build/` subpath imports.** `package.json`'s `imports` field maps `#build/*` to `build/*.ts`; a spec proves Bun,
  tsc, tsrs and Astro's build all resolve it.
- **DESIGN.md points at `tokens.css`.** It holds the design's rules and names tokens, never their values; the design
  record spec holds it to that instead of comparing copies.
- **The font coverage check is a browser test.** `tests/fonts.e2e.ts` reads each rendered text node's computed first
  font family and tests its characters against `public/fonts/coverage.json`, which the subset script writes with each
  woff2's sha256; it is not a `dist/` site check. The glyph face is its own family, `Julia Glyphs`, listed after
  JetBrains Mono in `--mono`.
- **Lint.** `site/oxlint.config.ts` extends `tools/oxlint.config.ts`; the repo's own lint skips `site/`; the build job
  installs `tools/` so the import resolves.
- **Breakpoints.** `--bp-narrow` 1023px (the 390 layout below it, HANDOFF section 9), `--bp-fluid` 599px, `--bp-pair`
  768px, `--bp-wide` 1439px. `--bp-phone` is gone.
- **Lighthouse runs three times per page and preset** and asserts on Lighthouse's `computeMedianRun`. A crashed run fails
  with no rerun. Every run is recorded in the job summary.
- **Run 1 of `/` is cold on a runner, so the Lighthouse spec audits `/` once first and discards it.** In 10 of 10 mobile
  jobs run 1 read TBT 57 to 1233 and FCP 1.1 to 2.6 s, while runs 2 and 3 read TBT 2 to 29 and FCP 0.9 to 1.0 s. The median
  of three is chosen by FCP and TTI, not TBT, and picked the cold run once in four (TBT 174, a failed job). The warm-up
  is not a retry: its report is never read, and every page still takes the median of its own three counted runs.
- **The earlier TBT flake was Chrome's first compositor frame** (`ProxyMain::RequestNewLayerTreeFrameSink`, 23 to 30 ms
  real, also on a blank page), which the median absorbs. **NO_NAVSTART** came from Chrome's spare renderer racing the
  trace; the fix is `--disable-features=<chrome-launcher defaults>,SpareRendererForSitePerProcess`, since Chrome honours
  only the last `--disable-features` (`tests/chrome-flags.ts`).
- **Linux numbers**, five consecutive Site runs on 758e583: 90 of 90 Lighthouse runs at 100 in all four categories,
  Agentic Browsing 3 of 3, TBT 0, CLS 0, mobile LCP 752 to 761 ms, desktop 201 to 282 ms. This replaces the earlier
  "not measured on a Linux runner".
- **The sitemap's `lastmod` comes from git**, through site data's `lastChanged`: the committer date of the last commit
  that touches a page's inputs. The build needs full history, and fails on a shallow clone or a missing input.
- **The 404 board draws no page overlay**, and the status rail (`src/status-line/`) starts in its empty state: an empty
  slot and three tiles with no reading.
- **The landing page's structured data, Markdown copy and share cards** (task 16). `build/seo/json-ld.ts` writes the
  `WebSite` and `SoftwareApplication` JSON-LD from the facts, no offers or rating; it is a data block, so the CSP hashes
  nothing for it. `/index.md` is the landing page as Markdown (`src/content/twin.ts`, the demo left out), linked with
  `rel="alternate" type="text/markdown"` and from `llms.txt`, which now also says what the status line needs; `_headers`
  serves it as `text/markdown; charset=utf-8`. The site checks read `.md` files as pages: their code spans are checked
  as commands, and only the README's exact words for what the status line needs may name a runtime. Every page carries
  Open Graph and X tags with head.html's text and the brand kit's two cards on the site origin.
- **No web app manifest is linked.** Lighthouse 13.6 has no manifest or installability audit (the PWA category left in
  12), and the brand kit's `site.webmanifest` names `/icon-192.png` and two more icons at the root that the site does not
  ship, and `display: standalone`, which would make the site an installable app: an owner's call, not a template line.
- **No script reads layout before the first frame** (`src/page/first-frame.e2e.ts`): the nav frame measuring its link,
  the 404's search frame and the demo's in-view check each forced the page's whole first layout inside their own script
  task. They now wait for the first frame (`first-frame.ts`), where the layout is already done.
- **The mobile TBT left on `/404.html` and `/releases/` is the harness, not the page** (Windows, measured in task 16).
  A fresh Chrome profile per Lighthouse run compiles GPU shaders (Dawn on D3D11, `CompileShaderFXC`) on the GPU process's
  main thread during navigation; the page's renderer then blocks 25 to 30 ms creating its compositor frame sink
  (`GpuChannel::CreateCommandBuffer`), which Lantern multiplies by 4 into a 100 to 120 ms unattributable task straddling
  first paint. The same GPU tasks run on a blank page. With `--disable-gpu` both pages read TBT 0 in 5 of 5 runs; the
  flag is not adopted, as it moves canvas drawing into the renderer. The Linux runs above read TBT 0 throughout.
- **Per page, task 16, Windows, Lighthouse 13.6.0**, medians of three: JS gzipped (inline + network) `/` 47,621 B,
  `/404.html` 18,621 B mobile (31,092 desktop), `/releases/` 16,383 B mobile (28,854 desktop); mobile LCP `/` 849 ms,
  `/404.html` 760, `/releases/` 610; desktop LCP 232, 205 and 175; mobile TBT 41, 60 and 59; desktop TBT 0 everywhere.
- **The wordmark's two fill colours** are the owner's: `#56525f` and `#2b2932` (the reference's Footer.html:495;
  `--wordmark-top` and `--wordmark-bottom` in `tokens.css`).

### PR 3: the release notes and the boot curtain

- **The release prose comes from the release doc** (ADR 0034, amending 0019 for prose): the summary, highlights,
  "Also in", requirements and known limits come from `docs/development/releases/<version>.md`; change rows come only
  from `CHANGELOG.md`, and git gives numbers, dates and short commits, never a subject.
- **The release state comes from the tag** `v<version>`: tagged and newest reads `latest` with the changelog's date,
  tagged and older the date alone, untagged `on main · not tagged yet` in amber with no date. The state can lag a tag by
  one deploy.
- **The Markdown twin keeps quoted history apart**: `/releases/index.md` puts every sentence taken from the changelog or
  the release doc between a `<!-- quoted -->` and a `<!-- /quoted -->` line, which the checks read as `[data-quoted]`,
  so main's quoted-history rule holds in Markdown too.
- **The boot curtain's gate** is the inline head script: on a page marked `data-boot-page` (`/` only) it sets
  `data-boot` once per session (`sessionStorage['gf-boot']`), only wider than `--bp-narrow`, never under reduced motion
  or with ambient motion off; storage that throws means no curtain. Below `--bp-narrow` the curtain never shows and
  does not spend `gf-boot`. It covers the stage's art only (the headline is the page's own from the first paint), and
  repaints only the log, the hex dump, the targeting lines, the frame copy and the eyes' band: the board's full-stage
  veil, frame hold and flash cost desktop Speed Index its score of 1.
- **Per page, PR 3, Windows, Lighthouse 13.6.0** (`dist/` with the pending changelog; medians of three, the mobile
  ones from the passing rerun: the first mobile run read LCP 1,656 ms on `/releases/` and 2,109 ms on one `/` run):

  | Page         | Page, gzipped      | Inline styles, gzipped | JS gzipped (inline + network)   | Mobile LCP / TBT | Desktop LCP / TBT |
  | ------------ | ------------------ | ---------------------- | ------------------------------- | ---------------- | ----------------- |
  | `/`          | 39,539 of 40,960 B | 13,447 of 14,336 B     | 50,707 B (2,963 + 47,744)       | 854 ms / 14 ms   | 534 ms / 0 ms     |
  | `/404.html`  | 15,572 of 40,960 B | 9,752 of 14,336 B      | 20,072 B mobile, 32,975 desktop | 762 ms / 51 ms   | 221 ms / 0 ms     |
  | `/releases/` | 26,410 of 40,960 B | 9,874 of 14,336 B      | 23,622 B (2,435 + 21,187)       | 832 ms / 24 ms   | 221 ms / 0 ms     |

  Speed Index on `/`: mobile 1,192 to 1,238 ms over three runs (the curtain shows nowhere below `--bp-narrow`;
  Lighthouse scores mobile Speed Index 1 up to about 1,970 ms). Desktop, with the curtain playing, 703 to 724 ms over
  five runs, each scored 1, against about 740 ms, where the score would round below 1.

- **Headroom.** `/` has 1,421 B of page and 889 B of inline styles left: the next first-viewport addition to `/` needs
  a trim first (the curtain's hex dump is the largest piece). `/releases/` has 14,550 B of page left. With no
  changelog it is 15,245 B, so release 1.0.0 (86 change rows, four highlights, four "Also in" items) costs 11,165 B
  gzipped: one more release that size fits, and the one after it needs older releases folded or moved first.
- **Mobile TBT on `/`: no measurable cost from PR 3 locally; on Linux the risk is single-run variance.** The curtain's
  markup is `display: none` below `--bp-narrow`, so a phone parses it (about 3 ms of a 4x-throttled load) and never
  styles or lays it out; throttled traces of main (`d1ca0a3`) and PR 3 agree within noise on style, layout and script.
  An interleaved A/B on Windows (ten runs each) read medians of 13 ms on main and 6.5 ms on PR 3, but single runs spread
  from 0 to 38 ms on both, so the medians separate nothing. The TBT a run shows depends on whether the document's second
  long task (about 97 ms simulated) ends after FCP. Linux CI, three runs a job: main after #184 read 301, 4, 0; 29, 0,
  1; and 11, 0, 5. PR 3 read 50, 27 (the median run), 71 on `542d470`, the third failing TBT, and 5, 12 (the median
  run), 4 on `c6f98ea`. Lighthouse scores TBT 1 only up to 64 ms, so one slow run near that line can fail a job on
  either branch.
- **Desktop Speed Index on `/` is marginal on this Windows machine with or without the curtain**: in task 6's
  measurements the page with the curtain hidden read 705, 756, 739, 760 and 694 ms, scoring 0.99 on 3 of the 5 (the
  score rounds below 1 from about 740 ms). Linux CI scores it 1 on every run.
- **Local mobile LCP is bimodal on Windows.** The h1 is the LCP element in every run, but Lantern sometimes simulates it
  at about 1,656 ms instead of with first paint (`/releases/` in 2 of 3 runs once, `/` at 2,109 ms in 1 of 3; the
  same with or without PR 3's last change). The rerun passed 9 of 9; Linux CI has not shown it.
- **Linux CI on `c6f98ea`** ([run 46738811476](https://github.com/tashfiqul-islam/ghostframe/actions/runs/46738811476),
  all green), runs 1, 2 and 3, every run passing; (m) marks the median run, the one Lighthouse's `computeMedianRun` picks
  from the three, which is not always the median of a column's values:

  | Page         | Mobile TBT, ms | Mobile LCP, ms    | Desktop TBT, ms | Desktop LCP, ms   | JS gzipped (inline + network) |
  | ------------ | -------------- | ----------------- | --------------- | ----------------- | ----------------------------- |
  | `/`          | 5, 12 (m), 4   | 876, 836 (m), 813 | 0, 0, 0         | 233, 234 (m), 236 | 50,707 B (2,963 + 47,744)     |
  | `/404.html`  | 0, 0, 0 (m)    | 817, 809, 810 (m) | 0, 0, 0         | 210, 212 (m), 215 | 20,072 mobile, 32,975 desktop |
  | `/releases/` | 0, 0 (m), 0    | 775, 815 (m), 838 | 0, 0, 0         | 210, 222 (m), 224 | 23,622 B (2,435 + 21,187)     |

### PR 4: the deploy

- **Wrangler 4.168.0**, pinned exactly in `site/package.json` and read from `site/bun.lock`: published 2026-11-24, older
  than the repo's three-day release-age rule. Its `engines` asks for Node `>=22.12.0`, so the `deploy-check` and
  `deploy` tasks pin **Node 24.22.3** (LTS, 2026-11-10; 24.23.0 was inside the release-age window) at task level, as
  `fonts` pins Python. CI run 46757957565 installed no Node in the Website build job, so wrangler ran on the runner's
  own Node. The Website build and deploy jobs now install `node@24.22.3` in their setup step, and `ci.ts --check` holds
  each job's setup tools to every tool a mise task it runs pins.
- **`wrangler.jsonc` has no `main` and no `routes`**, with `workers_dev: false` and `preview_urls: false`. The deploy
  task (`build/deploy/deploy.ts`) runs `wrangler deploy --domain <host of the origin>`, which creates the Custom Domain
  on the first deploy, and refuses a placeholder origin before wrangler starts.
- **The origin is the repository variable `SITE_ORIGIN`**, read by `src/site.ts` at build time and passed to every
  website job in `ci.yml`. Unset, a build uses the workers.dev stand-in.
- **The dry run, measured** on Windows, 2026-12-02, with no Cloudflare credentials in the process: wrangler read 68
  files from `dist/`, reported `Total Upload: 0.36 KiB / gzip: 0.25 KiB` and no bindings, and exited 0 after
  `--dry-run: exiting now.` in 3.67 s. The Website build job runs it on every pull request; it passed in CI run
  46757957565.
- **The Website deploy job** (`site-deploy`, ADR 0035) needs the change detection, the Website build, the browser tests
  and Lighthouse, and runs on main only while the repository variable `SITE_DEPLOY` is `on`. It downloads the build's
  `site-changelog` and rebuilds. It stops unless the rebuild equals the tested `site-dist` artifact and its commit is
  still main's head. It deploys with the `site` environment's two secrets on that step alone, then runs `deployed`, the
  curl check of the live site. Its permissions are `contents: read`, and it is not in the Merge gate.
- **Firefox and Safari** (`mise run e2e-engines`, local only): Playwright's Firefox 159.0 and WebKit 27.2 failed two
  checks on 2026-12-02: the footer was drawn before its stylesheet, and WebKit had no `transferControlToOffscreen` for
  the glyph field. Now the footer's inline style hides it until `footer.*.css` shows it, and the glyph field stays
  unpainted where the transfer is missing. Both engines pass, 8 of 8 tests (2026-12-02). ADR 0033 holds the details.
- **The owner's setup** is one wizard, `tools/scripts/site-deploy-wizard.sh`: the host and zone checks, the API token,
  the `site` environment and its secrets, `SITE_ORIGIN`, the zone settings, and last `SITE_DEPLOY=on`.
