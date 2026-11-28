---
name: ghostframe
description: The cockpit for Claude Code.
---

# Design System: ghostframe

Values: `src/styles/tokens.css`, never restated here. Pieces and their behaviour: docs/design/website/GLOSSARY.md
and the artboards beside it.

## Overview

**Creative North Star: "The ghost in the frame"**

One gold-cornered frame travels the page: lens, terminal, context tile, slot. All else is a quiet instrument panel on
the cell grid.

## Colors

**The Five Golds Rule.** `--gold` is for the eyes, primary button, focus ring, frame corners and prompt mark only.

**The Meaning Rule.** `--calm`, `--busy` and `--hot` only report a state: a meter, an eye, a mark.

## Typography

**The Machine Voice Rule.** What the terminal would print is `--mono`; people's words are `--sans`.

## Layout

Snap every position to `--cell-w` by `--cell-h`. Each `@media` width is a `--bp-*` token.

## Components

Frames, tiles and title blocks are square; nothing is a pill. Hairlines, not shadows. The frame's corners never scale.

## Do's and Don'ts

### Do:

- **Do** animate only `transform` and `opacity`, with `--ease-out`.
- **Do** keep a pause, a text version and a full reduced-motion story.

### Don't:

- **Don't** alter the brand art, or show a number the repository cannot prove.
- **Don't** use gradients, glass, bento grids, `ease-in`, or motion for a keyboard action.
