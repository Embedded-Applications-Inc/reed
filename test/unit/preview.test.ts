import { describe, expect, it } from 'vitest'
import { headingPosition } from '../../src/editor/preview/links.ts'
import { linkAt } from '../../src/editor/preview/index.ts'
import { editorState, lineClasses, rendered } from './editorState.ts'

const away = '\n\n|end'
const plain = (text: string): string => rendered(text + away).slice(0, -'\n\nend'.length)

describe('what is hidden', () => {
  it.each([
    ['some **bold**, *slanted*, ~~old~~ and `code`', 'some bold, slanted, old and code'],
    ['***both*** and **bold with *slant* in it**', 'both and bold with slant in it'],
    ['``a ` b``', 'a ` b'],
    ['2 * 3 * 4, snake_case_name and \\*stars\\*', '2 * 3 * 4, snake_case_name and *stars*'],
    ['# One', 'One'],
    ['### Three ###', 'Three'],
    ['Title\n=====', 'Title\n'],
    ['> quoted\n>\n> > deeper', 'quoted\n\ndeeper'],
    ['- one\n- two\n  - three', '{•}one\n{•}two\n{◦}three'],
    ['* one\n\n  more\n\n      code', '{•}one\n\nmore\n\n    code'],
    ['3. a\n3. b\n9. c', '{3.}a\n{4.}b\n{5.}c'],
    ['- [ ] to do\n- [x] done', '{false}to do\n{true}done'],
    ['> - quoted item\n>   more', '{•}quoted item\nmore'],
    ['- # Title in a list', '{•}Title in a list'],
    ['a\n\n---', 'a\n\n{rule}'],
    ['[text](https://a.b "title") <https://c.d> https://e.f', 'text https://c.d https://e.f'],
    ['[text][ref]\n\n[ref]: https://a.b', 'text\n\n[ref]: https://a.b'],
    ['![alt](pic.png) and ![](<my pic.png>)', '{pic.png} and {my pic.png}'],
    ['```js\nlet a = "**b**"\n```', '{js}\nlet a = "**b**"\n'],
  ])('%j', (source, expected) => {
    expect(plain(source)).toBe(expected)
  })

  it.each([
    ['brackets that are not links', '[note] and a[0] and [ ]'],
    ['half-typed markers', '#\n\n#tag\n\n-\n\n**open'],
    ['link definitions', '[a]: https://b.c'],
    ['tables', '¦ a ¦ b ¦\n¦---¦---¦\n¦ 1 ¦ 2 ¦'],
    ['HTML', '<div>\n**x**\n</div>'],
  ])('leaves %s alone', (_name, source) => {
    expect(plain(source)).toBe(source.replaceAll('¦', '|'))
  })
})

describe('the reveal rule', () => {
  it.each([
    // Inline: anywhere in the element, including both edges.
    ['a |**bold** b', 'a **bold** b'],
    ['a **bo|ld** b', 'a **bold** b'],
    ['a **bold**| b', 'a **bold** b'],
    ['a| **bold** b', 'a bold b'],
    ['a **bold** |b', 'a bold b'],
    // Only the elements the cursor is in.
    ['**one** **tw|o** **three**', 'one **two** three'],
    ['**bold *sl|ant* x**', '**bold *slant* x**'],
    ['**bo|ld *slant* x**', '**bold slant x**'],
    // Selections reveal at their two ends, not everything between them.
    ['a| **b** *c* `d|`', 'a b c `d`'],
    ['|**b** *c*\n\n`d`|', '**b** c\n\n`d`'],
    // Line markers: only when the cursor moves into them.
    ['# Ti|tle', 'Title'],
    ['# |Title', 'Title'],
    ['#| Title', '# Title'],
    ['|# Title', '# Title'],
    ['- |one\n- two', '{•}one\n{•}two'],
    ['-| one\n- two', '- one\n{•}two'],
    ['- [ ]| a', '- [ ] a'],
    ['- [ ] |a', '{false}a'],
    ['> |a', 'a'],
    ['>| a', '> a'],
    ['>|', '>'],
    // Blocks: anywhere inside.
    ['---|\n\na', '---\n\na'],
    ['```js\nx|\n```', '```js\nx\n```'],
    ['[te|xt](https://a.b)', '[text](https://a.b)'],
    // The picture stays below its source.
    ['![a|lt](p.png)', '![alt](p.png){p.png}'],
  ])('%j', (marked, expected) => {
    expect(rendered(marked)).toBe(expected)
  })
})

describe('line styles', () => {
  it('marks headings, quotes, code and finished tasks', () => {
    expect(lineClasses('# A\n\nB\n---\n\n> c\n\n```\nd\n```\n\n- [x] e|')).toEqual([
      'reed-heading reed-h1', '', 'reed-heading reed-h2', 'reed-heading reed-h2', '', 'reed-quote', '',
      'reed-code reed-code-first', 'reed-code', 'reed-code reed-code-last', '', 'reed-done',
    ])
  })

  it('does not turn a paragraph into a heading while a list is being typed under it', () => {
    expect(lineClasses('text\n-|')).toEqual(['', ''])
    expect(lineClasses('text\n---|')).toEqual(['reed-heading reed-h2', 'reed-heading reed-h2'])
    expect(lineClasses('#|')).toEqual([''])
  })
})

describe('links', () => {
  const at = (marked: string): string | null => {
    const state = editorState(marked)
    return linkAt(state, state.selection.main.head)
  }
  it.each([
    ['[a|b](https://x.y/a\\_b?c=1&amp;d=2)', 'https://x.y/a_b?c=1&d=2'],
    ['[a|b](<my file.md>)', 'my file.md'],
    ['[a|b][Some  Name]\n\n[some name]: other.md', 'other.md'],
    ['[na|me]\n\n[name]: #part', '#part'],
    ['www.exam|ple.com', 'https://www.example.com'],
    ['<a@b|.c>', 'mailto:a@b.c'],
    ['[**bo|ld**](x.md)', 'x.md'],
    ['[a|b]()', null],
    ['[a|b]', null],
    ['pla|in', null],
  ])('%j', (marked, expected) => {
    expect(at(marked)).toBe(expected)
  })

  it('finds headings by the names GitHub gives them', () => {
    const doc = '# First, *one*!\n\n## Same\n\n## Same\n\nLast café\n---\n'
    const state = editorState(doc)
    const line = (anchor: string): number | null => {
      const position = headingPosition(state, anchor)
      return position === null ? null : state.doc.lineAt(position).number
    }
    expect([line('#first-one'), line('#same'), line('#same-1'), line('#last-caf%C3%A9'), line('#none')]).toEqual([1, 3, 5, 7, null])
  })
})
