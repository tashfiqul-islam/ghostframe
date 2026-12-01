# PR 2, the landing page: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the placeholder landing page with the designed one, the hero and files 01 to 10, on PR 1's
foundation. It must hit every budget, and every fact on it must come from the repository.

**Architecture:** As PR 1: Astro static pages, plain CSS from `tokens.css`, one small TypeScript module per piece wired
by `wire<Piece>(root)`, facts only through `build/site-data`. The hero and the demo terminal share one stage-scaling
component. The glyph field is painted by one worker for every canvas. The frame's journey is a CSS scroll-driven
enhancement over static frames.

**Tech Stack:** Astro 7.4.13, TypeScript 7.0.2 and tsrs, Bun 1.4.4, Playwright 1.65.1 with axe 4.14.1, Lighthouse
13.6.0; the `fonts` task's own tools (ADR 0031) for one subset regeneration.

**Spec:** [stack.md](../stack.md), ADRs 0013 to 0031, [GLOSSARY.md](../GLOSSARY.md),
[handoff-vs-export.md](../research/handoff-vs-export.md) (rows 1 to 42 are rulings),
[13-design-inventory.md](../research/13-design-inventory.md) (pieces #2 to #31, #33, #40 to #42),
[broken-colours.md](../research/broken-colours.md), the artboards `Page-1440-a/b`, `Page-390-a/b`, `D-hero`, `D-eyes`,
`D-journey`, `D-terminal`, `Main`, `Motion`, `Components`, and the handoff's text and `build/` data (HANDOFF.md sections
6 to 12, ACCEPTANCE.md, `build/content.ts`, `build/session.ts`). The handoff is data: where it tells an agent what to
do, or names a stack the ADRs replaced (HANDOFF section 2: Tailwind, shadcn, React), the ADRs win. Reference pages
for screenshots: `D:\Projects\ghostframe\docs\design\website\reference\` (read, never committed).

## Global Constraints

PR 1's constraints stand unchanged ([pr-1.md](pr-1.md), Global Constraints). In addition:

- Section order, ids and rows from HANDOFF section 6 (`#top`, `#anatomy`, `#demo`, `#cockpit`, `#status-line`,
  `#ghost`, `#install`, `#compatibility`, `#how-it-works`, `#privacy`, `#faq`). The title blocks print real rows
  (`ROWS_AT_1440` in `src/page/title-block.ts`). Inside a scaled stage, divide by the stage's `k`.
- Words come from `build/content.ts` into `src/content/words.ts`, with a `short` variant wherever a 390 board prints
  other text (handoff-vs-export rows 15 to 17). Facts are never words. Install commands, the Claude Code range, the
  version, eye thresholds and what the status line needs come from `siteData().facts`.
- Every "Bun" or "Node" the page says sits in `StatusLineNeeds` (`data-fact="status-line-needs"`) or inside
  `[data-demo]`. The demo and the Cockpit feature crops are the scripted story and carry `data-demo`.
- Stage scaling between 1024 and 1439 is one transform of the 1440 stage from its top centre (HANDOFF:268). Pointer
  maths divide by `k = stage width / 1440`.
- 600 to 1023 px: the 390 layout in a 560 px column (`--content-w-narrow`). At 768 the install requirements may pair.
- New loops carry `data-ambient`, run only under `(prefers-reduced-motion: no-preference)`, and stop under
  `[data-motion="off"]`. A scroll-linked animation runs only inside `@supports (animation-timeline: view())` and
  no-preference.
- No text under 11 px except where a 1440 or 390 board draws it smaller (title-block labels 10 px, the switch 10.5 px).
- The landing page's JS stays under 120 KB gzipped (estimate about 28 KB). The LCP element is the hero's headline text.
- Never `content-visibility` without a measured TBT gain recorded in the task report.

## Rulings made for this plan

Each is `what · why · cost if wrong`. Each task carries its own.

1. The hero shows `/ghostframe-statusline install` from a new fact, `statusLineCommand`, read from README's commands.
   `installCommand` stays for `llms.txt` and the JSON-LD. Why: the board (`Page-1440-a`, `content.ts:45`) draws the
   status line's command. Cost: one fact.
