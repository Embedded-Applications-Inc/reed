import type { TrailView } from '../shared/fileHost.ts'

/** The documents the reader went through by following links. Each name goes there. Hidden while there is only one. */
export class TrailBar {
  readonly #element: HTMLElement
  readonly #onChoose: (steps: number) => void
  #trail: TrailView = { names: [], current: 0 }

  constructor(element: HTMLElement, onChoose: (steps: number) => void) {
    this.#element = element
    this.#onChoose = onChoose
  }

  show(trail: TrailView): void {
    this.#trail = trail
    this.#element.hidden = trail.names.length < 2
    const list = document.createElement('ol')
    list.append(
      ...trail.names.map((name, index) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = name
        if (index === trail.current) button.setAttribute('aria-current', 'page')
        else button.addEventListener('click', () => this.#onChoose(index - trail.current))
        const item = document.createElement('li')
        item.append(button)
        return item
      }),
    )
    this.#element.replaceChildren(list)
    list.children[trail.current]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  /** The current document was saved under another name. */
  rename(name: string): void {
    const { names, current } = this.#trail
    // A name with its folder in front still ends in the file's name.
    if (names[current] === undefined || names[current].split('/').at(-1) === name) return
    this.show({ names: names.with(current, name), current })
  }
}
