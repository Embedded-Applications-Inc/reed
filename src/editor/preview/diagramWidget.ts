import { type EditorView, WidgetType } from '@codemirror/view'
import { diagramPicture } from './diagramPicture.ts'
import { draw, hasPicture, knownDrawing, type Drawing } from './diagrams.ts'

/** How long typing must pause before a diagram is drawn again. */
const PAUSE = 300

/** The waiting or running redraw of each diagram on the page. */
const redraws = new WeakMap<HTMLElement, { timer: number }>()

export class DiagramWidget extends WidgetType {
  readonly source: string
  readonly good: string | null
  readonly imageUrl: (source: string) => string | null
  /** Changes when images are looked for in another folder, so that they are loaded again. */
  readonly images: string | null
  readonly dark: boolean
  readonly style: string | null
  constructor(
    source: string,
    good: string | null,
    imageUrl: (source: string) => string | null,
    dark: boolean,
    style: string | null = null,
  ) {
    super()
    this.dark = dark
    this.source = source
    this.good = good
    this.imageUrl = imageUrl
    this.images = imageUrl('image')
    this.style = style
  }

  /** The same diagram, to show under its source. */
  below(quoteDepth: number, listDepth: number): DiagramWidget {
    return new DiagramWidget(this.source, this.good, this.imageUrl, this.dark, belowStyle(quoteDepth, listDepth))
  }

  override eq(other: DiagramWidget): boolean {
    if (other.source !== this.source || other.dark !== this.dark || other.style !== this.style || other.images !== this.images) return false
    // The earlier picture makes no difference once this one could be drawn.
    return other.good === this.good || hasPicture(this.source)
  }

  override toDOM(view: EditorView): HTMLElement {
    const holder = document.createElement(this.style === null ? 'span' : 'div')
    holder.className = this.style === null ? 'reed-block reed-diagram' : 'reed-block reed-diagram reed-below'
    if (this.style !== null) holder.style.cssText = this.style
    const known = knownDrawing(this.source, this.dark)
    if (known) this.#show(holder, known)
    else {
      const picture = this.#lastPicture()
      if (picture) holder.append(picture)
      else holder.append(note('reed-quiet', 'Drawing…'))
      this.#redraw(holder, view, 0)
    }
    return holder
  }

  override updateDOM(holder: HTMLElement, view: EditorView, from: this): boolean {
    if (this.style !== from.style) return false
    const known = knownDrawing(this.source, this.dark)
    if (known) {
      cancel(holder)
      this.#show(holder, known)
      view.requestMeasure()
    } else this.#redraw(holder, view, this.source === from.source ? 0 : PAUSE)
    return true
  }

  override destroy(holder: HTMLElement): void {
    cancel(holder)
  }

  #redraw(holder: HTMLElement, view: EditorView, delay: number): void {
    cancel(holder)
    const redraw = {
      timer: window.setTimeout(() => {
        void draw(this.source, this.dark).then((drawing) => {
          // Something newer may have taken its place in the meantime.
          if (redraws.get(holder) !== redraw) return
          redraws.delete(holder)
          this.#show(holder, drawing)
          view.requestMeasure()
        })
      }, delay),
    }
    redraws.set(holder, redraw)
  }

  #show(holder: HTMLElement, drawing: Drawing): void {
    if ('svg' in drawing) {
      const picture = diagramPicture(drawing.svg, this.imageUrl)
      holder.replaceChildren(picture ?? note('reed-problem', 'This diagram could not be shown.'))
      return
    }
    const picture = this.#lastPicture()
    const problem = note('reed-problem', `Diagram problem. ${drawing.problem}`)
    holder.replaceChildren(...(picture ? [picture, problem] : [problem]))
  }

  #lastPicture(): Element | null {
    if (this.good === null) return null
    const last = knownDrawing(this.good, this.dark) ?? knownDrawing(this.good, !this.dark)
    if (!last || !('svg' in last)) return null
    const picture = diagramPicture(last.svg, this.imageUrl)
    picture?.classList.add('reed-outdated')
    return picture
  }

  override get estimatedHeight(): number {
    const known = knownDrawing(this.source, this.dark)
    return known && 'svg' in known ? known.height : -1
  }

  override ignoreEvent(): boolean {
    return false
  }
}

export function belowStyle(quoteDepth: number, listDepth: number): string {
  return `--reed-quote: ${quoteDepth}; --reed-list: ${listDepth}`
}

function cancel(holder: HTMLElement): void {
  const redraw = redraws.get(holder)
  if (redraw) clearTimeout(redraw.timer)
  redraws.delete(holder)
}

function note(className: string, text: string): HTMLElement {
  const element = document.createElement('span')
  element.className = className
  element.textContent = text
  return element
}