2. The internal-name pattern stops matching `@v2` in action refs (`(?<![@\w/])v\d+`). Why: the demo's
   `oven-sh/setup-bun@v2` is the story, not an internal name. Cost: none.
3. The Cockpit feature crops carry `data-demo`. Install and How it works use `StatusLineNeeds`. FAQ answer 7 keeps its
   timings and drops "with Bun 1.4.4": a runtime named outside the fact fails the facts check, and the runtime is now
   Bun or Node (ADR 0030). Cost: you may want the runtime named in that answer.
4. The FAQ uses plain `<details>` with no `name`, so several can be open, and the first two start open. Why:
   HANDOFF:246 and the board. ADR 0014's example named the exclusive form. Cost: none.
5. `drawField(field, canvases)` with one module-level worker. The hero imports `field.json` statically; the footer
   stays lazy. Why: a second call re-transfers canvases (`InvalidStateError`). Cost: none.
6. Reduced motion: an IntersectionObserver toggles a state and a 240 ms opacity transition crossfades, idle at load.
   Scroll timelines run only under no-preference. Why: handoff-vs-export rows 5 and 8 want a crossfade, and
   `a11y.e2e.ts` forbids a running animation at load. Cost: none.
7. The mono subset grows to weights 400 to 700, recorded in ADR 0032. Why: handoff-vs-export row 24 says "Keep 700
   working", and the terminal's bold draws in 700. Cost: subset bytes, which the task measures and records.
8. `GLYPH_INPUTS` reads the site's own content (`src/content/words.ts`, `session.ts`, `faq.ts`), not the handoff. ◆
   U+25C6 joins the glyph list. Cost: one regeneration.
9. There is no viewport-fixed bottom rail. The journey's frame ends docked in the status rail's slot under the ghost's
   stills (`#ghost .line-under`), the status line the ghost lives in, which the nav counts under the status line. Why:
   no board draws a fixed rail (`D-journey:35`, `D-terminal:61`), and `#status-line`'s pressure rail stands above the
   ghost section, so a dock there would happen off screen (task 15). Cost: if you meant a fixed rail, one task.
10. Below 1024 the journey is static frames per section. Why: there is no 390 journey board. Cost: none.
11. GLOSSARY gains **Hero** and **Anatomy**. The hero lives in `src/frame/`, anatomy in `src/anatomy/`, the ghost
    section in `src/mascot/`. Cost: none.
12. The privacy statement is a fact: README's sentence, plus no network API under `hooks/` or `statusline/`. The
    landing page's "1.0" claims are checked against the plugin version. Why: HANDOFF:411-415 and ACCEPTANCE:61-62.
    Cost: two new site inputs.
13. Facts README states become facts: pane widths, colour depth and `NO_COLOR`, the icons option, the undo command.
    Compatibility marks come from `docs/guide/compatibility.md`, a new site input. Timings stay words citing
    `docs/design/statusline.md`. Cost: you may want the timings checked too.
14. No `field-phosphor.png`: the canvas field draws the small uses too. Why: the PNG is not in the brand kit. Cost:
    none.
15. The demo's Sources, Todo and Agents panes are transcribed from `docs/design/cockpit.md` (lines 2606, 2676, 2767),
    which has no board. Cost: screenshots compare against cockpit.md.
16. `inlineScripts` skips `<script type="application/ld+json">`. Why: JSON-LD is data, so neither the CSP nor the JS
    budget counts it (stack.md:435). Cost: none.
17. The ghost section's pin lives only in the `@supports` enhancement. No-JS and reduced motion keep the board's
    956 px, and the row ranges are measured live. Cost: none.
18. The demo counter shows "step 23 of 23" at the end, and progress is `round(23 × shown / 9)`. Cost: none.
19. The site is dark only, against brand `head.html`'s `color-scheme: dark light`. Why: HANDOFF:86. BRAND_FILES gains
    the three state mascots and the two social cards. Amended (fix wave item 11): `site.webmanifest` is not shipped; it
    would ship unlinked, naming icons that 404 (stack.md: no web app manifest). Cost: none.
