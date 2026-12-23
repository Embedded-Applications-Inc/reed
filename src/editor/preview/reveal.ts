import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { EditorView, ViewPlugin } from '@codemirror/view'

/** Draws everything again, for example when images may be found in another folder. */
export const redrawPreview = StateEffect.define<null>()

const hold = StateEffect.define<boolean>()

/** Where the cursor goes if the mouse button comes up without a selection. */
const clicks = new WeakMap<EditorView, number>()

interface Reveal {
  /** Where source must show: the two ends of each selection. */
  ends: readonly number[]
  /** While the mouse button is down the text stays put, so a drag selects what the pointer is on. */
  held: boolean
}

export const reveal = StateField.define<Reveal>({
  create: (state) => ({ ends: selectionEnds(state), held: false }),
  update(value, transaction) {
    let { held } = value
    for (const effect of transaction.effects) if (effect.is(hold)) held = effect.value
    const released = value.held && !held
    if (transaction.docChanged || released || (transaction.selection !== undefined && !held)) {
      return { ends: selectionEnds(transaction.state), held }
    }
    return held === value.held ? value : { ends: value.ends, held }
  },
})

const releaseWithMouse = ViewPlugin.fromClass(
  class {
    readonly #view: EditorView
    readonly #release = (): void => {
      const view = this.#view
      const place = clicks.get(view)
      clicks.delete(view)
      if (!view.state.field(reveal).held) return
      const effects = hold.of(false)
      if (place === undefined || !view.state.selection.main.empty) view.dispatch({ effects })
      else view.dispatch({ effects, selection: { anchor: Math.min(place, view.state.doc.length) }, scrollIntoView: true, userEvent: 'select.pointer' })
    }

    constructor(view: EditorView) {
      this.#view = view
      window.addEventListener('mouseup', this.#release)
      window.addEventListener('blur', this.#release)
    }

    destroy(): void {
      window.removeEventListener('mouseup', this.#release)
      window.removeEventListener('blur', this.#release)
    }
  },
)

export const revealing: Extension = [reveal, releaseWithMouse]

/**
 * Keeps the text in place until the mouse button comes up. `place` is where a plain click on
 * something drawn puts the cursor, because the editor itself only knows where the drawing starts.
 */
export function holdPreview(view: EditorView, place: number | null): void {
  if (place === null) clicks.delete(view)
  else clicks.set(view, place)
  view.dispatch({ effects: hold.of(true) })
}

function selectionEnds(state: EditorState): number[] {
  return state.selection.ranges.flatMap((range) => (range.empty ? [range.head] : [range.anchor, range.head]))
}
