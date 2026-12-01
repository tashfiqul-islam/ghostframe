import { afterEach, describe, expect, test } from 'bun:test'
import { beforePaint } from '../motion/head'
import { afterFirstFrame, FIRST_FRAME } from './first-frame'

// A stand-in for the browser: the root element's dataset, one queue of animation frames and one of timers, run by hand.
const frames: (() => void)[] = []
const timers: (() => void)[] = []
const saved = { ...globalThis }
function browser(): void {
  Object.assign(globalThis, {
    document: { documentElement: { dataset: {} } },
    localStorage: { getItem: () => null },
    requestAnimationFrame: (fn: () => void) => frames.push(fn),
    setTimeout: (fn: () => void) => timers.push(fn)
  })
}
const run = (queue: (() => void)[]) => queue.splice(0).forEach(fn => fn())
const painted = () => 'painted' in document.documentElement.dataset

afterEach(() => {
  frames.length = 0
  timers.length = 0
  Object.assign(globalThis, {
    document: saved.document,
    localStorage: saved.localStorage,
    requestAnimationFrame: saved.requestAnimationFrame,
    setTimeout: saved.setTimeout
  })
})

describe('the first frame', () => {
  test('beforePaint marks it in a task after the first frame, never inside the frame itself', () => {
    browser()
    const seen: string[] = []
    afterFirstFrame(() => seen.push('started'))
    beforePaint('1023px')
    expect(painted()).toBe(false)
    run(frames)
    // Inside the frame: an observer started here would call back in the frame's own paint.
    expect([painted(), seen]).toEqual([false, []])
    run(timers)
    expect([painted(), seen]).toEqual([true, ['started']])
  })

  // A start reads layout: run inside the module's evaluation, it joined that task, past mobile's blocking time (#182).
  test('a script that loads after the first frame starts in the next task, never inside its own evaluation', () => {
    browser()
    beforePaint('1023px')
    run(frames)
    run(timers)
    const seen: string[] = []
    afterFirstFrame(() => seen.push('started'))
    expect(seen).toEqual([])
    run(timers)
    expect(seen).toEqual(['started'])
  })

  test("the head script fires the helper's event by name: it is inlined, so it cannot import the name", () => {
    expect(beforePaint.toString()).toMatch(new RegExp(`new Event\\(["']${FIRST_FRAME}["']\\)`))
  })
})
