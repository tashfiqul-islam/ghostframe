// The compatibility section's rows: the board's labels (words), each joined to the surface of docs/guide/compatibility.md
// it names (facts.compatibility), which gives the mark and, where the guide's table has a Notes column, the note. A row
// with no Notes cell says what its mark means. The section's count is the length of what this returns.
import type { Facts } from '#build/facts/facts'
import { type Wording, words } from './words'

export interface CompatibilityRow {
  label: Wording
  surface: string
  mark: Facts['compatibility'][number]['mark']
  note: Wording
}

/** The rows to render. Throws, naming the row, when a row's surface is not in the guide. */
export function compatibilityRows(
  facts: Facts['compatibility'],
  rows: readonly { label: Wording; surface: string }[] = words.compatibility.rows
): CompatibilityRow[] {
  return rows.map(({ label, surface }) => {
    const fact = facts.find(f => f.surface === surface)
    if (!fact)
      throw new Error(`compatibility row "${typeof label === 'string' ? label : label.text}": surface "${surface}" is not in docs/guide/compatibility.md`)
    return { label, surface, mark: fact.mark, note: fact.note ?? words.compatibility.notes[fact.mark] }
  })
}
