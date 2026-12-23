import { syntaxTree } from '@codemirror/language'
import { Facet, StateField, type ChangeDesc, type EditorState, type Range } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import type { SyntaxNode, Tree } from '@lezer/common'
import { frontMatterEnd } from '../frontMatter.ts'
import { tableParts } from '../tables.ts'
import { DiagramWidget } from './diagramWidget.ts'
import { hasPicture } from './diagrams.ts'
import { canShow, HtmlWidget } from './html.ts'
import { lineInfo } from './linePrefix.ts'
import { MathBlockWidget } from './mathWidgets.ts'
import { redrawPreview, reveal } from './reveal.ts'
import { TableWidget, type TableRow } from './tableWidget.ts'

/** Something that takes whole lines and is drawn in one piece. */
interface RenderedBlock {
  from: number
  to: number
  kind: 'math' | 'diagram' | 'table' | 'html'
  source: string
  /** The last source of this diagram that could be drawn, to show while the current one cannot. */
  good: string | null
  /** The rows of a table. */
  rows: readonly TableRow[]
}

interface Blocks {
  tree: Tree
  ends: readonly number[]
  all: readonly RenderedBlock[]
  /** The blocks whose source is hidden, by where they start. */
  hidden: ReadonlyMap<number, RenderedBlock>
  decorations: DecorationSet
}

/** Diagrams have their colours built in, so they are drawn again when this changes. Absent outside a page. */
export const darkTheme = globalThis.matchMedia?.('(prefers-color-scheme: dark)')

/** Turns an image's address into one the page may load, or null if it may not. */
type ImageUrl = (source: string) => string | null

export const blockImages = Facet.define<ImageUrl, ImageUrl>({ combine: (values) => values[0] ?? (() => null) })

/*
 * Kept for the whole document and not only its visible part, because the editor must know about
 * anything that replaces line breaks before it can work out what is visible.
 */
