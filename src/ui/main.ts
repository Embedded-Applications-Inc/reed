import 'katex/dist/katex.min.css'
import { createEditor } from '../editor/editor.ts'
import { imageUrl } from '../shared/images.ts'
import type { ExportKind, FileHost, HostCommand, LoadedDocument, SaveResult } from '../shared/fileHost.ts'
import type { TextFormat } from '../shared/textFormat.ts'
import { countWords } from '../shared/wordCount.ts'
import { OutlinePanel } from './outlinePanel.ts'
import { TrailBar } from './trailBar.ts'

declare global {
  interface Window {
    reedHost: FileHost
  }
}

const RECOVERY_DELAY = 1000
/** How long the outline and word count wait for a pause in typing. */
const DETAILS_DELAY = 200
const LINE_ENDING_NAMES = { lf: 'LF', crlf: 'CRLF', cr: 'CR' }

const host = window.reedHost
const element = (id: string): HTMLElement => {
  const found = document.getElementById(id)
  if (!found) throw new Error(`Missing #${id}`)
  return found
}
const notice = element('notice')
const noticeText = element('notice-text')
const saveState = element('save-state')
const lineEnding = element('line-ending')
const words = element('words')
const sourceView = element('source-view')

let dirty = false
let imageBase = ''
let documentName = ''
let recoveryTimer: number | undefined
let detailsTimer: number | undefined

const editor = createEditor({
  parent: element('editor'),
  onEdit(nowDirty) {
    setDirty(nowDirty)
    scheduleRecoveryCopy()
  },
  onUpdate: scheduleDetails,
  onOpenLink: (target, otherWindow) => host.openLink(target, otherWindow, editor.place()),
  imageUrl: (source) => imageUrl(imageBase, source),
})

const outline = new OutlinePanel(element('outline'), (item) => {
  // On a narrow page the outline covers the text.
  if (matchMedia('(max-width: 700px)').matches) outline.toggle()
  editor.goTo(item.position)
})

const goAlongTrail = (steps: number): void => host.go(steps, editor.place())
const trail = new TrailBar(element('trail'), goAlongTrail)

function scheduleDetails(): void {
  clearTimeout(detailsTimer)
  detailsTimer = window.setTimeout(showDetails, DETAILS_DELAY)
}

function showDetails(): void {
  sourceView.hidden = !editor.isSourceView()
  const all = countWords(editor.text())
  const selected = editor.selectedText()
  const total = `${all.toLocaleString()} ${all === 1 ? 'word' : 'words'}`
  words.textContent = selected === '' ? total : `${countWords(selected).toLocaleString()} of ${total}`
  if (outline.isOpen) {
    const { items, current } = editor.outline()
    outline.show(items, current)
  }
}

function setDirty(nowDirty: boolean): void {
  if (nowDirty !== dirty) host.setDirty(nowDirty)
  dirty = nowDirty
  saveState.textContent = dirty ? 'Unsaved changes' : ''
}

function scheduleRecoveryCopy(): void {
  if (!dirty) {
    clearTimeout(recoveryTimer)
    recoveryTimer = undefined
    return
  }
  // Not restarted by later edits, so a copy is made even during steady typing.
  recoveryTimer ??= window.setTimeout(() => {
    recoveryTimer = undefined
    if (dirty) host.keepRecoveryCopy(editor.text())
  }, RECOVERY_DELAY)
}

function showNotice(text: string | null): void {
  noticeText.textContent = text
  notice.hidden = text === null
}

function showFormat(format: TextFormat): void {
  lineEnding.textContent = LINE_ENDING_NAMES[format.lineEnding] + (format.mixedLineEndings ? ' (mixed)' : '')
}

function showDocument(loaded: LoadedDocument): void {
  imageBase = loaded.imageBase
  documentName = loaded.name
  if (loaded.reloaded) {
    editor.update(loaded.text)
    editor.refreshImages()
  } else editor.show(loaded.text, loaded.savedText, loaded.place)
  trail.show(loaded.trail)
  dirty = loaded.text !== loaded.savedText
  host.setDirty(dirty)
  setDirty(dirty)
  scheduleRecoveryCopy()
  showFormat(loaded.format)
  const kind = LINE_ENDING_NAMES[loaded.format.lineEnding]
  if (loaded.recovered) showNotice('Reed closed before these changes were saved. They have been brought back, but are not saved yet.')
  else if (loaded.format.mixedLineEndings) showNotice(`This file mixes line endings. If you edit and save it, every line will use ${kind}.`)
  else showNotice(null)
  if (loaded.reloaded) saveState.textContent = 'Updated from disk'
  else editor.focus()
}

