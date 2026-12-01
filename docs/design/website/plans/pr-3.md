# PR 3, release notes and the boot curtain: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the walking skeleton at `/releases/` with the designed release notes page and its Markdown twin, and
add the boot curtain over the hero stage. Both pages keep every budget, and every sentence and number comes from
the repository.

**Architecture:** This works as PRs 1 and 2 do. Astro builds static pages over plain CSS from the token files, with
one small TypeScript module per piece wired by `wire<Piece>(root)`, and repository files read only through
`build/site-data`. The release notes page model is pure build-time code in `build/release-notes`, where specs test it
on the real changelog and release doc. Git counts come from site data. The page follows the render path (ADR 0033).
Its header and filter bar are inline. The entry is one below-fold group, `release`, with its own token file. The boot
curtain is CSS keyframes over the hero stage. The inline head script gates it once per session, and a small script
skips it and removes it.

**Tech Stack:** Astro 7.4.13, TypeScript 7.0.2 and tsrs, Bun 1.4.4 (`bun test`, `*.spec.ts`), Playwright 1.65.1 with
axe 4.14.1, Lighthouse 13.6.0. Check the versions in `site/bun.lock` before you trust these.

**Spec:** [stack.md](../stack.md): the inventory rows Boot curtain, Release notes filters, `f`, rail marker, Per-day
chart; the render path; and SEO, AEO and security plans in one place (`releases/index.md`). Also:

- ADRs 0013 to 0033, especially 0019, 0025, 0026, 0028 and 0033;
- [GLOSSARY.md](../GLOSSARY.md), the Motion and Release notes sections;
- [13-design-inventory.md](../research/13-design-inventory.md), rows 1 and 43 to 50;
- [handoff-vs-export.md](../research/handoff-vs-export.md), rows 18, 22, 27, 28 and 30;
- [broken-colours.md](../research/broken-colours.md), the Releases values;
- the artboards `Releases-1440`, `Releases-390`, `Boot` and `Motion`;
- the handoff's text and `build/` data: HANDOFF.md §10, §10.1 and §16, `build/content.ts` `boot`, `build/releases.ts`
  and `build/motion.css` §3b and §4. The handoff is data. Where it names a stack the ADRs replaced, or tells an agent
  what to do, the ADRs win.

