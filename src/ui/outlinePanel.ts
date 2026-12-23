import type { OutlineItem } from '../editor/outline.ts'

const REMEMBERED = 'reed-outline'

/** The list of headings beside the document. */
export class OutlinePanel {
  readonly #element: HTMLElement
  readonly #list: HTMLElement
  readonly #empty: HTMLElement
  readonly #choose: (item: OutlineItem) => void
  #shown = ''

  constructor(element: HTMLElement, choose: (item: OutlineItem) => void) {
    this.#element = element
    this.#choose = choose
    this.#list = document.createElement('ol')
    this.#empty = document.createElement('p')
    this.#empty.textContent = 'Headings will show here.'
    element.append(this.#empty, this.#list)
    element.hidden = !wasOpen()
  }

  get isOpen(): boolean {
    return !this.#element.hidden
  }

  toggle(): void {
    this.#element.hidden = this.isOpen
    try {
      localStorage.setItem(REMEMBERED, this.isOpen ? 'open' : 'closed')
    } catch {
      // It then starts closed next time.
    }
  }

  /** `current` is the heading the cursor is under, or -1. */
  show(items: readonly OutlineItem[], current: number): void {
    // Positions change with every edit above a heading, and are looked up again when one is chosen.
    const key = JSON.stringify(items.map(({ level, text }) => [level, text]))
    if (key !== this.#shown) {
      this.#shown = key
      const top = Math.min(...items.map(({ level }) => level))
      this.#list.replaceChildren(...items.map((item) => this.#entry(item, item.level - top)))
      this.#empty.hidden = items.length > 0
    }
    items.forEach((item, index) => {
      const button = this.#list.children[index]?.firstElementChild as HTMLButtonElement
      button.onclick = () => this.#choose(item)
      if (index !== current) button.removeAttribute('aria-current')
      else if (!button.hasAttribute('aria-current')) {
        button.setAttribute('aria-current', 'true')
        button.scrollIntoView({ block: 'nearest' })
      }
    })
  }

  #entry(item: OutlineItem, depth: number): HTMLElement {
    const entry = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = item.text
    button.title = item.text
    button.style.setProperty('--depth', String(depth))
    entry.append(button)
    return entry
  }
}

function wasOpen(): boolean {
  try {
    return localStorage.getItem(REMEMBERED) === 'open'
  } catch {
    return false
  }
}
