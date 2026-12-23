import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('names a new document on first save, and stays unsaved if that is cancelled', async () => {
  const page = await reed.start()
  expect(await reed.title(page)).toBe('Untitled – Reed')
  await typeAtEnd(page, 'hello')
  await reed.menu('save', page)
  await page.waitForTimeout(200)
  expect(await reed.title(page)).toBe('• Untitled – Reed')
  await reed.saveTo(reed.file('new.md'))
  await reed.menu('save', page)
  await expect.poll(() => reed.title(page)).toBe('new.md – Reed')
  expect(await reed.read('new.md')).toBe('hello')
})

it('refuses a file that is not UTF-8 and leaves it alone', async () => {
  const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9])
  const path = await reed.write('latin.md', bytes)
  const page = await reed.start()
  await reed.answer(0)
  await reed.startAgain(path)
  await expect.poll(() => reed.asked()).toEqual(['Reed could not open “latin.md”.'])
  expect(await shown(page)).toBe('')
  expect(new Uint8Array(await readFile(path))).toEqual(bytes)
})