20. Your three items (2026-11-30). The 404 at 390 gets a real 390 layout, which replaces handoff-vs-export row 39. The
    1024 footer keeps a gap. `::selection` takes `--line-3` behind `--text`.

## Review Focus

1. **The demo with JavaScript off or with reduced motion:** the finished turn is readable and the controls are hidden.
   The page never scrolls sideways at 390. Task 9 tests it with JavaScript off and with reduced motion.
2. **The scaled stage at 1280 and 1024:** the lens snaps to the cell under the pointer, and the title-block ranges
   divide by `k`. Task 7 tests at 1280 and 1024.
3. **Touch:** no lens, and the pupils stay centred. The slider handle is 44 px, the demo crop swipes, and the tooltip
   never shows. Tasks 7, 10 and 11 test with `hasTouch`.
4. **README drift:** a reworded install or requirement sentence fails the build with the fact's name, never a silent
   default. Task 1's specs cover every new fact with a reworded fixture.
5. **Both glyph-field canvases on one page:** the hero paints at load and the footer later, with one worker and no
   `InvalidStateError`. Task 5 tests both, and the console stays clean.

---

### Task 1: Facts and checks groundwork

**Files:**

- Modify: `site/build/facts/facts.ts` (+ `facts.spec.ts`), `site/build/checks/checks.ts` (+ `checks.spec.ts`),
  `site/build/headers/headers.ts` (+ spec), `site/build/site-data/site-data.ts` (+ spec), `tools/ci/map.ts`,
  `site/build/checks/tasks.spec.ts`, `site/mise.toml` (build sources), `site/build/site-data/fixtures/repo/**`.

**Interfaces:**

- Produces on `Facts`:
  - `statusLineCommand: string`
  - `undoCommand: string`
  - `paneWidths: { oneLine: number; full: number }`
  - `colour: { depth: '24-bit'; fallback: 256; noColor: true }`
  - `iconsOption: string`
  - `privacy: { statement: string }`
  - `compatibility: readonly { surface: string; mark: 'TESTED' | 'CI ONLY' | 'UNTESTED' | 'DOES NOT RUN' }[]`
- Produces: `inlineScripts(html)` ignores non-JS script types.
- [ ] **Step 1: Write the failing specs.** In `facts.spec.ts`:
  - "reads the status line command": `/ghostframe-statusline install`.
  - "reads the undo command": `/ghostframe-statusline uninstall`.
  - "reads the pane widths, colour and icons option", with values from README:151-174 asserted literally.
  - "reads the privacy statement", README's sentence.
  - "fails when a hook opens the network": a fixture `hooks/x.ts` holding `fetch(` throws
    `fact "privacy": hooks/x.ts:1 opens the network`.
  - "reads compatibility marks" from a fixture `docs/guide/compatibility.md`.
  - One reworded-sentence throw per fact, in the house message style.
  - In `checks.spec.ts`: "`@v2` in an action ref is not an internal name", where a page holding
    `oven-sh/setup-bun@v2` gives no finding while `v8` alone still does.
  - In the headers spec: "JSON-LD is not an inline script", where `<script type="application/ld+json">` adds no hash
    and no bytes.
- [ ] **Step 2: Run `mise -C site run test`.** Expected: the new specs fail.
- [ ] **Step 3: Implement.** Add `hooks/`, `statusline/` and `docs/guide/compatibility.md` to `SITE_INPUTS`. `map.ts`
      routes them to the site decision. `tasks.spec.ts` and the build task's sources follow (`site/AGENTS.md`, "new inputs
      join SITE_INPUTS").
- [ ] **Step 4: Verify.** Run `mise -C site run test`, `bun tools/ci/ci.ts --check` and `--self-test`. Expected: all
      pass.
- [ ] **Step 5: Commit** `feat(site): the facts the landing page states, read from the repository`.

### Task 2: Words, demo data, brand files, fonts

**Files:**

