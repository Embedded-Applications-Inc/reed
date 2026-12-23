import { describe, expect, it } from 'vitest'
import { insertTable, moveToCell, readAlignments, splitRow, tidyTable } from '../../src/editor/tables.ts'
import { rendered, run } from './editorState.ts'

describe('reading rows', () => {
  const cells = (row: string): string[] => splitRow(row).map(({ from, to }) => row.slice(from, to))
  it.each([
    ['| a | b |', ['a', 'b']],
    ['a | b', ['a', 'b']],
    ['| a | b', ['a', 'b']],
    ['a | b |', ['a', 'b']],
    ['| a \\| b | c |', ['a \\| b', 'c']],
    ['| `a \\| b` |', ['`a \\| b`']],
    ['| | b |', ['', 'b']],
    ['||', ['']],
    ['| a |  |', ['a', '']],
    ['  | a |  ', ['a']],
  ])('%s', (row, expected) => expect(cells(row)).toEqual(expected))

  it('reads how columns line up', () => {
    expect(readAlignments('|:--|:-:|--:|---|-|:-|')).toEqual(['left', 'center', 'right', null, null, 'left'])
  })
})

describe('drawing', () => {
  it('replaces a table with a drawn one', () => {
    expect(rendered('x\n\n¦ a ¦\n¦---¦\n¦ 1 ¦')).toBe('x\n\n{table}')
  })

  it('shows the source where the cursor is', () => {
    expect(rendered('¦ a ¦\n¦---¦\n¦ |1 ¦')).toBe('| a |\n|---|\n| 1 |')
  })
})

describe('tidying', () => {
  it.each([
    ['uneven columns', '¦a¦long name¦\n¦-¦-¦\n¦|1¦2¦', '| a   | long name |\n| --- | --------- |\n| |1   | 2         |'],
    ['alignment', '¦|a¦b¦c¦\n¦:-¦:-:¦-:¦\n¦left¦middle¦right¦', '| |a    |   b    |     c |\n| :--- | :----: | ----: |\n| left | middle | right |'],
    ['missing cells', '¦|a¦b¦\n¦-¦-¦\n¦1¦', '| |a   | b   |\n| --- | --- |\n| 1   |     |'],
    ['wide characters', '¦|a¦\n¦-¦\n¦日本語¦', '| |a      |\n| ------ |\n| 日本語 |'],
    ['a quote', '> ¦|a¦\n> ¦-¦\n> ¦long¦', '> | |a    |\n> | ---- |\n> | long |'],
  ])('%s', (_name, before, after) => expect(run(tidyTable, before)).toBe(after))

  it('keeps cells beyond the header', () => {
    expect(run(tidyTable, '¦|a¦\n¦-¦\n¦1¦extra¦')).toContain('extra')
  })

  it('changes nothing the second time', () => {
    const once = '| a   | b   |\n| --- | --- |\n| 1   | 2   |'
    expect(run(tidyTable, `${once.replaceAll('|', '¦')}|`)).toBe(`${once}|`)
  })

  it('does nothing outside a table', () => expect(run(tidyTable, 'a|b')).toBeNull())
})

describe('moving between cells', () => {
  it('goes to the next cell, across rows, and adds a row at the end', () => {
    expect(run(moveToCell(1), '¦ |a ¦ b ¦\n¦---¦---¦\n¦ 1 ¦ 2 ¦')).toBe('| a | |b| |\n|---|---|\n| 1 | 2 |')
    expect(run(moveToCell(1), '¦ a ¦ b| ¦\n¦---¦---¦\n¦ 1 ¦ 2 ¦')).toBe('| a | b |\n|---|---|\n| |1| | 2 |')
    expect(run(moveToCell(1), '¦ a ¦ b ¦\n¦---¦---¦\n¦ 1 ¦ 2| ¦')).toBe('| a | b |\n|---|---|\n| 1 | 2 |\n| | |  |')
  })

  it('goes back, and stops at the first cell', () => {
    expect(run(moveToCell(-1), '¦ a ¦ |b ¦\n¦---¦---¦')).toBe('| |a| | b |\n|---|---|')
    expect(run(moveToCell(-1), '¦ a| ¦ b ¦\n¦---¦---¦')).toBe('| |a| | b |\n|---|---|')
  })

  it('stays in the quote when it adds a row', () => {
    expect(run(moveToCell(1), '> ¦ a ¦\n> ¦---¦\n> ¦ 1| ¦')).toBe('> | a |\n> |---|\n> | 1 |\n> | | |')
  })

  it('does nothing outside a table', () => expect(run(moveToCell(1), 'a|b')).toBeNull())
})

describe('inserting', () => {
  const table = '| |Column 1| | Column 2 |\n| -------- | -------- |\n|          |          |'
  it.each([
    ['an empty document', '|', table],
    ['a blank line before text', 'a\n\n|\nb', `a\n\n${table}\n\nb`],
    ['the end of a paragraph', 'some| text', `some text\n\n${table}`],
    ['the middle of a paragraph', 'one|\ntwo\n\nthree', `one\ntwo\n\n${table}\n\nthree`],
  ])('%s', (_name, before, after) => expect(run(insertTable, before)).toBe(after))

  it('stays inside a quote', () => {
    expect(run(insertTable, '> a|')).toBe(`> a\n>\n> ${table.replaceAll('\n', '\n> ')}`)
  })
})
