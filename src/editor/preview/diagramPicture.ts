const REMOVED = 'script, foreignObject, iframe, object, embed, audio, video, link, meta, animate, set, animateTransform, animateMotion'

/**
 * Turns a drawn diagram into something safe to put in the page. The text of a diagram can come
 * from anyone, so its images follow the same rules as images in a document, its links open only
 * when the editor is asked to, and nothing in it can run or load anything else.
 */
export function diagramPicture(svg: string, imageUrl: (source: string) => string | null): Element | null {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = parsed.documentElement
  if (root.localName !== 'svg' || parsed.querySelector('parsererror')) return null
  for (const element of root.querySelectorAll(REMOVED)) element.remove()
  for (const element of [root, ...root.querySelectorAll('*')]) {
    const name = element.localName
    const address = element.getAttribute('href') ?? element.getAttribute('xlink:href')
    for (const attribute of [...element.attributes]) {
      const isAddress = attribute.localName === 'href' || attribute.localName === 'src'
      if (attribute.name.startsWith('on') || isAddress || loadsSomething(attribute.value)) element.removeAttributeNode(attribute)
    }
    if (name === 'style' && loadsSomething(element.textContent ?? '')) element.remove()
    if (address === null) continue
    if (name === 'a') {
      element.setAttribute('data-link', address)
      const title = parsed.createElementNS('http://www.w3.org/2000/svg', 'title')
      title.textContent = `${address}\nCtrl+click to open`
      element.prepend(title)
    } else if (name === 'image') {
      const allowed = imageUrl(address)
      if (allowed !== null) element.setAttribute('href', allowed)
    } else if (address.startsWith('#')) element.setAttribute('href', address)
  }
  return document.importNode(root, true)
}

/** Whether CSS refers to anything outside the picture. A backslash could be hiding such a reference. */
function loadsSomething(css: string): boolean {
  return /url\(\s*(?!['"]?#)|image-set\(|@import/i.test(css) || (css.includes('\\') && /\(/.test(css))
}
