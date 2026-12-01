import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { bareHovers, rawValues, readSiteTokens, readTokens, undeclaredBreakpoints, undeclaredTokens } from './tokens'

const site = join(import.meta.dir, '..', '..')
// tokens.css and each below-fold group's own token file.
const siteTokens = readSiteTokens(site)

// The colour tokens exactly as the Components artboard lists them (docs/design/website/Components.dc.html, file 11).
const artboardColours = {
  '--bg': '#0b0b0e',
  '--bg-deep': '#060608',
  '--surface-1': '#111117',
  '--surface-2': '#17171f',
  '--line-1': '#1e1d24',
  '--line-2': '#2a2a34',
  '--line-3': '#3a3a47',
  '--text': '#eceaf2',
  '--text-2': '#8c8899',
  '--text-3': '#7f7b8b',
  '--gold': '#ffc83d',
  '--gold-hi': '#fff3c9',
  '--gold-lo': '#ffa21a',
  '--calm': '#7ec8be',
  '--calm-eye': '#5beba6',
  '--busy': '#e8b98a',
  '--busy-eye': '#fab387',
  '--hot': '#ec84a0',
  '--hot-eye': '#d7263d'
}

// The solid colours outside the Components palette, each cited from its artboard: the footer's wordmark fill,
// linear-gradient(180deg, #56525F, #2B2932) (Footer.dc.html; reference Footer.html:495). Colours for the owner's list.
const citedColours = {
  '--wordmark-top': '#56525f',
  '--wordmark-bottom': '#2b2932',
  // NotFound.dc.html: the dim grid outside the search frame, radial-gradient(circle, #17171D 0.8px, ...); the ghost's
  // crown #A29DB0, face #4F4B59, body #403D49 and hem #35323D; the status rail's text #ECECF1 and a tile's
  // border-left #2E5A55.
  '--grid-dot-dim': '#17171d',
  '--ghost-crown': '#a29db0',
  '--ghost-face': '#4f4b59',
  '--ghost-body': '#403d49',
  '--ghost-hem': '#35323d',
  '--rail-text': '#ececf1',
  '--tile-edge': '#2e5a55',
  // Page-1440-a, the hero's status rail: an unlit effort pip #2C2C37 and the lines added #96D292.
  '--pip-off': '#2c2c37',
  '--added': '#96d292',
  // Page-1440-a and D-eyes: the hero mascot's pupils, background:#08080A.
  '--pupil-fill': '#08080a',
  // Page-1440-a and Page-390-a, the Cockpit feature crops: color:#B2B2BC (the pre), #5E918B, #B4A0DE, #34343F, and
  // background:#14141B and #1A1216; the anatomy schematic's radial-gradient(circle,#1B1B22 .8px, ...).
  '--term-text': '#b2b2bc',
  '--term-machine-dim': '#5e918b',
  '--term-agent': '#b4a0de',
  '--term-spine': '#34343f',
  '--term-card': '#14141b',
  '--term-err-card': '#1a1216',
  // Page-1440-a, the demo terminal: the diff card's background:#16161D (head), #0F0F14, #1D1317 and #111B15, a done
  // step's bar color:#3F6E68 and the pane's DONE badge background:#132019.
  '--term-diff-head': '#16161d',
  '--term-diff': '#0f0f14',
  '--term-diff-del': '#1d1317',
  '--term-diff-add': '#111b15',
  '--term-ok-bar': '#3f6e68',
  '--term-ok-card': '#132019',
  '--schematic-dot': '#1b1b22',
  // Page-1440-a and Page-390-a, the status line section: a busy tile's background:#1E1A15, a hot one's #22161C.
  '--tile-busy': '#1e1a15',
  '--tile-hot': '#22161c'
}

