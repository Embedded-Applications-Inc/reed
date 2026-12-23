import { syntaxTree } from '@codemirror/language'
import type { EditorState, Range } from '@codemirror/state'
import { Decoration, type DecorationSet } from '@codemirror/view'
import type { SyntaxNode, SyntaxNodeRef } from '@lezer/common'
import { frontMatterEnd } from '../frontMatter.ts'
import { renderedBlocks } from './blocks.ts'
import { BreakWidget, HtmlWidget, isInlineTag, readTag, tagLink } from './html.ts'
import { lineInfo, touchesPrefix, type LineInfo } from './linePrefix.ts'
import { linkTarget } from './links.ts'
import { InlineMathWidget } from './mathWidgets.ts'
import { closingTag } from './tableWidget.ts'
import { BulletWidget, ImageWidget, LanguageWidget, RuleWidget, TaskWidget } from './widgets.ts'

export interface PreviewOptions {
  /** Turns an image's address into one the page may load, or null if it may not. */
  imageUrl(source: string): string | null
}

const hidden = Decoration.replace({})
const code = Decoration.mark({ class: 'reed-inline-code' })
const quiet = Decoration.mark({ class: 'reed-quiet' })
const BULLETS = ['•', '◦', '▪']

/**
 * How the visible part of a document looks. The text itself never changes. Formulas, diagrams,
 * tables and HTML that take whole lines are drawn in blocks.ts.
 *
 * Markers are hidden unless one of `ends` (the two ends of each selection) touches the element
 * they belong to. Markers at the start of a line show only when the cursor moves into them.
 */