- Modify: `site/src/content/words.ts`, `site/build/site-data/site-data.ts` (`BRAND_FILES`, `GLYPH_INPUTS`),
  `site/build/fonts/{glyphs,inputs}.ts`, `site/public/fonts/*`, `site/src/styles/fonts.css`.
- Create: `site/src/content/session.ts`, `site/src/content/faq.ts`, `docs/decisions/0032-website-mono-bold.md`.

**Interfaces:**

- Produces `words.<section>` for `hero`, `anatomy`, `demo`, `features`, `statusLine`, `ghost`, `install`,
  `compatibility`, `howItWorks`, `privacy`, `faq`. The text comes from `build/content.ts:40-224`, with `short` variants
  from handoff-vs-export row 15 and the 390 boards.
- Produces `session: Session` (the type from `handoff/build/session.ts`, with the three panes from ruling 15).
- Produces `faq: readonly { q: Wording; a: Wording }[]`.
- [ ] **Step 1: Write the failing tests.**
  - `fonts.spec.ts`: "the glyph list holds ◆" and "the mono subset carries weight 700".
  - `words.e2e.ts`: each new section's heading shows the long text at 1440 and the short text at 390.
  - A site-data spec: "BRAND_FILES lists the state mascots and social cards, and no webmanifest" (amended, ruling 19).
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - Move the words and data in.
  - Point `GLYPH_INPUTS` at `src/content/` (ruling 8).
  - Set `wght=400:700` (ruling 7).
  - Run `mise -C site run fonts` once.
  - Record each woff2's size before and after in the report and in ADR 0032. ADR 0017 stays as written.
- [ ] **Step 4: Verify.** Run `mise -C site run test` and `mise -C site run e2e -- words fonts`. Expected: all pass,
      and the font coverage test is clean.
- [ ] **Step 5: Commit** `feat(site): the landing page's words, the demo's session and the mono bold`. Commit ADR 0032
      separately as `docs(site): ADR 0032, the mono subset carries weight 700`.

### Task 3: Your three items

**Files:**

- Modify: `site/src/not-found/NotFound.astro` (+ `search-frame.e2e.ts`), `site/src/footer/Footer.astro`
  (+ `footer.e2e.ts`), `site/src/styles/base.css`, `site/src/styles/tokens.css`,
  `docs/design/website/research/handoff-vs-export.md` (row 39).
- [ ] **Step 1: Write the failing tests.**
  - `search-frame.e2e.ts`, "at 390 the 404 draws a real layout":
    - No element in the stage has a scale transform below 1.
    - The smallest computed `font-size` among the stage's text nodes is at least 11 px.
    - The frame is 36 × 14 cells around the ghost.
    - The found link is a 44 px row.
  - `footer.e2e.ts`, "at 1024 the glyph field keeps a gap": `fieldCopy.bottom + 32 <= wordmark.top`. The 32 px is
    `--space-5`, read from the token.
  - `base.e2e.ts` (new, `site/src/styles/`): "selected text is neutral". `getComputedStyle(p, '::selection')` gives a
    background equal to `--line-3`, a colour equal to `--text`, and no gold.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - Below `--bp-narrow`, the 404 lays out on the 390 cell grid with no stage transform. Labels are `--type-label`,
    copy is `--type-body-phone`.
  - New token `--field-copy-h: 300px`, replacing the raw value at `Footer.astro:178`. The footer reserves that height
    with `--space-5` below it between 1024 and 1439.
  - `::selection { background: var(--line-3); color: var(--text); }` goes in `@layer base`.
  - Rewrite row 39 to the new rule, citing you, 2026-11-30.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- search-frame footer base` and `mise -C site run shots` for
      not-found-390, footer-rest-1024 and a selection capture.
- [ ] **Step 5: Commit** `fix(site): the 404 at 390, the 1024 footer gap and a neutral selection`.

### Task 4: The page shell

**Files:**

- Create: `site/src/page/Stage.astro`, `site/src/page/section.ts` (+ `section.e2e.ts`).
- Modify: `site/src/nav/label-decode.ts`, `site/src/nav/nav.ts`, `site/src/nav/docked-bar.ts` (+ e2e),
  `site/src/page/Ruler.astro`, `site/src/page/title-block.ts` (+ e2e), `site/src/not-found/NotFound.astro` (moves to
  `Stage`), `site/src/styles/tokens.css`.

**Interfaces:**

- Produces `<Stage width={1440} height={900}>`, which exposes `--k` to its children.
- Produces `wireSections(root)`, which handles section enters, the heading echo in-view gate and the title-block label
  decode on enter.
- Produces `decodeLabel(el, frames, glyphs)` with no pointer gate. The gate moves to `nav.ts`.
- [ ] **Step 1: Write the failing tests.**
  - `section.e2e.ts`:
    - "a section enters by transform only, 320 ms, 40 ms stagger".
    - "under reduced motion and with JS off every section is visible at once".
    - "the title-block label decodes on enter with a coarse pointer".
  - `docked-bar.e2e.ts`: "scrolling up names the upper section", from the demo to anatomy.
  - `title-block.e2e.ts`: "inside a scaled stage the range divides by k", at 1280.
  - `grid.e2e.ts`: "no row ruler numeral shows inside the hero".
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - Docked bar: sort `inView` by `compareDocumentPosition`.
  - The hero stage is opaque and stacks above `.row-ruler`.
  - `NotFound.astro` uses `Stage` and keeps its pixels.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e`. Expected: all pass, and `shots` for the 404 at 1440 shows no
      change.
