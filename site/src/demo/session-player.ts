// The demo's player (GLOSSARY: demo; HANDOFF 7.1; Motion: session plays). It shows the controls, the pane's tabs and the
// view switch, and wires the tabs and Read as text; under reduced motion that is all, Pause and Replay hidden. Under
// no-preference it also sets the turn at its start, the rail at the hero's reading and the counter at step 0. When the
// section is 40% in view the turn plays: Terminal.astro's CSS types the prompt and lands each row on its beat; each beat
// a timeline step lands on moves the counter (round(23 × shown / 9), plan ruling 18) and ticks the rail toward the
// session's reading. Pause holds the animations where they are, Replay starts over, and Read as text swaps the terminal
// for the text version. The selected pane tab is mirrored in `?pane=`.
import { wireTabs } from '../page/tabs'

function find(root: ParentNode, selector: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(selector)
  if (!el) throw new Error(`the demo has no ${selector}`)
  return el
}

const numbers = (text: string | undefined) => (text ?? '').split(' ').map(Number)
const pressed = (button: HTMLElement, on: boolean) => button.setAttribute('aria-pressed', String(on))

export function wirePlayer(figure: HTMLElement, motion: boolean): void {
  const terminal = find(figure, '[data-terminal]')
  const version = find(figure, '[data-text-version]')
  const progress = find(figure, '[data-progress]')
  const tabList = find(figure, '[data-pane] [role="tablist"]')
  const pause = find(figure, '[data-pause]')
  const replay = find(figure, '[data-replay]')
  const read = find(figure, '[data-read]')
  const tiles = [...terminal.querySelectorAll<HTMLElement>('[data-tile]')].map(tile => ({ value: find(tile, 'b'), meter: find(tile, '[role="meter"]') }))
  const line = [...terminal.querySelectorAll<HTMLElement>('[data-rail-line] [data-value]')]
  const [steps] = numbers(terminal.dataset['steps'])
  const [turnSteps] = numbers(progress.dataset['turnSteps'])
  const from = numbers(terminal.dataset['railFrom'])
  const to = tiles.map(tile => Number(tile.meter.getAttribute('aria-valuenow')))
  const counter = progress.dataset['progress']
  if (!steps || !turnSteps || counter === undefined || tiles.length !== 3 || line.length !== 3 || from.some(Number.isNaN))
    throw new Error('the demo terminal lacks its steps, rail reading or counter')

  let shown = 0
  const show = (n: number) => {
    shown = n
    progress.textContent = counter.replace('{step}', String(Math.round((turnSteps * n) / steps)))
    tiles.forEach(({ value, meter }, i) => {
      const v = String(Math.round(from[i]! + ((to[i]! - from[i]!) * n) / steps))
      value.textContent = `${v}%`
      meter.style.setProperty('--v', v)
      meter.setAttribute('aria-valuenow', v)
      meter.setAttribute('aria-valuetext', (meter.getAttribute('aria-valuetext') ?? '').replace(/^\d+/, v))
      line[i]!.textContent = v
    })
  }
  const play = () => {
    show(0)
    terminal.dataset['play'] = 'ready'
    // A style read between the two states restarts every animation.
    void terminal.offsetWidth
    terminal.dataset['play'] = 'on'
  }
  terminal.addEventListener('animationstart', event => {
    const beat = event.target instanceof HTMLElement ? Number(event.target.dataset['land']) : Number.NaN
    if (beat > shown && shown < steps) show(Math.min(beat, steps))
  })

  for (const hidden of [find(figure, '[data-demo-controls]'), find(figure, '[data-views]'), tabList]) hidden.hidden = false
  read.addEventListener('click', () => {
    // Away, not hidden: display: none would end every row's animation and replay the turn on return (review I1).
    const away = terminal.toggleAttribute('data-away')
    version.hidden = !away
    pressed(read, away)
  })

  // A pointer's tab change slides the new tab's underline (its pane's first accent run) from the tab it left, --move
  // long (Motion: pane tab click); from the keyboard the panes swap at once. Web Animations, so the slide composes with
  // the playback's own CSS animation on the Timeline's underline instead of restarting it.
  const style = getComputedStyle(figure)
  const move = style.getPropertyValue('--move').trim()
  const duration = parseFloat(move) * (move.endsWith('ms') ? 1 : 1000)
  const easing = style.getPropertyValue('--ease-out').trim()
  if (!(duration > 0) || !easing) throw new Error(`--move or --ease-out is not a time and an easing: "${move}", "${easing}"`)
  const tabs = [...tabList.querySelectorAll<HTMLElement>('[role="tab"]')]
  let at = 0
  wireTabs(tabList, {
    param: 'pane',
    onSelect: (index, byPointer) => {
      const dx = tabs[at]!.offsetLeft - tabs[index]!.offsetLeft
      at = index
      if (!motion || !byPointer || dx === 0) return
      const underline = find(figure, '[data-pane-tab]:not([hidden]) .accent')
      underline.style.display = 'inline-block'
      underline.animate({ translate: [`${String(dx)}px 0`, '0 0'] }, { duration, easing })
    }
  })
  at = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true')

  // Under reduced motion the turn stays finished as built: the tabs swap at once and Read as text works, and only the
  // playback's controls stay hidden (PRODUCT.md: the whole story intact; fix wave item 6).
  if (!motion) {
    pause.hidden = true
    replay.hidden = true
    return
  }

  show(0)
  terminal.dataset['play'] = 'ready'
  const section = figure.closest('section')
  if (!section) throw new Error('the demo figure sits outside a section')
  // 40% of the section in view (HANDOFF 7.1); on a window shorter than that, once the section fills 90% of the window.
  // Measured on each scroll or resize, once a frame, until the turn starts: an observer reports only where a threshold
  // is crossed, and a fixed grid of thresholds can step over the window-filling case (task 10 review N1).
  let frame = 0
  const check = () => {
    const { top, bottom, height } = section.getBoundingClientRect()
    const inView = Math.min(bottom, innerHeight) - Math.max(top, 0)
    if (inView < 0.4 * height && inView < 0.9 * innerHeight) return
    removeEventListener('scroll', soon)
    removeEventListener('resize', soon)
    if (terminal.dataset['play'] === 'ready') play()
  }
  function soon(): void {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(check)
  }
  addEventListener('scroll', soon, { passive: true })
  addEventListener('resize', soon)
  soon()

  pause.addEventListener('click', () => pressed(pause, terminal.toggleAttribute('data-paused')))
  replay.addEventListener('click', () => {
    terminal.removeAttribute('data-paused')
    pressed(pause, false)
    play()
  })
}
