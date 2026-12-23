import { type EditorView, WidgetType } from '@codemirror/view'

/** Stands in for a hidden list marker. */
export class BulletWidget extends WidgetType {
  readonly label: string
  constructor(label: string) {
    super()
    this.label = label
  }

  override eq(other: BulletWidget): boolean {
    return other.label === this.label
  }

  override toDOM(): HTMLElement {
    const bullet = document.createElement('span')
    bullet.className = 'reed-bullet'
    bullet.textContent = this.label
    return bullet
  }

  override ignoreEvent(): boolean {
    return false
  }
}

export class TaskWidget extends WidgetType {
  readonly checked: boolean
  constructor(checked: boolean) {
    super()
    this.checked = checked
  }

  override eq(other: TaskWidget): boolean {
    return other.checked === this.checked
  }

  override toDOM(view: EditorView): HTMLElement {
    const holder = document.createElement('span')
    holder.className = 'reed-bullet reed-task'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = this.checked
    box.setAttribute('aria-label', 'Done')
    // The document decides what the box shows, so the browser must not tick it by itself.
    box.addEventListener('mousedown', (event) => event.preventDefault())
    box.addEventListener('click', (event) => {
      event.preventDefault()
      if (view.state.readOnly) return
      const line = view.state.doc.lineAt(view.posAtDOM(holder))
      const marker = /\[([ xX])\]/.exec(line.text)
      if (!marker) return
      const from = line.from + marker.index + 1
      view.dispatch({ changes: { from, to: from + 1, insert: marker[1] === ' ' ? 'x' : ' ' }, userEvent: 'input.toggle' })
    })
    holder.append(box)
    return holder
  }

  override ignoreEvent(): boolean {
    return true
  }
}

export class RuleWidget extends WidgetType {
  override eq(): boolean {
    return true
  }

  override toDOM(): HTMLElement {
    const rule = document.createElement('span')
    rule.className = 'reed-rule'
    return rule
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** The language name in the corner of a code block whose fences are hidden. */
export class LanguageWidget extends WidgetType {
  readonly language: string
  constructor(language: string) {
    super()
    this.language = language
  }

  override eq(other: LanguageWidget): boolean {
    return other.language === this.language
  }

  override toDOM(): HTMLElement {
    const label = document.createElement('span')
    label.className = 'reed-language'
    label.textContent = this.language
    return label
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** Sizes of images seen before, so that one drawn again takes its space at once and nothing jumps. */
const knownSizes = new Map<string, { width: number; height: number }>()

export class ImageWidget extends WidgetType {
  readonly url: string | null
  readonly source: string
  readonly alternative: string
  constructor(url: string | null, source: string, alternative: string) {
    super()
    this.url = url
    this.source = source
    this.alternative = alternative
  }

  override eq(other: ImageWidget): boolean {
    return other.url === this.url && other.source === this.source && other.alternative === this.alternative
  }

  override toDOM(view: EditorView): HTMLElement {
    const holder = document.createElement('span')
    holder.className = 'reed-image'
    const { url } = this
    if (url === null) {
      this.#showMissing(holder)
      return holder
    }
    const image = document.createElement('img')
    image.alt = this.alternative
    image.draggable = false
    image.referrerPolicy = 'no-referrer'
    const size = knownSizes.get(url)
    if (size) {
      image.width = size.width
      image.height = size.height
    }
    image.addEventListener('load', () => {
      knownSizes.set(url, { width: image.naturalWidth, height: image.naturalHeight })
      image.removeAttribute('width')
      image.removeAttribute('height')
      view.requestMeasure()
    })
    image.addEventListener('error', () => {
      knownSizes.delete(url)
      this.#showMissing(holder)
      view.requestMeasure()
    })
    image.src = url
    holder.append(image)
    return holder
  }

  #showMissing(holder: HTMLElement): void {
    holder.classList.add('reed-image-missing')
    holder.textContent = `Image not found: ${this.source || '(no address)'}`
  }

  override ignoreEvent(): boolean {
    return false
  }
}
