import { expect, test, type Page } from '@playwright/test'

const chapters = ['start', 'explore', 'anatomy', 'liquid', 'pour', 'flavors', 'finish']

function trackErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', entry => {
    if (entry.type() === 'error') errors.push(entry.text())
  })
  page.on('response', response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  return errors
}

async function scrollToChapter(page: Page, id: string) {
  const section = page.locator(`#${id}`)
  await section.evaluate(element => element.scrollIntoView({ behavior: 'instant', block: 'start' }))
  await expect(section).toBeInViewport()
  await expect(page.locator('.chapter-rail [aria-current="step"]')).toHaveAttribute('href', '#' + id)
}

test('all seven chapters render and scroll in both directions', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20_000 })
  for (const id of chapters) await scrollToChapter(page, id)
  for (const id of [...chapters].reverse()) await scrollToChapter(page, id)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(100)
  expect(errors).toEqual([])
})

test('anchor navigation, finish CTA and keyboard skip link reach their destinations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to the experience' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await page.getByRole('navigation').getByRole('link', { name: 'The pour' }).click()
  await expect(page).toHaveURL(/#pour$/)
  await expect(page.locator('#pour h2')).toBeInViewport()
  await page.getByRole('link', { name: 'Finish line', exact: true }).first().click()
  await page.getByRole('link', { name: 'Choose your flavor' }).click()
  await expect(page).toHaveURL(/#flavors$/)
  await expect(page.locator('#flavors h2')).toBeInViewport()
})

test('flavors respond to pointer and keyboard input', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/#flavors')
  await scrollToChapter(page, 'flavors')
  for (const flavor of ['Blood Orange', 'Blackcurrant', 'Yuzu Lime']) {
    const selector = page.locator('#flavors').getByRole('button', { name: new RegExp(flavor.split(' ').join('.*'), 'i') })
    if (flavor === 'Blackcurrant') {
      await selector.focus()
      await page.keyboard.press('Enter')
      await expect(selector).toBeFocused()
    } else {
      await selector.click()
    }
    await expect(selector).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#flavors button[aria-pressed=true]')).toHaveCount(1)
  }
  expect(errors).toEqual([])
})

test('reduced motion keeps chapters and navigation available on mobile', async ({ page }) => {
  const errors = trackErrors(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  for (const id of chapters) {
    await scrollToChapter(page, id)
    await expect(page.locator(`#${id}`).getByRole('heading').first()).toBeInViewport()
  }
  expect(errors).toEqual([])
})

test('WebGL unavailable retains product imagery and interaction', async ({ page }) => {
  const errors = trackErrors(page)
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
      if (/webgl/.test(args[0])) return null
      return Reflect.apply(original, this, args)
    } as typeof original
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect.poll(() => page.evaluate(() => Array.from(document.images).some(image =>
    image.complete && image.naturalWidth > 100 && image.getBoundingClientRect().height > 100,
  ))).toBe(true)
  await scrollToChapter(page, 'flavors')
  const selector = page.locator('#flavors').getByRole('button', { name: /Blood Orange/i })
  await selector.click()
  await expect(selector).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

test('tablet and compact mobile keep the live product and flavor controls usable', async ({ page }) => {
  const errors = trackErrors(page)
  for (const size of [{ width: 834, height: 1112 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(size)
    await page.goto('/')
    await expect(page.locator('.product-stage')).toHaveClass(/is-live/, { timeout: 30000 })
    await scrollToChapter(page, 'flavors')
    await page.getByRole('button', { name: 'Blackcurrant' }).click()
    await expect(page.locator('.flavor-notes')).toContainText('Dark berry')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width)
  }
  expect(errors).toEqual([])
})

test('a failed 3D download preserves the story and flavor choices', async ({ page }) => {
  await page.route('**/assets/ProductScene-*.js', route => route.abort())
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await scrollToChapter(page, 'flavors')
  await page.getByRole('button', { name: 'Blood Orange' }).click()
  await expect(page.locator('.packshot')).toHaveAttribute('src', '/product/blood-orange.webp')
  await expect(page.locator('.product-stage')).not.toHaveClass(/is-live/)
})
