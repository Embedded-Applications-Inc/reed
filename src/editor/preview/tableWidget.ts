import { type EditorView, WidgetType } from '@codemirror/view'
import { GFM, parser as markdownParser } from '@lezer/markdown'
import type { SyntaxNode } from '@lezer/common'
import { math } from '../math.ts'
import { readAlignments, splitRow } from '../tables.ts'
import { HtmlWidget, isInlineTag, readTag, setLink, tagLink } from './html.ts'
import { reference, targetOf, type LinkSource } from './links.ts'
import { InlineMathWidget } from './mathWidgets.ts'
import { ImageWidget } from './widgets.ts'

/** Reads any text as one paragraph. */
export const inlineParser = markdownParser.configure([
  GFM,
  math,
  {
    remove: [
      'LinkReference', 'IndentedCode', 'FencedCode', 'Blockquote', 'HorizontalRule', 'BulletList', 'OrderedList', 'ATXHeading',
      'HTMLBlock', 'SetextHeading', 'Table', 'TaskList', 'BlockMath',
    ],
  },
])

export interface TableRow {
  text: string
  /** Where the row starts, counted from the start of the table. */
  at: number
}

/** Where the text of each piece of a drawn table is in its source, counted from the start of the table. */
const sources = new WeakMap<Node, number>()

export class TableWidget extends WidgetType {
  /** The header, the line under it, and the other rows. */
  readonly rows: readonly TableRow[]
  readonly imageUrl: (source: string) => string | null
  /** Changes when images are looked for in another folder, so that they are loaded again. */
  readonly images: string | null
  constructor(rows: readonly TableRow[], imageUrl: (source: string) => string | null) {
    super()
    this.rows = rows
    this.imageUrl = imageUrl
    this.images = imageUrl('image')
  }

  override eq(other: TableWidget): boolean {
    return (
      other.images === this.images &&
      other.rows.length === this.rows.length &&
      other.rows.every(({ text, at }, i) => text === this.rows[i]!.text && at === this.rows[i]!.at)
    )
  }

  override toDOM(view: EditorView): HTMLElement {
    const holder = document.createElement('span')
    holder.className = 'reed-block reed-table-view'
    const table = document.createElement('table')
    const [header, delimiter, ...rows] = this.rows
    if (header && delimiter) {
      const alignments = readAlignments(delimiter.text)
      const columns = splitRow(header.text).length
      const addRow = (parent: HTMLTableSectionElement, row: TableRow, cellName: 'th' | 'td'): void => {
        const line = parent.insertRow()
        const cells = splitRow(row.text)
        // Markdown drops cells beyond the header's and fills in missing ones.
        for (let column = 0; column < columns; column++) {
          const element = document.createElement(cellName)
          const alignment = alignments[column]
          if (alignment) element.style.textAlign = alignment
          const cell = cells[column]
          sources.set(element, row.at + (cell?.to ?? row.text.length))
          if (cell) this.#fill(element, row.text.slice(cell.from, cell.to), row.at + cell.from, view)
          line.append(element)
        }
      }
      addRow(table.createTHead(), header, 'th')
      const body = table.createTBody()
      for (const row of rows) addRow(body, row, 'td')
    }
    holder.append(table)
    return holder
  }

  #fill(cell: HTMLElement, text: string, at: number, view: EditorView): void {
    const read = (from: number, to: number): string => text.slice(from, to)
    const source: LinkSource = { read, reference: (name) => reference(view.state, name) }
    let parent: Element = cell

