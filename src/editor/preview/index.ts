import { syntaxTree } from '@codemirror/language'
import type { EditorState, Extension } from '@codemirror/state'
import { EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { blockImages, darkTheme, renderedBlocks } from './blocks.ts'
import { previewDecorations, type PreviewOptions } from './decorations.ts'
import { linkTarget } from './links.ts'
import { tablePosition } from './tableWidget.ts'
import { holdPreview, redrawPreview, reveal, revealing } from './reveal.ts'

export { redrawPreview }
export type { PreviewOptions }

/** Shows Markdown as it will look, with the source appearing around the cursor. */
export function preview(options: PreviewOptions, openLink: (target: string, otherWindow: boolean) => void): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      readonly #redraw: () => void

      constructor(view: EditorView) {
        this.decorations = this.#draw(view)
        this.#redraw = () => view.dispatch({ effects: redrawPreview.of(null) })
        darkTheme?.addEventListener('change', this.#redraw)
      }

      destroy(): void {
        darkTheme?.removeEventListener('change', this.#redraw)
      }

      update(update: ViewUpdate): void {
        const redraw = update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(redrawPreview)))
        const moved = update.startState.field(reveal).ends !== update.state.field(reveal).ends
        if (moved || redraw || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
          this.decorations = this.#draw(update.view)
        }
      }

      #draw(view: EditorView): DecorationSet {
        return previewDecorations(view.state, view.visibleRanges, view.state.field(reveal).ends, options)
      }
    },
    { decorations: (value) => value.decorations },
  )
  const mouse = EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) return false
      if ((event.ctrlKey || event.metaKey) && event.target instanceof Element) {
        const target = linkUnder(view, event, event.target)
        if (target !== null) {
          event.preventDefault()
          openLink(target, event.shiftKey)
          return true
        }
      }
      holdPreview(view, event.shiftKey ? null : tablePosition(view, event))
      return false
    },
  })
  return [revealing, blockImages.of(options.imageUrl), renderedBlocks, plugin, mouse]
}

function linkUnder(view: EditorView, event: MouseEvent, element: Element): string | null {
  // Links in diagrams, tables and HTML carry their address.
  const address = element.closest('[data-link]')?.getAttribute('data-link')
  if (address) return address
  if (!element.closest('.reed-link')) return null
  return linkAt(view.state, view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.posAtDOM(element))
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