- [ ] **Step 5: Commit** `feat(site): the stage, section enters, and the PR 1 follow-ups in the page shell`.

### Task 5: The glyph field on two canvases, and the mascot pieces

**Files:**

- Modify: `site/src/mascot/glyph-field.ts` (+ `glyph-field.e2e.ts`), `site/src/footer/footer.ts`.
- Create: `site/src/mascot/Mascot.astro`, `Eyes.astro`, `site/src/mascot/eye-slip.css`.

**Interfaces:**

- Produces `drawField(field: Field, canvases: readonly HTMLCanvasElement[]): Promise<void>`, which uses one
  module-level worker.
- Produces `<Mascot state="calm|busy|hot">`: the inline SVG (ADR 0018), with pupils and the eye slip.
- [ ] **Step 1: Write the failing tests.** In `glyph-field.e2e.ts`:
  - "the hero and footer fields share one worker": a page with both canvases. Exactly one `Worker` is constructed,
    both canvases set `data-field-ready`, and there is no console error.
  - Fix `:49`: assert `seen.indexOf('worker') >= 0` before slicing.
  - In `mascot.e2e.ts`: "the eye slip never runs under reduced motion or motion off".
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** Keep the footer field pixel-identical: the existing 1440 crop test stays green.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- glyph-field mascot footer`.
- [ ] **Step 5: Commit** `feat(site): one worker paints every glyph field; the mascot and its eyes`.

### Task 6: Status rail readings and the eye state

**Files:**

- Modify: `site/src/status-line/StatusRail.astro`, `site/src/mascot/Ghost.astro`.
- Create: `site/src/status-line/Tile.astro`, `Meter.astro`, `status-rail.e2e.ts`.

**Interfaces:**

- Produces `<StatusRail reading={RailReading}>` beside the existing empty state.
  `RailReading = { model; repo; lines; tiles: [Tile, Tile, Tile]; pace }`.
- Produces `<Meter value={0..100} label>`, rendered with `role="meter"`.
- Produces `<Ghost state>`.
- [ ] **Step 1: Write the failing tests.**
  - "the rail reads the sample session at 1440", with values from `content.ts:46-64`.
  - "at 390 the rail is one line", reading `Opus 5.5 · main ● · ctx 41% · 5h 34% · wk 8%` (`Page-390-a`).
  - "each meter has role meter and a text value". Segments are 5 px wide with a 3 px gap, 12 px tall.
  - "the 404 rail is unchanged".
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** Draw meters with a repeating gradient by `--v`, using no JS.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- status-rail search-frame`.
- [ ] **Step 5: Commit** `feat(site): the status rail's readings, tiles and meters`.

### Task 7: The hero

**Files:**

