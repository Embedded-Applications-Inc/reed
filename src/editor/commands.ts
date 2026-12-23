import { insertTab } from '@codemirror/commands'
import { deleteMarkupBackward, insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown'
import { syntaxTree } from '@codemirror/language'
import {
  EditorSelection,
  type ChangeSpec,
  type EditorState,
  type Line,
  type SelectionRange,
  type StateCommand,
} from '@codemirror/state'
import type { Command, EditorView, KeyBinding } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { blockBetween } from './preview/blocks.ts'
import { contentColumn, lineInfo, nextLineStart, touchesPrefix } from './preview/linePrefix.ts'
import { reveal } from './preview/reveal.ts'
import { insertTable, moveToCell } from './tables.ts'

const STYLES = {
  bold: { node: 'StrongEmphasis', mark: '**' },
  italic: { node: 'Emphasis', mark: '*' },
  strikethrough: { node: 'Strikethrough', mark: '~~' },
  code: { node: 'InlineCode', mark: '`' },
} as const

export type InlineStyle = keyof typeof STYLES

/** Adds a style to the selection or the word at the cursor, or takes it away if it is already there. */
export function toggleStyle(style: InlineStyle): StateCommand {
  const { node: name, mark } = STYLES[style]
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const result = state.changeByRange((range) => {
      const around = enclosing(state, range.from, range.to, name)
      if (around) {
        // At the end of styled text the key ends the style, so that typing can go on without it.
        const closing = around.lastChild
        if (range.empty && closing && range.head === closing.from) return { range: EditorSelection.cursor(closing.to) }
        return unwrap(state, range, around)
      }
      if (range.empty) {
        const { head } = range
        if (isEmptyPair(state, head, mark)) {
          return {
            changes: { from: head - mark.length, to: head + mark.length },
            range: EditorSelection.cursor(head - mark.length),
          }
        }
        const word = state.wordAt(head)
        if (word) return wrap(state, range, [word], name, mark)
        return { changes: { from: head, insert: mark + mark }, range: EditorSelection.cursor(head + mark.length) }
      }
      return wrap(state, range, styledParts(state, range), name, mark)
    })
    dispatch(state.update(result, { scrollIntoView: true, userEvent: 'input.format' }))
    return true
  }
}

/** The text of each selected line, without line markers and outer spaces, which cannot carry a style. */
function styledParts(state: EditorState, range: SelectionRange): { from: number; to: number }[] {
  return selectedLines(state, range).flatMap((line) => {
    let from = Math.max(range.from, lineInfo(state, line).prefix.to)
    let to = Math.min(range.to, line.to)
    while (from < to && /\s/.test(state.sliceDoc(from, from + 1))) from++
    while (to > from && /\s/.test(state.sliceDoc(to - 1, to))) to--
    return from < to ? [{ from, to }] : []
  })
}

function wrap(state: EditorState, range: SelectionRange, parts: readonly { from: number; to: number }[], name: string, mark: string) {
  const changes: ChangeSpec[] = []
  for (const part of parts) {
    // Pieces that already have the style would end it early.
    syntaxTree(state).iterate({
      from: part.from,
      to: part.to,
      enter(ref) {
        const { firstChild, lastChild } = ref.node
        if (ref.name !== name || ref.from < part.from || ref.to > part.to || !firstChild || !lastChild) return
        changes.push({ from: firstChild.from, to: firstChild.to }, { from: lastChild.from, to: lastChild.to })
      },
    })
    changes.push({ from: part.from, insert: mark }, { from: part.to, insert: mark })
  }
  const set = state.changes(changes)
  if (range.empty) return { changes: set, range: EditorSelection.cursor(set.mapPos(range.head, 1)) }
  const first = parts[0]
  const last = parts.at(-1)
  if (!first || !last) return { range }
  // Select the text inside the new marks, so pressing the key again takes them away.
  const from = set.mapPos(first.from, -1) + mark.length
  const to = set.mapPos(last.to, 1) - mark.length
  return { changes: set, range: range.anchor <= range.head ? EditorSelection.range(from, to) : EditorSelection.range(to, from) }
}

function unwrap(state: EditorState, range: SelectionRange, node: SyntaxNode) {
  const { firstChild, lastChild } = node
  if (!firstChild || !lastChild) return { range }
  const set = state.changes([
    { from: firstChild.from, to: firstChild.to },
    { from: lastChild.from, to: lastChild.to },
  ])
  return { changes: set, range: EditorSelection.range(set.mapPos(range.anchor), set.mapPos(range.head)) }
}

