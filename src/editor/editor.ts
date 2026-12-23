import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState, Text, type Extension } from '@codemirror/state'
import { drawSelection, EditorView, keymap } from '@codemirror/view'
import { markdownStyle } from './markdownStyle.ts'

export interface EditorOptions {
  parent: HTMLElement
  /** Called after every edit. `dirty` is whether the text differs from the saved text. */
  onEdit(dirty: boolean): void
}

/** The Markdown editor. It knows nothing about files or the app around it. */
export interface MarkdownEditor {
  /** Shows a document and forgets the undo history of the previous one. */
  show(text: string, savedText: string): void
  text(): string
  /** Records what is now saved and returns whether the current text differs from it. */
  markSaved(text: string): boolean
  undo(): void
  redo(): void
  focus(): void
}

export function createEditor({ parent, onEdit }: EditorOptions): MarkdownEditor {
  let saved = Text.empty
  const isDirty = (): boolean => !view.state.doc.eq(saved)

  const extensions: Extension = [
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    markdown({ base: markdownLanguage }),
    syntaxHighlighting(markdownStyle),
    EditorView.contentAttributes.of({ 'aria-label': 'Document' }),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onEdit(isDirty())
    }),
  ]
  const view = new EditorView({ parent, state: EditorState.create({ extensions }) })

  return {
    show(text, savedText) {
      saved = toText(savedText)
      view.setState(EditorState.create({ doc: toText(text), extensions }))
      view.scrollDOM.scrollTop = 0
    },
    text: () => view.state.doc.toString(),
    markSaved(text) {
      saved = toText(text)
      return isDirty()
    },
    undo: () => void undo(view),
    redo: () => void redo(view),
    focus: () => view.focus(),
  }
}

function toText(text: string): Text {
  return Text.of(text.split('\n'))
}
