import { resolve } from 'node:path'
import type { Page } from 'playwright-core'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Reed, shown } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

const problems = (page: Page): Promise<string[]> => page.locator('.reed-problem').allTextContents()
const pictures = (page: Page) => page.locator('.reed-diagram svg.mermaid')

const FLOW = '```mermaid\nflowchart LR\n  A[Start] --> B{Ok?}\n```'

it('draws every kind in the sample document, and names what is wrong with its two bad ones', async () => {
  const page = await reed.start(resolve(import.meta.dirname, '../samples/math-and-diagrams.md'))
  const drawn = new Set<string>()
  const wrong = new Set<string>()
  await expect.poll(async () => {
    const kinds = await pictures(page).evaluateAll((all) => all.map((one) => one.getAttribute('aria-roledescription') ?? ''))
    for (const kind of kinds) drawn.add(kind)
    for (const problem of await problems(page)) wrong.add(problem)
    await page.locator('.cm-scroller').evaluate((element) => {
      const before = element.scrollTop
      element.scrollTop += 300
      // From the top again, for what a slow computer had not drawn yet when it went past.
      if (element.scrollTop === before) element.scrollTop = 0
    })
    return `${drawn.size} drawn, ${wrong.size} wrong`
    // Slow enough for each to be drawn while it is in the window.
  }, { timeout: 30_000, interval: 250 }).toBe('10 drawn, 4 wrong')
  // In any order, because each is reported when it is ready.
  expect([...wrong]).toEqual(expect.arrayContaining([
    '\\frac{1',
    expect.stringMatching(/^Formula problem\. /),
    expect.stringMatching(/^Diagram problem\. Line 2: /),
    'Diagram problem. Unknown diagram type. The first line should name one, such as "flowchart LR".',
  ]))
}, 40_000)

it('keeps the last good diagram while the source has a mistake', async () => {
  const page = await reed.start(await reed.write('a.md', `x\n\n${FLOW}\n\nend\n`))
  await expect.poll(() => pictures(page).count()).toBe(1)
  await page.locator('.reed-diagram').click()
  await page.keyboard.press('Control+Home')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('End')
  await page.keyboard.type(' -->')
  await expect.poll(() => problems(page)).toEqual([expect.stringMatching(/^Diagram problem\. Line 2: /)])
  expect(await page.locator('.reed-below svg.reed-outdated').textContent()).toContain('Start')
  // Also after the cursor has left.
  await page.keyboard.press('Control+End')
  expect(await page.locator('.reed-below').count()).toBe(0)
  expect(await page.locator('.reed-diagram svg.reed-outdated').count()).toBe(1)
  expect((await problems(page)).length).toBe(1)

  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('End')
  await page.keyboard.type(' Finish')
  await expect.poll(() => problems(page)).toEqual([])
  expect(await pictures(page).textContent()).toContain('Finish')
  expect(await page.locator('.reed-outdated').count()).toBe(0)
})

it('waits for a pause in typing, and does not draw an unchanged diagram again', async () => {
  const page = await reed.start(await reed.write('a.md', `x\n\n${FLOW}\n\n${FLOW}\n`))
  await expect.poll(() => pictures(page).count()).toBe(2)
  await page.evaluate(() => {
    const seen = { changes: 0 }
    Object.assign(window, { seen })
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof SVGElement) seen.changes++
    }).observe(document.querySelector('.cm-content')!, { childList: true, subtree: true })
  })
  const changes = (): Promise<number> => page.evaluate(() => (window as unknown as { seen: { changes: number } }).seen.changes)
  await page.keyboard.type('typing elsewhere')
  expect(await changes()).toBe(0)

  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('End')
  const before = await changes()
  await page.keyboard.type(' --> Later', { delay: 20 })
  await expect.poll(() => pictures(page).first().textContent()).toContain('Later')
  expect(await changes()).toBeLessThanOrEqual(before + 1)
})

it('follows the light or dark theme', async () => {
  const page = await reed.start(await reed.write('a.md', 'x\n\n```mermaid\nsequenceDiagram\n  A->>B: Hi\n```\n'))
  await expect.poll(() => pictures(page).count()).toBe(1)
  /** How light the boxes and their text are, from 0 to 255. */
  const shades = (): Promise<number[]> =>
    pictures(page).evaluate((svg) =>
      ['rect', 'text'].map((name) => {
        const [red = 0, green = 0, blue = 0] = getComputedStyle(svg.querySelector(name)!).fill.match(/[\d.]+/g)!.map(Number)
        return Math.round((red + green + blue) / 3)
      }),
    )
  for (const [colorScheme, box, text] of [['light', 240, 60], ['dark', 60, 220], ['light', 240, 60]] as const) {
    await page.emulateMedia({ colorScheme })
    await expect.poll(async () => (await shades()).every((shade, i) => Math.abs(shade - [box, text][i]!) < 40), { message: colorScheme }).toBe(true)
  }
})

it('treats the images and links in a diagram like those in a document', async () => {
  const text = [
    'flowchart LR',
    '  A@{ img: "//evil.invalid/share/a.png", label: "a", w: 40, h: 40 } --> B["<img src=x onerror=alert(1)>"]',
    '  F@{ img: "..//evil.invalid/share/a.png", label: "f", w: 40, h: 40 }',
    '  C@{ img: "file://evil.invalid/share/a.png", label: "c", w: 40, h: 40 } --> D[Site]',
    '  E@{ img: "pic.png", label: "e", w: 40, h: 40 }',
    '  click D href "https://example.com/d"',
  ].join('\n')
  const page = await reed.start(await reed.write('a.md', `x\n\n\`\`\`mermaid\n${text}\n\`\`\`\n`))
  await expect.poll(() => pictures(page).count()).toBe(1)
  const addresses = await page.locator('.reed-diagram image').evaluateAll((all) => all.map((one) => one.getAttribute('href') ?? ''))
  // Mermaid leaves out the first and third. The others go through the program, which checks them as well.
  expect(addresses).toHaveLength(2)
  for (const address of addresses) expect(address).toMatch(/^reed-image:\/\/[\w-]+\//)
  const markup = await page.locator('.reed-diagram').innerHTML()
  expect(markup).not.toMatch(/url\(["']?(?!#|&quot;#)/)
  expect(await page.locator('.reed-diagram :is(script, foreignObject, img, [onerror], a[href])').count()).toBe(0)

  await reed.app.evaluate(({ shell }) => {
    Object.assign(globalThis, { visited: [] })
    shell.openExternal = async (url: string) => void (globalThis as unknown as { visited: string[] }).visited.push(url)
  })
  const visited = (): Promise<string[]> => reed.app.evaluate(() => (globalThis as unknown as { visited: string[] }).visited)
  const link = page.locator('.reed-diagram [data-link]')
  await link.click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(visited).toEqual(['https://example.com/d'])
  await link.click()
  expect(await shown(page)).toContain('click D href')
  expect(await visited()).toHaveLength(1)
})
