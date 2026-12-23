import { syntaxTree } from '@codemirror/language'
import type { EditorState, Line } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'
import { frontMatterEnd } from '../frontMatter.ts'

/**
 * The Markdown markers at the start of a line (`> `, `- `, `1. `, `- [ ] `, `## `) and the
 * spaces that line up a list item's later lines. They are hidden together, and the text starts at `to`.
 */
export interface LinePrefix {
  from: number
  to: number
  /** No space follows the last marker yet, so the cursor right after it still counts as inside. */
  open: boolean
  /** The list marker on this line, if an item starts here. */
  item: { node: SyntaxNode; from: number; to: number } | null
  task: { from: number; checked: boolean } | null
  heading: { from: number; to: number; level: number } | null
}

export interface LineInfo {
  prefix: LinePrefix
  quoteDepth: number
  listDepth: number
  /** The heading this line belongs to, 1 to 6, or 0. */
  headingLevel: number
}

export function lineInfo(state: EditorState, line: Line): LineInfo {
  if (line.from < frontMatterEnd(state.doc)) {
    const prefix = { from: line.from, to: line.from, open: false, item: null, task: null, heading: null }
    return { prefix, quoteDepth: 0, listDepth: 0, headingLevel: 0 }
  }
  const marks = new Map<number, SyntaxNode>()
  const items: SyntaxNode[] = []
  let quoteDepth = 0
  let headingLevel = 0
  syntaxTree(state).iterate({
    from: line.from,
    to: line.to,
    enter(ref) {
      // A block that ends where this line starts, or the reverse, does not contain it.
      if (ref.to < line.from || ref.from > line.to) return false
      const name = ref.name
      if (name === 'Blockquote') quoteDepth++
      else if (name === 'ListItem') items.push(ref.node)
      else if (name === 'QuoteMark' || name === 'ListMark' || name === 'TaskMarker') marks.set(ref.from, ref.node)
      else if (name.startsWith('ATXHeading') || name.startsWith('SetextHeading')) headingLevel = Number(name.at(-1))
      else if (name === 'HeaderMark' && ref.node.parent?.name.startsWith('ATX') && ref.from === ref.node.parent.from) {
        marks.set(ref.from, ref.node)
      } else if (name === 'FencedCode' || name === 'CodeBlock' || name === 'HTMLBlock' || name === 'BlockMath') return containsMark(ref.node)
      return undefined
    },
  })

  const { text } = line
  const prefix: LinePrefix = { from: line.from, to: line.from, open: false, item: null, task: null, heading: null }
  let end = 0
  for (;;) {
    const start = end + spacesAt(text, end)
    const mark = marks.get(line.from + start)
    if (!mark) break
    const after = mark.to - line.from
    const spaced = after < text.length && isSpace(text[after])
    // `-` or `#` with nothing after it may still turn into something else.
    if (!spaced && mark.name !== 'QuoteMark') break
    end = after
    if (spaced) end += mark.name === 'QuoteMark' ? 1 : markerGap(text, after)
    prefix.open = !spaced
    if (mark.name === 'ListMark') prefix.item = { node: mark.parent ?? mark, from: mark.from, to: mark.to }
    else if (mark.name === 'TaskMarker') {
      prefix.task = { from: mark.from, checked: /x/i.test(state.sliceDoc(mark.from, mark.to)) }
    } else if (mark.name === 'HeaderMark') prefix.heading = { from: mark.from, to: line.from + end, level: mark.to - mark.from }
  }

  // Later lines of a list item are indented to its text. Hide that much and leave any extra.
  const inner = items.findLast((item) => item.from < line.from)
  if (inner && !prefix.item && !prefix.heading) {
    const wanted = contentColumn(state, inner)
    const spaces = spacesAt(text, end)
    if (end + spaces < text.length && wanted > end) {
      const hidden = Math.min(spaces, wanted - end)
      if (hidden > 0) prefix.open = false
      end += hidden
    }
  }
  prefix.to = line.from + end
  return { prefix, quoteDepth, listDepth: items.length, headingLevel }
}

/** How far into its line an item's text starts. */
export function contentColumn(state: EditorState, item: SyntaxNode): number {
  const line = state.doc.lineAt(item.from)
  const mark = item.getChild('ListMark')
  const after = (mark?.to ?? item.from) - line.from
  return after + markerGap(line.text, after)
}

/** What a new line below this one starts with to stay in the same quotes and list item. */
export function nextLineStart(state: EditorState, line: Line): string {
  const { prefix } = lineInfo(state, line)
  return state.sliceDoc(line.from, prefix.heading?.from ?? prefix.to).replace(/[^\s>]/g, ' ')
}

/** Whether a position is inside the hidden part, so that the markers must show. */
export function touchesPrefix(prefix: LinePrefix, position: number): boolean {
  return prefix.to > prefix.from && position >= prefix.from && (position < prefix.to || (prefix.open && position === prefix.to))
}

function markerGap(text: string, after: number): number {
  const spaces = spacesAt(text, after)
  // Five or more spaces start an indented code block after a single space, and so does an empty item.
  return spaces === 0 || spaces > 4 || after + spaces === text.length ? 1 : spaces
}

function spacesAt(text: string, from: number): number {
  let to = from
  while (to < text.length && isSpace(text[to])) to++
  return to - from
}

function isSpace(character: string | undefined): boolean {
  return character === ' ' || character === '\t'
}

/** Quote markers sit inside a code block when the block itself is quoted. */
function containsMark(node: SyntaxNode): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) if (parent.name === 'Blockquote') return true
  return false
}
