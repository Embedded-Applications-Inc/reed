import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

it('remembers recent files and the window position', async () => {
  const path = await reed.write('a.md', 'one')
  let page = await reed.start(path)
  const bounds = { x: 140, y: 120, width: 800, height: 600 }
  await (await reed.app.browserWindow(page)).evaluate((window, next) => window.setBounds(next), bounds)
  // Several restarts, because rounding on scaled displays once made the window grow each time.
  for (let restart = 0; restart < 3; restart++) {
    await reed.close(page)
    await reed.exited()
    page = await reed.start()
  }
  const now = await (await reed.app.browserWindow(page)).evaluate((window) => window.getBounds())
  for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(now[side] - bounds[side]), side).toBeLessThanOrEqual(2)
  const recent = await reed.app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()?.getMenuItemById('recent')?.submenu?.items.map((item) => item.label),
  )
  expect(recent?.[0]).toContain('a.md')
}, 40_000)
