import { tags } from '@lezer/highlight'
import type { BlockContext, Line, MarkdownConfig } from '@lezer/markdown'

const DOLLAR = 36
const BACKSLASH = 92
const BACKTICK = 96
const NEWLINE = 10

/**
 * Math for the Markdown parser: `$...$` within a line, and `$$...$$` within a line or as a block.
 *
 * A block has its `$$` at the start and end of lines. One that is not closed on its first line
 * must have text on the next, so that typing `$$` does not turn all that follows into math.
 */
export const math: MarkdownConfig = {
  defineNodes: [
    { name: 'BlockMath', block: true },
    { name: 'InlineMath' },
    { name: 'MathMark', style: tags.processingInstruction },
    { name: 'MathText' },
  ],
  parseBlock: [
    {
      name: 'BlockMath',
      before: 'FencedCode',
      parse(cx, line) {
        const kind = blockStart(cx, line)
        if (!kind) return false
        const from = cx.lineStart + line.pos
        const parts = [cx.elt('MathMark', from, from + 2)]
        const addText = (start: number, end: number): void => {
          if (end > start) parts.push(cx.elt('MathText', start, end))
        }
        if (kind === 'line') {
          const end = cx.lineStart + line.text.trimEnd().length
          addText(from + 2, end - 2)
          parts.push(cx.elt('MathMark', end - 2, end))
          cx.nextLine()
        } else {
          addText(from + 2, cx.lineStart + line.text.length)
          while (cx.nextLine() && continues(cx, line)) {
            addText(cx.lineStart - 1, cx.lineStart)
            parts.push(...line.markers)
            const end = line.text.trimEnd().length
            const closed = end - 2 >= line.basePos && line.text.slice(end - 2, end) === '$$'
            addText(cx.lineStart + line.basePos, cx.lineStart + (closed ? end - 2 : line.text.length))
            if (closed) {
              parts.push(cx.elt('MathMark', cx.lineStart + end - 2, cx.lineStart + end))
              cx.nextLine()
              break
            }
          }
        }
        cx.addElement(cx.elt('BlockMath', from, cx.prevLineEnd(), parts))
        return true
      },
      endLeaf: (cx, line) => blockStart(cx, line) !== null,
    },
  ],
  parseInline: [
    {
      name: 'InlineMath',
      before: 'Emphasis',
      parse(cx, next, start) {
        if (next !== DOLLAR) return -1
        const width = cx.char(start + 1) === DOLLAR ? 2 : 1
        const from = start + width
        const to = width === 2 ? doubleEnd(cx, from) : singleEnd(cx, from)
        if (to < 0) return -1
        return cx.addElement(
          cx.elt('InlineMath', start, to + width, [
            cx.elt('MathMark', start, from),
            cx.elt('MathText', from, to),
            cx.elt('MathMark', to, to + width),
          ]),
        )
      },
    },
  ],
}

function blockStart(cx: BlockContext, line: Line): 'line' | 'lines' | null {
  if (line.next !== DOLLAR || line.indent - line.baseIndent >= 4) return null
  const text = line.text.slice(line.pos).trimEnd()
  if (!text.startsWith('$$') || text[2] === '$') return null
  const next = text.indexOf('$$', 2)
  if (next >= 0) return next === text.length - 2 && text.slice(2, next).trim() !== '' ? 'line' : null
  return /[^\s>]/.test(cx.peekLine()) ? 'lines' : null
}

/** Whether a line still belongs to the list item or quote the block is in, tested as the parser does for fenced code. */
function continues(cx: BlockContext, line: Line): boolean {
  const { depth } = line as Line & { depth: number }
  const { stack } = cx as unknown as { stack: readonly unknown[] }
  return depth >= stack.length
}

interface Characters {
  end: number
  char(position: number): number
}

const isSpace = (code: number): boolean => code === 32 || code === 9 || code === NEWLINE
const isDigit = (code: number): boolean => code >= 48 && code <= 57

/** Where `$...$` ends, or -1. Amounts such as `$5 and $6` are not math. */
function singleEnd(cx: Characters, from: number): number {
  if (isSpace(cx.char(from))) return -1
  for (let position = from; position < cx.end; position++) {
    const code = cx.char(position)
    if (code === BACKSLASH) position++
    // Code goes before math, and math stays on one line.
    else if (code === NEWLINE || code === BACKTICK) return -1
    else if (code === DOLLAR) {
      const after = cx.char(position + 1)
      const closes = position > from && !isSpace(cx.char(position - 1)) && !isDigit(after) && after !== DOLLAR
      return closes ? position : -1
    }
  }
  return -1
}

function doubleEnd(cx: Characters, from: number): number {
  let blank = true
  for (let position = from; position < cx.end; position++) {
    const code = cx.char(position)
    if (code === NEWLINE || code === BACKTICK) return -1
    if (code === DOLLAR) return !blank && cx.char(position + 1) === DOLLAR && cx.char(position + 2) !== DOLLAR ? position : -1
    if (code === BACKSLASH) position++
    if (!isSpace(code)) blank = false
  }
  return -1
}
