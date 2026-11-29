// The FAQ's questions and answers: the handoff's content.ts `sections.faq.items`, in its order. Facts are slots, as in
// words.ts: `{undoCommand}`, `{iconsOption}`, and the widths `{full}`, `{oneLine}`, `{fullLast}` (facts.paneWidths.full
// - 1) and `{paneDock}` (the width the pane docks from). Answer 1's short form is what Page-390-b prints. Answer 7 keeps
// its timings and names no runtime (plan ruling 3): the status line runs on Bun or Node (ADR 0030).
import type { Wording } from './words'

export const faq: readonly { q: Wording; a: Wording }[] = [
  {
    q: 'Does it change my Claude Code settings?',
    a: {
      text: 'The status line installer writes one key, statusLine, in your user settings. It shows the diff first, waits for you, and keeps a backup. Every other key, its order and the formatting stay as they were.',
      short: 'The status line installer writes one key, statusLine, in your user settings. It shows the diff first, waits for you, and keeps a backup.'
    }
  },
  {
    q: "Why isn't the mascot in my terminal?",
    a: 'Claude Code keeps only colour codes and links from a status line and drops everything else, images included. So inside the terminal the ghost is drawn in half blocks.'
  },
  {
    q: 'How do I remove it?',
    a: 'Run {undoCommand}. It puts back the status line entry you had before, or removes the entry if there was none. A personal script the old entry pointed at is never touched.'
  },
  { q: 'Do I need a Nerd Font?', a: 'Only for the branch, PR and cache icons. Without one, turn {iconsOption} off. The layout is identical.' },
  {
    q: 'How narrow can my terminal be?',
    a: 'The full status line needs {full} columns. From {oneLine} to {fullLast} it switches to a narrow layout, and below {oneLine} it prints one plain line. Cockpit docks its pane from {paneDock} columns and falls back to the timeline alone below that.'
  },
  { q: 'Does it work in OpenCode or Codex?', a: 'No. ghostframe runs only where the official Claude Code CLI runs.' },
  {
    q: 'Does it slow the prompt down?',
    a: 'A status line frame takes about 55 ms back to back and about 123 ms after an idle gap, measured on Windows 11. Most of the idle cost is the runtime starting; the renderer itself takes under 2 ms.'
  }
]
