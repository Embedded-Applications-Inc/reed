import type { Page } from 'playwright-core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Reed, shown, typeAtEnd } from './harness.ts'

let reed: Reed
beforeEach(async () => {
  reed = await Reed.create()
})
afterEach(() => reed.dispose())

const modifier = process.platform === 'darwin' ? 'Meta' : 'Control'
const text = (selector: string, page: Page): Promise<string | null> => page.locator(selector).textContent()

describe('find and replace', () => {
  const count = (page: Page): Promise<string | null> => text('.reed-search-count', page)

  it('finds text inside drawn parts and shows its source', async () => {
    const page = await reed.start(await reed.write('a.md', 'start\n\n| a |\n|---|\n| needle |\n\n$$\nneedle\n$$\n\n**needle** end\n'))
    await page.keyboard.press(`${modifier}+f`)
    await page.keyboard.type('needle')
    expect(await count(page)).toBe('1 of 3')
    expect(await shown(page)).toContain('| needle |')
    await page.keyboard.press('Enter')
    expect(await count(page)).toBe('2 of 3')
    expect(await shown(page)).toContain('$$\nneedle\n$$')
    await page.keyboard.press('F3')
    expect(await shown(page)).toContain('**needle**')
    await page.keyboard.press('Shift+Enter')
    expect(await count(page)).toBe('2 of 3')
    await page.keyboard.press('Escape')
    expect(await page.locator('.reed-search').count()).toBe(0)
    // The match stays selected, so typing replaces it.
    await page.keyboard.type('X')
    expect(await shown(page)).toContain('$$\nX\n$$')
  })

  it('replaces one or all, and undo brings them back', async () => {
    const page = await reed.start(await reed.write('a.md', 'cat Cat cat\\n'))
    await page.keyboard.press(`${modifier}+h`)
    await page.keyboard.type('cat')
    await page.getByLabel('Replace with').fill('dog')
    await page.getByRole('button', { name: 'Replace', exact: true }).click()
    expect(await shown(page)).toBe('dog Cat cat\\n')
    await page.getByRole('button', { name: 'Match case' }).click()
    expect(await count(page)).toContain('1')
    await page.getByRole('button', { name: 'Match case' }).click()
    await page.getByRole('button', { name: 'Replace all' }).click()
    expect(await shown(page)).toBe('dog dog dog\\n')
    await reed.menu('undo', page)
    expect(await shown(page)).toBe('dog Cat cat\\n')
  })

  it('says when nothing matches or an expression is not valid', async () => {
    const page = await reed.start(await reed.write('a.md', 'one two'))
    await page.keyboard.press(`${modifier}+f`)
    await page.keyboard.type('three(')
    expect(await count(page)).toBe('No matches')
    await page.getByRole('button', { name: 'Regular expression' }).click()
    expect(await count(page)).toBe('Not a valid expression')
  })
})

describe('source view', () => {
  it('shows the Markdown and keeps the cursor at the same height', async () => {
    const body = Array.from({ length: 80 }, (_, i) => `## Part ${i}\n\nSome **bold** text.\n\n| a |\n|---|\n| ${i} |\n`).join('\n')
    const path = await reed.write('a.md', body)
    const page = await reed.start(path)
    await page.keyboard.press(`${modifier}+f`)
    await page.keyboard.type('Part 40')
    await page.keyboard.press('Escape')
    const cursor = (): Promise<number> =>
      page.evaluate(() => {
        const range = getSelection()!.getRangeAt(0)
        return range.getBoundingClientRect().top || (range.startContainer.parentElement?.getBoundingClientRect().top ?? 0)
      })
    // The search has scrolled there when it is in the window and stays put.
    let before = -1
    await expect.poll(async () => {
      const last = before
      before = await cursor()
      return before === last && before > 0 && before < 700
    }).toBe(true)
    await page.keyboard.press(`${modifier}+/`)
    await expect.poll(() => page.locator('#source-view').isVisible()).toBe(true)
    expect(await shown(page)).toContain('Some **bold** text.\n\n| a |')
    expect(await page.locator('.reed-table-view').count()).toBe(0)
    const moved = async (): Promise<number> => Math.abs((await cursor()) - before)
    await expect.poll(moved).toBeLessThan(12)
    await page.keyboard.press(`${modifier}+/`)
    await expect.poll(() => page.locator('.reed-table-view').count()).toBeGreaterThan(0)
    await expect.poll(moved).toBeLessThan(12)
    expect(await text('#save-state', page)).toBe('')
  })

  it('has keys that work on plain text', async () => {
    const page = await reed.start(await reed.write('a.md', '- one'))
    await reed.menu('sourceView', page)
    await page.keyboard.press('Home')
    await page.keyboard.type('X')
    expect(await shown(page)).toBe('X- one')
    await reed.menu('undo', page)
    await typeAtEnd(page, '\ntwo')
    expect(await shown(page)).toBe('- one\n- two')
  })
})

it('lists the headings, follows the cursor and goes to the one clicked', async () => {
  const page = await reed.start(await reed.write('a.md', `# One\n\n${'text\n\n'.repeat(60)}## Two **bold**\n\n${'text\n\n'.repeat(60)}# Three\n`))
  await page.keyboard.press(`${modifier}+Shift+o`)
  const entries = page.locator('#outline button')
  await expect.poll(() => entries.allTextContents()).toEqual(['One', 'Two bold', 'Three'])
  const current = (): Promise<string | null> => text('#outline [aria-current]', page)
  expect(await current()).toBe('One')
  await entries.nth(1).click()
  await expect.poll(current).toBe('Two bold')
  await page.keyboard.type('New ')
  await expect.poll(() => entries.allTextContents()).toEqual(['One', 'New Two bold', 'Three'])

  // It stays open the next time.
  await reed.answer(1)
  await reed.close(page)
  await reed.exited()
  const again = await reed.start()
  await expect.poll(() => again.locator('#outline').isVisible()).toBe(true)
  await reed.menu('outline', again)
  await expect.poll(() => again.locator('#outline').isVisible()).toBe(false)
}, 40_000)

it('counts words, also in the selection', async () => {
  const page = await reed.start(await reed.write('a.md', 'one **two** [three](https://example.com/a)\n'))
  await expect.poll(() => text('#words', page)).toBe('3 words')
  await typeAtEnd(page, 'four')
  await expect.poll(() => text('#words', page)).toBe('4 words')
  await page.keyboard.press(`Shift+Home`)
  await expect.poll(() => text('#words', page)).toBe('1 of 4 words')
})

it('changes the theme for every window and remembers it', async () => {
  let page = await reed.start(await reed.write('a.md', '```mermaid\nflowchart LR\n  a --> b\n```\n\nend\n'))
  const colours = (on: Page): Promise<string> => on.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const checked = (): Promise<string[]> =>
    reed.app.evaluate(({ Menu }) =>
      ['system', 'light', 'dark'].filter((name) => Menu.getApplicationMenu()?.getMenuItemById(`theme-${name}`)?.checked),
    )
  expect(await checked()).toEqual(['system'])
  await reed.menu('theme-light', page)
  await expect.poll(() => colours(page)).toBe('rgb(255, 255, 255)')
  await reed.menu('theme-dark', page)
  await expect.poll(() => colours(page)).toBe('rgb(30, 31, 28)')
  expect(await checked()).toEqual(['dark'])
  await reed.close(page)
  await reed.exited()
  page = await reed.start()
  expect(await colours(page)).toBe('rgb(30, 31, 28)')
  expect(await checked()).toEqual(['dark'])
}, 40_000)
