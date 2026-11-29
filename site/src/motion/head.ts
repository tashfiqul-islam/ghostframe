// The ambient motion choice, applied before first paint. Page.astro inlines this function into <head> at build time
// (setMotion.toString()), so it must stand alone: no imports, no outer names.
export function setMotion(): void {
  try {
    if (localStorage.getItem('gf-motion') === 'off') document.documentElement.dataset['motion'] = 'off'
  } catch {
    // Storage is blocked: motion stays on for the visit, the default.
  }
}
