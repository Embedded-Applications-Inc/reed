import type { Page } from 'playwright-core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Reed, shown } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

const problems = (page: Page): Promise<string[]> => page.locator('.reed-problem').allTextContents()

describe('math', () => {
  it('draws formulas with its own fonts, and names what is wrong with a bad one', async () => {
    const page = await reed.start(
      await reed.write('a.md', 'x\n\nin $x^2$ line, $\\nope{1$\n\n$$\n\\sum_{i=1}^{n} \\left( \\frac{a}{b} \\right)\n$$\n\n$$\n\\frac{1\n$$\n'),
    )
    expect(await page.locator('.reed-math .katex').count()).toBe(1)
    expect(await page.locator('.reed-block .katex-display').count()).toBe(1)
    expect(await problems(page)).toEqual(['\\nope{1', expect.stringContaining('Formula problem. ')])
    // Small fonts are the ones a build may move into the CSS, where the page may not load them.
    const fonts = await page.evaluate(async () => {
      const all = [...document.fonts].filter((font) => font.family.includes('KaTeX'))
      const results = await Promise.allSettled(all.map((font) => font.load()))
      return { all: all.length, loaded: results.filter((result) => result.status === 'fulfilled').length }
    })
    expect(fonts.all).toBeGreaterThan(15)
    expect(fonts.loaded).toBe(fonts.all)
  })

  it('cannot load images, make links or run without end', async () => {
    const page = await reed.start(
      await reed.write(
        'a.md',
        'x\n\n$$\\includegraphics{https://example.com/a.png}$$\n\n$$\\href{https://example.com}{x}$$\n\n$$\\def\\a{\\a\\a}\\a$$\n\n$$\\rule{99999em}{99999em}$$\n',
      ),
    )
    expect(await page.locator('.reed-block img, .reed-block a').count()).toBe(0)
    const heights = await page.locator('.reed-block').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().height))
    expect(Math.max(...heights)).toBeLessThan(2500)
  })
})

it('moves into and out of a formula with the arrow keys', async () => {
  const page = await reed.start(await reed.write('a.md', 'above\n\n$$\n\\frac{a}{b}\n$$\nbelow\n'))
  const key = async (name: string): Promise<string> => {
    await page.keyboard.press(name)
    return shown(page)
  }
  const source = '$$\n\\frac{a}{b}\n$$'
  expect(await shown(page)).not.toContain(source)
  await key('ArrowDown')
  expect(await key('ArrowDown')).toContain(source)
  await page.keyboard.type('$')
  const typed = await shown(page)
  await reed.menu('undo', page)
  await expect.poll(() => shown(page)).not.toBe(typed)
  await key('ArrowDown')
  await key('ArrowDown')
  const after = await key('ArrowDown')
  expect(after).not.toContain(source)
  await page.keyboard.type('X')
  expect(await shown(page)).toContain('Xbelow')
  expect(await key('ArrowUp')).toContain(source)
  // Arrived on its last line.
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('+1')
  expect(await shown(page)).toContain('\\frac{a}{b}+1')
  // The result stays below its source while it is edited.
  expect(await page.locator('.reed-below .katex-display').count()).toBe(1)
})
