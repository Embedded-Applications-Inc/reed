import { syntaxTree } from '@codemirror/language'
import type { ChangeSpec, EditorState, StateCommand } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'
import { lineInfo, nextLineStart } from './preview/linePrefix.ts'

/** A cell's text, and the space it has between two bars. */
export interface Cell {
  from: number
  to: number
  start: number
  end: number
}

export type Alignment = 'left' | 'center' | 'right' | null

export interface TableParts {
  header: SyntaxNode
  delimiter: SyntaxNode
  rows: SyntaxNode[]
}

/** Splits a row at its bars. `\|` is part of the text, also inside code. */
export function splitRow(text: string): Cell[] {
  const bars: number[] = []
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '|') bars.push(i)
  }
  let start = text.search(/\S/)
  let end = text.trimEnd().length
  if (start < 0) return []
  if (bars[0] === start) start = bars.shift()! + 1
  if (bars.length > 0 && bars.at(-1) === end - 1) end = bars.pop()!
  return [...bars, end].map((bar) => {
    const inner = text.slice(start, bar)
    const blank = inner.trim() === ''
    const from = blank ? start + Math.min(1, inner.length) : start + inner.search(/\S/)
    const cell = { from, to: blank ? from : start + inner.trimEnd().length, start, end: bar }
    start = bar + 1
    return cell
  })
}

export function readAlignments(delimiter: string): Alignment[] {
  return splitRow(delimiter).map(({ from, to }) => {
    const left = delimiter[from] === ':'
    const right = to - 1 > from && delimiter[to - 1] === ':'
    return left && right ? 'center' : right ? 'right' : left ? 'left' : null
  })
}

export function tableParts(table: SyntaxNode): TableParts | null {
  const header = table.getChild('TableHeader')
  const delimiter = table.getChild('TableDelimiter')
  return header && delimiter ? { header, delimiter, rows: table.getChildren('TableRow') } : null
}

function tableAt(state: EditorState, position: number): SyntaxNode | null {
  for (const side of [-1, 1] as const) {
    for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(position, side); node; node = node.parent) {
      if (node.name === 'Table') return node
    }
  }
  return null
}

/** Selects the next or previous cell. After the last one it adds a row. */
export function moveToCell(step: 1 | -1): StateCommand {
  return ({ state, dispatch }) => {
    const { main, ranges } = state.selection
    const table = ranges.length === 1 ? tableAt(state, main.head) : null
    const parts = table && tableParts(table)
    if (!table || !parts) return false
    const cells = [parts.header, ...parts.rows].flatMap((row) =>
      splitRow(state.sliceDoc(row.from, row.to)).map((cell) => ({ from: row.from + cell.from, to: row.from + cell.to, start: row.from + cell.start })),
    )
    const current = cells.findLastIndex((cell) => cell.start <= main.head)
    const next = cells[Math.max(0, current + step)]
    if (next) {
      dispatch(state.update({ selection: { anchor: next.from, head: next.to }, scrollIntoView: true, userEvent: 'select' }))
      return true
    }
    if (state.readOnly) return false
    const lead = nextLineStart(state, state.doc.lineAt(parts.delimiter.from))
    const columns = splitRow(state.sliceDoc(parts.header.from, parts.header.to)).length
    dispatch(
      state.update({
        changes: { from: table.to, insert: `\n${lead}|${'  |'.repeat(columns)}` },
        selection: { anchor: table.to + 1 + lead.length + 2 },
        scrollIntoView: true,
        userEvent: 'input',
      }),
    )
    return true
  }
}