describe('tokens.css', () => {
  test('holds every colour token of the Components artboard, with its value', () => {
    const tokens = siteTokens
    for (const [name, value] of Object.entries(artboardColours)) expect([name, tokens.get(name)]).toEqual([name, value])
  })

  test('holds each cited colour outside the palette, with its value', () => {
    const tokens = siteTokens
    for (const [name, value] of Object.entries(citedColours)) expect([name, tokens.get(name)]).toEqual([name, value])
  })

  test('declares no solid colour beyond the artboard palette and the cited list', () => {
    const colours = [...siteTokens].filter(([, v]) => v.startsWith('#') || v.startsWith('rgb(')).map(([n]) => n)
    expect(colours.toSorted()).toEqual([...Object.keys(artboardColours), ...Object.keys(citedColours)].toSorted())
  })
})

describe('undeclaredTokens', () => {
  test('names a var() that tokens.css does not declare', () => {
    const tokens = readTokens(':root { --gold: #ffc83d; }')
    expect(undeclaredTokens('.a { color: var(--gold); border-color: var(--glod); }', tokens)).toEqual(['--glod'])
  })

  test('accepts a property declared locally in the same file', () => {
    const tokens = readTokens(':root { --gold: #ffc83d; }')
    expect(undeclaredTokens('.a { --p: 0; transform: scaleX(var(--p)); color: var(--gold); }', tokens)).toEqual([])
  })
})

describe('rawValues', () => {
  test('names a raw px in spacing, offsets and type, a numeric weight and a colour literal', () => {
    const css = '.a { padding: 10px 14px; top: 12px; font: 600 14px var(--sans); color: #fff; box-shadow: 0 0 2px rgba(0, 0, 0, 0.5); }'
    expect(rawValues(css)).toEqual([
      'raw 10px in "padding: 10px 14px"; take it from tokens.css',
      'raw 14px in "padding: 10px 14px"; take it from tokens.css',
      'raw 12px in "top: 12px"; take it from tokens.css',
      'raw 14px in "font: 600 14px var(--sans)"; take it from tokens.css',
      'raw 600 in "font: 600 14px var(--sans)"; take it from tokens.css',
      'raw #fff in "color: #fff"; take it from tokens.css',
      'raw rgba( in "box-shadow: 0 0 2px rgba(0, 0, 0, 0.5)"; take it from tokens.css'
    ])
  })

  test('reads the long forms: margin-inline-start, padding-block, inset, gap, font-size and font-weight', () => {
    const css = '.b { margin-inline-start: 3px; padding-block: 5px; inset: 2px 0 auto; column-gap: 6px; font-size: 13px; font-weight: 700 }'
    expect(rawValues(css).map(f => f.split(' in ')[0])).toEqual(['raw 3px', 'raw 5px', 'raw 2px', 'raw 6px', 'raw 13px', 'raw 700'])
  })

  test('passes tokens, cell multiples, hairlines, zero and box sizes', () => {
    const css = `.c {
      padding: var(--space-2) calc(7 * var(--cell-w));
      border: 1px solid var(--line-1);
      outline-offset: -1px;
      left: max(0px, 50%);
      width: 420px;
      height: 300px;
      aspect-ratio: 1120 / 1392;
      font: var(--weight-label) var(--type-label) var(--mono);
    }
    .c:hover { color: var(--gold); }
    @media (max-width: 1023px) { .c { gap: var(--space-1); } }`
    expect(rawValues(css)).toEqual([])
  })

  test('reads no comment', () => {
    expect(rawValues('/* padding: 12px; color: #fff; */ .d { margin: 0; }')).toEqual([])
  })
})

describe('bareHovers', () => {
  test('names a :hover rule outside @media (hover: hover) and (pointer: fine), however deep', () => {
    const css = `.a:hover { color: var(--gold); }
    @media (max-width: 1023px) { .b a:hover, .c { color: var(--text); } }`
    expect(bareHovers(css)).toEqual([
      '.a:hover outside @media (hover: hover) and (pointer: fine)',
      '.b a:hover, .c outside @media (hover: hover) and (pointer: fine)'
    ])
  })

  test('passes a :hover inside the fine-pointer query, nested or not, and reads no comment', () => {
    const css = `/* a:hover { } */ @media (hover: hover) and (pointer: fine) { a:hover { color: var(--text); } }
    @media (max-width: 1023px) { @media (hover: hover) and (pointer: fine) { .b:hover { color: var(--text); } } }`
    expect(bareHovers(css)).toEqual([])
  })
})

