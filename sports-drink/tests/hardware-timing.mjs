// Windows desktop hardware check. Run against a fresh production build.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  browser = await chromium.launch({
    channel: 'chromium',
    args: ['--use-angle=d3d11', '--disable-software-rasterizer'],
  })
  const viewport = { width: 1440, height: 900 }
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' })
  await page.waitForSelector('.product-stage.is-live canvas')
  const renderer = await page.locator('.product-stage canvas').evaluate(canvas => {
    const gl = canvas.getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
  })
  if (!renderer || /swiftshader|llvmpipe|basic render|software|\bwarp\b/i.test(renderer)) {
    throw new Error('Physical GPU could not be verified: ' + renderer)
  }
  const traversals = []
  for (const direction of ['forward', 'reverse']) {
    const intervals = await page.evaluate(async direction => {
      const extent = document.documentElement.scrollHeight - innerHeight
      const timestamps = []
      for (let step = 0; step <= 60; step++) {
        timestamps.push(await new Promise(resolve => requestAnimationFrame(resolve)))
        const progress = direction === 'forward' ? step / 60 : 1 - step / 60
        window.scrollTo({ top: extent * progress, behavior: 'instant' })
      }
      return timestamps.slice(1).map((end, index) => end - timestamps[index])
    }, direction)
    const sorted = [...intervals].sort((a, b) => a - b)
    const round = value => Number(value.toFixed(1))
    traversals.push({
      direction,
      medianMs: round((sorted[29] + sorted[30]) / 2),
      p95Ms: round(sorted[56]),
      intervalsMs: intervals.map(round),
    })
  }
  const result = { browser: browser.version(), renderer, viewport, deviceScaleFactor: 1, traversals }
  await writeFile(new URL('../../docs/qa/hardware-timing.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
  console.table(traversals.map(({ direction, medianMs, p95Ms }) => ({ direction, medianMs, p95Ms })))
} finally {
  await browser?.close()
  await server.close()
}