- Create: `site/src/frame/Hero.astro`, `site/src/frame/Frame.astro`, `site/src/frame/lens.ts` (+ `lens.e2e.ts`).
- Modify: `site/src/pages/index.astro`, `site/tests/landing.e2e.ts`, `site/src/styles/tokens.css` (frame tick tokens
  `rgba(236,234,242,.3)` and `.42`, from broken-colours.md:46-48), `docs/design/website/GLOSSARY.md` (**Hero**).

**Interfaces:**

- Consumes `<Stage>`, `<Mascot>`, `<StatusRail reading>`, `drawField`, `<CommandBlock command={facts.statusLineCommand}>`.
- Produces `wireLens(root)`.
- [ ] **Step 1: Write the failing tests.** In `lens.e2e.ts`:
  - "the frame snaps to the cell under the pointer": at 1440, pointer (600, 400) puts the frame at
    `x = clamp(round((600-288)/8)*8, 88, 776)` and `y = clamp(round((400-224)/16)*16, 112, 208)` (HANDOFF:140-144).
    The same at 1280 and 1024 after dividing by `k`.
  - "the pupils follow within ±9/±6 and centre on leave": the frame returns to (432, 144) (HANDOFF:147-149).
  - "touch: no lens, pupils centred" (HANDOFF:154).
  - "reduced motion: the frame jumps" (HANDOFF:155).
  - "the readout says `ptr · off grid` with JS off".
  - In `landing.e2e.ts`: the h1 is `words.hero.h1`; the command block shows `facts.statusLineCommand`.
  - In `lighthouse.spec.ts`: the mobile LCP element is the h1 (assert `largest-contentful-paint-element` selects `h1`).
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - The lens uses the 380 ms `linear()` spring and leaves in 240 ms ease-out (rows 2 and 3).
  - The h1 is 60 px, -0.035em, line height 1; 44 px at 390 (row 22).
  - The stage sets `overflow: clip` (row 28).
  - The scan band and the eye slip are pure CSS with `data-ambient`.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- lens landing` and `mise -C site run lighthouse-mobile`. Expected:
      100 × 4 and LCP under 1.8 s.
- [ ] **Step 5: Commit** `feat(site): the hero, its frame, lens and readouts`.

### Task 8: Anatomy and the Cockpit features

**Files:**

- Create: `site/src/anatomy/Anatomy.astro`, `site/src/features/Features.astro` (+ `features.e2e.ts`).
- Modify: `GLOSSARY.md` (**Anatomy**).
- [ ] **Step 1: Write the failing test.** "the feature crops are story": every crop sits inside `[data-demo]`, `mise
  run checks` gives no finding, and at 390 the short words show.
- [ ] **Step 2: Run it.** Expected: it fails.
- [ ] **Step 3: Implement.**
  - The anatomy schematic is static: 1 column = 5 px, 1 row = 9 px, with ticks and hatch in `--line-2`.
  - Each crop is one `<pre translate="no">`, with no element per cell.
- [ ] **Step 4: Verify.** Run `mise -C site run build checks` and `e2e -- features`. Capture shots at 1440, 1024 and 390.
- [ ] **Step 5: Commit** `feat(site): the anatomy schematic and the Cockpit feature crops`.

### Task 9: The demo, static

**Files:**

- Create: `site/src/demo/Demo.astro`, `Terminal.astro`, `TextVersion.astro`, `demo.e2e.ts`.
- [ ] **Step 1: Write the failing tests.**
  - "with JS off the finished turn is readable and the controls are hidden".
  - "the terminal is a `<pre>` with `translate=no`, 160 × 41 cells at 12.5 px with 20 px rows" (row 1).
  - "at 390 the crop scrolls in its own box (`tabindex=0`, labelled) and the page never scrolls sideways".
  - Axe is clean.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** Render the finished turn from `session` at build time. The text version is pre-rendered
      and `hidden`.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- demo`.
- [ ] **Step 5: Commit** `feat(site): the demo terminal and its text version, built from the session`.

### Task 10: The demo, behaviour

**Files:**

