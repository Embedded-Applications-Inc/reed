import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search'
import type { EditorState, Extension } from '@codemirror/state'
import { EditorView, type Panel, type ViewUpdate } from '@codemirror/view'

/** Counting stops here, so that searching a long document for a letter stays quick. */
const MOST = 2000

/**
 * Find and replace. It works on the Markdown text, so it also finds what is hidden or inside
 * something drawn. Selecting a match puts the cursor there, which makes the source show.
 */
export const reedSearch: Extension = search({
  top: true,
  literal: true,
  createPanel: (view) => new SearchPanel(view),
  scrollToMatch: (range) => EditorView.scrollIntoView(range, { y: 'center' }),
})

export function openSearch(view: EditorView, withReplace: boolean): void {
  openSearchPanel(view)
  const panel = panels.get(view)
  if (withReplace) panel?.showReplace()
  panel?.focus()
}

export { findNext, findPrevious }

const panels = new WeakMap<EditorView, SearchPanel>()

class SearchPanel implements Panel {
  readonly dom: HTMLElement
  readonly top = true
  readonly #view: EditorView
  readonly #find = field('Find')
  readonly #replacement = field('Replace with')
  readonly #count = document.createElement('span')
  readonly #replaceRow = row()
  readonly #matchCase = toggle('Aa', 'Match case', () => this.#commit())
  readonly #pattern = toggle('.*', 'Regular expression', () => this.#commit())
  /** Where the search began. Typing more of a word looks again from here. */
  readonly #origin: number

  constructor(view: EditorView) {
    this.#view = view
    this.#origin = view.state.selection.main.from
    panels.set(view, this)

    this.#find.setAttribute('main-field', 'true')
    this.#count.className = 'reed-search-count'
    this.#count.setAttribute('role', 'status')
    const findRow = row(
      this.#find,
      this.#matchCase,
      this.#pattern,
      this.#count,
      button('Previous', () => findPrevious(view)),
      button('Next', () => findNext(view)),
      button('Close', () => this.#close()),
    )
    this.#replaceRow.append(
      this.#replacement,
      button('Replace', () => replaceNext(view)),
      button('Replace all', () => replaceAll(view)),
    )
    this.#replaceRow.hidden = true
    this.dom = document.createElement('div')
    this.dom.className = 'reed-search'
    this.dom.setAttribute('role', 'search')
    this.dom.append(findRow, this.#replaceRow)

    this.#find.addEventListener('input', () => this.#commit())
    this.#replacement.addEventListener('input', () => this.#commit())
    this.dom.addEventListener('keydown', (event) => this.#onKey(event))
    this.#show(getSearchQuery(view.state))
    this.#updateCount(view.state)
  }

  showReplace(): void {
    this.#replaceRow.hidden = false
  }

  focus(): void {
    this.#find.focus()
    this.#find.select()
  }

  update(update: ViewUpdate): void {
    let changed = update.docChanged || update.selectionSet
    for (const transaction of update.transactions) {
      for (const effect of transaction.effects) {
        if (!effect.is(setSearchQuery)) continue
        this.#show(effect.value)
        changed = true
      }
    }
    if (changed) this.#updateCount(update.state)
  }

  #onKey(event: KeyboardEvent): void {
    if (event.isComposing) return
    if (event.key === 'Escape') this.#close()
    else if (event.key === 'Enter' && event.target === this.#find) (event.shiftKey ? findPrevious : findNext)(this.#view)
    else if (event.key === 'Enter' && event.target === this.#replacement) replaceNext(this.#view)
    else return
    event.preventDefault()
  }

  #close(): void {
    closeSearchPanel(this.#view)
    this.#view.focus()
  }

  #show(query: SearchQuery): void {
    if (this.#find.value !== query.search) this.#find.value = query.search
    if (this.#replacement.value !== query.replace) this.#replacement.value = query.replace
    press(this.#matchCase, query.caseSensitive)
    press(this.#pattern, query.regexp)
  }

  #commit(): void {
    const regexp = isPressed(this.#pattern)
    const query = new SearchQuery({
      search: this.#find.value,
      replace: this.#replacement.value,
      caseSensitive: isPressed(this.#matchCase),
      regexp,
      // Only in a regular expression does `\n` mean a new line.
      literal: !regexp,
    })
    const { state } = this.#view
    const before = getSearchQuery(state)
    if (query.eq(before)) return
    const looksForSame = query.search === before.search && query.caseSensitive === before.caseSensitive && query.regexp === before.regexp
    const match = looksForSame || !query.valid ? null : firstMatch(state, query, this.#origin)
    this.#view.dispatch({
      effects: match ? [setSearchQuery.of(query), EditorView.scrollIntoView(match.from, { y: 'center' })] : setSearchQuery.of(query),
      ...(match ? { selection: { anchor: match.from, head: match.to } } : {}),
    })
  }

  #updateCount(state: EditorState): void {
    const query = getSearchQuery(state)
    this.#find.classList.toggle('reed-search-none', false)
    if (query.search === '') this.#count.textContent = ''
    else if (!query.valid) this.#count.textContent = 'Not a valid expression'
    else {
      const { total, current, more } = countMatches(state, query)
      this.#find.classList.toggle('reed-search-none', total === 0)
      const all = `${total.toLocaleString()}${more ? '+' : ''}`
      if (total === 0) this.#count.textContent = 'No matches'
      else if (current > 0) this.#count.textContent = `${current.toLocaleString()} of ${all}`
      else this.#count.textContent = total === 1 ? '1 match' : `${all} matches`
    }
  }
}

function firstMatch(state: EditorState, query: SearchQuery, origin: number): { from: number; to: number } | null {
  const start = Math.min(origin, state.doc.length)
  const after = query.getCursor(state, start).next()
  const found = after.done ? query.getCursor(state).next() : after
  return found.done ? null : found.value
}

/** How many matches there are, and which of them is selected, counted from 1. */
export function countMatches(state: EditorState, query: SearchQuery): { total: number; current: number; more: boolean } {
  const { from, to } = state.selection.main
  const cursor = query.getCursor(state)
  let total = 0
  let current = 0
  for (let match = cursor.next(); !match.done; match = cursor.next()) {
    if (total === MOST) return { total, current, more: true }
    total++
    if (match.value.from === from && match.value.to === to) current = total
  }
  return { total, current, more: false }
}

function row(...children: HTMLElement[]): HTMLElement {
  const element = document.createElement('div')
  element.className = 'reed-search-row'
  element.append(...children)
  return element
}

function field(name: string): HTMLInputElement {
  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = name
  input.spellcheck = false
  input.setAttribute('aria-label', name)
  return input
}

function button(name: string, act: () => void): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = name
  element.addEventListener('click', act)
  return element
}

function toggle(label: string, name: string, act: () => void): HTMLButtonElement {
  const element = button(label, () => {
    press(element, !isPressed(element))
    act()
  })
  element.title = name
  element.setAttribute('aria-label', name)
  press(element, false)
  return element
}

function press(element: HTMLElement, pressed: boolean): void {
  element.setAttribute('aria-pressed', String(pressed))
}

function isPressed(element: HTMLElement): boolean {
  return element.getAttribute('aria-pressed') === 'true'
}