export function previewDecorations(
  state: EditorState,
  visible: readonly { from: number; to: number }[],
  ends: readonly number[],
  options: PreviewOptions,
): DecorationSet {
  const found: Range<Decoration>[] = []
  const touched = (from: number, to: number): boolean => ends.some((end) => end >= from && end <= to)
  const lineClasses = new Map<number, string[]>()
  const addClass = (lineStart: number, name: string): void => {
    const names = lineClasses.get(lineStart)
    if (names) names.push(name)
    else lineClasses.set(lineStart, [name])
  }
  /** Hides a range, leaving the end of a line in place. */
  const hide = (from: number, to: number, decoration = hidden): void => {
    if (to > from && state.doc.lineAt(from).to >= to) found.push(decoration.range(from, to))
  }

  const { hidden: replaced } = state.field(renderedBlocks)
  const settings = frontMatterEnd(state.doc)
  const read = (from: number, to: number): string => state.sliceDoc(from, to)
  /** Closing HTML tags that belong to an opening one, and whether they show. */
  const closing = new Map<number, 'hidden' | 'shown'>()
  const seen = new Set<number>()
  for (const range of visible) {
    const first = state.doc.lineAt(range.from)
    const last = state.doc.lineAt(range.to)
    const inside = (node: { from: number; to: number }): { from: number; to: number } => ({
      from: state.doc.lineAt(Math.max(node.from, first.from)).number,
      to: state.doc.lineAt(Math.min(node.to, last.to)).number,
    })
    const infos = new Map<number, LineInfo>()
    const info = (number: number): LineInfo => {
      let known = infos.get(number)
      if (!known) infos.set(number, (known = lineInfo(state, state.doc.line(number))))
      return known
    }

    const enter = (ref: SyntaxNodeRef): boolean | undefined => {
      const { name, from, to } = ref
      if (from < settings && name !== 'Document') return false
      switch (name) {
        case 'StrongEmphasis':
        case 'Emphasis':
        case 'Strikethrough':
        case 'InlineCode': {
          if (name === 'InlineCode') found.push(code.range(from, to))
          if (!touched(from, to)) hideEnds(ref.node, hide)
          return undefined
        }
        case 'Escape':
          if (!touched(from, to)) hide(from, from + 1)
          return false
        case 'Link':
        case 'Autolink': {
          const target = linkTarget(state, ref.node)
          if (target === null) return undefined
          found.push(linkMark(target).range(from, to))
          const [open, close] = ref.node.getChildren('LinkMark')
          if (open && close && !touched(from, to)) {
            hide(open.from, open.to)
            hide(close.from, to)
          }
          return undefined
        }
        case 'URL':
          if (!['Link', 'Image', 'Autolink', 'LinkReference'].includes(ref.node.parent?.name ?? '')) {
            const target = linkTarget(state, ref.node)
            if (target !== null) found.push(linkMark(target).range(from, to))
          }
          return undefined
        case 'Image': {
          const source = linkTarget(state, ref.node)
          if (source === null && ref.node.getChild('URL') === null && ref.node.getChildren('LinkMark').length < 3) return undefined
          const [open, close] = ref.node.getChildren('LinkMark')
          const alternative = open && close ? state.sliceDoc(open.to, close.from) : ''
          const widget = new ImageWidget(source ? options.imageUrl(source) : null, source ?? '', alternative)
          const oneLine = state.doc.lineAt(from).to >= to
          if (oneLine && !touched(from, to)) found.push(Decoration.replace({ widget }).range(from, to))
          // The picture stays while its source is edited, so the text below does not jump.
          else found.push(Decoration.widget({ widget, side: 1 }).range(to))
          return false
        }
        case 'InlineMath': {
          const [open, close] = ref.node.getChildren('MathMark')
          if (!open || !close) return false
          if (touched(from, to)) found.push(code.range(from, to))
          else hide(from, to, Decoration.replace({ widget: new InlineMathWidget(state.sliceDoc(open.to, close.from), open.to - open.from === 2) }))
          return false
        }
        case 'HorizontalRule':
          if (!touched(from, to)) hide(from, to, Decoration.replace({ widget: new RuleWidget() }))
          return false
        case 'FencedCode':
        case 'CodeBlock':
        case 'BlockMath': {
          if (replaced.has(from)) return false
          const lines = inside(ref)
          for (let number = lines.from; number <= lines.to; number++) addClass(state.doc.line(number).from, 'reed-code')
          if (name === 'CodeBlock') return false
          if (state.doc.lineAt(from).from >= first.from) addClass(state.doc.lineAt(from).from, 'reed-code-first')
          if (state.doc.lineAt(to).to <= last.to) addClass(state.doc.lineAt(to).from, 'reed-code-last')
          if (name === 'FencedCode' && !touched(from, to)) hideFences(state, ref.node, hide)
          return false
        }
        case 'HTMLBlock':
        case 'CommentBlock':
        case 'ProcessingInstructionBlock':
        case 'Table':
        case 'LinkReference': {
          if (replaced.has(from)) return false
          const lines = inside(ref)
          const look = name === 'Table' ? 'reed-table' : 'reed-raw'
          for (let number = lines.from; number <= lines.to; number++) addClass(state.doc.line(number).from, look)
          return name === 'Table' ? undefined : false
        }
        case 'HTMLTag': {
          const source = read(from, to)
          const tag = readTag(source)
          const known = closing.get(from)
          if (known === 'hidden') hide(from, to)
          else if (known === 'shown' || !tag || tag.closing) found.push(quiet.range(from, to))
          else if (tag.name === 'br' && !touched(from, to)) hide(from, to, Decoration.replace({ widget: new BreakWidget() }))
          else if (tag.name === 'img') {
            const widget = new HtmlWidget(source, options.imageUrl, 'line')
            if (touched(from, to)) found.push(quiet.range(from, to), Decoration.widget({ widget, side: 1 }).range(to))
            else hide(from, to, Decoration.replace({ widget }))
          } else {
            const end = isInlineTag(tag.name) ? closingTag(ref.node, tag.name, read) : null
            if (!end) found.push(quiet.range(from, to))
            else {
              const shown = touched(from, end.to)
              closing.set(end.from, shown ? 'shown' : 'hidden')
              const target = tag.name === 'a' ? tagLink(source) : null
              if (end.from > to) found.push((target ? linkMark(target) : Decoration.mark({ tagName: tag.name })).range(to, end.from))
              if (shown) found.push(quiet.range(from, to))
              else hide(from, to)
            }
          }
          return false
        }
        case 'Comment':
          found.push(quiet.range(from, to))
          return false
      }
      if (name.startsWith('ATXHeading')) {
        // Closing marks, as in `## Title ##`.
        const closing = ref.node.getChildren('HeaderMark')[1]
        if (closing && !touched(closing.from - 1, closing.to)) hide(closing.from - 1, closing.to)
      } else if (name.startsWith('SetextHeading')) {
        const underline = ref.node.getChild('HeaderMark')
        if (underline && !touched(from, to)) hide(underline.from, underline.to)
      }
      return undefined
    }
    syntaxTree(state).iterate({ from: first.from, to: last.to, enter })

    for (let number = first.number; number <= last.number; number++) {
      const line = state.doc.line(number)
      if (seen.has(line.from)) continue
      seen.add(line.from)
      const { prefix, quoteDepth, listDepth, headingLevel } = info(number)
      const classes = lineClasses.get(line.from) ?? []
      if (line.from < settings) classes.push('reed-raw')
      if (headingLevel > 0 && !isUnfinishedHeading(state, line.from, prefix.heading !== null, touched)) {
        classes.push('reed-heading', `reed-h${headingLevel}`)
      }
      if (quoteDepth > 0) classes.push('reed-quote')
      if (prefix.task?.checked) classes.push('reed-done')
      if (classes.length > 0 || listDepth > 0) {
        const style = `--reed-quote: ${quoteDepth}; --reed-list: ${listDepth}`
        found.push(Decoration.line({ class: classes.join(' '), attributes: { style } }).range(line.from))
      }
      if (prefix.to > prefix.from && !ends.some((end) => touchesPrefix(prefix, end))) {
        found.push(prefixDecoration(state, prefix, listDepth).range(prefix.from, prefix.to))
      }
    }
  }
  return Decoration.set(found, true)
}

