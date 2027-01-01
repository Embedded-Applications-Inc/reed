import type { FileHost, LoadedDocument } from '../shared/fileHost.ts'
import { defaultFormat } from '../shared/textFormat.ts'

/*
 * Lets the editor run in an ordinary browser, to try typing on a phone.
 * It opens no files: there is one practice document, kept in the browser.
 */

const KEY = 'reed-trial'
const PRACTICE = `# Reed on a phone

Try typing here. Tap into **bold words**, *slanted ones* and \`code\` to see their source, then tap away.

## Things to try

- [ ] Tap this box
- [ ] Press Enter at the end of this line to add another
- Select a few words by holding down, then drag the handles
- Put the cursor right after **this**, and press backspace a few times
- Use autocorrect and swipe typing, if you normally do

> Does the text jump around while you type?

\`\`\`js
const answer = 6 * 7
\`\`\`

Tap this formula, $\\frac{a}{b}$, and the diagram:

\`\`\`mermaid
flowchart LR
  Tap --> Edit --> Done
\`\`\`

A [link](https://example.com) and a line to finish on.
`

const format = defaultFormat('web')
const imageBase = 'missing-image:'

const keep = (text: string): void => {
  try {
    localStorage.setItem(KEY, text)
  } catch {
    // Private browsing may not allow it. The text then lasts until the page closes.
  }
}

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

const save: FileHost['save'] = async (text) => {
  keep(text)
  return { status: 'saved', name: 'Practice', format, imageBase }
}

const host: FileHost = {
  async load(): Promise<LoadedDocument> {
    return {
      name: 'Practice',
      text: read() ?? PRACTICE,
      savedText: PRACTICE,
      format,
      recovered: false,
      imageBase,
      place: null,
      reloaded: false,
      trail: { names: ['Practice'], current: 0 },
    }
  },
  onDocument: () => undefined,
  onCommand: () => undefined,
  onConflict: () => undefined,
  save,
  saveAs: save,
  exportAs: async () => ({ status: 'cancelled' }),
  print: async () => ({ status: 'cancelled' }),
  openDropped: () => undefined,
  openLink: (target) => {
    if (/^https?:/i.test(target)) window.open(target, '_blank', 'noopener')
  },
  go: () => undefined,
  leave: () => undefined,
  setDirty: () => undefined,
  keepRecoveryCopy: keep,
  close: () => undefined,
}

window.reedHost = host
