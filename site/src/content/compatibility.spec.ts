import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { readSiteData } from '#build/site-data/site-data'
import { compatibilityRows } from './compatibility'

const facts = readSiteData(resolve(import.meta.dir, '..', '..', '..')).facts.compatibility
const text = (w: string | { text: string }) => (typeof w === 'string' ? w : w.text)

test('each row names a surface of docs/guide/compatibility.md, and takes its mark and note from the fact', () => {
  expect(compatibilityRows(facts).map(row => [text(row.label), row.surface, row.mark, text(row.note)])).toEqual([
    [
      'Windows 11 · Windows Terminal',
      'Windows Terminal (PowerShell, cmd)',
      'TESTED',
      'Tested live. Fragments after a fast redraw: set `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`.'
    ],
    ['macOS', 'macOS', 'CI ONLY', 'Tests run in CI.'],
    ['Linux · Ubuntu', 'Linux', 'CI ONLY', 'Tests run in CI.'],
    [
      'VS Code and Cursor terminals',
      'VS Code and Cursor integrated terminals',
      'UNTESTED',
      'Untested. The editor may take `ctrl+x` (Cut) and other chords before the terminal sees them.'
    ],
    ['JetBrains terminals', 'JetBrains IDE terminals', 'UNTESTED', "Untested. Claude Code handles this terminal's scrolling itself."],
    [
      'Orca and other terminal-hosting IDEs',
      'Terminal-hosting tools such as Orca',
      'UNTESTED',
      'Untested. They run the real `claude` binary in their own terminal panes, so ghostframe loads as it does anywhere else.'
    ],
    ['OpenCode, Codex and other agent harnesses', 'OpenCode, Codex, Cline, OpenClaw or Goose', 'DOES NOT RUN', 'It needs the official Claude Code CLI.']
  ])
})

test('fails, naming the row, when its surface is not in the guide', () => {
  expect(() => compatibilityRows(facts, [{ label: 'Plan 9', surface: 'Plan 9 terminals' }])).toThrow(
    'compatibility row "Plan 9": surface "Plan 9 terminals" is not in docs/guide/compatibility.md'
  )
})