describe('undeclaredBreakpoints', () => {
  const tokens = readTokens(':root { --bp-phone: 767px; }')

  test('names a media width that no --bp token declares', () => {
    expect(undeclaredBreakpoints('@media (max-width: 767px) {} @media (min-width: 1024px) {}', tokens)).toEqual(['1024px'])
  })

  test('reads the range syntax too', () => {
    expect(undeclaredBreakpoints('@media (width <= 767px) {} @media (width > 900px) {}', tokens)).toEqual(['900px'])
  })
})

// The grid, type and motion values of the Components artboard (files 12 and 13) and HANDOFF section 9.
const artboardValues = {
  '--space-1': '4px',
  '--space-2': '8px',
  '--space-3': '16px',
  '--space-4': '24px',
  '--space-5': '32px',
  '--space-6': '48px',
  '--space-7': '64px',
  '--space-8': '96px',
  '--corner-frame': '16px',
  '--corner-weight': '2px',
  '--corner-nav': '6px',
  '--corner-dock': '12px',
  '--radius-chip': '4px',
  '--radius-button': '6px',
  '--radius-frame': '0',
  '--ease-weight': 'cubic-bezier(0.16, 1, 0.3, 1)',
  '--stagger': '30ms',
  '--slide': '380ms',
  '--pupil': '520ms',
  '--weight-mono-medium': '500',
  '--type-display': '64px',
  '--type-display-phone': '40px',
  '--type-hero': '60px',
  '--type-hero-phone': '44px',
  '--type-title': '24px',
  '--type-lead': '22px',
  '--type-body': '18px',
  '--type-mono': '14px',
  '--type-label': '11px',
  '--track-label': '0.13em',
  '--bp-narrow': '1023px',
  '--bp-fluid': '599px',
  '--bp-pair': '768px',
  '--bp-wide': '1439px',
  // The page grid: Page-1440-a (content 1280 at x = 80, the ruler under the 80 px nav), Page-390-a (20 px margins),
  // HANDOFF section 9 (the 1440 stage, the 560 px column), and the caret's blink in both pages.
  '--stage-w': '1440px',
  '--content-w': '1280px',
  '--content-w-narrow': '560px',
  '--margin-phone': '20px',
  '--nav-h': '80px',
  '--blink': '1100ms',
  // The page's overlays, drawn over every page of Page-1440-a/b, Page-390-a/b and Releases-1440/390.
  '--scanline': 'rgba(236, 234, 242, 0.022)',
  '--vignette': 'rgba(6, 6, 8, 0.8)',
  // The nav (Nav, states 02 and 04; Page-1440-a): the nav frame's corner stroke, the docked bar's fill, outline and
  // stacking over the page overlay.
  '--corner-nav-weight': '1.5px',
  '--docked-fill': 'rgba(11, 11, 14, 0.88)',
  '--docked-edge': 'rgba(236, 234, 242, 0.14)',
  '--z-docked-bar': '60',
  // The nav's layout values (Nav.dc.html: the 56 px gap and phone bar, 10 px chip padding and icon gap; state 04:
  // 1088 x 56, 12 px from the top, 12 px between controls, blur 14 px with saturation 1.4).
  '--nav-gap': '56px',
  '--nav-h-phone': '56px',
  '--pad-chip': '10px',
  '--gap-icon': '10px',
  '--docked-w': '1088px',
  '--docked-h': '56px',
  '--docked-top': '12px',
  '--docked-gap': '12px',
  '--docked-blur': 'blur(14px) saturate(1.4)',
  // Nav.dc.html at 390: the chip's link padding 0 6px, its face padding 4px 7px and gap 6px, the menu button's bars
  // 6px apart, the sheet rows' padding 14px 0. Type: links, chip and sheet buttons 12px, numbers 9px at 0.06em, the
  // sheet's title and hint 10px, rows 30px at -0.03em, Install 16px; the docked readout at 0.08em.
  '--pad-chip-hit': '6px',
  '--pad-chip-phone': '7px',
  '--gap-chip-phone': '6px',
  '--gap-menu-bars': '6px',
  '--pad-sheet-row': '14px',
  '--type-nav': '12px',
  '--type-nav-number': '9px',
  '--type-sheet-label': '10px',
  '--type-sheet-row': '30px',
  '--type-sheet-button': '16px',
  '--track-nav-number': '0.06em',
  '--track-readout': '0.08em',
  '--track-sheet-row': '-0.03em',
  // The footer (Footer.dc.html, Page-390-b): the soft light rgba(236,234,242,.13) to .04, the wordmark light's stops
  // .42 and .12 (the wordmark fill is in citedColours), the lattice #0B0B0E at .9 over the body and rgba(11,11,14,.62)
  // (.6 at 390) over the wordmark, the wordmark's scanlines .18, the hero copy's outline .18, the glow
  // rgba(126,200,190,.06).
  '--light-soft': 'rgba(236, 234, 242, 0.13)',
  '--light-soft-edge': 'rgba(236, 234, 242, 0.04)',
  '--light-mark-mid': 'rgba(236, 234, 242, 0.42)',
  '--light-mark-edge': 'rgba(236, 234, 242, 0.12)',
  '--lattice-body': 'rgba(11, 11, 14, 0.9)',
  '--lattice-mark': 'rgba(11, 11, 14, 0.62)',
  '--lattice-mark-phone': 'rgba(11, 11, 14, 0.6)',
  '--mark-scanline': 'rgba(11, 11, 14, 0.18)',
  '--hero-copy-edge': 'rgba(236, 234, 242, 0.18)',
  '--side-glow': 'rgba(126, 200, 190, 0.06)',
  // Page-1440-a data-sec 2, the demo's side glow: radial-gradient(closest-side,rgba(76,73,86,.26),transparent).
  '--side-glow-dusk': 'rgba(76, 73, 86, 0.26)',
  // Page-390-b: the ambient motion switch, font-size:10.5px;letter-spacing:.13em.
  '--type-switch-phone': '10.5px',
  // The 404 (NotFound.dc.html): the search frame's outline rgba(236,234,242,.18) and shadow 0 32px 64px -24px
  // rgba(0,0,0,.9), the heading at 72px.
  '--frame-edge': 'rgba(236, 234, 242, 0.18)',
  '--frame-shadow': '0 32px 64px -24px rgba(0, 0, 0, 0.9)',
  '--type-not-found': '72px',
  // NotFound.dc.html spacing: the terminal line's margin-top 28px, the text's 20px, the prompt's "&nbsp; " at 17px,
  // the readout's padding 2px 6px, the found link's 6px 0 4px; the rail's 30px spacer after the slot, 6px gaps,
  // a tile's padding 6px 14px and its name's margin-left 12px. HANDOFF section 9: 44 x 44 touch targets below 1024.
  '--gap-terminal': '28px',
  '--gap-text': '20px',
  '--gap-prompt': '0.6em',
  '--pad-readout': '2px 6px',
  '--pad-found': '6px 0 4px',
  '--gap-slot': '30px',
  '--gap-tile': '6px',
  '--pad-tile': '6px 14px',
  '--gap-tile-name': '12px',
  '--touch-target': '44px',
  // Values the components set off the 8 px scale, each cited in tokens.css from its artboard: the glyph field's
  // 13.333px (handoff field-render.ts), the captions' 10px, the rulers' 9px on 13px, the status rail's 13px, the
  // footer's 16px links (14.5px at 390), its 13px version (12px at 390), the 404's 17px exits at 600, the 404 stage's
  // off-grid points, the rulers' and title block's offsets, the command block's and filters' padding, the skip link,
  // the footer's lights, hero copy and gaps, and the copy button's 1.2 s.
  '--type-field': '13.333px',
  '--type-caption': '10px',
  '--type-ruler': '9px',
  '--leading-ruler': '13px',
  '--type-rail': '13px',
  '--type-body-phone': '16px',
  '--type-footer': '16px',
  '--type-footer-version': '13px',
  '--type-footer-phone': '14.5px',
  '--type-footer-version-phone': '12px',
  '--type-exit': '17px',
  '--weight-strong': '600',
  '--not-found-label-y': '102px',
  '--stage-ticks-x': '76px',
  '--stage-rows-y': '82px',
  '--pad-ruler': '3px',
  '--ruler-lift': '6px',
  '--ruler-gap': '10px',
  '--cross-arm': '4px',
  '--gap-title-label': '12px',
  '--gap-title-label-phone': '10px',
  '--gap-command': '12px',
  '--pad-copy': '5px 8px',
  '--pad-filter': '12px',
  '--pad-skip': '10px 14px',
  '--skip-top': '12px',
  '--side-glow-x': '-260px',
  '--footer-soft-x': '60px',
  '--footer-soft-y': '502px',
  '--footer-soft-y-phone': '460px',
  '--hero-copy-field-y': '-130px',
  '--hero-copy-frame-x': '102px',
  '--hero-copy-frame-y': '65px',
  '--hero-copy-mascot-y': '-195px',
  '--gap-footer-links': '2px',
  '--gap-print': '12px',
  '--gap-print-phone': '10px',
  '--gap-caption': '20px',
  '--pad-caption': '14px',
  '--gap-caption-phone': '14px',
  '--pad-caption-phone': '12px',
  '--gap-footer-phone': '20px',
  '--gap-heading-phone': '6px',
  '--copied-hold': '1200ms',
  // The demo's playback (Motion: session plays, 40 ms per step, 180 ms each; the boot's 22 cells typed in 300 ms).
  '--land-gap': '40ms',
  '--land': '180ms',
  '--type-cell': 'calc(300ms / 22)',
  // The status rail with a reading (Page-1440-a, Page-390-a; HANDOFF 7.2): meter segments 5px wide, 12px tall;
  // effort pips 10px tall; the rule's margin 0 22px; the effort word's margin-left 6px; at 390 the line's 11px type,
  // its 12px gap and the ghost's 5 x 7 px cells (8 x 11 px at 1440, NotFound).
  '--meter-seg': '5px',
  '--meter-h': '12px',
  '--pip-h': '10px',
  '--gap-rail-rule': '22px',
  '--gap-effort': '6px',
  '--type-rail-phone': '11px',
  '--gap-rail-phone': '12px',
  '--ghost-cell-h': '11px',
  // The status line section's range (Page-1440-a: a 28px handle, border-radius:5px, 2px solid #FFC83D; Page-390-a:
  // 44px, 6px; handoff-vs-export row 23) and its colour change (Motion: eye state, 240 ms, ease; row 9).
  '--handle': '28px',
  '--radius-handle': '5px',
  '--radius-handle-touch': '6px',
  '--handle-edge': '2px',
  '--eye-state': '240ms',
  '--ease-eye-state': 'ease',
  '--ghost-cell-w-phone': '5px',
  '--ghost-cell-h-phone': '7px'
}

test('tokens.css holds the grid, type, motion and breakpoint values of the artboard', () => {
  const tokens = siteTokens
  for (const [name, value] of Object.entries(artboardValues)) expect([name, tokens.get(name)]).toEqual([name, value])
})

test('tokens.css no longer declares --bp-phone', () => {
  expect(siteTokens.has('--bp-phone')).toBe(false)
})
