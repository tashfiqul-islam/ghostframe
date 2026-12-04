# docs/assets

The README's screenshots, the status line spec's (`docs/design/statusline/*.png`), the design diagrams, and what
makes them.

- `captures/`: the source captures, each an `.html` page that draws every cell of a screen in its colours:
  - `readme-*.html` from step 14 of the live checks (`tools/live/shots.ts`): Claude Code at 200 × 50 with ghostframe
    as it ships, Cockpit on and the status line set up the way `/ghostframe-statusline install` sets it up;
  - `statusline-200-*.html` and `statusline-100-pressure.html` from step 13 (`tools/live/statusline.ts`): the status
    line in a real session, normal and under pressure;
  - `statusline-sheet-100.html` from `tools/live/sheet.ts`: the reference renderer and the renderer side by side, from
    sample data, with no session.
- `screenshots.ts`: renders the PNGs its `SHOTS` list names, at 2x, in a Nerd Font so the status line's icons show. It
  blanks Claude Code's welcome header (logo, model and plan, the project's path) on whole screens, and cuts the status
  line shots down to the rows they name.
- `readme-*.png`: the images the README and the release notes use.
- `readme-demo.webp`: the README's animated demo, one real turn, and `demo.ts`, which makes it from step 15's frames.
  The README shows `readme-hero.png` instead to anyone who asks for reduced motion.
- `readme-demo-phone.webp` and `readme-demo-phone.png`: the demo for screens up to 600px, cut from the same frames to the
  left 32 columns of Cockpit's pane so its text is as large as the README's own, and its still for reduced motion.
- `readme/`: the README's designed images (banner, platform chip, website button, dividers, feature strip, section
  bands, footer), drawn by `tools/scripts/readme-art.ts`.
- `diagrams/`: the design diagrams the README, `SECURITY.md` and `docs/architecture.md` show, each in a dark and a
  light version. The `.html` files are the sources, drawn with the diagram-design skill in the `ghostframe` profile
  (`/.diagram-design`); `diagrams.ts` renders each one's `<svg>` to the `.png` beside it, at 2x.

## Regenerate them

1. Run steps 13 and 14 of the live checks, with their output outside the repository, and write the sheet:

   ```powershell
   cd tools/live
   $env:LIVE_OUT = "$env:TEMP\ghostframe-live"
   bun run.ts 13 14
   bun sheet.ts
   ```

2. Copy the captures into `captures/` under the names `SHOTS` uses: from `<run>\P200\`, `01-readme-live.html`
   becomes `readme-live.html` (and so on); from `<run>\S200\` and `<run>\S100\`, `01-statusline-normal.html` becomes
   `statusline-200-normal.html` and `02-statusline-pressure.html` becomes `statusline-200-pressure.html` or
   `statusline-100-pressure.html`. `sheet.ts` writes its capture in place.
3. Check the captures for anything personal before you commit them: a path with your user name, an email address.
4. Render the PNGs:

   ```sh
   cd docs/assets
   bun install --frozen-lockfile
   bun screenshots.ts
   ```

`screenshots.ts` drives your installed Chrome through `playwright-core`, which downloads no browser. Set
`SHOTS_CHANNEL=msedge` to use Edge. It needs the JetBrainsMono Nerd Font Mono installed, or another Nerd Font named
in `SHOTS_FONT`.

## Record the demo again

Do this after a change to what Cockpit or the status line draws.

1. Run step 15 of the live checks, with its output outside the repository. It sends one real prompt (step 14's) at
   144 × 40, the narrowest width the pane docks at by itself, and saves each changed screen, sampled every 250 ms,
   as `<run>\D144\demo\<n>.html` with the times in `frames.json`. That is about 130 frames and 23 MB, so they are
   not committed.

   ```powershell
   cd tools/live
   $env:LIVE_OUT = "$env:TEMP\ghostframe-live"
   bun run.ts 15
   ```

2. Check a few frames for anything personal. `demo.ts` blanks Claude Code's welcome header, but nothing else.

3. Encode the animation:

   ```sh
   cd docs/assets
   bun install --frozen-lockfile
   bun demo.ts "$LIVE_OUT/<run>/D144/demo"
   ```

   It draws each frame as `screenshots.ts` does, at 2x, and writes `readme-demo.webp` through `sharp`. The turn plays
   sped up to 11 s, each frame keeping its share of the real time, and the last frame holds for 2.5 s. It prints the
   frame count, the loop's length and the file's size; keep the file under 5 MB.

4. Make the phone version from the same frames:

   ```sh
   DEMO_VIEW=phone bun demo.ts "$LIVE_OUT/<run>/D144/demo"
   ```

   It cuts each frame to the left 32 columns of the pane, rows 1 to 17 (the tabs, the turn's card and its steps), from
   the frame the pane docks, at 3x, and writes `readme-demo-phone.webp` and the still `readme-demo-phone.png` (the
   finished turn). A README column on a 390px phone is 324px wide, so 32 columns draw the text at about 16px. Keep the
   animation under 1 MB. If a change moves the pane, adjust `PHONE` in `demo.ts`.

## Regenerate the diagrams

Edit the `.html` source, keep both themes in step, then render them. The fonts load from Google Fonts, so this needs
the network.

```sh
cd docs/assets
bun install --frozen-lockfile
bun diagrams.ts
```