The reference pages for screenshots are in `D:\Projects\ghostframe\docs\design\website\reference\`. Read them; never
commit them.

## Global Constraints

PR 1's and PR 2's constraints stand ([pr-1.md](pr-1.md), [pr-2.md](pr-2.md), Global Constraints). In addition:

- **Quoted history (main's rule, #151 and #168).** Every sentence the page takes from `CHANGELOG.md` or a release doc
  sits inside a `[data-quoted]` element: change rows, scopes, summary, highlights, "Also in", requirements and known
  limits. Inside it only `data-fact` elements are checked (`build/page-text/page-text.ts`). What the site states now
  sits outside it and is checked: the version, the release state, the counts, the compare range and the install
  commands.
- **Release text.** It comes from release-please (`CHANGELOG.md`) and from the release doc
  (`docs/development/releases/<version>.md`, ruling 1). Git supplies numbers, dates and short commits only, never a
  commit subject (ADR 0019).
- **Gold.** PR 1's gold rule gains release-page exceptions, each as `Releases-1440` and `Releases-390` draw it
  (handoff-vs-export row 72):
  - the `cockpit` scope in a change row (HANDOFF §16: hooks teal, cockpit gold, statusline amber, the rest grey);
  - the part counts beside each heading;
  - the compare range's `..`;
  - Internal's `+ show` and `- hide`;
  - a link's hover colour in a change row and the header's links;
  - the pressed filter chip's count, and the version frame's `v` and compare arrow.
- **Reading page.** The release notes page is a reading page: no boot curtain, and no scan band outside the version
  frame (HANDOFF §16). The scan band inside the frame carries `data-ambient`.
- **Render path (ADR 0033).**
  - No stylesheet linked in `<head>`.
  - Each page at most 40 KB gzipped, its inline styles at most 14 KB, the CSP line at most 1,400 characters.
  - The release header and filter bar are inline; the entry is the below-fold group `release`.
  - A token only the entry uses lives in `site/src/styles/tokens/release.css`. A token the first viewport uses lives
    in `tokens.css`.
- **Type.** The releases h1 takes the display type, 64 px at 1440 and 40 px with line height 1 at 390. The 48 px and
  34 px with line height 1.02 of handoff-vs-export row 22 are each release's title, the h2 (row 57). The version in its
  frame is 96 px mono. Each new size is a new token.
- **Boot timeline in ms** (HANDOFF §10.1): 0 attach, 420 read, 630 resolve, 1300 dock, 1500 wake, 1650 cut. The node
  is removed at 2400. Each mark is a token in `page-tokens/landing.css`, inline on `/` alone (built: only the landing
  page's first viewport uses them). The frame copy is `visibility: hidden` until 1300; there is no field layer (ruling
  17, as built). The boot may animate `clip-path` (stepped reveals) and `visibility` besides `transform` and `opacity`
  (HANDOFF §10, rule 2); nothing else.
- **JavaScript.** About 0.74 KB gzipped for the release notes behaviour and 0.5 KB for the curtain (inventory). The
  ceiling stays 120 KB per page. Measured after Task 4: the release notes behaviour is about 1.64 KB gzipped (the
  filters 865 B inline, the rail and picker 774 B), over the estimate because each module fails fast with a message,
  the picker tells a keyboard from a pointer, and the f key has its off control.
- **Budgets.** Lighthouse 100 × 4 and Agentic Browsing 3 of 3 on every page, mobile and desktop; CLS 0; mobile LCP
  under 1.8 s; axe clean at WCAG 2.2 AA; no running animation under reduced motion. The landing page's LCP element
  stays the h1.

## Rulings made for this plan

Each is `what · why · evidence · cost if wrong`. Each task carries its own.

1. The summary, highlights, "Also in", requirements and known limits come from the release doc. Change rows come only
   from `CHANGELOG.md`. ADR 0034 records this as an amendment to 0019 for prose. · The glossary's **Release** holds
   those parts, and release-please writes none of them. · HANDOFF §16 steps 1 and 2; research 09 §3.1, "Human
   summary"; the doc says it is the text above release-please's notes on the GitHub release. · If you want
   release-please text only, the entry loses five parts and Task 1 drops one input. **Owner to confirm.**
2. The release state comes from the tag `v<version>` (`include-v-in-tag: true`). Tagged and newest reads `latest` plus
   the changelog date. Tagged and older reads the date alone. Untagged reads `on main · not tagged yet` in amber, with
   no date. · The pending changelog carries a date before any tag exists. · `release-please-config.json`;
   HANDOFF:478-483. · The state could lag a tag by one deploy.
3. The counts:
   - Commits: `git log --first-parent` from the previous release's tag, or `bootstrap-sha` for the first, to the
     release's tag, or `HEAD`.
   - "In the notes": the release's change rows.
   - Commits per day: every day of that range, zero days included.
   - Gold: the 7 days ending on the range's last day.

   · Why: the board prints all four. · Evidence: `Releases-1440`, "34 commits · 29 in the notes", "Gold is the release
   week"; research 09 §3.1. · Cost: if you meant another week, one constant.

4. The start-of-history line shows the root commit's date and short hash, not its subject. · ADR 0019: git gives
   numbers only. · `Releases-1440` "start of history · 18 Nov 2026 · chore: import ghostframe theme · 22234d3". · The
   board's subject is missing.
5. Highlight visuals map by position. Highlights 1 to 3 take `crops[0..2]` from `src/content/features.ts`, inside
   `[data-demo]`. Highlight 4 takes the status rail's tiles. A fifth highlight or later has no visual. · No crop data
   exists for the doc's images, and the CSP allows no third-party image. · HANDOFF:490 "Map each highlight to a visual
   by its position". · Cost: none.
6. "Also in" rows have no tag column. · The release doc carries no tags. · Cost: the board's `default`, `engine`,
   `install` and `security` labels are missing.
7. At 390 the release text is shown in full. · The doc has one form per sentence. · handoff-vs-export row 18,
   recommendation (c). · **Owner to confirm.** If you wanted short forms, the fix is front matter in the release doc.
8. Filter chips: one per group present, in the changelog's order, Performance included when present (stack.md, owner).
   The choice is mirrored as `?show=<group in lower case>`. An unknown value shows ALL. Filtering hides groups and their
   rail links. Highlights and the rest stay. Filtering to Internal opens it. · Why: inventory row 43 and HANDOFF §16.
   · Cost: none.
9. `f` focuses the first chip, but not when focus is in a field or contenteditable, or a modifier is held. An off
   control beside the hint turns it off. The choice is remembered in `localStorage['gf-filter-key']` inside
   `try`/`catch`; with storage blocked the control still works for the visit. · WCAG 2.1.4. · stack.md, Release
   notes filters row. · Cost: none.
10. Internal is a native `<details>`, closed by default. · Inventory row 45. · Cost: none.
11. The 390 section picker is a native `<select>`, styled like the board's button. Without JS it is a list of jump
    links. · Inventory row 47; the inventory's conflicts list. · Cost: none.
12. The install block shows on the newest release only, with `facts.commands`. Older releases show none. · Install
    commands are current facts, not history. · Cost: none.
13. In the Markdown twin, quoted history sits between a `<!-- quoted -->` line and a `<!-- /quoted -->` line. The
    checks' `textAsPage` turns these into `<div data-quoted>`. · Main's rule must hold in Markdown too, and a comment
    renders as nothing. · Cost: none.
14. The curtain covers the hero stage only (ADR 0025). The headline does not unscramble. · ADR 0025: "the headline's
    unscramble is not part of the curtain". The h1 is the LCP. · Cost: you may miss the unscramble.
15. The gate. `Page.astro` takes `boot?: boolean` and writes `data-boot-page` on `<html>`. `beforePaint` sets
    `data-boot` only when all of these hold:
    - the attribute is there;
    - reduced motion is off;
    - `data-motion` is not `off`;
    - `sessionStorage['gf-boot']` is unset.

    It sets `gf-boot` at once. Storage that throws means no curtain. The curtain markup exists on `/` only. · Why:
    HANDOFF §10.1 and stack.md's Boot curtain row. · Cost: none.

16. The curtain's eyes are no `<img>` and no SVG `<image>`. As built, there is no copy of the eyes at all: a copy of
    the frame (outline and gold corners) docks on the lens's rest cell over the real hero, shutters close on the eyes'
    band, and a gold slit reopens them onto the real mascot (task 6, ruling 1; it replaces the planned `<use href>`).
    · An `<img>` became a late LCP candidate at about 1.8 s; inline SVG shapes are never candidates. · handoff-vs-export
    row 27 (the canvas served this aim). · A test asserts no LCP entry falls inside the curtain. If you want the canvas
    exactly, that is one task.
17. Dropped as built: the board's full-stage noise veil, its rows resolving to the field, the frame hold and the flash.
    Repainting most of the viewport for 1.8 s cost desktop Speed Index its score of 1 (task 6's ruling round); the
    curtain repaints only the log, the hex dump, the targeting lines, the frame copy and the eyes' band. (The plan had
    the noise as repeating CSS gradients, `noise-tile-a/b.png` not being in the repository.) · Cost: no noise texture.
18. The curtain's CSS is inline: it must cover the stage from the first paint. It must fit the 14 KB inline budget,
    and `/` carried 11.9 KB before it. If it does not fit, stop and bring the numbers. Never move the budget.
19. The hex dump is built at build time by `hexDump(text, rows)` from `words.boot.dump`, with the command from facts.
    It has 40 rows of 6 bytes. · `Boot.dc.html` rows `0000` to `00ea`. · Cost: none.
20. Speculation Rules for `/releases/` are not built. · They are optional (stack.md, delivery), not in this PR's scope,
    and would add a CSP hash. · Cost: none.

## Review Focus

1. **No changelog outside CI.** `readSiteData` returns no releases. `/releases/` and `/releases/index.md` then build
   with an empty state ("No release yet") and no chips, rail or road chart. Task 2 tests the page through Astro's
   container API, and Task 5 tests the twin, each with `releases: []`.
2. **A second release** (`## [1.1.0](link) (date)` above 1.0.0):
   - `latest` moves to 1.1.0;
   - 1.0.0 shows its date alone;
   - each release has its own rail, Internal and counts;
   - the road chart stays on the oldest release.

   Task 1 tests the data with a two-release fixture changelog, and Task 3 renders it through Astro's container
   API.

