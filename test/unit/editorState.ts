import { ensureSyntaxTree } from '@codemirror/language'
import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state'
import type { Decoration } from '@codemirror/view'
import { reedMarkdown } from '../../src/editor/language.ts'
import { renderedBlocks } from '../../src/editor/preview/blocks.ts'
import { previewDecorations } from '../../src/editor/preview/decorations.ts'
import { redrawPreview, reveal } from '../../src/editor/preview/reveal.ts'

/** A document in which `|` is the cursor, or two of them the selection. A real `|` is written `¦`. */
export function editorState(marked: string): EditorState {
  const parts = marked.split('|').map((part) => part.replaceAll('¦', '|'))
  const doc = parts.join('')
  const anchor = parts.length > 1 ? parts[0]!.length : 0
  const head = parts.length > 2 ? anchor + parts[1]!.length : anchor
  const state = EditorState.create({ doc, selection: EditorSelection.single(anchor, head), extensions: [reedMarkdown, reveal, renderedBlocks] })
  ensureSyntaxTree(state, doc.length, 5000)
  // The blocks are found again from the finished tree.
  return state.update({ effects: redrawPreview.of(null) }).state
}

/** What a command makes of a marked document, marked the same way. Null if the command does nothing. */
export function run(command: StateCommand, marked: string): string | null {
  let state = editorState(marked)
  const handled = command({ state, dispatch: (transaction) => (state = transaction.state) })
  if (!handled) return null
  const { from, to, empty } = state.selection.main
  const doc = state.doc.toString()
  return empty ? `${doc.slice(0, from)}|${doc.slice(from)}` : `${doc.slice(0, from)}|${doc.slice(from, to)}|${doc.slice(to)}`
}

/** The text as the preview shows it. Widgets appear as `{name}`. */
export function rendered(marked: string): string {
  const state = editorState(marked)
  const { anchor, head } = state.selection.main
  const decorations = previewDecorations(state, [{ from: 0, to: state.doc.length }], [anchor, head], { imageUrl: (source) => source })
  const doc = state.doc.toString()
  let shown = ''
  let position = 0
  const all: { from: number; to: number; spec: Record<string, unknown> }[] = []
  const collect = (from: number, to: number, { spec }: Decoration): void => void all.push({ from, to, spec })
  decorations.between(0, doc.length, collect)
  state.field(renderedBlocks).decorations.between(0, doc.length, collect)
  all.sort((a, b) => a.from - b.from)
  all.forEach(({ from, to, spec }) => {
    const widget = spec.widget as Record<string, unknown> | undefined
    if (from === to && !widget) return
    if (spec.class || spec.tagName || from < position) return
    shown += doc.slice(position, from)
    if (widget) shown += `{${String(widget['label'] ?? widget['checked'] ?? widget['language'] ?? widget['source'] ?? (widget['rows'] ? 'table' : 'rule'))}}`
    position = to
  })
  return shown + doc.slice(position)
}

/** The classes on each line. */
export function lineClasses(marked: string): string[] {
  const state = editorState(marked)
  const { anchor, head } = state.selection.main
  const decorations = previewDecorations(state, [{ from: 0, to: state.doc.length }], [anchor, head], { imageUrl: (source) => source })
  const classes = Array.from({ length: state.doc.lines }, () => '')
  decorations.between(0, state.doc.length, (from, to, { spec }) => {
    if (from === to && spec.attributes?.style) classes[state.doc.lineAt(from).number - 1] = String(spec.class)
  })
  return classes
}
