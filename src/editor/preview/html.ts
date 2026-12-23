import { type EditorView, WidgetType } from '@codemirror/view'
import createPurifier, { type DOMPurify } from 'dompurify'
import { belowStyle } from './diagramWidget.ts'

/*
 * HTML in a document can come from anyone. Only the elements and attributes below are shown, about
 * the same as on GitHub. Images follow the rules for images in a document, and links open only when
 * the editor is asked to. HTML with anything else in it stays as text.
 */
export const TAGS = [
  'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn',
  'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li',
  'mark', 'ol', 'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'small', 'span', 'strike', 'strong', 'sub', 'summary', 'sup',
  'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'tt', 'u', 'ul', 'var', 'wbr',
]
export const ATTRIBUTES = [
  'align', 'alt', 'border', 'cellpadding', 'cellspacing', 'color', 'colspan', 'dir', 'height', 'href', 'lang', 'open', 'reversed',
  'rowspan', 'span', 'src', 'start', 'title', 'valign', 'width',
]
/** Elements that style the words of a line and can be shown around them. */
const INLINE = new Set([
  'a', 'abbr', 'b', 'cite', 'code', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strike',
  'strong', 'sub', 'sup', 'tt', 'u', 'var',
])
const EMPTY = new Set(['br', 'col', 'hr', 'img', 'wbr'])
const allowed = new Set(TAGS)

const TAG = /<(\/?)([a-z][a-z\d-]*)((?:"[^"]*"|'[^']*'|[^'"<>])*)>/gi

export interface HtmlTag {
  name: string
  closing: boolean
}

/** Reads one tag, or returns null for anything else. */
export function readTag(source: string): HtmlTag | null {
  const match = /^<(\/?)([a-z][a-z\d-]*)/i.exec(source)
  return match?.[2] ? { name: match[2].toLowerCase(), closing: match[1] === '/' } : null
}

export const isInlineTag = (name: string): boolean => INLINE.has(name)

/** Whether an element has no closing tag, such as `<br>`. */
export const isEmptyTag = (name: string): boolean => EMPTY.has(name)

export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

/** HTML without its comments, and with the tags that Reed does not show turned into text. */
export function keepAllowedTags(html: string): string {
  let kept = ''
  let position = 0
  const source = html.replace(/<!--[\s\S]*?-->/g, '')
  const text = (from: number, to: number): string => source.slice(from, to).replaceAll('<', '&lt;')
  for (const match of source.matchAll(TAG)) {
    kept += text(position, match.index)
    position = match.index + match[0].length
    kept += allowed.has(match[2]!.toLowerCase()) ? match[0] : text(match.index, position)
  }
  return kept + text(position, source.length)
}

/** Whether Reed can show this HTML by itself: all of it allowed, every element closed, and something to see. */
export function canShow(html: string): boolean {
  const open: string[] = []
  let visible = false
  const text = html.replace(/<!--[\s\S]*?-->/g, '').replace(TAG, (_tag, closing: string, tagName: string) => {
    const name = tagName.toLowerCase()
    if (!allowed.has(name)) open.push('not allowed')
    else if (name === 'img' || name === 'hr') visible = true
    else if (closing) {
      if (open.pop() !== name) open.push('not matching')
    } else if (!EMPTY.has(name)) open.push(name)
    return ''
  })
  return open.length === 0 && !/<[a-z/!?]/i.test(text) && (visible || text.trim() !== '')
}

let purifier: DOMPurify | null = null
let resolveImage: (source: string) => string | null = () => null

/** Turns HTML into elements that are safe to put in the page. */
export function safeHtml(html: string, imageUrl: (source: string) => string | null): DocumentFragment {
  if (!purifier) {
    purifier = createPurifier(window)
    // Runs before the elements reach the page, so nothing loads from an address that was not checked.
    purifier.addHook('afterSanitizeAttributes', (element) => {
      const source = element.getAttribute('src')
      element.removeAttribute('src')
      if (source !== null && element.localName === 'img') {
        const url = resolveImage(source)
        if (url !== null) element.setAttribute('src', url)
        element.setAttribute('referrerpolicy', 'no-referrer')
      }
      const address = element.getAttribute('href')
      element.removeAttribute('href')
      if (address !== null && element.localName === 'a') setLink(element, address)
    })
  }
  resolveImage = imageUrl
  const clean = purifier.sanitize(html, {
    ALLOWED_TAGS: TAGS,
    ALLOWED_ATTR: ATTRIBUTES,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  })
  return clean ?? document.createDocumentFragment()
}

/** Makes an element a link that the editor follows on Ctrl+click. */
export function setLink(element: Element, address: string): void {
  element.classList.add('reed-link')
  element.setAttribute('data-link', address)
  element.setAttribute('title', `${address}\nCtrl+click to open`)
}

/** The address in an `<a>` tag, or null. */
export function tagLink(source: string): string | null {
  const match = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(source)
  const address = match?.[1] ?? match?.[2] ?? match?.[3]
  return address ? address.replaceAll('&amp;', '&') : null
}

export class HtmlWidget extends WidgetType {
  readonly source: string
  readonly imageUrl: (source: string) => string | null
  /** Changes when images are looked for in another folder, so that they are loaded again. */
  readonly images: string | null
  /** Within a line, on lines of its own, or under its source with this style. */
  readonly place: 'line' | 'block' | { style: string }
  constructor(source: string, imageUrl: (source: string) => string | null, place: HtmlWidget['place']) {
    super()
    this.source = source
    this.imageUrl = imageUrl
    this.images = imageUrl('image')
    this.place = place
  }

  below(quoteDepth: number, listDepth: number): HtmlWidget {
    return new HtmlWidget(this.source, this.imageUrl, { style: belowStyle(quoteDepth, listDepth) })
  }

  override eq(other: HtmlWidget): boolean {
    const style = (place: HtmlWidget['place']): string => (typeof place === 'string' ? place : place.style)
    return other.source === this.source && other.images === this.images && style(other.place) === style(this.place)
  }

  override toDOM(view: EditorView): HTMLElement {
    const below = typeof this.place === 'object'
    const holder = document.createElement(below ? 'div' : 'span')
    holder.className = this.place === 'line' ? 'reed-html' : `reed-html reed-block${below ? ' reed-below' : ''}`
    if (typeof this.place === 'object') holder.style.cssText = this.place.style
    holder.append(safeHtml(this.source, this.imageUrl))
    // Pictures arriving and sections opening change the height.
    for (const type of ['load', 'error', 'toggle']) holder.addEventListener(type, () => view.requestMeasure(), true)
    return holder
  }

  /** A click on the title of a folded section opens it. */
  override ignoreEvent(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('summary') !== null
  }
}

/** A `<br>` within a line. */
export class BreakWidget extends WidgetType {
  override eq(): boolean {
    return true
  }

  override toDOM(): HTMLElement {
    const holder = document.createElement('span')
    holder.append(document.createElement('br'))
    return holder
  }

  override get lineBreaks(): number {
    return 1
  }

  override ignoreEvent(): boolean {
    return false
  }
}
