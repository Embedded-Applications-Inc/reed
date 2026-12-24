import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

// A 1 by 1 pixel PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

it('shows source only where the cursor is, and arrow keys, copy and undo work on the real text', async () => {
  const text = '# Title\n\nsome **bold** text\n\n- one\n- two\n\n> quote\n'
  const page = await reed.start(await reed.write('a.md', text))
  const bullets = '•one\n•two'
  expect(await shown(page)).toBe(`Title\n\nsome bold text\n\n${bullets}\n\nquote\n`)

  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  expect(await shown(page)).toContain('some **bold** text')
  // Two marks, four letters, two marks: every character of the source is a step.
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.type('!')
  expect(await shown(page)).toContain('some bold! text')
  await page.keyboard.press('ArrowLeft')
  expect(await shown(page)).toContain('some **bold**! text')

  // Down through hidden markers, then back over them.
  await page.keyboard.press('End')
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.type('X')
  expect(await shown(page)).toContain('•Xone\n•two')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowLeft')
  expect(await shown(page)).toContain('- Xone\n•two')

  await page.keyboard.press('Control+a')
  expect(await shown(page)).toContain('some bold! text')
  const copied = await page.evaluate(() => {
    const data = new DataTransfer()
    document.querySelector('.cm-content')!.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }))
    return data.getData('text/plain')
  })
  expect(copied.replaceAll('\r\n', '\n')).toBe('# Title\n\nsome **bold**! text\n\n- Xone\n- two\n\n> quote\n')

  for (let i = 0; i < 4; i++) await reed.menu('undo', page)
  await expect.poll(() => reed.title(page)).toBe('a.md – Reed')
})

it('keeps every line at the same height as the cursor passes through', async () => {
  const lines = [
    '# One', '', 'Two', '---', '', '- a', '  - **b**', '- [ ] c', '', '> d', '> > e', '', '```js', 'let f = 1', '```', '',
    '---', '', 'g `h` [i](j) \\*', '', '### K ###', '', 'end',
  ]
  const page = await reed.start(await reed.write('a.md', lines.join('\n')))
  const heights = (): Promise<number[]> =>
    page.locator('.cm-line').evaluateAll((all) => all.map((line) => Math.round(line.getBoundingClientRect().height * 10) / 10))
  await page.keyboard.press('Control+End')
  const atEnd = await heights()
  expect(atEnd).toHaveLength(lines.length)
  await page.keyboard.press('Control+Home')
  for (let i = 0; i < lines.join('\n').length; i++) {
    expect(await heights(), `after ${i} steps`).toEqual(atEnd)
    await page.keyboard.press('ArrowRight')
  }
})

it('does not move text while the mouse button is down', async () => {
  const page = await reed.start(await reed.write('a.md', 'first\n\nsome **bold** text and more\n'))
  for (let tries = 1; ; tries++) {
    const box = (await page.locator('.cm-line').nth(2).locator('span', { hasText: 'bold' }).first().boundingBox())!
    await page.mouse.move(box.x + 4, box.y + box.height / 2)
    await page.mouse.down()
    expect(await shown(page)).toContain('some bold text')
    await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2)
    expect(await shown(page)).toContain('some bold text')
    if (tries === 5 || (await page.evaluate(() => getSelection()?.toString())) !== '') break
    // On a virtual screen, the system's own pointer can report in between that no button is down, which ends the drag.
    await page.mouse.up()
    await page.keyboard.press('Control+Home')
  }
  await page.mouse.up()
  expect(await shown(page)).toContain('some **bold** text')
  await page.keyboard.type('X')
  expect(await shown(page)).toMatch(/some \*\*b?Xd?\*\* text/)
})

it('ticks a task with a click and saves it', async () => {
  const path = await reed.write('a.md', 'x\n\n- [ ] one\n- [x] two\n')
  const page = await reed.start(path)
  await page.getByRole('checkbox').first().click()
  await page.getByRole('checkbox').nth(1).click()
  await expect.poll(() => page.getByRole('checkbox').first().isChecked()).toBe(true)
  await reed.menu('save', page)
  await expect.poll(() => reed.read('a.md')).toBe('x\n\n- [x] one\n- [ ] two\n')
})

it('formats and continues lists from the keyboard', async () => {
  const page = await reed.start()
  await page.keyboard.type('- one')
  await page.keyboard.press('Enter')
  await page.keyboard.type('two ')
  await page.keyboard.press('Control+b')
  await page.keyboard.type('bold')
  await page.keyboard.press('Control+b')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.type('three')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('four')
  await page.keyboard.press('Control+2')
  await reed.saveTo(reed.file('new.md'))
  await reed.menu('save', page)
  await expect.poll(() => reed.read('new.md').catch(() => '')).not.toBe('')
  expect((await reed.read('new.md')).replaceAll('\r\n', '\n')).toBe('- one\n- two **bold**\n  - three\n- ## four')
})

it('shows pictures next to the document, and says when one is missing', async () => {
  await reed.write('notes/img/my pic.png', PIXEL)
  await reed.write('notes/secret.txt', 'secret')
  const path = await reed.write(
    'notes/a.md',
    'x\n\n![one](img/my%20pic.png)\n\n![two](<img/my pic.png>)\n\n![three](none.png)\n\n![four](secret.txt)\n\n![five](//evil.invalid/share/a.png)\n',
  )
  const page = await reed.start(path)
  await expect.poll(() => page.locator('.reed-image-missing').allTextContents()).toEqual([
    'Image not found: none.png',
    'Image not found: secret.txt',
    'Image not found: //evil.invalid/share/a.png',
  ])
  const widths = (): Promise<number[]> =>
    page.locator('.reed-image img').evaluateAll((images) => images.map((image) => (image as HTMLImageElement).naturalWidth))
  await expect.poll(widths).toEqual([1, 1])
})

it('follows links with Ctrl+click only', async () => {
  await reed.write('b.md', 'the other file')
  const page = await reed.start(await reed.write('a.md', 'x\n\n[web](https://example.com/a) [file](b.md) [part](#last)\n\n## Last\n'))
  await reed.app.evaluate(({ shell }) => {
    Object.assign(globalThis, { visited: [] })
    shell.openExternal = async (url: string) => void (globalThis as unknown as { visited: string[] }).visited.push(url)
  })
  const visited = (): Promise<string[]> => reed.app.evaluate(() => (globalThis as unknown as { visited: string[] }).visited)
  const link = (text: string) => page.locator('.reed-link', { hasText: text })

  await link('web').click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(visited).toEqual(['https://example.com/a'])
  await link('part').click({ modifiers: ['ControlOrMeta'] })
  await page.keyboard.type('Very ')
  expect(await shown(page)).toContain('Very Last')
  const opened = reed.app.waitForEvent('window')
  await link('file').click({ modifiers: ['ControlOrMeta'] })
  expect(await shown(await reed.ready(await opened))).toBe('the other file')
  await link('web').click()
  expect(await shown(page)).toContain('[web](https://example.com/a)')
  expect(await visited()).toHaveLength(1)
})
