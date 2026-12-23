import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { EditorView, ViewPlugin } from '@codemirror/view'

/** Draws everything again, for example when images may be found in another folder. */
export const redrawPreview = StateEffect.define<null>()

const hold = StateEffect.define<boolean>()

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
      if (this.#view.state.field(reveal).held) this.#view.dispatch({ effects: hold.of(false) })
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

export function holdPreview(view: EditorView): void {
  view.dispatch({ effects: hold.of(true) })
}

function selectionEnds(state: EditorState): number[] {
  return state.selection.ranges.flatMap((range) => (range.empty ? [range.head] : [range.anchor, range.head]))
}