function isEmptyPair(state: EditorState, position: number, mark: string): boolean {
  const character = mark.charAt(0)
  let before = 0
  while (state.sliceDoc(position - before - 1, position - before) === character) before++
  let after = 0
  while (state.sliceDoc(position + after, position + after + 1) === character) after++
  if (before !== after || before === 0) return false
  if (character !== '*') return before === mark.length
  // `***|***` is both bold and italic.
  return mark.length === 2 ? before >= 2 : before % 2 === 1
}

function enclosing(state: EditorState, from: number, to: number, name: string): SyntaxNode | null {
  for (const [position, side] of [[from, 1], [to, -1]] as const) {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(position, side)
    for (; node; node = node.parent) if (node.name === name && node.from <= from && node.to >= to) return node
  }
  return null
}

/** Makes a link of the selection or word. In an existing link, selects its address. */
export const insertLink: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const range = state.selection.main
  const existing = enclosing(state, range.from, range.to, 'Link')?.getChild('URL')
  if (existing) {
    dispatch(state.update({ selection: { anchor: existing.from, head: existing.to }, scrollIntoView: true }))
    return true
  }
  const target = range.empty ? (state.wordAt(range.head) ?? range) : range
  const text = state.sliceDoc(target.from, target.to)
  const isAddress = /^(https?:\/\/|mailto:|www\.)\S+$/i.test(text)
  const insert = isAddress ? `[](${text})` : `[${text}]()`
  const cursor = target.from + (isAddress || text === '' ? 1 : insert.length - 1)
  dispatch(
    state.update({
      changes: { from: target.from, to: target.to, insert },
      selection: { anchor: cursor },
      scrollIntoView: true,
      userEvent: 'input.format',
    }),
  )
  return true
}

/** Makes the selected lines headings of a level, or plain again if they already are. */
export function toggleHeading(level: number): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const lines = [...new Map(state.selection.ranges.flatMap((range) => selectedLines(state, range)).map((line) => [line.from, line])).values()]
      .filter((line) => !isInside(state, line, ['FencedCode', 'CodeBlock', 'Table', 'HTMLBlock']))
      .map((line) => ({ line, info: lineInfo(state, line) }))
      .filter(({ line, info }) => lineIsText(line, info.prefix.to) || (state.selection.ranges.length === 1 && state.selection.main.empty))
    if (lines.length === 0) return true
    const remove = lines.every(({ info }) => info.headingLevel === level)
    const marker = remove ? '' : `${'#'.repeat(level)} `
    const changes: ChangeSpec[] = lines.map(({ line, info: { prefix } }) =>
      prefix.heading
        ? { from: prefix.heading.from, to: prefix.heading.to, insert: marker }
        : { from: Math.min(prefix.to, line.to), insert: marker },
    )
    const underlines = new Set<number>()
    for (const { line } of lines) {
      const underline = enclosing(state, line.from, line.from, `SetextHeading1`) ?? enclosing(state, line.from, line.from, `SetextHeading2`)
      const mark = underline?.getChild('HeaderMark')
      if (!mark || underlines.has(mark.from)) continue
      underlines.add(mark.from)
      changes.push({ from: state.doc.lineAt(mark.from).from - 1, to: mark.to })
    }
    const set = state.changes(changes)
    dispatch(state.update({ changes: set, selection: state.selection.map(set, 1), scrollIntoView: true, userEvent: 'input.format' }))
    return true
  }
}

/** In a list, Tab moves an item under the one above it. Elsewhere it is an ordinary tab. */
export const tab: StateCommand = (target) => moveToCell(1)(target) || shiftItems(target, 'in') || insertTab(target)

export const shiftTab: StateCommand = (target) => moveToCell(-1)(target) || shiftItems(target, 'out')

