import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'
import { frontMatterEnd } from './frontMatter.ts'
import { CONTAINERS } from './preview/blocks.ts'

export interface OutlineItem {
  level: number
  text: string
  position: number
}

const known = new WeakMap<Tree, OutlineItem[]>()

/** The headings of a document. */
export function outline(state: EditorState): OutlineItem[] {
  // A long document may not be read to its end yet. The outline is asked for again when more is.
  const tree = ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state)
  let items = known.get(tree)
  if (!items) known.set(tree, (items = find(state, tree)))
  return items
}

/** The heading that a position is under, as an index into the outline, or -1. */
export function headingAt(items: readonly OutlineItem[], state: EditorState, position: number): number {
  const lineEnd = state.doc.lineAt(position).to
  return items.findLastIndex((item) => item.position <= lineEnd)
}

function find(state: EditorState, tree: Tree): OutlineItem[] {
  const settings = frontMatterEnd(state.doc)
  const items: OutlineItem[] = []
  tree.iterate({
    enter(ref) {
      if (CONTAINERS.has(ref.name)) return undefined
      if (ref.from >= settings && /^(ATX|Setext)Heading/.test(ref.name)) {
        const text = plainText(state, ref.node).replace(/\s+/g, ' ').trim()
        if (text !== '') items.push({ level: Number(ref.name.at(-1)), text, position: ref.from })
      }
      return false
    },
  })
  return items
}

/** The words of a heading without its Markdown marks. */
function plainText(state: EditorState, node: SyntaxNode): string {
  let text = ''
  let position = node.from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    text += state.sliceDoc(position, child.from)
    if (child.name === 'Escape') text += state.sliceDoc(child.from + 1, child.to)
    else if (!isMarkup(child)) text += plainText(state, child)
    position = child.to
  }
  return text + state.sliceDoc(position, node.to)
}

function isMarkup(node: SyntaxNode): boolean {
  if (node.name === 'URL') return node.parent?.name === 'Link' || node.parent?.name === 'Image'
  return node.name.endsWith('Mark') || ['LinkTitle', 'LinkLabel', 'HTMLTag', 'Comment'].includes(node.name)
}