3. **`?show=` from outside:** `?show=FIXES`, `?show=nope` and `?show=` all behave, and JS off shows every group with
   no chips. Task 4 tests each.
4. **Keys during the curtain.** The first key or click ends the curtain and still does its job: Tab reaches the skip
   link and nothing is swallowed. A reload in the same session never flashes it. Task 6 tests both.
5. **Page weight as releases accumulate.** `/releases/` must stay at or under 40 KB gzipped and 14 KB of inline
   styles. The site checks enforce this. Task 7 records the headroom, so the next release's cost is known before it
   fails.

---

### Task 1: Release data: the release doc, state and git counts

**Files:**

- Create:
  - `site/build/release-notes/release-doc.ts` (+ `release-doc.spec.ts`);
  - `site/build/release-notes/fixtures/1.0.0.md` (a copy of `docs/development/releases/1.0.0.md`);
  - `site/build/release-notes/fixtures/two-releases.md`;
  - `docs/decisions/0034-website-release-doc-prose.md`.
- Modify:
  - `site/build/release-notes/releases.ts` (+ spec);
  - `site/build/site-data/site-data.ts` (+ spec) and `site/build/site-data/fixtures/repo/**` (the release doc);
  - `site/build/seo/sitemap.ts` (`/releases/` inputs);
  - `site/mise.toml` (build sources);
  - `site/build/checks/tasks.spec.ts` if it names the sources;
  - `tools/ci/map.ts` (a rule `site-release-docs` for `docs/development/releases/**`, areas `docs` and `site-input`,
    before `words`);
  - `docs/decisions/README.md` (index row);
  - `docs/design/website/GLOSSARY.md` (**Release doc**).

