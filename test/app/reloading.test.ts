import { rename } from 'node:fs/promises'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('shows changes made by another program, and can undo them', async () => {
  const page = await reed.start(await reed.write('a.md', 'one\n\ntwo'))
  await typeAtEnd(page, '!')
  await reed.menu('save', page)
  await expect.poll(() => reed.title(page)).toBe('a.md – Reed')

  await reed.write('a.md', 'zero\n\none\n\ntwo!')
  await expect.poll(() => shown(page)).toBe('zero\n\none\n\ntwo!')
  expect(await page.locator('#save-state').textContent()).toBe('Updated from disk')
  // The cursor is still at the end.
  await page.keyboard.type('?')
  await expect.poll(() => shown(page)).toBe('zero\n\none\n\ntwo!?')
  await reed.menu('save', page)
  await expect.poll(() => reed.read('a.md')).toBe('zero\n\none\n\ntwo!?')

  // Many programs write a new file and swap it in.
  await reed.write('new.md', 'swapped')
  await rename(reed.file('new.md'), reed.file('a.md'))
  await expect.poll(() => shown(page)).toBe('swapped')
  await reed.menu('undo', page)
  await expect.poll(() => shown(page)).toBe('zero\n\none\n\ntwo!?')
  await expect.poll(() => reed.title(page)).toBe('• a.md – Reed')
  expect(await reed.asked()).toEqual([])
}, 25_000)

it('stays at the same text when something above it changes', async () => {
  const lines = Array.from({ length: 200 }, (_, i) => `line ${i}`)
  const page = await reed.start(await reed.write('a.md', lines.join('\n\n')))
  const firstInSight = () =>
    page.locator('.cm-scroller').evaluate((scroller) => {
      const { top } = scroller.getBoundingClientRect()
      const line = [...scroller.querySelectorAll('.cm-line')].find((one) => one.textContent && one.getBoundingClientRect().bottom > top)
      return line && [line.textContent, Math.round(line.getBoundingClientRect().top - top)]
    })
  await page.locator('.cm-scroller').evaluate((scroller) => scroller.scrollBy(0, 3010))
  await page.waitForTimeout(300)
  const before = (await firstInSight())!
  await reed.write('a.md', ['added', 'and more', ...lines].join('\n\n'))
  await expect.poll(() => page.locator('#save-state').textContent()).toBe('Updated from disk')
  await page.waitForTimeout(300)
  const after = (await firstInSight())!
  expect(after[0]).toBe(before[0])
  expect(Math.abs(Number(after[1]) - Number(before[1]))).toBeLessThanOrEqual(2)
})

it('keeps unsaved changes until the user reloads or takes them back', async () => {
  const page = await reed.start(await reed.write('a.md', 'one'))
  await typeAtEnd(page, ' mine')
  await reed.write('a.md', 'theirs')
  await expect.poll(() => page.locator('#notice-text').textContent()).toContain('Another program changed this file')
  expect(await shown(page)).toBe('one mine')

  await reed.answer(1)
  await reed.menu('reload', page)
  await expect.poll(() => reed.asked()).toEqual(['Discard your changes to “a.md”?'])
  expect(await shown(page)).toBe('one mine')
  await reed.answer(0)
  await reed.menu('reload', page)
  await expect.poll(() => shown(page)).toBe('theirs')
  expect(await page.locator('#notice').isHidden()).toBe(true)
  expect(await reed.title(page)).toBe('a.md – Reed')
  await expect.poll(() => reed.recoveryCopies()).toEqual([])

  await typeAtEnd(page, 'x')
  await reed.write('a.md', 'third')
  await expect.poll(() => page.locator('#notice').isVisible()).toBe(true)
  await page.keyboard.press('Backspace')
  await expect.poll(() => shown(page)).toBe('third')
  expect(await reed.read('a.md')).toBe('third')
}, 25_000)

it('keeps the text when the file is deleted or can no longer be shown', async () => {
  const path = await reed.write('a.md', 'one')
  const page = await reed.start(path)
  await rename(path, reed.file('elsewhere.md'))
  await page.waitForTimeout(1500)
  expect(await shown(page)).toBe('one')
  await reed.answer(0)
  await reed.menu('reload', page)
  await expect.poll(() => reed.asked()).toEqual(['Reed could not reload “a.md”.'])
  await reed.write('a.md', new Uint8Array([0xff, 0xfe, 0x00, 0xd8]))
  await page.waitForTimeout(1500)
  expect(await shown(page)).toBe('one')
  await reed.write('a.md', 'back')
  await expect.poll(() => shown(page)).toBe('back')
})
