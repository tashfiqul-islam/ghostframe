# Product

<!-- impeccable:product-schema 1 -->

<!-- The product record for design work on the site. It links instead of copying: what ghostframe does is in the
     README, every fact on a page (version, Claude Code range, commands, thresholds) comes from the repository
     through build/site-data, and the site's decisions are ADRs 0013 to 0028. -->

## Platform

web

## Users

Developers who live in the terminal with Claude Code all day. They are sharp, allergic to marketing, and impressed by
craft, speed and honesty. They arrive from the README, a shared screenshot or a search, want to see what ghostframe
does to their terminal, and leave with the install command. Coding agents reading `/llms.txt` and the Markdown copies
are a second audience.

## Product Purpose

The website for ghostframe and its two parts, Cockpit and the status line, as the [README](../README.md) describes
them. It succeeds when a visitor understands both parts from the real output and copies the install command.

## Positioning

The site shows the product's own output, rebuilt as live text on the terminal's cell grid, not screenshots or
illustrations. Its concept is "the ghost in the frame": the mascot outside the terminal, the pixel ghost inside it,
and one frame that travels down the page from the lens over the mascot to the slot that holds the ghost.

## Operating Context

- Designed at 1440 and 390; every width from 320 works ([HANDOFF.md](../docs/design/website/handoff/HANDOFF.md)
  section 9).
- A static site with no server, no analytics script and no third-party request
  ([stack.md](../docs/design/website/stack.md)).

## Capabilities and Constraints

- Every fact on a page comes from the repository at build time; a wrong fact fails the build.
- Release notes come from release-please only. Internal names (spec versions, phases, spec section numbers) never
  appear on the site.
- Undecided: the domain (`src/site.ts`).

## Brand Commitments

- The brand assets in `docs/design/brand` are final and ship as exported.
- Wordmark: "ghostframe", all lowercase.
- Voice: plain, specific, short sentences, active voice, sentence case, numerals for counts. No hype words, no emoji.
- Dark only for 1.0.0.

## Evidence on Hand

- The product's real output: `docs/design/cockpit.md`, `docs/design/statusline.md`, the scripted session in
  `docs/design/website/handoff/build/session.ts`.
- None of: testimonials, customer logos, download counts, star counts, benchmarks beyond the repository's own. Never
  fabricate them.

## Product Principles

1. Show the real thing. Every visual is the product's own output or the brand's own art.
2. Every fact is provable from the repository, and the build checks it.
3. Craft and speed over spectacle: nothing slows the headline, and every animation explains or rewards something.
4. Talk to engineers: say what a thing does, then stop.

## Accessibility & Inclusion

WCAG 2.2 AA on every page, and the whole story intact under reduced motion or with ambient motion off.
