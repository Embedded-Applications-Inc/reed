import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

interface PrintLog {
  options: Electron.WebContentsPrintOptions[]
  pages: string[]
  results: [boolean, string][]
}

it('prints the exported page through the system, and says how it went', async () => {
  const page = await reed.start(await reed.write('doc.md', '# Title\n\n$x^2$ ![gone](gone.png)'))
  // The real print window would wait for a person.
  await reed.app.evaluate(({ app }) => {
    const log: PrintLog = { options: [], pages: [], results: [[true, ''], [false, 'Print job canceled'], [false, 'Print job failed']] }
    Object.assign(globalThis, { printLog: log })
    app.on('web-contents-created', (_event, contents) => {
      contents.print = (options, done) => {
        log.options.push(options ?? {})
        log.pages.push(contents.getURL())
        const [printed, reason] = log.results.shift()!
        done?.(printed, reason)
      }
    })
  })
  const state = () => page.locator('#save-state').textContent()

  await reed.menu('print', page)
  await expect.poll(state, { timeout: 15_000 }).toBe('Sent to the printer')
  expect(await page.locator('#notice-text').textContent()).toBe('Sent to the printer. 1 image was not found.')
  const log = await reed.app.evaluate(() => (globalThis as unknown as { printLog: PrintLog }).printLog)
  expect(log.pages[0]).toMatch(/^reed-print:/)
  expect(log.options[0]?.silent).toBeFalsy()

  await reed.menu('print', page)
  await expect.poll(state).toBe('')
  expect(await reed.asked()).toEqual([])

  await reed.answer(0)
  await reed.menu('print', page)
  await expect.poll(() => reed.asked()).toEqual(['Reed could not print “doc.md”.'])
  await expect.poll(state).toBe('')
  expect(await reed.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
}, 30_000)
