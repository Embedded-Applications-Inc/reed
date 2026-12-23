import { syntaxTree } from '@codemirror/language'
import { StateEffect, type EditorState, type Extension } from '@codemirror/state'
import { EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { previewDecorations, type PreviewOptions } from './decorations.ts'
import { linkTarget } from './links.ts'

export type { PreviewOptions }

/** Draws everything again, for example when images may be found in another folder. */
export const redrawPreview = StateEffect.define<null>()

/** Shows Markdown as it will look, with the source appearing around the cursor. */
export function preview(options: PreviewOptions, openLink: (target: string) => void): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      #ends: readonly number[]
      /** While the mouse button is down the text stays put, so a drag selects what the pointer is on. */
      #held = false
      readonly #view: EditorView
      readonly #release = (): void => {
        if (!this.#held) return
        this.#held = false
        this.#view.dispatch({ effects: redrawPreview.of(null) })
      }

      constructor(view: EditorView) {
        this.#view = view
        this.#ends = selectionEnds(view.state)
        this.decorations = this.#draw(view)
        window.addEventListener('mouseup', this.#release)
        window.addEventListener('blur', this.#release)
      }

      hold(): void {
        this.#held = true
      }

      update(update: ViewUpdate): void {
        const redraw = update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(redrawPreview)))
        const moved = update.docChanged || (update.selectionSet && !this.#held) || redraw
        if (moved) this.#ends = selectionEnds(update.state)
        if (moved || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
          this.decorations = this.#draw(update.view)
        }
      }

      destroy(): void {
        window.removeEventListener('mouseup', this.#release)
        window.removeEventListener('blur', this.#release)
      }

      #draw(view: EditorView): DecorationSet {
        return previewDecorations(view.state, view.visibleRanges, this.#ends, options)
      }
    },
    {
      decorations: (value) => value.decorations,
      eventHandlers: {
        mousedown(event, view) {
          if (event.button !== 0) return false
          if ((event.ctrlKey || event.metaKey) && event.target instanceof Element && event.target.closest('.reed-link')) {
            const position = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.posAtDOM(event.target)
            const target = linkAt(view.state, position)
            if (target !== null) {
              event.preventDefault()
              openLink(target)
              return true
            }
          }
          this.hold()
          return false
        },
      },
    },
  )
  return plugin
}

/** The address of the link at a position, or null. */
export function linkAt(state: EditorState, position: number): string | null {
  for (const side of [1, -1] as const) {
    for (let node = syntaxTree(state).resolveInner(position, side); node.parent; node = node.parent) {
      if (['Link', 'Autolink', 'URL'].includes(node.name) && node.parent.name !== 'Link' && node.parent.name !== 'Autolink') {
        const target = linkTarget(state, node)
        if (target !== null) return target
      }
    }
  }
  return null
}

function selectionEnds(state: EditorState): number[] {
  return state.selection.ranges.flatMap((range) => (range.empty ? [range.head] : [range.anchor, range.head]))
}
