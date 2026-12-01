// Cockpit's rows as terminal Text lines, for the pane and the quiet left alike.
import type { RenderElement } from 'claude-code'

import { showControls } from '../shared/calls/tests'
import { sameStyleJoined } from '../shared/parts'
import type { Part } from '../shared/parts'
import type { Ui } from '../shared/rule'

/**
 * One row as a Text line.
 * @param ui the surface's elements
 * @param row the row's parts
 * @param key the line's key
 * @returns the line
 */
export function drawRow(ui: Pick<Ui, 'Text'>, row: readonly Part[], key: string): RenderElement {
  const { Text } = ui

  // A blank row still takes its line: an empty Text takes none, and the pane's hint row would rise to meet the
  // content instead of sitting on the pane's last row (8.12).
  if (row.every(p => p.t.length === 0)) return <Text key={key}> </Text>

  return (
    <Text key={key} wrap="truncate">
      {sameStyleJoined(row).map((p, j) => (
        <Text key={`${j}`} color={p.color} {...(p.bold === true ? { weight: 'bold' as const } : {})} {...(p.bg === undefined ? {} : { backgroundColor: p.bg })}>
          {showControls(p.t)}
        </Text>
      ))}
    </Text>
  )
}

/**
 * Rows as Text lines, one per row.
 * @param ui the surface's elements
 * @param rows the rows
 * @returns the lines
 */
export function drawRows(ui: Pick<Ui, 'Text'>, rows: readonly (readonly Part[])[]): RenderElement[] {
  return rows.map((row, i) => drawRow(ui, row, `row:${i}`))
}