function linkMark(target: string): Decoration {
  return Decoration.mark({ class: 'reed-link', attributes: { title: `${target}\nCtrl+click to open` } })
}

function hideEnds(node: SyntaxNode, hide: (from: number, to: number) => void): void {
  const { firstChild, lastChild } = node
  if (!firstChild || !lastChild || firstChild.from === lastChild.from) return
  hide(firstChild.from, firstChild.to)
  hide(lastChild.from, lastChild.to)
}

function hideFences(state: EditorState, block: SyntaxNode, hide: (from: number, to: number, decoration?: Decoration) => void): void {
  const [open, close] = block.getChildren('CodeMark')
  if (!open) return
  const language = block.getChild('CodeInfo')
  const name = language ? (state.sliceDoc(language.from, language.to).split(/\s/)[0] ?? '') : ''
  hide(open.from, state.doc.lineAt(open.from).to, Decoration.replace({ widget: new LanguageWidget(name) }))
  if (close) hide(close.from, close.to)
}

function prefixDecoration(state: EditorState, prefix: LineInfo['prefix'], listDepth: number): Decoration {
  if (prefix.task) return Decoration.replace({ widget: new TaskWidget(prefix.task.checked) })
  if (!prefix.item) return hidden
  const list = prefix.item.node.parent
  const label = list?.name === 'OrderedList' ? orderedLabel(state, prefix.item.node) : BULLETS[(listDepth - 1) % BULLETS.length]
  return Decoration.replace({ widget: new BulletWidget(label ?? '•') })
}

/** Markdown numbers a list from its first item and ignores the numbers after it. */
function orderedLabel(state: EditorState, item: SyntaxNode): string {
  let first = item
  let index = 0
  for (let previous = item.prevSibling; previous; previous = previous.prevSibling) {
    if (previous.name !== 'ListItem') continue
    first = previous
    index++
  }
  const mark = first.getChild('ListMark')
  const text = mark ? state.sliceDoc(mark.from, mark.to) : '1.'
  return `${Number.parseInt(text, 10) + index}${text.at(-1)}`
}

/**
 * A `-` typed under a paragraph already makes it a heading by the rules of Markdown, although a list
 * is usually on its way. Nothing changes size until the underline is longer or the cursor leaves.
 */
function isUnfinishedHeading(
  state: EditorState,
  position: number,
  marked: boolean,
  touched: (from: number, to: number) => boolean,
): boolean {
  if (marked) return false
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(position, 1)
  while (node && !/^(ATX|Setext)Heading/.test(node.name)) node = node.parent
  // `#` with no space after it.
  if (!node || node.name.startsWith('ATX')) return true
  const underline = node.getChild('HeaderMark')
  return underline !== null && underline.to - underline.from < 3 && touched(underline.from, underline.to)
}
