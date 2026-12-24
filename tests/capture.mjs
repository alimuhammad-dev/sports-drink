// Run against the production preview from sports-drink with node tests/capture.mjs.
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const baseURL = process.env.PREVIEW_URL || 'http://127.0.0.1:4183'
const directory = new URL('../../docs/qa/v2/', import.meta.url)
await mkdir(directory, { recursive: true })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const reports = []

try {
  for (const [device, width, height, reducedMotion] of [
    ['desktop', 1440, 900, 'no-preference'],
    ['mobile', 390, 844, 'reduce'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion })
    await page.addInitScript(() => {
      window.study = { lcp: null, cls: 0 }
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.study.lcp = entry.startTime
          window.study.lcpElement = entry.element?.tagName || null
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true })
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.study.cls += entry.value
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await page.goto(baseURL, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1200)
    const metrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType('navigation')[0]
      const resources = performance.getEntriesByType('resource')
      const gl = document.querySelector('canvas')?.getContext('webgl2')
      const rendererInfo = gl?.getExtension('WEBGL_debug_renderer_info')
      return {
        ...window.study,
        gpu: rendererInfo ? gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL) : null,
        loadMs: Math.round(navigation.loadEventEnd),
        initialTransferBytes: navigation.transferSize + resources.reduce((sum, e) => sum + e.transferSize, 0),
        resourceCount: resources.length,
      }
    })
    const checkpoints = device === 'desktop'
      ? ['start', 'explore', 'anatomy', 'liquid', 'pour', 'flavors', 'finish']
      : ['start', 'anatomy', 'flavors']
    for (const id of checkpoints) {
      await page.locator('#' + id).evaluate(el => el.scrollIntoView({ behavior: 'instant' }))
      await page.waitForTimeout(800)
      await page.screenshot({
        path: fileURLToPath(new URL(`${device}-${id}.jpg`, directory)),
        type: 'jpeg', quality: 85,
      })
    }
    if (device === 'desktop') {
      const samples = await page.evaluate(() => new Promise(resolve => {
        const times = []
        const maxScroll = document.documentElement.scrollHeight - innerHeight
        function frame(timestamp) {
          times.push(timestamp)
          window.scrollTo({ top: maxScroll * (1 - (times.length - 1) / 60), behavior: 'instant' })
          if (times.length < 61) requestAnimationFrame(frame)
          else resolve(times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b))
        }
        requestAnimationFrame(frame)
      }))
      metrics.frameMedianMs = Math.round(samples[30] * 10) / 10
      metrics.frameP95Ms = Math.round(samples[56] * 10) / 10
      metrics.frameSampleCount = samples.length
    }
    reports.push({ device, width, height, reducedMotion, ...metrics })
    await page.close()
  }
  await writeFile(new URL('measurements.json', directory), JSON.stringify({
    browser: browser.version(), reports,
  }, null, 2) + '\n')
} finally {
  await browser.close()
}