/** Lines up the bars of the table at the cursor. */
export const tidyTable: StateCommand = ({ state, dispatch }) => {
  const { head } = state.selection.main
  const table = tableAt(state, head)
  const parts = table && tableParts(table)
  if (!parts || state.readOnly) return false
  const read = (row: SyntaxNode): string => state.sliceDoc(row.from, row.to)
  const alignments = readAlignments(read(parts.delimiter))
  const columns = splitRow(read(parts.header)).length
  const texts = [parts.header, ...parts.rows].map((row) => {
    const text = read(row)
    return { row, text, cells: splitRow(text) }
  })
  const widths = Array.from({ length: Math.max(...texts.map(({ cells }) => cells.length)) }, (_, column) =>
    Math.max(3, ...texts.map(({ text, cells }) => (cells[column] ? displayWidth(text.slice(cells[column].from, cells[column].to)) : 0))),
  )

  const changes: ChangeSpec[] = []
  let shift = 0
  let cursor = head
  const replace = (row: SyntaxNode, next: string, cursorInRow: number | null): void => {
    if (cursorInRow !== null) cursor = row.from + shift + cursorInRow
    changes.push({ from: row.from, to: row.to, insert: next })
    shift += next.length - (row.to - row.from)
  }
  const tidy = ({ row, text, cells }: (typeof texts)[number]): void => {
    let next = '|'
    let cursorInRow: number | null = null
    for (let column = 0; column < Math.max(columns, cells.length); column++) {
      const cell = cells[column]
      const content = cell ? text.slice(cell.from, cell.to) : ''
      const space = widths[column]! - displayWidth(content)
      const alignment = alignments[column]
      const before = alignment === 'right' ? space : alignment === 'center' ? Math.floor(space / 2) : 0
      const from = next.length + 1 + before
      if (cell && head >= row.from + cell.start && head <= row.from + cell.end) {
        cursorInRow = from + Math.min(Math.max(head - row.from - cell.from, 0), content.length)
      }
      next += ` ${' '.repeat(before)}${content}${' '.repeat(space - before)} |`
    }
    replace(row, next, cursorInRow ?? (head >= row.from && head <= row.to ? next.length : null))
  }
  const [header, ...rows] = texts
  if (!header) return false
  tidy(header)
  const rule = Array.from({ length: columns }, (_, column) => {
    const alignment = alignments[column]
    const left = alignment === 'left' || alignment === 'center' ? ':' : ''
    const right = alignment === 'right' || alignment === 'center' ? ':' : ''
    return ` ${left}${'-'.repeat(widths[column]! - left.length - right.length)}${right} |`
  })
  const inRule = head >= parts.delimiter.from && head <= parts.delimiter.to
  replace(parts.delimiter, `|${rule.join('')}`, inRule ? 2 : null)
  rows.forEach(tidy)

  // The cursor may be outside the rows, in the markers of a quote.
  if (cursor === head) cursor = state.changes(changes).mapPos(head)
  dispatch(state.update({ changes, selection: { anchor: cursor }, scrollIntoView: true, userEvent: 'input.format' }))
  return true
}

const EMPTY_TABLE = ['| Column 1 | Column 2 |', '| -------- | -------- |', '|          |          |']

/** Adds a small table at the cursor, or below the block the cursor is in. */
export const insertTable: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const { head } = state.selection.main
  let line = state.doc.lineAt(head)
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(head, -1); node; node = node.parent) {
    if (['Table', 'FencedCode', 'BlockMath', 'CodeBlock', 'HTMLBlock', 'Paragraph'].includes(node.name)) line = state.doc.lineAt(node.to)
  }
  const { prefix } = lineInfo(state, line)
  const lead = nextLineStart(state, line)
  const blank = line.text.slice(prefix.to - line.from).trim() === ''
  const below = line.number < state.doc.lines ? state.doc.line(line.number + 1).text : ''
  const before = blank ? '' : `\n${lead.trimEnd()}\n${lead}`
  const after = /[^\s>]/.test(below) ? `\n${lead.trimEnd()}` : ''
  const from = blank ? prefix.to : line.to
  const start = from + before.length + 2
  dispatch(
    state.update({
      changes: { from, to: line.to, insert: before + EMPTY_TABLE.join(`\n${lead}`) + after },
      selection: { anchor: start, head: start + 'Column 1'.length },
      scrollIntoView: true,
      userEvent: 'input',
    }),
  )
  return true
}

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}/u
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** How many columns text takes in a fixed-width font. Chinese, Japanese and Korean characters and emoji take two. */
function displayWidth(text: string): number {
  if (/^[\x20-\x7e]*$/.test(text)) return text.length
  let width = 0
  for (const { segment } of characters.segment(text)) width += WIDE.test(segment) ? 2 : 1
  return width
}
