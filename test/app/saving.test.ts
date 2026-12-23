import { stat } from 'node:fs/promises'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('saves only what was edited, and never rewrites an unedited file', async () => {
  const path = await reed.write('a.md', '\uFEFF# Title\r\n\r\ntext')
  const page = await reed.start(path)
  expect(await reed.title(page)).toBe('a.md – Reed')
  expect(await page.locator('#line-ending').textContent()).toBe('CRLF')

  const before = await stat(path)
  await reed.menu('save', page)
  await expect.poll(() => page.locator('#save-state').textContent()).toBe('Saved')
  expect((await stat(path)).mtimeMs).toBe(before.mtimeMs)

  await typeAtEnd(page, '!\nmore')
  await expect.poll(() => reed.title(page)).toBe('• a.md – Reed')
  await reed.menu('save', page)
  await expect.poll(() => reed.title(page)).toBe('a.md – Reed')
  expect(await reed.read('a.md')).toBe('\uFEFF# Title\r\n\r\ntext!\r\nmore')

  // Undoing past the save makes it unsaved again; redoing makes it saved.
  await reed.menu('undo', page)
  await expect.poll(() => reed.title(page)).toBe('• a.md – Reed')
  await reed.menu('redo', page)
  await expect.poll(() => reed.title(page)).toBe('a.md – Reed')
  expect(await reed.asked()).toEqual([])
})

it('warns about mixed line endings and keeps an unedited copy exact', async () => {
  const mixed = 'a\r\nb\nc\r\n'
  const page = await reed.start(await reed.write('mixed.md', mixed))
  expect(await page.locator('#notice-text').textContent()).toContain('mixes line endings')
  await reed.saveTo(reed.file('copy.md'))
  await reed.menu('saveAs', page)
  await expect.poll(() => reed.title(page)).toBe('copy.md – Reed')
  expect(await reed.read('copy.md')).toBe(mixed)

  await typeAtEnd(page, 'd')
  await reed.menu('save', page)
  await expect.poll(() => reed.read('copy.md')).toBe('a\r\nb\r\nc\r\nd')
  await expect.poll(() => page.locator('#notice').isHidden()).toBe(true)
  expect(await reed.read('mixed.md')).toBe(mixed)
})

it('asks before replacing changes made by another program', async () => {
  const path = await reed.write('a.md', 'one\n')
  const page = await reed.start(path)
  await typeAtEnd(page, 'mine')
  await reed.write('a.md', 'theirs\n')

  await reed.answer(2)
  await reed.menu('save', page)
  await expect.poll(() => reed.asked()).toHaveLength(1)
  expect(await reed.read('a.md')).toBe('theirs\n')
  expect(await reed.title(page)).toContain('•')

  await reed.answer(0)
  await reed.menu('save', page)
  await expect.poll(() => reed.read('a.md')).toBe('one\nmine')
})