async function save(chooseName: boolean): Promise<SaveResult> {
  const text = editor.text()
  const result = await (chooseName ? host.saveAs(text) : host.save(text))
  if (result.status === 'saved') {
    // Typing may have continued while the file was being written.
    const stillDirty = editor.markSaved(text)
    dirty = stillDirty
    host.setDirty(stillDirty)
    setDirty(stillDirty)
    scheduleRecoveryCopy()
    showFormat(result.format)
    documentName = result.name
    trail.rename(result.name)
    if (result.imageBase !== imageBase) {
      imageBase = result.imageBase
      editor.refreshImages()
    }
    if (!result.format.mixedLineEndings) showNotice(null)
    if (!stillDirty) saveState.textContent = 'Saved'
  }
  return result
}

let exporting = false

async function exportAs(kind: ExportKind | 'print'): Promise<void> {
  if (exporting) return
  exporting = true
  saveState.textContent = kind === 'print' ? 'Printing…' : 'Exporting…'
  let done: string | null = null
  try {
    const { exportPage } = await import('../editor/export/page.ts')
    const { html, mistakes } = await exportPage(editor.text(), {
      name: documentName,
      imageUrl: (source) => imageUrl(imageBase, source),
      forPaper: kind !== 'html',
    })
    const result = await (kind === 'print' ? host.print(html) : host.exportAs(kind, html))
    if (result.status === 'saved' || result.status === 'printed') {
      done = result.status === 'saved' ? `Exported ${result.name}` : 'Sent to the printer'
      const problems = [
        mistakes > 0 && count(mistakes, 'formula or diagram has a mistake, so its source is shown.', 'formulas or diagrams have mistakes, so their source is shown.'),
        result.missing > 0 && count(result.missing, 'image was not found.', 'images were not found.'),
      ].filter((problem) => problem !== false)
      if (problems.length > 0) showNotice(`${done}. ${problems.join(' ')}`)
    }
  } catch (error) {
    console.error(error)
    showNotice(`Reed could not ${kind === 'print' ? 'print' : 'export'} this document.`)
  } finally {
    exporting = false
    saveState.textContent = done ?? (dirty ? 'Unsaved changes' : '')
  }
}

const count = (number: number, one: string, many: string): string => `${number} ${number === 1 ? one : many}`

host.onDocument(showDocument)
host.onConflict(() =>
  showNotice('Another program changed this file. Your unsaved changes are still here. To see the new version instead, choose File > Reload from Disk.'),
)

function run(command: HostCommand): void {
  switch (command) {
    case 'save':
      return void save(false)
    case 'saveAs':
      return void save(true)
    case 'saveAndClose':
      return void save(false).then((result) => {
        if (result.status === 'saved') host.close()
      })
    case 'saveAndLeave':
      return void save(false).then(
        (result) => host.leave(result.status === 'saved'),
        () => host.leave(false),
      )
    case 'exportHtml':
      return void exportAs('html')
    case 'exportPdf':
      return void exportAs('pdf')
    case 'print':
      return void exportAs('print')
    case 'back':
      return goAlongTrail(-1)
    case 'forward':
      return goAlongTrail(1)
    case 'outline':
      outline.toggle()
      return showDetails()
    default:
      return editor.run(command)
  }
}
host.onCommand(run)

// Alt with an arrow moves by a word there.
const isMac = /Mac/.test(navigator.platform)

function trailCommand(event: KeyboardEvent): HostCommand | null {
  if (event.shiftKey || event.ctrlKey || event.altKey === isMac || event.metaKey !== isMac) return null
  if (event.key === (isMac ? '[' : 'ArrowLeft')) return 'back'
  return event.key === (isMac ? ']' : 'ArrowRight') ? 'forward' : null
}

/** Keys that work wherever the cursor is, also in the search field and the outline. */
function commandFor(event: KeyboardEvent): HostCommand | null {
  const alongTrail = trailCommand(event)
  if (alongTrail) return alongTrail
  if (event.key === 'F3') return event.shiftKey ? 'findPrevious' : 'findNext'
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null
  if (event.key === '/') return 'sourceView'
  const key = event.key.toLowerCase()
  if (event.shiftKey) return key === 'o' ? 'outline' : null
  return key === 'f' ? 'find' : key === 'h' ? 'replace' : null
}
// Before the editor, which has other uses for some of them.
window.addEventListener('keydown', (event) => {
  const command = commandFor(event)
  if (!command) return
  event.preventDefault()
  event.stopPropagation()
  run(command)
}, true)
// The back and forward buttons that some mice have.
window.addEventListener('mouseup', (event) => {
  if (event.button !== 3 && event.button !== 4) return
  event.preventDefault()
  goAlongTrail(event.button === 3 ? -1 : 1)
})
element('notice-close').addEventListener('click', () => {
  showNotice(null)
  editor.focus()
})

// Caught before the editor sees them, because it would insert the file's text instead of opening it.
const hasFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false
window.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}, true)
window.addEventListener('drop', (event) => {
  if (!hasFiles(event)) return
  event.preventDefault()
  event.stopPropagation()
  host.openDropped([...(event.dataTransfer?.files ?? [])])
}, true)

showDocument(await host.load())
