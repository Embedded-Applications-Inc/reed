import { SearchQuery } from '@codemirror/search'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { Settings } from '../../src/desktop/main/store.ts'
import { frontMatterEnd } from '../../src/editor/frontMatter.ts'
import { headingAt, outline } from '../../src/editor/outline.ts'
import { canShow, tagLink } from '../../src/editor/preview/html.ts'
import { countMatches } from '../../src/editor/search.ts'
import { countWords } from '../../src/shared/wordCount.ts'
import { editorState, lineClasses, rendered } from './editorState.ts'

describe('settings at the start of a file', () => {
  const end = (text: string): number => frontMatterEnd(Text.of(text.split('\n')))
  it.each([
    ['settings', '---\ntitle: x\n---\ntext', 16],
    ['dots at the end', '---\ntitle: x\n...\ntext', 16],
    ['a comment first', '---\n# note\ntitle: x\n---', 23],
    ['no end', '---\ntitle: x\n', 0],
    ['a rule and a heading', '---\nJust text\n---', 0],
    ['two rules', '---\n\n---', 0],
    ['not at the start', '\n---\ntitle: x\n---', 0],
  ])('%s', (_name, text, expected) => expect(end(text)).toBe(expected))

  it('stay as plain text', () => {
    const text = '---\ntitle: **x**\n# note\n---\n# Title|'
    expect(rendered(text)).toBe('---\ntitle: **x**\n# note\n---\nTitle')
    expect(lineClasses(text)).toEqual(['reed-raw', 'reed-raw', 'reed-raw', 'reed-raw', 'reed-heading reed-h1'])
  })
})

describe('outline', () => {
  const items = (text: string): [number, string][] => outline(editorState(text)).map(({ level, text: shown }) => [level, shown])

  it('lists headings of both kinds without their marks', () => {
    expect(items('# One\n\nTwo\n---\n\n### **Bold** `code` [link](x.md) ###\n\n> # In a quote\n\n```\n# not this\n```\n\n#')).toEqual([
      [1, 'One'],
      [2, 'Two'],
      [3, 'Bold code link'],
      [1, 'In a quote'],
    ])
  })

  it('leaves out the settings block', () => expect(items('---\ntitle: x\n---\n\n# One')).toEqual([[1, 'One']]))

  it('knows which heading the cursor is under', () => {
    const at = (text: string): number => {
      const state = editorState(text)
      return headingAt(outline(state), state, state.selection.main.head)
    }
    expect(at('te|xt\n\n# One')).toBe(-1)
    expect(at('|# One\n\ntext\n\n# Two')).toBe(0)
    expect(at('# One\n\nte|xt\n\n# Two')).toBe(0)
    expect(at('# One\n\ntext\n\n# Tw|o')).toBe(1)
  })
})

describe('HTML', () => {
  it.each([
    ['<p>a</p>', true],
    ['<p align="center"><img src="a.png"></p>', true],
    ['<img src="a.png">', true],
    ['<details><summary>a</summary>b</details>', true],
    ['<!-- note --><b>a</b>', true],
    ['<p>a < b</p>', true],
    ['<a title="a > b">x</a>', true],
    ['<div>', false],
    ['</div>', false],
    ['<div></div>', false],
    ['<b><i>a</b></i>', false],
    ['<script>x</script>', false],
    ['<style>x</style>', false],
    ['<iframe src="x"></iframe>', false],
    ['<svg><script>x</script></svg>', false],
    ['<form><input></form>', false],
    ['<p>a<script', false],
    ['<!-- only a comment -->', false],
  ])('%s: %s', (html, expected) => expect(canShow(html)).toBe(expected))

  it('hides the tags of a styled word, until the cursor is there', () => {
    expect(rendered('H<sub>2</sub>O and |x')).toBe('H2O and x')
    expect(rendered('H<sub>2|</sub>O')).toBe('H<sub>2</sub>O')
    expect(rendered('a <b>x|')).toBe('a <b>x')
    expect(rendered('a <script>x</script> |b')).toBe('a <script>x</script> b')
  })

  it('draws a block of HTML, until the cursor is there', () => {
    expect(rendered('|x\n\n<p>\na\n</p>\n\ny')).toBe('x\n\n{<p>\na\n</p>}\n\ny')
    expect(rendered('|x\n\n> <p>\n> a\n> </p>')).toContain('{<p>\na\n</p>}')
    expect(rendered('|x\n\n<div>\n\ny')).toBe('x\n\n<div>\n\ny')
  })

  it('reads the address of a link', () => {
    expect(tagLink('<a class=x href="a?b=1&amp;c=2">')).toBe('a?b=1&c=2')
    expect(tagLink("<a href='x'>")).toBe('x')
    expect(tagLink('<a href=x>')).toBe('x')
    expect(tagLink('<a name="href">')).toBeNull()
  })
})

describe('counting words', () => {
  it.each([
    ['', 0],
    ['one two', 2],
    ['# Title\n\n- **bold** text', 3],
    ["don't well-known 3.14", 3],
    ['[a link](https://example.com/some/long/path)', 2],
    ['a <br> b https://example.com/x', 2],
    ['| a | b |\n|---|---|\n| 1 | 2 |', 4],
    ['日本語', 3],
    ['Grüße café', 2],
  ])('%s: %i', (text, words) => expect(countWords(text)).toBe(words))
})

it('counts matches and knows which one is selected', () => {
  const count = (text: string, search: string, more = {}): object => countMatches(editorState(text), new SearchQuery({ search, literal: true, ...more }))
  expect(count('a |b| a b', 'b')).toEqual({ total: 2, current: 1, more: false })
  expect(count('A a|', 'a', { caseSensitive: true })).toEqual({ total: 1, current: 0, more: false })
  expect(count('a1 a2|', 'a\\d', { regexp: true })).toEqual({ total: 2, current: 0, more: false })
  expect(count('x'.repeat(3000), 'x')).toEqual({ total: 2000, current: 0, more: true })
})

it('remembers the theme, and ignores one it does not know', () => {
  const folder = mkdtempSync(join(tmpdir(), 'reed-settings-'))
  try {
    expect(new Settings(folder).theme).toBe('system')
    new Settings(folder).theme = 'dark'
    expect(new Settings(folder).theme).toBe('dark')
    writeFileSync(join(folder, 'settings.json'), '{"theme":"pink"}')
    expect(new Settings(folder).theme).toBe('system')
    writeFileSync(join(folder, 'settings.json'), 'broken')
    expect(new Settings(folder).theme).toBe('system')
  } finally {
    rmSync(folder, { recursive: true })
  }
})
