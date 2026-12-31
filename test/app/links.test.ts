import type { Page } from 'playwright-core'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

const follow = (page: Page, text: string, ...more: 'Shift'[]) =>
  page.locator('.reed-link', { hasText: text }).click({ modifiers: ['ControlOrMeta', ...more] })
const trail = (page: Page) =>
  page.locator('#trail button').evaluateAll((all) => all.map((one) => (one.ariaCurrent ? `[${one.textContent}]` : one.textContent)))
const back = process.platform === 'darwin' ? 'Meta+[' : 'Alt+ArrowLeft'
const forward = process.platform === 'darwin' ? 'Meta+]' : 'Alt+ArrowRight'

it('opens linked files in a new window, or with Shift in the same one', async () => {
  await reed.write('b.md', 'file b')
  const page = await reed.start(await reed.write('a.md', 'start\n\n[to b](b.md)'))
  const opened = reed.app.waitForEvent('window')
  await follow(page, 'to b')
  const second = await reed.ready(await opened)
  expect(await shown(second)).toBe('file b')
  expect(await second.locator('#trail').isHidden()).toBe(true)

  // A file that is open is shown where it is.
  await follow(page, 'to b', 'Shift')
  await page.waitForTimeout(300)
  expect(await reed.title(page)).toBe('a.md – Reed')

  await reed.close(second)
  await expect.poll(() => reed.app.windows().length).toBe(1)
  await follow(page, 'to b', 'Shift')
  await expect.poll(() => reed.title(page)).toBe('b.md – Reed')
  expect(reed.app.windows()).toHaveLength(1)
})

it('goes back and forward along the followed links, to the same place in each', async () => {
  const filler = Array.from({ length: 120 }, (_, i) => `line ${i}\n`).join('\n')
  await reed.write('sub/b.md', 'file b\n\n[to c](../c.md)')
  await reed.write('c.md', 'file c')
  const page = await reed.start(await reed.write('a.md', `start\n\n${filler}\n[to b](sub/b.md)\n\n${filler}`))
  await reed.menu('links-same', page)
  const scrolled = () => page.locator('.cm-scroller').evaluate((element) => element.scrollTop)

  await expect.poll(async () => {
    await page.locator('.cm-scroller').evaluate((element) => element.scrollBy(0, 400))
    return page.locator('.reed-link', { hasText: 'to b' }).count()
  }).toBe(1)
  await page.locator('.reed-link', { hasText: 'to b' }).scrollIntoViewIfNeeded()
  const before = await scrolled()
  expect(before).toBeGreaterThan(1000)
  await follow(page, 'to b')
  await expect.poll(() => trail(page)).toEqual(['a.md', '[b.md]'])
  expect(await scrolled()).toBe(0)
  await follow(page, 'to c')
  await expect.poll(() => trail(page)).toEqual(['a.md', 'b.md', '[c.md]'])
  expect(await shown(page)).toBe('file c')

  await page.keyboard.press(back)
  await expect.poll(() => trail(page)).toEqual(['a.md', '[b.md]', 'c.md'])
  await page.locator('#trail button', { hasText: 'a.md' }).click()
  await expect.poll(() => trail(page)).toEqual(['[a.md]', 'b.md', 'c.md'])
  // Within a line, because the page starts with a whole one.
  await expect.poll(async () => Math.abs((await scrolled()) - before)).toBeLessThan(40)
  await page.keyboard.press(back)
  await page.keyboard.press(forward)
  await expect.poll(() => trail(page)).toEqual(['a.md', '[b.md]', 'c.md'])
  await reed.menu('forward', page)
  await expect.poll(() => reed.title(page)).toBe('c.md – Reed')
  expect(reed.app.windows()).toHaveLength(1)
  expect(await reed.asked()).toEqual([])
})

it('asks about unsaved changes before another document takes their place', async () => {
  await reed.write('b.md', 'file b')
  await reed.write('a.md', 'start\n\n[to b](b.md) and [gone](gone.md)\n\nend')
  const page = await reed.start(reed.file('a.md'))
  await reed.menu('links-same', page)
  await typeAtEnd(page, '1')

  // A missing file is reported without asking first.
  await reed.answer(0)
  await follow(page, 'gone')
  await expect.poll(() => reed.asked()).toEqual(['Reed could not open “gone.md”.'])

  await reed.answer(2)
  await follow(page, 'to b')
  await expect.poll(() => reed.asked()).toHaveLength(2)
  expect(await reed.title(page)).toBe('• a.md – Reed')

  await reed.answer(0)
  await follow(page, 'to b')
  await expect.poll(() => reed.title(page)).toBe('b.md – Reed')
  expect(await reed.read('a.md')).toMatch(/end1$/)

  await typeAtEnd(page, '2')
  await expect.poll(() => reed.title(page)).toBe('• b.md – Reed')
  await reed.answer(1)
  await page.keyboard.press(back)
  await expect.poll(() => reed.title(page)).toBe('a.md – Reed')
  expect(await reed.read('b.md')).toBe('file b')
  await expect.poll(() => reed.recoveryCopies()).toEqual([])
  expect(await reed.asked()).toHaveLength(4)

  // Nothing is left of the question, so closing asks its own.
  await typeAtEnd(page, '3')
  await expect.poll(() => reed.title(page)).toBe('• a.md – Reed')
  await reed.answer(2)
  await reed.close(page)
  await expect.poll(() => reed.asked()).toHaveLength(5)
})