function shiftItems({ state, dispatch }: Parameters<StateCommand>[0], direction: 'in' | 'out'): boolean {
  const items: SyntaxNode[] = []
  for (const line of state.selection.ranges.flatMap((range) => selectedLines(state, range))) {
    const item = lineInfo(state, line).prefix.item?.node
    // Children move with their parent.
    if (item && !items.some((other) => other.from <= item.from && other.to >= item.to)) items.push(item)
  }
  if (items.length === 0 || state.readOnly) return false

  const changes: ChangeSpec[] = []
  let previousDelta: { parent: SyntaxNode | null; delta: number } | null = null
  for (const item of items) {
    const first = state.doc.lineAt(item.from)
    const column = item.from - first.from
    let delta = 0
    if (direction === 'in') {
      const above = siblingAbove(item)
      if (!above) continue
      const together: boolean = previousDelta !== null && items.some((other) => other.from === above.from)
      delta = together && previousDelta ? previousDelta.delta : contentColumn(state, above) - column
      previousDelta = { parent: item.parent, delta }
    } else {
      const parent = item.parent?.parent
      if (parent?.name !== 'ListItem') continue
      delta = parent.from - state.doc.lineAt(parent.from).from - column
    }
    const last = state.doc.lineAt(item.to).number
    for (let number = first.number; number <= last; number++) {
      const line = state.doc.line(number)
      const quotes = /^(?:[ \t]*>)*[ \t]?/.exec(line.text)?.[0] ?? ''
      const start = line.from + (quotes.includes('>') ? quotes.length : 0)
      if (line.to === start) continue
      if (delta > 0) changes.push({ from: start, insert: ' '.repeat(delta) })
      else {
        const spaces = /^ */.exec(state.sliceDoc(start, line.to))?.[0].length ?? 0
        if (spaces > 0) changes.push({ from: start, to: start + Math.min(spaces, -delta) })
      }
    }
  }
  if (changes.length > 0) {
    const set = state.changes(changes)
    dispatch(state.update({ changes: set, selection: state.selection.map(set, 1), scrollIntoView: true, userEvent: 'input.indent' }))
  }
  return true
}

function siblingAbove(item: SyntaxNode): SyntaxNode | null {
  let node = item.prevSibling
  while (node && node.name !== 'ListItem') node = node.prevSibling
  return node
}

const continueMarkup = insertNewlineContinueMarkupCommand({ nonTightLists: false })

/**
 * Enter after an opening `$$` or code fence adds the closing one, so that the text below does not
 * become part of the block.
 */
const closeBlock: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection
  const line = state.doc.lineAt(main.head)
  if (!main.empty || ranges.length > 1 || main.head !== line.to || state.readOnly) return false
  const { prefix } = lineInfo(state, line)
  const text = line.text.slice(prefix.to - line.from).trim()
  const mark = text === '$$' ? text : /^(`{3,})[^`]*$|^(~{3,})/.exec(text)?.slice(1).find(Boolean)
  if (!mark) return false

  // An opening mark. The tree tells it from a closing one, except for a `$$` with nothing below it yet.
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(line.to, -1); node; node = node.parent) {
    if ((node.name === 'BlockMath' || node.name === 'FencedCode') && node.from < line.from) return false
  }
  // If the marks further down do not pair up, one of them already closes this block.
  const rest = state.sliceDoc(line.to).split('\n').slice(1)
  const marks = rest.filter((other) => {
    const own = other.replace(/^[\s>]+/, '').trimEnd()
    return mark === '$$' ? own === mark : own.startsWith(mark)
  })
  if (marks.length % 2 === 1) return false

  const lead = nextLineStart(state, line)
  const gap = /[^\s>]/.test(rest[0] ?? '') ? `\n${lead.trimEnd()}` : ''
  dispatch(
    state.update({
      changes: { from: line.to, insert: `\n${lead}\n${lead}${mark}${gap}` },
      selection: { anchor: line.to + 1 + lead.length },
      scrollIntoView: true,
      userEvent: 'input',
    }),
  )
  return true
}

/** Enter continues a list or quote. On an empty item it moves out one level, and out of the list at the end. */
export const enter: StateCommand = (target) => {
  const { state } = target
  const { main, ranges } = state.selection
  if (main.empty && ranges.length === 1) {
    const line = state.doc.lineAt(main.head)
    const { prefix, listDepth } = lineInfo(state, line)
    if (prefix.item && prefix.to >= line.to && listDepth > 1) return shiftItems(target, 'out')
  }
  return closeBlock(target) || continueMarkup(target)
}

/** Backspace at the start of a heading or task takes its marker away and keeps the text. */
export const deleteMarker: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection
  if (!main.empty || ranges.length > 1 || state.readOnly || isSourceView(state)) return false
  const { prefix } = lineInfo(state, state.doc.lineAt(main.head))
  if (main.head !== prefix.to) return false
  const from = prefix.heading?.from ?? prefix.task?.from
  if (from === undefined) return false
  dispatch(state.update({ changes: { from, to: prefix.to }, scrollIntoView: true, userEvent: 'delete.backward' }))
  return true
}

/*
 * Cursor keys treat hidden line markers as not there: arriving on a line, the cursor goes to the
 * start of its text. From there, Left or Home again goes into the markers, which then show.
 */