export const renderedBlocks = StateField.define<Blocks>({
  create: (state) => decorate(state, findBlocks(state, [], null)),
  update(value, transaction) {
    const { state } = transaction
    const redraw = transaction.effects.some((effect) => effect.is(redrawPreview))
    const parsed = syntaxTree(state) !== value.tree
    if (!parsed && !redraw && state.field(reveal).ends === value.ends) return value
    return decorate(state, parsed ? findBlocks(state, value.all, transaction.changes) : value.all)
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
})

/** The nearest block with hidden source that a cursor moving from `start` to `end` meets, or null. */
export function blockBetween(state: EditorState, start: number, end: number): { from: number; to: number } | null {
  const met = [...(state.field(renderedBlocks, false)?.hidden.values() ?? [])].filter((block) =>
    end > start ? block.from > start && block.from <= end : block.to < start && block.to >= end,
  )
  return (end > start ? met[0] : met.at(-1)) ?? null
}

/** Blocks that hold other blocks. */
export const CONTAINERS = new Set(['Document', 'Blockquote', 'BulletList', 'OrderedList', 'ListItem', 'Task'])

type Read = (from: number, to: number) => string

/** The parts of a block that hold its text. */
const SOURCES: Record<string, string> = { BlockMath: 'MathText', FencedCode: 'CodeText', HTMLBlock: '' }

function findBlocks(state: EditorState, before: readonly RenderedBlock[], changes: ChangeDesc | null): RenderedBlock[] {
  const tree = syntaxTree(state)
  const old = new Map<number, RenderedBlock>()
  for (const block of before) old.set(changes ? changes.mapPos(block.from, 1) : block.from, block)

  const settings = frontMatterEnd(state.doc)
  const read: Read = (from, to) => state.sliceDoc(from, to)
  const found: RenderedBlock[] = []
  tree.iterate({
    enter(ref) {
      if (CONTAINERS.has(ref.name)) return undefined
      if (ref.from < settings) return false
      if (ref.name === 'Table') {
        const rows = tableRows(state, ref.node)
        if (rows) found.push({ from: ref.from, to: ref.to, kind: 'table', source: '', good: null, rows })
        return false
      }
      const kind = ref.name in SOURCES ? blockKind(ref.node, read) : null
      if (kind) {
        const source = blockSource(ref.node, read)
        if (source.trim() !== '') {
          const previous = old.get(ref.from)
          const good = kind === 'diagram' && previous?.kind === kind ? lastGood(previous) : null
          found.push({ from: ref.from, to: ref.to, kind, source, good, rows: [] })
        }
      }
      return false
    },
  })

  // The end of a long document may not be parsed yet. Keep what was there, so it does not flicker.
  if (changes && tree.length < state.doc.length) {
    for (const block of before) {
      const from = changes.mapPos(block.from, 1)
      const to = changes.mapPos(block.to, -1)
      if (from >= tree.length && to > from) found.push({ ...block, from, to })
    }
  }
  return found
}

function lastGood(block: RenderedBlock): string | null {
  return hasPicture(block.source) ? block.source : block.good
}

/** What a closed block shows, or null if it stays as text. */
export function blockKind(node: SyntaxNode, read: Read): RenderedBlock['kind'] | null {
  if (node.name === 'HTMLBlock') return canShow(blockSource(node, read)) ? 'html' : null
  if (node.name === 'BlockMath') return node.getChildren('MathMark').length === 2 ? 'math' : null
  const language = node.getChild('CodeInfo')
  if (!language || node.getChildren('CodeMark').length < 2) return null
  const name = read(language.from, language.to).split(/[\s{]/)[0]?.toLowerCase()
  if (name === 'mermaid') return 'diagram'
  return name === 'math' ? 'math' : null
}

/** The text of a block without its marks, quote markers and list indentation. */
export function blockSource(node: SyntaxNode, read: Read): string {
  const parts = node.name === 'CodeBlock' ? 'CodeText' : SOURCES[node.name]
  // HTML has no parts, and the spaces and quote markers at the start of its lines are taken out here.
  if (!parts) return read(node.from, node.to).replace(/\n[ \t]*(>[ \t]?)+/g, '\n')
  return node
    .getChildren(parts)
    .map((part) => read(part.from, part.to))
    .join('')
}

function tableRows(state: EditorState, table: SyntaxNode): TableRow[] | null {
  const parts = tableParts(table)
  if (!parts) return null
  return [parts.header, parts.delimiter, ...parts.rows].map((row) => ({ text: state.sliceDoc(row.from, row.to), at: row.from - table.from }))
}

function decorate(state: EditorState, all: readonly RenderedBlock[]): Blocks {
  const { ends } = state.field(reveal)
  const imageUrl = state.facet(blockImages)
  const dark = darkTheme?.matches ?? false
  const hidden = new Map<number, RenderedBlock>()
  const ranges: Range<Decoration>[] = []
  for (const block of all) {
    const widget =
      block.kind === 'math'
        ? new MathBlockWidget(block.source)
        : block.kind === 'diagram'
          ? new DiagramWidget(block.source, block.good, imageUrl, dark)
          : block.kind === 'html'
            ? new HtmlWidget(block.source, imageUrl, 'block')
            : new TableWidget(block.rows, imageUrl)
    if (!ends.some((end) => end >= block.from && end <= block.to)) {
      hidden.set(block.from, block)
      ranges.push(Decoration.replace({ widget }).range(block.from, block.to))
      continue
    }
    // While its source is edited, the result shows below it. A table can be read in its source.
    if (widget instanceof TableWidget) continue
    const { quoteDepth, listDepth } = lineInfo(state, state.doc.lineAt(block.from))
    ranges.push(Decoration.widget({ widget: widget.below(quoteDepth, listDepth), block: true, side: 1 }).range(block.to))
  }
  return { tree: syntaxTree(state), ends, all, hidden, decorations: Decoration.set(ranges) }
}
