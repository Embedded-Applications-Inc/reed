import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('brings back unsaved text after a crash, and still notices outside changes', async () => {
  const path = await reed.write('a.md', 'one')
  let page = await reed.start(path)
  await typeAtEnd(page, ' two')
  await expect.poll(() => reed.recoveryCopies()).toHaveLength(1)
  await reed.kill()
  await reed.write('a.md', 'changed meanwhile')

  page = await reed.start(path)
  expect(reed.app.windows()).toHaveLength(1)
  expect(await shown(page)).toBe('one two')
  expect(await reed.title(page)).toBe('• a.md – Reed')
  expect(await page.locator('#notice-text').textContent()).toContain('brought back')
  await reed.answer(0)
  await reed.menu('save', page)
  await expect.poll(() => reed.read('a.md')).toBe('one two')
  expect(await reed.asked()).toEqual(['“a.md” was changed by another program.'])
  await expect.poll(() => reed.recoveryCopies()).toEqual([])
})

it('brings back the text when only the page crashes', async () => {
  const page = await reed.start()
  await typeAtEnd(page, 'draft')
  await expect.poll(() => reed.recoveryCopies()).toHaveLength(1)
  const window = await reed.app.browserWindow(page)
  await window.evaluate((target) => target.webContents.forcefullyCrashRenderer())
  const content = (): Promise<string> =>
    window.evaluate((target) => target.webContents.executeJavaScript(`document.querySelector('.cm-content')?.innerText ?? ''`))
  await expect.poll(content, { timeout: 10_000 }).toBe('draft')
  expect(await window.evaluate((target) => target.getTitle())).toBe('• Untitled – Reed')
})
