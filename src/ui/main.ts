import 'katex/dist/katex.min.css'
import { createEditor } from '../editor/editor.ts'
import { imageUrl } from '../shared/images.ts'
import type { FileHost, LoadedDocument, SaveResult } from '../shared/fileHost.ts'
import type { TextFormat } from '../shared/textFormat.ts'

declare global {
  interface Window {
    reedHost: FileHost
  }
}

const RECOVERY_DELAY = 1000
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

let dirty = false
let imageBase = ''
let recoveryTimer: number | undefined

const editor = createEditor({
  parent: element('editor'),
  onEdit(nowDirty) {
    setDirty(nowDirty)
    scheduleRecoveryCopy()
  },
  onOpenLink: (target) => host.openLink(target),
  imageUrl: (source) => imageUrl(imageBase, source),
})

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
  editor.show(loaded.text, loaded.savedText)
  dirty = loaded.text !== loaded.savedText
  host.setDirty(dirty)
  setDirty(dirty)
  scheduleRecoveryCopy()
  showFormat(loaded.format)
  const kind = LINE_ENDING_NAMES[loaded.format.lineEnding]
  if (loaded.recovered) showNotice('Reed closed before these changes were saved. They have been brought back, but are not saved yet.')
  else if (loaded.format.mixedLineEndings) showNotice(`This file mixes line endings. If you edit and save it, every line will use ${kind}.`)
  else showNotice(null)
  editor.focus()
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
    if (result.imageBase !== imageBase) {
      imageBase = result.imageBase
      editor.refreshImages()
    }
    if (!result.format.mixedLineEndings) showNotice(null)
    if (!stillDirty) saveState.textContent = 'Saved'
  }
  return result
}

host.onDocument(showDocument)
host.onCommand((command) => {
  switch (command) {
    case 'save':
      return void save(false)
    case 'saveAs':
      return void save(true)
    case 'saveAndClose':
      return void save(false).then((result) => {
        if (result.status === 'saved') host.close()
      })
    default:
      return editor.run(command)
  }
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
