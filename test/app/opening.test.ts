import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('opens files from a second start, once each', async () => {
  const a = await reed.write('a.md', 'file a')
  const b = await reed.write('b.md', 'file b')
  await reed.start(a)
  const opened = reed.app.waitForEvent('window')
  await reed.startAgain(b)
  expect(await shown(await reed.ready(await opened))).toBe('file b')
  await reed.startAgain(a)
  await reed.startAgain(b)
  expect(reed.app.windows()).toHaveLength(2)
})

it('opens a dropped file in an untouched window, and in a new one otherwise', async () => {
  const page = await reed.start()
  const drop = async (path: string): Promise<void> => {
    await page.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.id = 'test-files'
      document.body.append(input)
    })
    await page.locator('#test-files').setInputFiles(path)
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('#test-files')!
      const dataTransfer = new DataTransfer()
      for (const file of input.files!) dataTransfer.items.add(file)
      input.remove()
      document.querySelector('.cm-content')!.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
    })
  }
  await drop(await reed.write('a.md', 'dropped a'))
  await expect.poll(() => shown(page)).toBe('dropped a')
  const opened = reed.app.waitForEvent('window')
  await drop(await reed.write('b.md', 'dropped b'))
  expect(await shown(await reed.ready(await opened))).toBe('dropped b')
  expect(await shown(page)).toBe('dropped a')
})