**Interfaces:**

- Produces in `releases.ts`:
  - `type ReleaseState = { kind: 'untagged' } | { kind: 'latest'; date: string } | { kind: 'dated'; date: string }`
  - `interface History { from: string; to: string; commits: number; perDay: readonly { date: string; count: number; release: boolean }[] }`
  - `interface ReleaseEntry extends Release { state: ReleaseState; doc: ReleaseDoc | null; history: History }`
  - `releaseNotesPage(releases: ReleaseEntry[])` keeps `{ chips, feed }` and gains `notes: number` per release (its
    change rows).
- Produces in `release-doc.ts`:
  - `interface ReleaseDoc { summary: string[]; highlights: { title: string; text: string }[]; also: { title: string; text: string; items: string[] }[]; requirements: string[]; limits: string[] }`.
    Every string is inline Markdown as written.
  - `readReleaseDoc(markdown: string, version: string, file: string): ReleaseDoc`
  - `inlineHtml(markdown: string): string`, which turns bold into `<strong>`, code spans into `<code>` and `https`
    links into `<a href>`, and escapes everything else.
- Produces in `site-data.ts`:
  - `SiteData.releases: ReleaseEntry[]`
  - `SiteData.start: { date: string; commit: string }`
  - `releaseHistory(repo: string, from: string, to: string): History`
  - `isTagged(repo: string, version: string): boolean`
  - `historyStart(repo: string): { date: string; commit: string }`
  - `SITE_INPUTS` gains `docs/development/releases` and `release-please-config.json`. Each git call throws in a shallow
    clone, as `lastChanged` does.
- [ ] **Step 1: Write the failing specs.**
  - `release-doc.spec.ts` on `fixtures/1.0.0.md`:
    - The four highlights, asserted literally:
      - `{ title: 'The conversation on the left, the work on the right', text: 'Each turn opens with a header and your message and ends with a receipt: how long it took, what it did, whether it passed.' }`
      - `{ title: 'A live timeline', text: 'While Claude works, the pane shows every step on a time track, failures and fixes included.' }`
      - `{ title: 'Every file the turn changed', text: 'With its counts and its diff one key away.' }`
      - `{ title: 'The status line', text: 'Installed with one command: model and effort, repository and branch, changes or the PR that needs you, context, and the 5-hour and weekly budgets with their pace and reset times.' }`
      - A title loses its trailing period. The text loses a leading comma and space and starts upper case.
    - Four "Also in" titles, the last with two `items`.
    - 3 requirements and 4 limits.
    - The summary has 2 paragraphs, and the blockquote note is left out.
    - A doc without `## Known limits` throws `release doc docs/development/releases/1.0.0.md has no "## Known limits"`.
    - `inlineHtml('**a** `b` [c](https://x.y/)')` returns `<strong>a</strong> <code>b</code> <a href="https://x.y/">c</a>`.
      A non-https link throws.
  - `releases.spec.ts`: `two-releases.md` (1.1.0 in the link form above the pending 1.0.0) reads newest first.
  - `site-data.spec.ts`, over a throwaway git repo built in the spec, as the existing `lastChanged` specs build theirs:
    - `releaseHistory` counts first-parent commits and zero-fills the days between.
    - The last 7 days have `release: true`.
    - `isTagged` reads a `v1.0.0` tag.
    - `historyStart` gives the root commit.
    - A shallow clone throws `the repository is a shallow clone: fetch its full history (fetch-depth: 0)`.
    - With no tag, the newest state is `untagged`. With the tag it is `latest` with the changelog date. An older tagged
      release is `dated`.
    - A release whose doc is missing has `doc: null`.
  - The existing spec that ties `SITE_INPUTS` to the CI map and the build sources fails on the two new inputs.
- [ ] **Step 2: Run `mise -C site run test`.** Expected: the new specs fail for missing exports, and the inputs spec
      names the map and the sources.
