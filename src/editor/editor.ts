import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState, Prec, Text, type Extension, type StateCommand } from '@codemirror/state'
import { drawSelection, EditorView, keymap } from '@codemirror/view'
import { insertLink, reedKeymap, textStart, toggleHeading, toggleStyle } from './commands.ts'
import { reedMarkdown } from './language.ts'
import { markdownStyle } from './markdownStyle.ts'
import { preview, redrawPreview } from './preview/index.ts'
import { headingPosition } from './preview/links.ts'

export type EditorCommand =
  | 'undo'
  | 'redo'
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'code'
  | 'link'
  | `heading${1 | 2 | 3 | 4 | 5 | 6}`

export interface EditorOptions {
  parent: HTMLElement
  /** Called after every edit. `dirty` is whether the text differs from the saved text. */
  onEdit(dirty: boolean): void
  /** Called for a link to something outside this document. */
  onOpenLink(target: string): void
  /** Turns an image's address into one the page may load, or null if it may not. */
  imageUrl(source: string): string | null
}

/** The Markdown editor. It knows nothing about files or the app around it. */
export interface MarkdownEditor {
  /** Shows a document and forgets the undo history of the previous one. */
  show(text: string, savedText: string): void
  text(): string
  /** Records what is now saved and returns whether the current text differs from it. */
  markSaved(text: string): boolean
  run(command: EditorCommand): void
  /** Looks up images again, after the document moved to another folder. */
  refreshImages(): void
  focus(): void
}

export function createEditor({ parent, onEdit, onOpenLink, imageUrl }: EditorOptions): MarkdownEditor {
  let saved = Text.empty
  const isDirty = (): boolean => !view.state.doc.eq(saved)

  const openLink = (target: string): void => {
    if (!target.startsWith('#')) return onOpenLink(target)
    const position = headingPosition(view.state, target)
    if (position === null) return
    view.dispatch({
      selection: { anchor: textStart(view.state, position) },
      effects: EditorView.scrollIntoView(position, { y: 'start', yMargin: 24 }),
    })
    view.focus()
  }

  const extensions: Extension = [
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    // Before the keys CodeMirror provides for the same purpose.
    Prec.highest(keymap.of([...reedKeymap])),
    reedMarkdown,
    syntaxHighlighting(markdownStyle),
    preview({ imageUrl }, openLink),
    EditorView.contentAttributes.of({ 'aria-label': 'Document' }),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onEdit(isDirty())
    }),
  ]
  const view = new EditorView({ parent, state: EditorState.create({ extensions }) })

  const commands: Record<EditorCommand, StateCommand> = {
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
  }

  return {
    show(text, savedText) {
      saved = toText(savedText)
      const state = EditorState.create({ doc: toText(text), extensions })
      // Start in the text, so that the first line does not open with its markers showing.
      view.setState(state.update({ selection: { anchor: textStart(state, 0) } }).state)
      view.scrollDOM.scrollTop = 0
    },
    text: () => view.state.doc.toString(),
    markSaved(text) {
      saved = toText(text)
      return isDirty()
    },
    run(command) {
      commands[command](view)
      view.focus()
    },
    refreshImages: () => view.dispatch({ effects: redrawPreview.of(null) }),
    focus: () => view.focus(),
  }
}

function toText(text: string): Text {
  return Text.of(text.split('\n'))
}
