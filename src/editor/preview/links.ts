import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'

/** The text that a link was parsed from. */
export interface LinkSource {
  read(from: number, to: number): string
  /** The address defined as `[name]: address`, or null. */
  reference(name: string): string | null
}

/** The address a link, image or bare web address points to, or null if it is only text in brackets. */
export function linkTarget(state: EditorState, node: SyntaxNode): string | null {
  return targetOf(node, { read: (from, to) => state.sliceDoc(from, to), reference: (name) => reference(state, name) })
}

export function targetOf(node: SyntaxNode, source: LinkSource): string | null {
  if (node.name === 'URL') return withScheme(clean(source.read(node.from, node.to)))
  const marks = node.getChildren('LinkMark')
  const [open, close] = marks
  // The text of a link can look like an address too.
  const url = node.getChildren('URL').find(({ from }) => node.name === 'Autolink' || !close || from >= close.to)
  if (url) {
    const target = clean(source.read(url.from, url.to))
    return node.name === 'Autolink' ? withScheme(target) : target
  }
  if (!open || !close) return null
  // `[text]()` has a place for an address but none in it.
  if (marks.length > 2 && source.read(close.to, close.to + 1) === '(') return null
  const label = node.getChild('LinkLabel')
  const named = label && label.to - label.from > 2 ? source.read(label.from + 1, label.to - 1) : source.read(open.to, close.from)
  return source.reference(named)
}

export function reference(state: EditorState, name: string): string | null {
  return references(state).get(name) ?? null
}

const referenceCache = new WeakMap<Tree, ReferenceMap>()

function references(state: EditorState): ReferenceMap {
  const tree = syntaxTree(state)
  let known = referenceCache.get(tree)
  if (!known) referenceCache.set(tree, (known = findReferences(tree, (from, to) => state.sliceDoc(from, to))))
  return known
}

interface ReferenceMap {
  get(name: string): string | undefined
}

/** Addresses defined as `[name]: address`. */
export function findReferences(tree: Tree, read: LinkSource['read']): ReferenceMap {
  const found = new Map<string, string>()
  tree.iterate({
    enter(ref) {
      if (ref.name === 'LinkReference') {
        const label = ref.node.getChild('LinkLabel')
        const url = ref.node.getChild('URL')
        const name = label && normalize(read(label.from + 1, label.to - 1))
        if (name && url && !found.has(name)) found.set(name, clean(read(url.from, url.to)))
      }
      return ['Document', 'Blockquote', 'BulletList', 'OrderedList', 'ListItem'].includes(ref.name)
    },
  })
  return { get: (name) => found.get(normalize(name)) }
}

/** Where the heading for a `#name` link starts, or null. */
export function headingPosition(state: EditorState, anchor: string): number | null {
  const wanted = safeDecode(anchor.replace(/^#/, '')).toLowerCase()
  const tree = ensureSyntaxTree(state, state.doc.length, 500) ?? syntaxTree(state)
  const seen = new Map<string, number>()
  let position: number | null = null
  tree.iterate({
    enter(ref) {
      if (position !== null) return false
      if (/^(ATX|Setext)Heading/.test(ref.name)) {
        const base = slug(state.sliceDoc(ref.from, ref.to))
        const count = seen.get(base) ?? 0
        seen.set(base, count + 1)
        if ((count === 0 ? base : `${base}-${count}`) === wanted) position = ref.from
        return false
      }
      return undefined
    },
  })
  return position
}

/** The same names GitHub gives headings. */
export function slug(heading: string): string {
  return heading
    .replace(/^\s*#+\s+|\s+#+\s*$|\n\s*(=+|-+)\s*$/g, '')
    .replace(/!?\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
    .replaceAll(' ', '-')
}

function clean(raw: string): string {
  const inner = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw
  return inner.replace(/\\([!-/:-@[-`{-~])/g, '$1').replaceAll('&amp;', '&')
}

function withScheme(address: string): string {
  if (/^[a-z][a-z\d+.-]*:/i.test(address)) return address
  return address.includes('@') && !address.includes('/') ? `mailto:${address}` : `https://${address}`
}

function normalize(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