    const addText = (from: number, to: number, shown = read(from, to)): void => {
      if (to <= from) return
      const piece = document.createTextNode(shown)
      sources.set(piece, at + from)
      parent.append(piece)
    }
    /** Adds what is between two positions inside a node: its children, and the text around them. */
    const addInside = (node: SyntaxNode, from: number, to: number): void => {
      let position = from
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.from < from || child.to > to) continue
        addText(position, child.from)
        add(child)
        position = child.to
      }
      addText(position, to)
    }
    const wrap = (element: Element, node: SyntaxNode, from: number, to: number): void => {
      const outer = parent
      outer.append(element)
      parent = element
      addInside(node, from, to)
      parent = outer
    }
    const addTag = (node: SyntaxNode): void => {
      const tagText = read(node.from, node.to)
      const tag = readTag(tagText)
      if (tag?.name === 'br') parent.append(document.createElement('br'))
      else if (tag?.name === 'img') parent.append(new HtmlWidget(tagText, this.imageUrl, 'line').toDOM(view))
      else if (tag && isInlineTag(tag.name)) {
        if (tag.closing) {
          if (parent !== cell && parent.localName === tag.name) parent = parent.parentElement ?? cell
          return
        }
        if (!closingTag(node, tag.name, read)) return
        const element = document.createElement(tag.name)
        const address = tag.name === 'a' ? tagLink(tagText) : null
        if (address !== null) setLink(element, address)
        parent.append(element)
        parent = element
      } else {
        addText(node.from, node.to)
      }
    }
    const add = (node: SyntaxNode): void => {
      const { name, from, to, firstChild, lastChild } = node
      switch (name) {
        case 'StrongEmphasis':
        case 'Emphasis':
        case 'Strikethrough': {
          const element = document.createElement(name === 'Emphasis' ? 'em' : name === 'Strikethrough' ? 'del' : 'strong')
          return wrap(element, node, firstChild?.to ?? from, lastChild?.from ?? to)
        }
        case 'InlineCode': {
          const element = document.createElement('span')
          element.className = 'reed-inline-code'
          const start = firstChild?.to ?? from
          const end = lastChild?.from ?? to
          const outer = parent
          outer.append(element)
          parent = element
          addText(start, end, read(start, end).replaceAll('\\|', '|'))
          parent = outer
          return
        }
        case 'InlineMath': {
          const [open, close] = node.getChildren('MathMark')
          if (open && close) {
            const formula = read(open.to, close.from).replaceAll('\\|', '|')
            parent.append(new InlineMathWidget(formula, open.to - open.from === 2).toDOM())
          }
          return
        }
        case 'Link':
        case 'Autolink':
        case 'URL': {
          const target = targetOf(node, source)
          if (target === null) return addInside(node, from, to)
          const element = document.createElement('span')
          setLink(element, target)
          const [open, close] = node.getChildren('LinkMark')
          return wrap(element, node, open?.to ?? from, close?.from ?? to)
        }
        case 'Image': {
          const target = targetOf(node, source)
          const [open, close] = node.getChildren('LinkMark')
          const alternative = open && close ? read(open.to, close.from) : ''
          parent.append(new ImageWidget(target ? this.imageUrl(target) : null, target ?? '', alternative).toDOM(view))
          return
        }
        case 'Escape':
          return addText(from, to, read(from + 1, to))
        case 'Entity':
          return addText(from, to, new DOMParser().parseFromString(read(from, to), 'text/html').body.textContent ?? '')
        case 'HTMLTag':
          return addTag(node)
        case 'Comment':
          return
        default:
          return addInside(node, from, to)
      }
    }
    addInside(inlineParser.parse(text).topNode, 0, text.length)
  }

  override get estimatedHeight(): number {
    return this.rows.length * 36
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** The tag that closes an inline HTML element, or null. */
export function closingTag(node: SyntaxNode, name: string, read: (from: number, to: number) => string): SyntaxNode | null {
  let depth = 0
  for (let next = node.nextSibling; next; next = next.nextSibling) {
    if (next.name !== 'HTMLTag') continue
    const tag = readTag(read(next.from, next.to))
    if (tag?.name !== name) continue
    if (!tag.closing) depth++
    else if (depth-- === 0) return next
  }
  return null
}

/** The place in the document that a click on a drawn table points at, or null for a click elsewhere. */
export function tablePosition(view: EditorView, event: MouseEvent): number | null {
  if (!(event.target instanceof Element)) return null
  const table = event.target.closest('.reed-table-view')
  if (!table) return null
  const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY)
  const start = view.posAtDOM(table)
  const cell = event.target.closest('td, th')
  const inText = caret && cell?.contains(caret.offsetNode) ? sources.get(caret.offsetNode) : undefined
  if (caret && inText !== undefined && caret.offsetNode.nodeType === Node.TEXT_NODE) return start + inText + caret.offset
  const inCell = cell && sources.get(cell)
  return typeof inCell === 'number' ? start + inCell : null
}