- [ ] **Step 3: Implement.**
  - Read `bootstrap-sha` from `release-please-config.json` with `astro/zod`.
  - Release i's range runs from release i+1's tag, or `bootstrap-sha` for the oldest, to `v<version>`, or `HEAD`.
  - Write ADR 0034, "The release notes read the release doc for their prose", which amends 0019 for prose.
  - Add the GLOSSARY entry: **Release doc**: `docs/development/releases/<version>.md`, the human summary above a
    release's notes.
- [ ] **Step 4: Verify.** Run `mise -C site run test`, `bun tools/ci/ci.ts --self-test` and `bun tools/ci/ci.ts --check`.
      Expected: all pass. Then `mise -C site run build`. Expected: exit 0, with today's page unchanged.
- [ ] **Step 5: Commit** `feat(site): the release doc, release states and git counts as site data`. Commit ADR 0034,
      the decisions index and GLOSSARY separately as `docs(site): ADR 0034, the release notes read the release doc`.

### Task 2: The release header, road chart and filter bar (first viewport)

**Files:**

- Create:
  - `site/src/release-notes/ReleaseHeader.astro`, `RoadChart.astro` and `FilterBar.astro`;
  - `site/src/release-notes/release-header.e2e.ts`, `site/src/release-notes/release-notes.spec.ts`.
- Modify:
  - `site/src/release-notes/ReleaseNotes.astro` (props `{ releases: ReleaseEntry[]; start: { date: string; commit: string } }`)
    and `release-notes.e2e.ts`;
  - `site/src/content/words.ts` (`releaseNotes`, from `Releases-1440`'s text);
  - `site/src/styles/tokens.css` (the h1 sizes, the 96 px version, the amber chip; broken colours by broken-colours.md);
  - `site/build/release-notes/releases.ts` (+ spec), for the chart's label;
  - `site/src/pages/releases/index.astro`.

**Interfaces:**

- Consumes: `ReleaseEntry`, `SiteData.start` and `releaseNotesPage` (Task 1).
- Produces: `roadLabel(history: History): string`, for example
  `Commits per day on main, 18 to 28 November 2026: 18 Nov 5, 19 Nov 0, …`. It is the chart's `aria-label`
  (`role="img"`).
- Produces: `formatDay(date: string): string`, with `en-GB`, UTC, `18 Nov 2026`.
- [ ] **Step 1: Write the failing tests.**
  - `releases.spec.ts`: `roadLabel` on a three-day fixture history, asserted literally. `releaseNotesPage([])` gives
    `{ chips: [], feed: '/releases/feed.xml' }`.
  - `release-header.e2e.ts`:
    - At 1440 the h1 is `words.releaseNotes.heading`, 64 px. At 390 it is 40 px with line height 1 (row 57).
    - The version frame shows the newest version from site data, its state chip (amber `on main · not tagged yet`
      today), the commit count and change count from the page model, and the compare range from `history.from` and
      `.to`.
    - The chart is `role="img"`, its label equals `roadLabel`, and it has one bar per day, with release days gold.
    - The two links point at `/releases/feed.xml` and `${facts.repository}/releases`.
    - The chips read `model.chips` and are hidden with JS off.
  - `site/src/release-notes/release-notes.spec.ts` (new): `ReleaseNotes.astro` takes `releases` and `start` as props
    (the page passes site data). The spec renders it with Astro's container API (`experimental_AstroContainer` from
    `astro/container`). With `releases: []` it holds `words.releaseNotes.empty` and no version frame, chips or chart.
    If Astro 7.4.13 has no container API, stop and report: do not add a test-only route.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - Build from `Releases-1440` and `Releases-390`; read the reference page for sizes.
  - The version frame's scan band is pure CSS, with `data-ambient`.
  - The chips are `<button aria-pressed>` with `data-filter`, inside an element hidden by `html:not([data-js])`.
  - Every value here is outside `[data-quoted]` (Global Constraints).
- [ ] **Step 4: Verify.** Run `mise -C site run build checks` and `mise -C site run e2e -- release-header release-notes
  a11y grid`. Expected: all pass. `checks` prints `/releases/` under 40 KB and its inline styles under 14 KB.
- [ ] **Step 5: Commit** `feat(site): the release notes header, the road to 1.0.0 and the filter bar`.

### Task 3: The release entry (the below-fold group `release`)

**Files:**

- Create:
  - `site/src/release-notes/Release.astro`, `ReleaseRail.astro`, `ChangeRow.astro` and `Highlight.astro`;
  - `site/src/release-notes/release.e2e.ts`;
  - `site/src/styles/tokens/release.css`.