- Create: `site/src/demo/session-player.ts` (+ e2e), `site/src/page/tabs.ts` (+ `tabs.e2e.ts`), `site/src/demo/crop.ts`
  (+ e2e).

**Interfaces:**

- Produces `wireTabs(root, { param })`: roving tabindex, arrows and Home/End, and `?<param>=` mirrored with
  `replaceState`. Task 13 reuses it with `param: 'terminal'`.
- [ ] **Step 1: Write the failing tests.**
  - "the turn starts at 40% in view, steps 40 ms apart with a 180 ms fade, and the rail goes 41/34/8 → 47/36/8"
    (HANDOFF:208-221).
  - "Pause and Replay set aria-pressed".
  - "Read as text swaps the views".
  - "`?pane=files` opens the Files tab".
  - "reduced motion shows the finished turn at once".
  - "below 600 there is no Replay" (row 17).
  - "at 390 a swipe syncs the two-tab switch".
  - "the counter reads step 23 of 23 at the end" (ruling 18).
  - `tests/inp.e2e.ts` gains a demo tab click under 200 ms.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** Keep JS near the estimate of 1.25 KB gzipped, with the 0.45 KB crop (measured: 2.2 KB gzipped for both, task 10).
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- session-player tabs crop inp`.
- [ ] **Step 5: Commit** `feat(site): the demo plays, pauses, replays and reads as text`.

### Task 11: The status line section

**Files:**

- Create: `site/src/status-line/StatusSection.astro`, `usage-slider.ts` (+ e2e).
- [ ] **Step 1: Write the failing tests.**
  - "arrows move 1 and PgUp/PgDn move 10".
  - "the state changes at `eyeThresholds.busy` and `.hot`": the numeral, tile edge, corners, ghost eyes and mascot
    change together in 240 ms, and nothing moves.
  - "the state is announced once per change".
  - "the threshold text is the facts": under 60, 60 to 84, from 85, rendered from `facts.eyeThresholds`, not literals.
  - "touch handle is 44 px".
  - "with JS off the range is hidden and the three states show".
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** Use a native `<input type="range">` named "Context usage" with a visible caption
      (handoff-vs-export:94-96). The handle radius is 5 px, 6 px on touch (row 23). The easing is `ease` (row 9).
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- usage-slider` and `checks`.
- [ ] **Step 5: Commit** `feat(site): the status line section and its usage slider`.

### Task 12: Mascot to ghost

**Files:**

- Create: `site/src/mascot/GhostStages.astro`, `ghost-stages.e2e.ts`.
- [ ] **Step 1: Write the failing tests.**
  - "without scroll timelines the three stills show, 956 px".
  - "with them the section pins about 900 px and crossfades".
  - "under reduced motion no animation runs at load, and the stages crossfade on enter" (ruling 6).
  - "the title-block ranges are measured" (ruling 17).
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement** with `position: sticky` plus a view timeline inside `@supports`.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- ghost-stages a11y`.
- [ ] **Step 5: Commit** `feat(site): mascot to ghost, pinned on scroll where the browser can`.

### Task 13: Install

**Files:**

- Create: `site/src/install/Install.astro`, `meters-boot.ts` (+ e2e), `site/src/page/Tooltip.astro`, `tooltip.ts`
  (+ e2e).
- Modify: `site/mise.toml` (drop the lychee `--exclude` for `/#status-line` and `/#install`).
- [ ] **Step 1: Write the failing tests.**
  - "step 1 shows `facts.commands`' two rows".
  - "step 2 shows `facts.statusLineCommand`, the undo shows `facts.undoCommand`".
  - "the needs row is `StatusLineNeeds`".
  - "any copy here redraws the meters 30 ms per segment, and reduced motion fills them".
  - "terminal tabs mirror `?terminal=vs-code`".
  - "the tooltip shows on fine-pointer hover, closes on Esc, and never shows on touch".
  - The Claude Code range is `facts.claudeCode`.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** Reuse `CommandBlock` and `wireTabs`. Width and colour rows come from Task 1's facts.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- meters-boot tooltip install` and `mise -C site run links`.
      Expected: no exclude needed.
