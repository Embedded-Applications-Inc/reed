import { defaultKeymap, history, historyKeymap, isolateHistory, redo, undo } from '@codemirror/commands'
import { syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { Compartment, EditorSelection, EditorState, Prec, Text, type Extension } from '@codemirror/state'
import { drawSelection, EditorView, keymap, type Command } from '@codemirror/view'
import type { Place } from '../shared/fileHost.ts'
import { insertLink, reedKeymap, textStart, toggleHeading, toggleStyle } from './commands.ts'
import { reedMarkdown } from './language.ts'
import { markdownStyle } from './markdownStyle.ts'
import { headingAt, outline, type OutlineItem } from './outline.ts'
import { preview, redrawPreview } from './preview/index.ts'
import { headingPosition } from './preview/links.ts'
import { findNext, findPrevious, openSearch, reedSearch } from './search.ts'
import { insertTable, tidyTable } from './tables.ts'

export type EditorCommand =
  | 'undo'
  | 'redo'
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'code'
  | 'link'
  | `heading${1 | 2 | 3 | 4 | 5 | 6}`
  | 'insertTable'
  | 'tidyTable'
  | 'find'
  | 'replace'
  | 'findNext'
  | 'findPrevious'
  | 'sourceView'

export interface EditorOptions {
  parent: HTMLElement
  /** Called after every edit. `dirty` is whether the text differs from the saved text. */
  onEdit(dirty: boolean): void
  /** Called after the text, the selection or what is known about the document changed. */
  onUpdate(): void
  /** Called for a link to something outside this document. `otherWindow` is whether Shift was held. */
  onOpenLink(target: string, otherWindow: boolean): void
  /** Turns an image's address into one the page may load, or null if it may not. */
  imageUrl(source: string): string | null
}

/** The Markdown editor. It knows nothing about files or the app around it. */
export interface MarkdownEditor {
  /** Shows a document, at its start or at a place in it, and forgets the undo history of the previous one. */
  show(text: string, savedText: string, place?: Place | null): void
  /** Takes in a new version of the same document, which is also what is saved. It can be undone, and the page stays where it is. */
  update(text: string): void
  /** Where the reader is now. */
  place(): Place
  text(): string
  /** The selected text, or an empty string. */
  selectedText(): string
  /** The headings, and which one the cursor is under, or -1. */
  outline(): { items: OutlineItem[]; current: number }
  /** Moves the cursor to a position and shows it at the top. */
  goTo(position: number): void
  isSourceView(): boolean
  /** Records what is now saved and returns whether the current text differs from it. */
  markSaved(text: string): boolean
  run(command: EditorCommand): void
  /** Looks up images again, after the document moved to another folder. */
  refreshImages(): void
  focus(): void
}

export function createEditor({ parent, onEdit, onUpdate, onOpenLink, imageUrl }: EditorOptions): MarkdownEditor {
  let saved = Text.empty
  const isDirty = (): boolean => !view.state.doc.eq(saved)

  const openLink = (target: string, otherWindow: boolean): void => {
    if (!target.startsWith('#')) return onOpenLink(target, otherWindow)
    const position = headingPosition(view.state, target)
    if (position !== null) goTo(position)
  }

  const goTo = (position: number): void => {
    view.dispatch({
      selection: { anchor: textStart(view.state, position) },
      effects: EditorView.scrollIntoView(position, { y: 'start', yMargin: 24 }),
    })
    view.focus()
  }

  /** The first line in sight, and how far below the top of the page its text starts. Negative if part of it is out of sight. */
  const topLine = (): { from: number; offset: number } => {
    const { top } = view.scrollDOM.getBoundingClientRect()
    const block = view.lineBlockAtHeight(top - view.documentTop)
    return { from: block.from, offset: (view.coordsAtPos(block.from)?.top ?? view.documentTop + block.top) - top }
  }

  const look = new Compartment()
  const rendered = preview({ imageUrl }, openLink)
  const asSource = EditorView.editorAttributes.of({ class: 'reed-source' })
  let sourceView = false

  /** Switches between the rendered text and its source, keeping the same place at the same height on the page. */
  const toggleSourceView: Command = () => {
    const top = view.scrollDOM.getBoundingClientRect().top
    const bottom = top + view.scrollDOM.clientHeight
    const cursor = view.state.selection.main.head
    const at = view.coordsAtPos(cursor)
    const inSight = at !== null && at.top >= top && at.bottom <= bottom
    const place = inSight ? cursor : view.lineBlockAtHeight(top - view.documentTop).from
    sourceView = !sourceView
    view.dispatch({
      effects: [
        look.reconfigure(sourceView ? asSource : rendered),
        EditorView.scrollIntoView(place, { y: 'start', yMargin: inSight ? at.top - top : 0 }),
      ],
    })
    onUpdate()
    return true
  }

  const createExtensions = (): Extension => [
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    // Before the keys CodeMirror provides for the same purpose.
    Prec.highest(keymap.of([...reedKeymap])),
    reedMarkdown,
    syntaxHighlighting(markdownStyle),
    look.of(sourceView ? asSource : rendered),
    reedSearch,
    EditorView.contentAttributes.of({ 'aria-label': 'Document' }),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onEdit(isDirty())
      if (update.docChanged || update.selectionSet || syntaxTree(update.startState) !== syntaxTree(update.state)) onUpdate()
    }),
  ]
  const view = new EditorView({ parent, state: EditorState.create({ extensions: createExtensions() }) })

  const commands: Record<EditorCommand, Command> = {
    undo,
    redo,
    bold: toggleStyle('bold'),
    italic: toggleStyle('italic'),
    strikethrough: toggleStyle('strikethrough'),
    code: toggleStyle('code'),
    link: insertLink,
    heading1: toggleHeading(1),
    heading2: toggleHeading(2),
    heading3: toggleHeading(3),
    heading4: toggleHeading(4),
    heading5: toggleHeading(5),
    heading6: toggleHeading(6),
    insertTable,
    tidyTable,
    find: (target) => (openSearch(target, false), true),
    replace: (target) => (openSearch(target, true), true),
    findNext,
    findPrevious,
    sourceView: toggleSourceView,
  }

  return {
    show(text, savedText, place) {
      saved = toText(savedText)
      const state = EditorState.create({ doc: toText(text), extensions: createExtensions() })
      // Start in the text, so that the first line does not open with its markers showing.
      const cursor = place ? Math.min(place.cursor, state.doc.length) : textStart(state, 0)
      view.setState(state.update({ selection: { anchor: cursor } }).state)
      view.scrollDOM.scrollTop = 0
      if (place && place.top > 0) {
        view.dispatch({ effects: EditorView.scrollIntoView(Math.min(place.top, state.doc.length), { y: 'start', yMargin: 0 }) })
      }
      onUpdate()
    },
    update(text) {
      const { state } = view
      saved = toText(text)
      const change = difference(state.doc.toString(), text)
      if (!change) return onEdit(isDirty())
      const moved = (position: number): number => positionAfter(state.doc, saved, change, position)
      const { anchor, head } = state.selection.main
      const top = topLine()
      view.dispatch({
        changes: change,
        selection: EditorSelection.single(moved(anchor), moved(head)),
        annotations: isolateHistory.of('full'),
        effects: view.scrollDOM.scrollTop > 0 ? EditorView.scrollIntoView(moved(top.from), { y: 'start', yMargin: top.offset }) : [],
      })
    },
    place: () => ({ cursor: view.state.selection.main.head, top: view.scrollDOM.scrollTop > 0 ? topLine().from : 0 }),
    text: () => view.state.doc.toString(),
    selectedText: () => view.state.selection.ranges.map((range) => view.state.sliceDoc(range.from, range.to)).join(' '),
    outline() {
      const items = outline(view.state)
      return { items, current: headingAt(items, view.state, view.state.selection.main.head) }
    },
    goTo,
    isSourceView: () => sourceView,
    markSaved(text) {
      saved = toText(text)
      return isDirty()
    },
    run(command) {
      commands[command](view)
      // Searching keeps the cursor in the search field.
      if (!command.startsWith('find') && command !== 'replace') view.focus()
    },
    refreshImages: () => view.dispatch({ effects: redrawPreview.of(null) }),
    focus: () => view.focus(),
  }
}

interface Change {
  from: number
  to: number
  insert: string
}

/** The one stretch of text that differs, or null. */
export function difference(old: string, text: string): Change | null {
  if (old === text) return null
  const shortest = Math.min(old.length, text.length)
  let from = 0
  while (from < shortest && old.charCodeAt(from) === text.charCodeAt(from)) from++
  let end = 0
  while (end < shortest - from && old.charCodeAt(old.length - 1 - end) === text.charCodeAt(text.length - 1 - end)) end++
  return { from, to: old.length - end, insert: text.slice(from, text.length - end) }
}

/** Where a position goes in a change. Inside the changed text it keeps its line number and column. */
export function positionAfter(old: Text, now: Text, { from, to }: Change, position: number): number {
  if (position <= from) return position
  if (position >= to) return position + now.length - old.length
  const line = old.lineAt(position)
  const same = now.line(Math.min(line.number, now.lines))
  return Math.min(same.from + position - line.from, same.to)
}

function toText(text: string): Text {
  return Text.of(text.split('\n'))
}
