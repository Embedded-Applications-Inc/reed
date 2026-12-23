import { syntaxTree } from '@codemirror/language'
import { describe, expect, it } from 'vitest'
import { renderedBlocks } from '../../src/editor/preview/blocks.ts'
import { editorState, rendered } from './editorState.ts'

const plain = (text: string): string => rendered(`${text}\n\n|end`).slice(0, -'\n\nend'.length)

describe('math in a line', () => {
  it.each([
    ['a $x^2$ b', 'a {x^2} b'],
    ['$x$, $y$ and ($z$)', '{x}, {y} and ({z})'],
    ['$a_1 * b_2 * c$ and *slanted*', '{a_1 * b_2 * c} and slanted'],
    ['**bold $x$**', 'bold {x}'],
    ['a $$x^2$$ b', 'a {x^2} b'],
    ['$\\$5 + x$', '{\\$5 + x}'],
    ['# Area $r^2$', 'Area {r^2}'],
    ['- [ ] $x$', '{false}{x}'],
    ['$|$'.replace('|', 'a'), '{a}'],
  ])('%j', (source, expected) => {
    expect(plain(source)).toBe(expected)
  })

  it.each([
    ['prices', 'It is $5 and $6, or $5-$6, or $1,000.'],
    ['spaces inside', '$ x $ and $x $ and $ x$'],
    ['a digit after', '$x$5'],
    ['one that crosses lines', 'a $x\ny$ b'],
    ['nothing between', '$$ and $$$$'],
    ['one that is open', 'a $x b'],
  ])('leaves %s alone', (_name, source) => {
    expect(plain(source)).toBe(source)
  })

  it('leaves escaped dollars and code alone', () => {
    expect(plain('\\$x$ `$a$` $HOME `b$`')).toBe('$x$ $a$ $HOME b$')
  })

  it('works inside table cells', () => {
    expect(plain('¦ a ¦\n¦---¦\n¦ $x^2$ ¦')).toBe('| a |\n|---|\n| {x^2} |')
  })

  it.each([
    ['a $x|^2$ b', 'a $x^2$ b'],
    ['a |$x$ b', 'a $x$ b'],
    ['a $x$| b', 'a $x$ b'],
    ['a| $x$ b', 'a {x} b'],
  ])('shows its source at the cursor: %j', (marked, expected) => {
    expect(rendered(marked)).toBe(expected)
  })
})

describe('math and diagrams on their own lines', () => {
  it.each([
    ['$$\nx\n$$', '{\nx\n}'],
    ['$$x^2$$', '{x^2}'],
    ['$$\na\n\n+ b\n# c\n$$', '{\na\n\n+ b\n# c\n}'],
    ['$$ a\nb $$', '{ a\nb }'],
    ['text\n$$\nx\n$$\nmore', 'text\n{\nx\n}\nmore'],
    ['> $$\n> x\n> y\n> $$', '{\nx\ny\n}'],
    ['- one\n\n  $$\n  x\n  $$', '{•}one\n\n{\nx\n}'],
    ['- $$\n  x\n  $$\n- two', '{•}{\nx\n}\n{•}two'],
    ['```math\nx\n```', '{x}'],
    ['```mermaid\npie\n "a": 1\n```', '{pie\n "a": 1}'],
    ['```Mermaid title="a"\npie\n```', '{pie}'],
    ['> ```mermaid\n> pie\n> ```', '{pie}'],
  ])('%j', (source, expected) => {
    expect(plain(source)).toBe(expected)
  })

  it.each([
    ['one still being typed', '$$'],
    ['an empty one', '$$\n\n$$'],
    ['text after it', '$$x$$ more'.replace('$$x$$', '$$ $$')],
    ['more than two dollars', '$$$ x\ny'],
    ['one deep enough to be code', 'a\n\n    $$x$$'],
  ])('leaves %s alone', (_name, source) => {
    expect(plain(source)).toBe(source)
  })

  it('does not take the text below while `$$` is typed', () => {
    expect(rendered('$$|\n\n**bold**')).toBe('$$\n\nbold')
    expect(rendered('$$x|\n\n**bold**')).toBe('$$x\n\nbold')
  })

  it('ends with the quote it is in', () => {
    expect(plain('> $$\n> x\n\n**bold**')).toBe('$$\nx\n\nbold')
  })

  it.each([
    ['$$|\nx\n$$', '$$\nx\n$$'],
    ['$$\nx\n$$|', '$$\nx\n$$'],
    ['```mermaid\np|ie\n```', '```mermaid\npie\n```'],
  ])('shows the source at the cursor with the result below: %j', (marked, source) => {
    expect(rendered(marked)).toBe(`${source}{${source.split('\n')[1] === 'pie' ? 'pie' : '\nx\n'}}`)
  })
})

describe('while editing', () => {
  it('finds the same blocks as a fresh start', () => {
    const doc = '> a\n\n$$\nx\n$$\n\n- b\n\n  ```mermaid\n  pie\n  ```\n\nc $y$\n\n$$z$$\n'
    let state = editorState(doc)
    const blocks = (from = state): unknown => from.field(renderedBlocks).all.map(({ from: start, to, kind, source }) => ({ start, to, kind, source }))
    // Every character is typed again somewhere and taken away, so each edit starts from the one before.
    for (let position = 0; position <= doc.length; position++) {
      for (const insert of ['$', '\n', '`', '- ']) {
        state = state.update({ changes: { from: position, insert } }).state
        expect(blocks(), `${JSON.stringify(insert)} at ${position}`).toEqual(blocks(editorState(state.doc.toString())))
        expect(syntaxTree(state).length).toBe(state.doc.length)
        state = state.update({ changes: { from: position, to: position + insert.length } }).state
        expect(blocks(), `${JSON.stringify(insert)} removed at ${position}`).toEqual(blocks(editorState(doc)))
      }
    }
  })
})
