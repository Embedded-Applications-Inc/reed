import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Page } from 'playwright-core'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

const sample = (): Promise<string> => readFile(resolve(import.meta.dirname, '../samples/tables-and-html.md'), 'utf8')
const save = async (page: Page): Promise<void> => {
  await reed.menu('save', page)
  await expect.poll(() => page.locator('#save-state').textContent()).toBe('Saved')
}

it('draws tables with formatting, formulas and links in the cells', async () => {
  const page = await reed.start(await reed.write('a.md', await sample()))
  const first = page.locator('.reed-table-view').first()
  const rows = await first.locator('tr').evaluateAll((all) => all.map((row) => row.querySelectorAll('td, th').length))
  expect(rows).toEqual([3, 3, 3, 3, 3, 3])
  expect(await first.locator('strong').textContent()).toBe('Bold')
  expect(await first.locator('.reed-inline-code').textContent()).toBe('a | b')
  expect(await first.locator('.katex').count()).toBe(1)
  expect(await first.locator('[data-link="https://example.com"]').textContent()).toBe('A link')
  expect(await first.textContent()).not.toContain('dropped')
  const align = await first.locator('tbody tr').first().locator('td').evaluateAll((all) => all.map((cell) => getComputedStyle(cell).textAlign))
  expect(align).toEqual(['left', 'center', 'right'])
  // The next one is in a list. Those further down are drawn when they come into view.
  expect(await page.locator('.reed-table-view').count()).toBeGreaterThan(1)
})

it('puts the cursor where a cell is clicked, and draws the table again afterwards', async () => {
  const path = await reed.write('a.md', 'x\n\n| a | b |\n|---|---|\n| one | **two** |\n\nend\n')
  const page = await reed.start(path)
  const word = page.locator('.reed-table-view strong')
  const box = (await word.boundingBox())!
  await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2)
  expect(await shown(page)).toContain('| one | **two** |')
  await page.keyboard.type('X')
  expect(await shown(page)).toContain('**twoX**')
  await page.keyboard.press('Tab')
  await page.keyboard.type('new')
  await typeAtEnd(page, 'z')
  expect(await page.locator('.reed-table-view tr').count()).toBe(3)
  await save(page)
  expect(await reed.read('a.md')).toBe('x\n\n| a | b |\n|---|---|\n| one | **twoX** |\n| new |  |\n\nend\nz')
})

it('inserts and tidies a table from the menu', async () => {
  const page = await reed.start(await reed.write('a.md', ''))
  await page.locator('.cm-content').focus()
  await reed.menu('insertTable', page)
  await page.keyboard.type('A much longer name')
  await reed.menu('tidyTable', page)
  await save(page)
  expect(await reed.read('a.md')).toBe(
    '| A much longer name | Column 2 |\n| ------------------ | -------- |\n|                    |          |',
  )
})

it('shows HTML without running or loading anything it should not', async () => {
  const requests: string[] = []
  const page = await reed.start()
  page.on('request', (request) => requests.push(request.url()))
  await page.locator('.cm-content').focus()
  await page.keyboard.insertText(
    [
      '<p onclick="document.title=1" style="position:fixed" id="editor" class="x">styled <a href="javascript:alert(1)">link</a></p>',
      '<p><img src="x" onerror="document.title=1" srcset="https://example.com/a.png"><img src="file://server/share/a.png"></p>',
      '<b>line</b> <img src="//server/share/b.png" onerror="document.title=1">',
      '<p><a href="https://example.com" target="_top" ping="https://example.com">out</a></p>',
      '<script>document.title = 1</script>',
      '<iframe src="https://example.com"></iframe>',
      '<style>body { display: none }</style>',
      '',
    ].join('\n\n'),
  )
  const html = page.locator('.reed-html')
  expect(await html.count()).toBe(4)
  const attributes = await html.locator('*').evaluateAll((all) => [...new Set(all.flatMap((element) => element.getAttributeNames()))].sort())
  expect(attributes.filter((name) => !['class', 'data-link', 'referrerpolicy', 'src', 'title'].includes(name))).toEqual([])
  expect(await page.locator('.cm-content a[href], .cm-content script, .cm-content iframe, .cm-content style').count()).toBe(0)
  expect(await page.locator('.reed-html [class*="x"]').count()).toBe(0)
  expect(await shown(page)).toContain('<script>document.title = 1</script>')
  const before = page.url()
  await page.locator('.reed-html [data-link="https://example.com"]').click()
  expect(page.url()).toBe(before)
  expect(await page.title()).not.toBe('1')
  // Images are asked for through Reed, which refuses files on other computers.
  expect(requests.filter((url) => /server|example\.com/.test(url) && !url.startsWith('reed-image:'))).toEqual([])
  expect(await page.locator('.reed-html img').evaluateAll((all) => all.map((image) => (image as HTMLImageElement).naturalWidth))).toEqual([0, 0, 0])
})

it('opens a folded section without showing its source', async () => {
  const page = await reed.start(await reed.write('a.md', 'x\n\n<details>\n<summary>Folded away</summary>\n<p>Hidden</p>\n</details>\n'))
  const details = page.locator('.reed-html details')
  await details.locator('summary').click()
  expect(await details.evaluate((element) => (element as HTMLDetailsElement).open)).toBe(true)
  await details.locator('p').click()
  expect(await shown(page)).toContain('<summary>Folded away</summary>')
})

it('looks for images in the new folder after saving somewhere else', async () => {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  await reed.write('there/b.png', pixel)
  const page = await reed.start(await reed.write('a.md', 'x\n\n| ![](b.png) |\n|---|\n\n<p><img src="b.png"></p>\n'))
  const widths = (): Promise<number[]> =>
    page.locator('.reed-block img').evaluateAll((all) => all.map((image) => (image as HTMLImageElement).naturalWidth))
  expect(await page.locator('.reed-html img').count()).toBe(1)
  expect(await widths()).not.toContain(1)
  await reed.saveTo(reed.file('there/a.md'))
  await reed.menu('saveAs', page)
  await expect.poll(widths).toEqual([1, 1])
})
