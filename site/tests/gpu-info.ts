// Playwright's global setup in CI (playwright.config.ts): prints what the browser tests' Chrome draws with, so a
// failure's timings can be read against it. chrome://gpu does not open in headless Chrome; a page can still ask
// WebGL for its unmasked renderer and WebGPU for its adapter (WebGPU needs a secure context: the served site, not
// about:blank). The web server is up before global setup runs.
import { chromium, type FullConfig } from '@playwright/test'

/** The fields of a WebGPU adapter's info, which TypeScript's DOM types do not declare yet. */
interface AdapterInfo {
  vendor: string
  architecture: string
  device: string
  description: string
}
type Gpu = { requestAdapter(): Promise<{ info: AdapterInfo } | null> }

export default async function gpuInfo(config: FullConfig): Promise<void> {
  const base = config.projects[0]?.use.baseURL
  if (!base) throw new Error('playwright.config.ts sets no baseURL')
  const browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  await page.goto(new URL('/__health', base).href)
  const info = await page.evaluate(async () => {
    const gl = document.createElement('canvas').getContext('webgl')
    const debug = gl?.getExtension('WEBGL_debug_renderer_info')
    const webgl = gl && debug ? `${gl.getParameter(debug.UNMASKED_VENDOR_WEBGL)} / ${gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)}` : 'no WebGL'
    const gpu = (navigator as unknown as { gpu?: Gpu }).gpu
    const adapter = gpu ? await gpu.requestAdapter() : null
    const webgpu = adapter ? `${adapter.info.vendor} / ${adapter.info.architecture} / ${adapter.info.device} / ${adapter.info.description}` : 'no adapter'
    return { webgl, webgpu }
  })
  console.log(`Chrome ${browser.version()} GPU: WebGL ${info.webgl}; WebGPU ${info.webgpu}`)
  await browser.close()
}