function lineStart(select: boolean): Command {
  return (view) =>
    moveEach(view, select, (range) => {
      const moved = view.moveToLineBoundary(range, false)
      const start = textStart(view.state, moved.head)
      if (moved.head >= start) return moved
      return EditorSelection.cursor(range.head > start || range.head === moved.head ? start : view.state.doc.lineAt(range.head).from, 1)
    })
}

function vertically(forward: boolean, select: boolean): Command {
  return (view) =>
    moveEach(view, select, (range) => {
      if (!select && !range.empty) return EditorSelection.cursor(forward ? range.to : range.from)
      const moved = view.moveVertically(range, forward)
      const { doc } = view.state
      // A formula or diagram is as tall as many lines, but moving onto it always shows its source.
      const block = blockBetween(view.state, range.head, moved.head)
      if (block) return EditorSelection.cursor(forward ? block.from : block.to, forward ? 1 : -1, undefined, moved.goalColumn)
      if (doc.lineAt(moved.head).from === doc.lineAt(range.head).from) return moved
      const start = textStart(view.state, moved.head)
      return moved.head < start ? EditorSelection.cursor(start, 1, undefined, moved.goalColumn) : moved
    })
}

/** Right at the end of a line goes to the start of the next line's text. */
const intoNextLine: Command = (view) => {
  const { state } = view
  const { main, ranges } = state.selection
  const line = state.doc.lineAt(main.head)
  if (!main.empty || ranges.length > 1 || main.head !== line.to || line.number === state.doc.lines) return false
  const next = state.doc.line(line.number + 1).from
  const start = textStart(state, next)
  if (start === next) return false
  view.dispatch({ selection: { anchor: start }, scrollIntoView: true, userEvent: 'select' })
  return true
}

function moveEach(view: EditorView, select: boolean, move: (range: SelectionRange) => SelectionRange): boolean {
  const { state } = view
  const selection = EditorSelection.create(
    state.selection.ranges.map((range) => {
      const moved = move(range)
      return select ? EditorSelection.range(range.anchor, moved.head, moved.goalColumn) : moved
    }),
    state.selection.mainIndex,
  )
  if (selection.eq(state.selection, true)) return false
  view.dispatch({ selection, scrollIntoView: true, userEvent: 'select' })
  return true
}

/** Where a line's own text starts, if `position` is in the hidden markers before it. */
export function textStart(state: EditorState, position: number): number {
  if (isSourceView(state)) return position
  const { prefix } = lineInfo(state, state.doc.lineAt(position))
  return touchesPrefix(prefix, position) ? prefix.to : position
}

/** Nothing is hidden in the source view, so the keys need not skip anything. */
function isSourceView(state: EditorState): boolean {
  return state.field(reveal, false) === undefined
}

function selectedLines(state: EditorState, range: SelectionRange): Line[] {
  const lines: Line[] = []
  for (let position = range.from; ; ) {
    const line = state.doc.lineAt(position)
    // A selection that ends at the start of a line does not include that line.
    if (lines.length === 0 || line.from < range.to) lines.push(line)
    if (line.to >= range.to) return lines
    position = line.to + 1
  }
}

function lineIsText(line: Line, from: number): boolean {
  return line.text.slice(from - line.from).trim() !== ''
}

function isInside(state: EditorState, line: Line, names: readonly string[]): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(lineInfo(state, line).prefix.to, 1)
  for (; node; node = node.parent) if (names.includes(node.name)) return true
  return false
}

export const reedKeymap: readonly KeyBinding[] = [
  { key: 'Mod-b', run: toggleStyle('bold') },
  { key: 'Mod-i', run: toggleStyle('italic') },
  { key: 'Mod-k', run: insertLink },
  { key: 'Mod-t', run: insertTable },
  ...[1, 2, 3, 4, 5, 6].map((level) => ({ key: `Mod-${level}`, run: toggleHeading(level) })),
  { key: 'Tab', run: tab, shift: shiftTab },
  { key: 'Enter', run: enter },
  { key: 'Backspace', run: (view) => deleteMarker(view) || deleteMarkupBackward(view) },
  { key: 'Home', run: lineStart(false), shift: lineStart(true) },
  { mac: 'Cmd-ArrowLeft', run: lineStart(false), shift: lineStart(true) },
  { key: 'ArrowUp', run: vertically(false, false), shift: vertically(false, true) },
  { key: 'ArrowDown', run: vertically(true, false), shift: vertically(true, true) },
  { key: 'ArrowRight', run: intoNextLine },
]