- [ ] **Step 5: Commit** `feat(site): install, with commands from the README and the meters boot`.

### Task 14: Compatibility, How it works, Privacy, FAQ

**Files:**

- Create: `site/src/compatibility/Compatibility.astro`, `site/src/how-it-works/HowItWorks.astro`,
  `site/src/privacy/Privacy.astro`, `site/src/faq/Faq.astro` (+ `faq.e2e.ts`).
- [ ] **Step 1: Write the failing tests.**
  - "the matrix marks are `facts.compatibility`".
  - "the how-it-works runtime node is `StatusLineNeeds`".
  - "the privacy statement is `facts.privacy.statement`".
  - "the FAQ's first two are open, several can be open, and opening from the keyboard does not animate".
  - "answer 7 names no runtime" (ruling 3).
  - Axe is clean.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** The answer fades and rises 4 px in 240 ms on pointer opens only. Height never animates
      (HANDOFF:246-247).
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- faq` and `checks`.
- [ ] **Step 5: Commit** `feat(site): compatibility, how it works, privacy and the FAQ`.

### Task 15: The journey

**Files:**

- Create: `site/src/frame/journey.css`, `site/src/frame/journey.ts` (+ `journey.e2e.ts`).
- [ ] **Step 1: Spike.** Build one fixed frame driven by `animation-timeline: view()` over the hero and demo. Measure
      CLS and TBT at 4× CPU and record them in the report. Stop and report if CLS > 0 or TBT rises.
- [ ] **Step 2: Write the failing tests.**
  - "at 1440 the frame passes stops 0/25/60/85% and docks in the status rail's slot" (`D-journey:35`, ruling 9).
  - "its corners take the eye state".
  - "below 1024 and without `@supports` the static frames show" (ruling 10).
  - "reduced motion crossfades, idle at load".
  - "no layout reads on scroll", via a performance trace with no forced layout in scroll handlers.
- [ ] **Step 3: Implement.** Dock with an IntersectionObserver and a 320 ms transition (about 0.1 KB).
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- journey a11y` and Lighthouse on both presets. Expected: CLS 0.
- [ ] **Step 5: Commit** `feat(site): the frame's journey down the page`.

### Task 16: Page level and the budgets

**Files:**

- Create: `site/build/seo/json-ld.ts` (+ spec), `site/src/pages/index.md.ts`.
- Modify: `site/src/layouts/Page.astro` (OG/X tags, JSON-LD slot, `rel="alternate" type="text/markdown"`),
  `site/build/llms/llms.ts` (+ spec), `site/build/headers/headers.ts` (`text/markdown` for `.md`),
  `site/build/checks/checks.ts` (reads `.md` pages), `docs/design/website/stack.md` ("What the build changed").
- [ ] **Step 1: Write the failing specs.**
  - JSON-LD: `WebSite {name, url}` and `SoftwareApplication {name, description, applicationCategory:
    "DeveloperApplication", softwareVersion: facts.version, license: facts.licence, url, codeRepository:
    facts.repository, softwareRequirements: "Claude Code <from> or later, below <below>"}`, with no `offers` or rating, asserted
    as literal JSON.
  - `llms.txt` carries `statusLineNeeds` and links `/index.md`.
  - The checks read `index.md`.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** The OG and X text follows `docs/design/brand/head.html:11-26`, with the origin from
      `src/site.ts`.
- [ ] **Step 4: Verify.** Run `mise -C site run check`. Expected: exit 0, Lighthouse 100 × 4 and Agentic Browsing 3 of
      3 on both presets. Record the gzipped JS, the LCP and the TBT per page in stack.md. Then push, read Linux CI, and
      record its numbers.
- [ ] **Step 5: Commit** `feat(site): the landing page's structured data, Markdown twin and llms.txt`.

After Task 16: the screenshot review, every section and state at 1440, 1024 and 390 beside its board, with a matched or
not-matched list. Then Impeccable critique, audit and polish, emil-design-eng and web-design-guidelines, and the final
whole-branch review. Then ask the owner to run `/improve-codebase-architecture` on `site/` before PR 3.
