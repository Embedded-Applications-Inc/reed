import { readFile } from 'node:fs/promises'
import type { Page } from 'playwright-core'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const DOCUMENT = `# Title

See [Part 2](#Part-2), [a file](other.md), [the web](https://example.com) and [a script](javascript:alert(1)).

![dot](a%20b.png) ![gone](gone.png)

Inline $x^2$ and

$$
\\frac{a}{b}
$$

\`\`\`mermaid
flowchart LR
  A[One] --> B[Two]
\`\`\`

\`\`\`mermaid
flowchart LR
  C[Three] --> D[Four]
\`\`\`

$\\nonsense$

<div align="center" onclick="alert(1)"><b>Middle</b><script>alert(2)</script></div>

<details>
<summary>More</summary>
<p>Folded</p>
</details>

## Part 2

| a | b |
|---|---|
| 1 | 2 |
`

async function exportAs(kind: 'html' | 'pdf', page: Page, name = `out.${kind}`): Promise<string> {
  const path = reed.file(name)
  await reed.saveTo(path)
  await reed.menu(kind === 'html' ? 'exportHtml' : 'exportPdf', page)
  await expect.poll(() => page.locator('#save-state').textContent(), { timeout: 15_000 }).toBe(`Exported ${name}`)
  return path
}

it('exports a web page that holds all it needs', async () => {
  await reed.write('a b.png', PIXEL)
  const page = await reed.start(await reed.write('doc.md', DOCUMENT))
  const html = await readFile(await exportAs('html', page), 'utf8')

  expect(html).toContain('<title>Title</title>')
  expect(html).toContain('<h1 id="title">')
  expect(html).toContain('href="#part-2"')
  expect(html).toContain('href="other.md"')
  expect(html).toContain('src="data:image/png;base64,iVBOR')
  expect(html).toContain('class="katex-display"')
  expect(html).toContain('url(data:font/woff2;base64,')
  expect(html).toContain('<details>')
  expect(html).toContain('<code>\\nonsense</code>')
  expect(html.match(/<svg[^>]+viewBox[^>]*aria-roledescription/g)).toHaveLength(2)
  expect(html).not.toMatch(/javascript:|<script|onclick|reed-image:|data-reed|data-link|fonts\/KaTeX/)
  await expect.poll(() => page.locator('#notice-text').textContent()).toBe(
    'Exported out.html. 1 formula or diagram has a mistake, so its source is shown. 1 image was not found.',
  )

  // Names must be unique in one page, or a diagram would use the arrows and styles of another.
  const names = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])
  expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([])
  // The document is as it was.
  expect(await reed.read('doc.md')).toBe(DOCUMENT)
  expect(await reed.title(page)).toBe('doc.md – Reed')
}, 30_000)

it('exports a PDF, also in the dark theme', async () => {
  const page = await reed.start(await reed.write('doc.md', DOCUMENT))
  await reed.app.evaluate(({ nativeTheme }) => {
    nativeTheme.themeSource = 'dark'
  })
  const bytes = await readFile(await exportAs('pdf', page))
  const pdf = bytes.toString('latin1')
  expect(pdf.startsWith('%PDF-')).toBe(true)
  expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true)
  expect(pdf).toContain('https://example.com')
  expect(pdf).toContain('/Outlines')
  // Links to files, and where the page was loaded from, mean nothing to a reader.
  expect(pdf).not.toMatch(/other\.md|reed-print/)
  expect(await reed.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
}, 30_000)

it('exports unsaved text without saving it', async () => {
  const page = await reed.start(await reed.write('doc.md', 'old'))
  await page.locator('.cm-content').focus()
  await page.keyboard.type('new ')
  expect(await readFile(await exportAs('html', page), 'utf8')).toContain('<p>new old</p>')
  expect(await reed.read('doc.md')).toBe('old')
  expect(await reed.title(page)).toBe('• doc.md – Reed')
})

it('does not export over an open document, or without a name', async () => {
  const path = await reed.write('doc.html', '# Kept')
  const page = await reed.start(path)
  await reed.answer(0)
  await reed.saveTo(path)
  await reed.menu('exportHtml', page)
  await expect.poll(() => reed.asked()).toEqual(['“doc.html” is open in Reed.'])
  await reed.saveTo(null)
  await reed.menu('exportHtml', page)
  await expect.poll(() => page.locator('#save-state').textContent()).toBe('')
  expect(await reed.read('doc.html')).toBe('# Kept')
})
