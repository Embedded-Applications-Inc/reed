import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

// The test driver's key presses go to the page and never reach the menu, so each half is checked by itself.
it('has file shortcuts in the menu, and the editor lets them through', async () => {
  const page = await reed.start()
  const registered = await reed.app.evaluate(({ Menu }) =>
    ['new', 'open', 'save', 'saveAs', 'print', 'reload'].map((id) => {
      const item = Menu.getApplicationMenu()?.getMenuItemById(id)
      return item?.enabled && item.registerAccelerator ? item.accelerator : null
    }),
  )
  expect(registered).toEqual(['CmdOrCtrl+N', 'CmdOrCtrl+O', 'CmdOrCtrl+S', 'CmdOrCtrl+Shift+S', 'CmdOrCtrl+P', process.platform === 'darwin' ? 'Cmd+R' : 'F5'])

  await page.evaluate(() => {
    Object.assign(window, { swallowed: [] })
    window.addEventListener('keydown', (event) => {
      if (event.defaultPrevented) (window as unknown as { swallowed: string[] }).swallowed.push(event.key)
    })
  })
  await page.locator('.cm-content').focus()
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control'
  for (const key of ['n', 'o', 's', 'Shift+S', 'p', ...(process.platform === 'darwin' ? ['r'] : [])]) await page.keyboard.press(`${modifier}+${key}`)
  if (process.platform !== 'darwin') await page.keyboard.press('F5')
  expect(await page.evaluate(() => (window as unknown as { swallowed: string[] }).swallowed)).toEqual([])
})