- Modify:
  - `site/build/css/below-fold.ts` (+ `below-fold.spec.ts`);
  - `site/src/release-notes/ReleaseNotes.astro`;
  - `site/src/content/words.ts`.

**Interfaces:**

- Consumes: `ReleaseEntry`, `inlineHtml` (Task 1), `crops` (`src/content/features.ts`), `<StatusRail>` tiles,
  `<CommandBlock>` and `facts`.
- Produces: `BELOW_FOLD` gains
  `carried('release', /[\\/]src[\\/]release-notes[\\/](?:Release|ReleaseRail|ChangeRow|Highlight)\.astro/, '<div class="release-entry"')`.
- Produces the part ids each release uses, which Task 4 relies on: `v<version>-highlights`, `-also`, `-<group in lower
  case>`, `-requirements`, `-limits`, `-install`, `-start`. Groups carry `data-group="<group in lower case>"`. Rail
  links carry `data-part`.
- [ ] **Step 1: Write the failing tests.** In `release.e2e.ts`, at 1440:
  - Each release is an `article#v<version>` with a 232 px sticky rail at `top: 96px` beside an article of at most
    976 px.
  - The rail lists one 36 px link per part present, in HANDOFF §16's order.
  - Each change row is a four-column grid: the scope (104 px, coloured by scope), the sentence, `#<pr>` linking
    `${facts.repository}/pull/<pr>` (absent when the changelog has none), and the short commit linking
    `/commit/<sha>`.
  - Internal is a closed `<details>`.
  - The highlights are a 2 × 2 grid with crops 1 to 3 inside `[data-demo]` and the tiles fourth.
  - The install block shows `facts.commands` on the newest release only. The start of history shows
    `formatDay(start.date) · start.commit` on the oldest only.
  - Quoted history: every change row, summary, highlight, "Also in", requirement and limit sits inside
    `[data-quoted]`. The version, state, counts and commands do not.
  - At 390 there is one column; a change row stacks with the scope and numbers on one line; highlight visuals clip
    under a fade (`mask-image`).
  - `below-fold.spec.ts`: a built page holding the group gets its link just before `<div class="release-entry"`, and
    none in `<head>`.
  - Review Focus 2, in `release-notes.spec.ts` (Task 2's container spec): render `ReleaseNotes` with entries built
    from `fixtures/two-releases.md`, then assert `latest` on 1.1.0, the date alone on 1.0.0, two rails and the road
    chart on 1.0.0 only.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - The page wrapper uses `overflow: clip`, never `hidden`, or the sticky rail breaks (handoff-vs-export row 28).
  - Tokens only the entry uses go in `tokens/release.css`, which `Release.astro` imports.
  - The scope colours come from tokens (ruling: the gold exception in Global Constraints).
- [ ] **Step 4: Verify.** Run `mise -C site run build checks links` and `mise -C site run e2e -- release grid a11y fonts`.
      Expected: all pass, and `checks` names no token outside its group.
- [ ] **Step 5: Commit** `feat(site): the release entry, its rail, highlights and change rows`.

### Task 4: Filters, the `f` key, the rail marker and the 390 picker

**Files:**

- Create:
  - `site/src/release-notes/filters.ts` (+ `filters.e2e.ts`);
  - `site/src/release-notes/release-rail.ts` (+ `release-rail.e2e.ts`);
  - `site/src/release-notes/section-picker.ts` (+ `section-picker.e2e.ts`).
- Modify: `ReleaseNotes.astro`, `FilterBar.astro`, `ReleaseRail.astro` (their `<script>` only imports and calls) and
  `words.ts`.

**Interfaces:**

- Consumes: the ids and data attributes from Task 3, and `data-filter` from Task 2.
- Produces:
  - `wireReleaseFilters(root: HTMLElement): void`
  - `wireReleaseRail(rail: HTMLElement): void`, which starts through `afterFirstFrame` (`src/page/first-frame.ts`)
  - `wireSectionPicker(select: HTMLSelectElement): void`
- [ ] **Step 1: Write the failing tests.**
  - `filters.e2e.ts`:
    - Pressing FIXES sets `aria-pressed="true"` on it and on no other chip, hides every other group with `hidden`,
      keeps highlights, and writes `?show=fixes` with `replaceState`.
    - Loading `?show=FIXES` shows Fixes; `?show=nope` and `?show=` show ALL.
    - INTERNAL opens its `<details>`.
    - Pressing `f` focuses the first chip, but not from inside a `<select>` or with Ctrl held.
    - The off control sets `aria-pressed="false"`, `f` then does nothing, and a reload keeps it off.
    - With `localStorage` stubbed to throw, the control works for the visit and no console error is logged.
    - With JS off every group shows.
    - Nothing animates on a chip press.
  - `release-rail.e2e.ts`:
    - Scrolling to Fixes moves the marker to `translateY(index * 36px)` with a 380 ms `--ease-weight` transition, and
      that link gets `aria-current="location"`.
    - Under reduced motion the transition is 0 ms.
    - No layout reads on scroll (as `journey.e2e.ts` checks).
  - `section-picker.e2e.ts`, at 390:
    - Choosing "Fixes" scrolls its heading into view, instantly under reduced motion.
    - Scrolling keeps the value in sync.
    - With JS off the picker is hidden and a list of jump links shows.
  - `tests/inp.e2e.ts` gains a chip press under 200 ms.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** The IntersectionObserver uses `rootMargin: -20% 0px -70% 0px` (HANDOFF §16). Keep the
      three modules near 0.74 KB gzipped together, and record the measured size in the report.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e -- filters release-rail section-picker inp a11y`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(site): release filters with ?show= and f, the rail marker and the phone picker`.

### Task 5: The Markdown twin, `releases/index.md`

**Files:**

- Create: `site/src/content/releases-twin.ts` (+ `releases-twin.spec.ts`), `site/src/pages/releases/index.md.ts`.
- Modify:
  - `site/build/checks/checks.ts` (+ spec), in `textAsPage`;
  - `site/build/headers/headers.ts` (+ spec);
  - `site/build/llms/llms.ts` (+ spec);
  - `site/src/pages/releases/index.astro` (`rel="alternate" type="text/markdown"`);
  - `site/tests/headers.e2e.ts`.

**Interfaces:**

- Consumes: `ReleaseEntry[]`, `Facts` and `SiteData.start`.
- Produces: `releasesMarkdown(releases: ReleaseEntry[], facts: Facts, start: { date: string; commit: string }): string`.
  The layout:
  1. `# ghostframe release notes`, then the description as a blockquote.
  2. Per release: `## <version> · <state>` and a counts line.
  3. The quoted block holds the summary, `### Highlights`, `### Also in <version>`, one `### <group>` per group with
     rows `- **scope:** sentence (#pr, sha)`, `### Requirements` and `### Known limits`.
  4. Then `### Install` with `facts.commands` on the newest release.
  5. Then the start of history on the oldest.

  With no releases the body is `words.releaseNotes.empty`.

- [ ] **Step 1: Write the failing specs.**
  - `releases-twin.spec.ts`: the first 12 lines for the fixture changelog and doc, asserted literally.
    `releasesMarkdown([], …)` holds the empty line. The quoted block opens before the summary and closes after the
    known limits.
  - `checks.spec.ts`: "a quoted block in a Markdown page is quoted history". A `.md` page holding `bump fontkit to
    3.0.0` between the two marker lines gives no finding, and the same line outside them gives `version 3.0.0 is not a
    fact`.
  - `headers.spec.ts`: `/releases/index.md` gets `Content-Type: text/markdown; charset=utf-8`.
  - `llms.spec.ts`: `llms.txt` links `${origin}/releases/index.md`.
  - `headers.e2e.ts`: `/releases/index.md` answers 200 with `text/markdown; charset=utf-8`.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.** `textAsPage` turns a `<!-- quoted -->` line and the matching `<!-- /quoted -->` line into
      `<div data-quoted>` and `</div>`. An unmatched marker throws, naming the file.
- [ ] **Step 4: Verify.** Run `mise -C site run test build checks` and `mise -C site run e2e -- headers`. Expected: all
      pass.
- [ ] **Step 5: Commit** `feat(site): the release notes as Markdown, quoted history kept apart`.

### Task 6: The boot curtain

**Files:**

- Create:
  - `site/src/motion/BootCurtain.astro`;
  - `site/src/motion/boot-curtain.ts` (+ `boot-curtain.e2e.ts`);
  - `site/src/motion/hex-dump.ts` (+ `hex-dump.spec.ts`).
- Modify:
  - `site/src/motion/head.ts`;
  - `site/src/layouts/Page.astro` (`boot?: boolean`, `data-boot-page`);
  - `site/src/pages/index.astro`;
  - `site/src/frame/Hero.astro` (the curtain inside the stage; as built, a frame copy docks over the real frame and
    the slit opens onto the real eyes, so the eye group takes no `id`);
  - `site/src/content/words.ts` (`boot`, from `content.ts:250-270` and the board);
  - `site/src/styles/page-tokens/landing.css` (the boot timings, as built: one page's first viewport, not
    `tokens.css`).

**Interfaces:**

- Produces: `hexDump(text: string, rows: number): { offset: string; hex: string; ascii: string }[]`. Each row holds 6
  bytes, and the text repeats to fill the rows.
- Produces: `beforePaint()` adds the gate (ruling 15). `<html data-boot>` means play.
- Produces: `wireBootCurtain(curtain: HTMLElement): void`. Unless `data-boot` is set it returns at once. The first
  `keydown`, `pointerdown`, `wheel` or `touchstart` (capture, passive, never `preventDefault`) finishes every curtain
  animation (`getAnimations({ subtree: true })`) and removes the node. Otherwise the node is removed at 2400 ms.
- [ ] **Step 1: Write the failing tests.**
  - `hex-dump.spec.ts`: `hexDump('ghostframe: the', 2)` is
    `[{ offset: '0000', hex: '67 68 6f 73 74 66', ascii: 'ghostf' }, { offset: '0006', hex: '72 61 6d 65 3a 20', ascii: 'rame: ' }]`
    (from `Boot.dc.html`).
  - `boot-curtain.e2e.ts`:
    - "a first view plays over the stage only": `data-boot` is set, the curtain's box lies inside the hero stage's,
      and `elementFromPoint` at the h1's centre is the h1 or inside it.
    - "it is gone by 2400 ms, with no layout shift": the layout-shift total is 0.
    - "any key ends it at once and still works": Tab removes the node and focuses the skip link. A click, a wheel
      and a touch each end it.
    - "a reload in the session never shows it": the curtain is `display: none` at `DOMContentLoaded`.
    - "never under reduced motion, motion off, storage blocked or JS off".
    - "never on `/releases/` or `/404.html`".
    - "the curtain adds no LCP candidate": no `largest-contentful-paint` entry's element sits inside the curtain, and
      the last one is the h1.
    - Axe is clean while it plays.
- [ ] **Step 2: Run them.** Expected: they fail.
- [ ] **Step 3: Implement.**
  - The CSS keyframes follow `motion.css` §4 at run-once and `fill: forwards`. Each percentage there is ms ÷ 80.
  - The log lines type with stepped `clip-path`. (Built without the noise rows: ruling 17.)
  - The targeting lines cross. The frame copy snaps to the lens's rest cell (432, 144) at 1300. A gold slit opens
    onto the real eyes at 1500 (ruling 16). The curtain cuts at 1650.
  - The curtain is `aria-hidden="true"` and `pointer-events: none`.
  - Measure `/`'s inline styles before and after (ruling 18).
- [ ] **Step 4: Verify.**
  - Run `mise -C site run checks`. Expected: `/` inline styles at most 14,336 B.
  - Run `mise -C site run e2e`. Expected: every test passes. A test that broke because of the curtain means the
    curtain is wrong.
  - Run `mise -C site run lighthouse`. Expected: 100 × 4, 3 of 3, and the h1 as the LCP element. Record mobile Speed
    Index.
- [ ] **Step 5: Commit** `feat(site): the boot curtain over the hero stage, once per session`.

### Task 7: Budgets, records and the review

**Files:**

- Modify:
  - `docs/design/website/stack.md` ("What the build changed");
  - `site/AGENTS.md` (ADRs "0013 to 0034");
  - `site/tests/shots.ts` (the release notes and boot states).
- [ ] **Step 1: Run `mise -C site run check`.** Expected: exit 0. Lighthouse 100 × 4 and Agentic Browsing 3 of 3 on
      `/`, `/releases/` and `/404.html`, mobile and desktop.
- [ ] **Step 2: Record in stack.md.** Per page: gzipped page and inline bytes against 40 KB and 14 KB, JS, mobile and
      desktop LCP and TBT, and mobile Speed Index on `/` with the curtain. Add one bullet each for the release doc
      (ADR 0034), the release state, the twin's quoted block and the curtain's gate.
- [ ] **Step 3: Screenshot review.** Run `mise -C site run shots` for every release notes state at 1440, 1024 and 390,
      and boot frames at 0, 420, 630, 1300, 1500 and 1650 ms beside `Boot`. List matched and not matched, and fix
      before going on (the 26 broken colours there are checked here).
- [ ] **Step 4: Push and read Linux CI.** Website build and both Lighthouse jobs must pass. Record their numbers in
      stack.md.
- [ ] **Step 5: Commit** `docs(site): stack.md records the release notes and the boot curtain`.

After Task 7: Impeccable critique, audit and polish; emil-design-eng on the rail marker and the curtain;
web-design-guidelines on both pages; then the final whole-branch review.
