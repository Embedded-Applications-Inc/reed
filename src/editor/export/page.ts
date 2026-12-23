import createPurifier from 'dompurify'
import katex from 'katex'
import katexCss from 'katex/dist/katex.min.css?raw'
import { markdownStyle } from '../markdownStyle.ts'
import { diagramPicture } from '../preview/diagramPicture.ts'
import { draw } from '../preview/diagrams.ts'
import { ATTRIBUTES, escapeHtml, TAGS } from '../preview/html.ts'
import { safeDecode } from '../preview/links.ts'
import { MATH_OPTIONS } from '../preview/mathWidgets.ts'
import { markdownToHtml, type Drawn } from './markdownHtml.ts'
import pageCss from './page.css?raw'

export interface PageOptions {
  /** Used when the document has no heading. */
  name: string
  /** Turns an image's address into one the host can load, or null if it may not be shown. */
  imageUrl(source: string): string | null
  /** For a PDF: folded sections are open, and links to files next to the document are left out. */
  forPaper: boolean
}

export interface ExportedPage {
  html: string
  /** How many formulas and diagrams have mistakes. Their source is on the page instead. */
  mistakes: number
}

/** The page may show pictures and nothing else: no scripts, forms or frames, whatever the document holds. */
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data: https:; base-uri 'none'; form-action 'none'"

/** Makes a web page of a document. All it needs is in the one file, except images from the web. */
export async function exportPage(markdown: string, options: PageOptions): Promise<ExportedPage> {
  const { html, title, drawn } = await markdownToHtml(markdown)
  // Elements in a document that is not shown load nothing and run nothing.
  const page = document.implementation.createHTMLDocument()
  const main = page.body.appendChild(page.createElement('main'))
  main.append(clean(html, options))
  fixAnchors(main)
  for (const table of main.querySelectorAll('table')) {
    if (isCrowded(table)) table.classList.add('crowded')
  }

  let mistakes = 0
  for (const place of main.querySelectorAll('[data-reed]')) {
    const item = drawn[Number(place.getAttribute('data-reed'))]
    if (!item) continue
    place.removeAttribute('data-reed')
    if (!(await fill(place, item, options))) mistakes++
  }

  const styles = [pageCss, markdownStyle.module?.getRules() ?? '']
  if (main.querySelector('.katex')) styles.push(await mathStyles())
  const head = [
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title || options.name)}</title>`,
    `<style>\n${styles.join('\n')}</style>`,
  ]
  return { html: `<!doctype html>\n<html>\n<head>\n${head.join('\n')}\n</head>\n<body>\n${main.outerHTML}\n</body>\n</html>\n`, mistakes }
}

function clean(html: string, { imageUrl, forPaper }: PageOptions): DocumentFragment {
  const purifier = createPurifier(window)
  purifier.addHook('afterSanitizeAttributes', (element) => {
    const source = element.getAttribute('src')
    const address = element.getAttribute('href')
    element.removeAttribute('src')
    element.removeAttribute('href')
    if (element.localName === 'img') {
      const url = source === null ? null : imageUrl(source)
      if (url !== null) element.setAttribute('src', url)
      element.setAttribute('referrerpolicy', 'no-referrer')
    }
    if (element.localName === 'a' && address !== null && isSafeLink(address, forPaper)) element.setAttribute('href', address)
    if (element.localName === 'details' && forPaper) element.setAttribute('open', '')
    if (element.localName === 'input') element.setAttribute('disabled', '')
  })
  const cleaned = purifier.sanitize(html, {
    ALLOWED_TAGS: [...TAGS, 'input'],
    ALLOWED_ATTR: [...ATTRIBUTES, 'class', 'id', 'type', 'checked', 'disabled', 'data-reed'],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    // Would drop the names of headings such as "Title". It protects scripts, and the page has none.
    SANITIZE_DOM: false,
    RETURN_DOM_FRAGMENT: true,
  })
  const fragment = cleaned ?? document.createDocumentFragment()
  for (const image of fragment.querySelectorAll('img:not([src])')) {
    const note = image.ownerDocument.createElement('span')
    note.className = 'missing'
    note.textContent = `Image not shown: ${image.getAttribute('alt') || '(no description)'}`
    image.replaceWith(note)
  }
  return fragment
}

/** Web and mail addresses, places on the page, and files next to the document. */
function isSafeLink(address: string, forPaper: boolean): boolean {
  if (/^(https?:|mailto:|#)/i.test(address)) return true
  // Leading slashes could mean another computer.
  return !forPaper && !/^[/\\]|^[^/?#]*:|^[\0- ]/.test(address)
}

/** Whether a table is so wide that its words may have to be split to fit on paper. */
function isCrowded(table: HTMLTableElement): boolean {
  return [...table.rows].some((row) => row.cells.length > 7 || [...row.cells].some((cell) => /\S{45}/.test(cell.textContent)))
}

/** Links to headings work in the editor whatever their capitals, but in a browser only if they match. */
function fixAnchors(main: HTMLElement): void {
  const names = new Set([...main.querySelectorAll('[id]')].map((element) => element.id))
  for (const link of main.querySelectorAll('a[href^="#"]')) {
    const name = safeDecode(link.getAttribute('href')!.slice(1))
    if (!names.has(name) && names.has(name.toLowerCase())) link.setAttribute('href', `#${name.toLowerCase()}`)
  }
}

/** Draws a formula or diagram, or shows its source and returns false. */
async function fill(place: Element, { kind, source, block }: Drawn, { imageUrl, forPaper }: PageOptions): Promise<boolean> {
  if (kind === 'math') {
    try {
      place.innerHTML = katex.renderToString(source, { ...MATH_OPTIONS, displayMode: block })
      if (block) place.className = 'formula'
      return true
    } catch {
      // Shown as text below.
    }
  } else {
    const drawing = await draw(source, false)
    const picture = 'svg' in drawing ? diagramPicture(drawing.svg, imageUrl) : null
    if (picture) {
      for (const link of picture.querySelectorAll('[data-link]')) {
        const address = link.getAttribute('data-link') ?? ''
        link.removeAttribute('data-link')
        link.querySelector(':scope > title')?.remove()
        if (isSafeLink(address, forPaper)) link.setAttribute('href', address)
      }
      place.className = 'diagram'
      place.append(picture)
      return true
    }
  }
  const code = place.ownerDocument.createElement('code')
  code.textContent = source.replace(/^\s*\n/, '').trimEnd()
  if (block) {
    const holder = place.ownerDocument.createElement('pre')
    holder.append(code)
    place.replaceWith(holder)
  } else place.replaceWith(code)
  return false
}

const fonts = import.meta.glob<string>('../../../node_modules/katex/dist/fonts/*.woff2', { query: '?inline', import: 'default' })

/** KaTeX's styles with its fonts in them. */
async function mathStyles(): Promise<string> {
  const loaded = new Map(
    await Promise.all(Object.entries(fonts).map(async ([path, load]) => [path.slice(path.lastIndexOf('/') + 1), await load()] as const)),
  )
  return katexCss.replace(/src:url\(fonts\/([\w-]+\.woff2)\)[^}]*/g, (rule, name: string) => {
    const font = loaded.get(name)
    return font ? `src:url(${font}) format("woff2")` : rule
  })
}
