import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { app, BrowserWindow, dialog, nativeTheme, screen, type MessageBoxOptions, type Rectangle } from 'electron'
import type { ExportKind, ExportResult, HostCommand, LoadedDocument, Place, PrintResult, SaveResult } from '../../shared/fileHost.ts'
import { IMAGE_SCHEME } from './images.ts'
import { defaultFormat, encodeText, type TextFormat } from '../../shared/textFormat.ts'
import { CHANNELS } from '../channels.ts'
import { embedImages, toPdf, toPrinter } from './exporting.ts'
import { describeError, hashBytes, hashOnDisk, readDocument, watchDocument, writeSafely, type FileOnDisk } from './files.ts'
import { readJson, samePath, writeJson, type RecentFiles, type RecoveryCopy, type RecoveryStore } from './store.ts'
import { Trail, type Stop } from './trail.ts'
import { placeWindow, type Placement } from './windowPlacement.ts'

/** Another program may need a moment to finish writing a file. */
const SETTLE_TIME = 150

export const MARKDOWN_FILTERS = [
  { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd'] },
  { name: 'Text', extensions: ['txt'] },
  { name: 'All files', extensions: ['*'] },
]

const EXPORT_FILTERS = {
  html: [{ name: 'Web page', extensions: ['html'] }],
  pdf: [{ name: 'PDF', extensions: ['pdf'] }],
}

export interface WindowServices {
  dataFolder: string
  recent: RecentFiles
  recovery: RecoveryStore
  /** Another window already shows this file. */
  isOpenElsewhere(path: string, self: DocumentWindow): boolean
  onClosed(window: DocumentWindow): void
  /** The user backed out of closing, so quitting should stop too. */
  onCloseCancelled(): void
}

/** Going to another document in the same window. */
export interface Visit {
  /** Steps along the trail, or null for a link in the document. */
  steps: number | null
  /** Where the reader is in the document they are leaving. */
  place: Place
}

interface DocumentState {
  path: string | null
  text: string
  savedText: string
  format: TextFormat
  /** Hash of the file when it was last read or written, to notice changes made by other programs. */
  diskHash: string | null
  /** Original bytes of a file that cannot be rebuilt exactly from its text. */
  exactBytes: Uint8Array | null
  recovered: boolean
}

/** One window and the document in it. */
export class DocumentWindow {
  readonly window: BrowserWindow
  readonly #services: WindowServices
  #recoveryId = randomUUID() as string
  /** Names this window's folder in image addresses. New for each folder, so the page never reuses an old picture. */
  #imageToken = randomUUID() as string
  #state = blankState()
  #dirty = false
  #closeConfirmed = false
  /** The question about unsaved changes is on the screen. */
  #asking = false
  /** Told whether the page saved its text after `saveAndLeave`. */
  #onSaved: ((saved: boolean) => void) | null = null
  /** The file has changes that this window does not show, because it had unsaved ones of its own. */
  #behind = false
  #stopWatching: (() => void) | null = null
  readonly #trail = new Trail()
  #lastCrash = 0
  #placed: { asked: Rectangle; got: Rectangle } | null = null
  #turn: Promise<unknown> = Promise.resolve()

  constructor(services: WindowServices, openWindows: number) {
    this.#services = services
    const { maximized, ...bounds } = placeWindow(
      readJson(this.#placementFile),
      screen.getAllDisplays().map((display) => display.workArea),
      openWindows,
    )
    this.window = new BrowserWindow({
      ...bounds,
      minWidth: 360,
      minHeight: 240,
      show: false,
      backgroundColor: pageColour(),
      // The packed app has its icon in the program itself.
      ...(app.isPackaged ? {} : { icon: join(app.getAppPath(), 'assets/icon/reed.png') }),
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    })
    // Display scaling rounds sizes, and a new window comes out slightly larger than asked for.
    // Without this the window would grow a little every time Reed starts.
    if (isComplete(bounds)) {
      this.window.setBounds(bounds)
      this.#placed = { asked: bounds, got: this.window.getBounds() }
    }
    this.window.once('ready-to-show', () => {
      if (maximized) this.window.maximize()
      this.window.show()
    })
    this.window.on('page-title-updated', (event) => event.preventDefault())
    this.window.on('close', (event) => this.#onClose(event))
    this.window.on('closed', () => {
      this.#stopWatching?.()
      // Kept if the window went away in some other way, so the next start can offer the text again.
      if (!this.#dirty || this.#closeConfirmed) this.#services.recovery.discard(this.#recoveryId)
      this.#services.onClosed(this)
    })
    this.window.webContents.on('render-process-gone', (_event, details) => {
      if (details.reason !== 'clean-exit') void this.#onPageCrash()
    })
    this.#updateTitle()

    const devServer = process.env['ELECTRON_RENDERER_URL']
    if (!app.isPackaged && devServer) void this.window.loadURL(devServer)
    else void this.window.loadFile(join(import.meta.dirname, '../ui/index.html'))
  }

  get path(): string | null {
    return this.#state.path
  }

  /** An untouched new document, which opening a file may replace. */
  get isBlank(): boolean {
    return this.#state.path === null && !this.#dirty
  }

  get isDirty(): boolean {
    return this.#dirty
  }

  get imageToken(): string {
    return this.#imageToken
  }

  get name(): string {
    return this.#state.path === null ? 'Untitled' : basename(this.#state.path)
  }

  showFile(path: string, file: FileOnDisk): void {
    this.#replace(stateOf(path, file))
  }

  /** The document a number of steps along the trail. */
  stopAt(steps: number): Stop | undefined {
    return this.#trail.at(steps)
  }

  /** Shows another document in place of the current one, and remembers the way back. */
  visit(path: string, file: FileOnDisk, { steps, place }: Visit): void {
    const stop = steps === null ? undefined : this.#trail.at(steps)
    // The trail may have changed while the file was being read.
    const next = stop && samePath(stop.path, path) ? stop : undefined
    if (this.#state.path !== null) {
      const here = { path: this.#state.path, place }
      if (steps !== null && next) this.#trail.go(steps, here)
      else this.#trail.follow(here)
    }
    this.#replace(stateOf(path, file), next?.place)
  }

  showRecovered(copy: RecoveryCopy, file: FileOnDisk | null): void {
    this.#recoveryId = copy.id
    this.#replace({
      path: copy.path,
      text: copy.text,
      savedText: file?.text ?? '',
      format: file?.format ?? defaultFormat(process.platform),
      diskHash: copy.baseHash,
      exactBytes: null,
      recovered: true,
    })
  }

  /** The colour behind the page, seen while the window is being resized. */
  updateBackground(): void {
    this.window.setBackgroundColor(pageColour())
  }

  focus(): void {
    if (this.window.isMinimized()) this.window.restore()
    this.window.focus()
  }

  send(command: HostCommand): void {
    this.window.webContents.send(CHANNELS.command, command)
  }

  document(): LoadedDocument {
    const { text, savedText, format, recovered } = this.#state
    const trail = this.#trail.view(this.#state.path)
    return { name: this.name, text, savedText, format, recovered, imageBase: this.#imageBase, place: null, reloaded: false, trail }
  }

  setDirty(dirty: boolean): void {
    this.#dirty = dirty
    if (!dirty) {
      this.#state.text = this.#state.savedText
      this.#services.recovery.discard(this.#recoveryId)
      // The changes that were in the way are gone.
      if (this.#behind) this.#checkDisk()
    }
    this.#updateTitle()
  }

  keepRecoveryCopy(text: string): void {
    if (!this.#dirty) return
    this.#state.text = text
    try {
      this.#services.recovery.keep({ id: this.#recoveryId, path: this.#state.path, baseHash: this.#state.diskHash, text })
    } catch (error) {
      console.error('Could not keep a recovery copy', error)
    }
  }

  /** Work on the window's file runs one piece at a time, so each sees the result of the one before. */
  inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = this.#turn.then(work)
    this.#turn = result.catch(() => undefined)
    return result
  }

  save(text: string, chooseName: boolean): Promise<SaveResult> {
    return this.inTurn(() => this.#save(text, chooseName))
  }

  /** Whether another document may take the place of this one. Asks about unsaved changes. */
  async mayLeave(): Promise<boolean> {
    await this.#turn
    if (!this.#dirty) return true
    if (this.#asking) return false
    this.#asking = true
    try {
      // Again if typing went on while the file was being saved.
      while (this.#dirty) {
        const choice = await this.#askToSave()
        if (choice !== 0) return choice === 1
        const saved = await new Promise<boolean>((resolve) => {
          this.#onSaved = resolve
          this.send('saveAndLeave')
        })
        if (!saved) return false
      }
      return true
    } finally {
      this.#asking = false
      // Quitting could not go on while the question was open.
      this.#services.onCloseCancelled()
    }
  }

  /** The page's answer to `saveAndLeave`. */
  leave(saved: boolean): void {
    this.#onSaved?.(saved)
    this.#onSaved = null
  }

  /** Shows the file as it is on disk now, after asking if that would lose changes. */
  async reload(): Promise<void> {
    if (this.#state.path === null || this.#asking) return
    if (this.#dirty) {
      this.#asking = true
      const choice = await this.#ask({
        type: 'warning',
        message: `Discard your changes to “${this.name}”?`,
        detail: 'Reed will show the file as it is on disk.',
        buttons: ['Discard', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
      }).finally(() => {
        this.#asking = false
        this.#services.onCloseCancelled()
      })
      if (choice === 1) return
    }
    await this.inTurn(async () => {
      const { path } = this.#state
      if (path === null || this.window.isDestroyed()) return
      try {
        const file = await readDocument(path)
        // Pictures may have changed too, and the page asks again only for a new address.
        this.#imageToken = randomUUID()
        this.#showAgain(path, file)
      } catch (error) {
        await this.#ask({ type: 'error', message: `Reed could not reload “${this.name}”.`, detail: describeError(error) })
      }
    })
  }

  /** Shows changes that another program made to the file, unless there are unsaved ones here. */
  #checkDisk(): void {
    this.#behind = false
    void this.inTurn(async () => {
      const { path } = this.#state
      if (path === null) return
      const hash = await hashOnDisk(path)
      if (hash === null || hash === this.#state.diskHash) return
      await wait(SETTLE_TIME)
      const file = await readDocument(path)
      // If it is still being written, the next look at the disk finds it.
      if (file.hash !== hash || this.window.isDestroyed()) return
      if (this.#dirty) {
        this.#behind = true
        this.window.webContents.send(CHANNELS.conflict)
      } else this.#showAgain(path, file)
    }).catch((error: unknown) => console.error('Could not read a changed file', error))
  }

  #showAgain(path: string, file: FileOnDisk): void {
    this.#behind = false
    this.#state = stateOf(path, file)
    this.#dirty = false
    this.#updateTitle()
    this.window.webContents.send(CHANNELS.document, { ...this.document(), reloaded: true })
  }

  #watch(path: string | null): void {
    this.#stopWatching?.()
    this.#stopWatching = path === null ? null : watchDocument(path, () => this.#checkDisk())
  }

  async #save(text: string, chooseName: boolean): Promise<SaveResult> {
    try {
      let target = this.#state.path
      if (target !== null && !chooseName) {
        // Never rewrite a file that was not edited.
        if (!this.#dirty) return this.#savedResult()
        const onDisk = await hashOnDisk(target)
        if (onDisk !== null && onDisk !== this.#state.diskHash && onDisk !== hashBytes(this.#encode(text))) {
          const choice = await this.#ask({
            type: 'warning',
            message: `“${this.name}” was changed by another program.`,
            detail: 'Saving now would replace those changes with what is in this window.',
            buttons: ['Overwrite', 'Save As…', 'Cancel'],
            defaultId: 1,
            cancelId: 2,
          })
          if (choice === 2) return { status: 'cancelled' }
          if (choice === 1) target = null
        }
      }
      if (target === null || chooseName) target = await this.#chooseName()
      if (target === null) return { status: 'cancelled' }

      const bytes = this.#encode(text)
      await writeSafely(target, bytes)
      if (target !== this.#state.path) {
        this.#imageToken = randomUUID()
        this.#watch(target)
      }
      this.#behind = false
      const keepsExactBytes = bytes === this.#state.exactBytes
      this.#state = {
        path: target,
        text,
        savedText: text,
        format: keepsExactBytes ? this.#state.format : { ...this.#state.format, mixedLineEndings: false },
        diskHash: hashBytes(bytes),
        exactBytes: keepsExactBytes ? bytes : null,
        recovered: false,
      }
      this.#services.recent.add(target)
      this.#updateTitle()
      return this.#savedResult()
    } catch (error) {
      await this.#ask({ type: 'error', message: `Reed could not save “${this.name}”.`, detail: describeError(error) })
      return { status: 'failed' }
    }
  }

  async exportAs(kind: ExportKind, html: string): Promise<ExportResult> {
    let name = this.name
    try {
      const { path } = this.#state
      const suggested = path ?? name
      const { canceled, filePath } = await dialog.showSaveDialog(this.window, {
        title: 'Export',
        defaultPath: `${suggested.slice(0, suggested.length - extname(suggested).length)}.${kind}`,
        filters: EXPORT_FILTERS[kind],
      })
      if (canceled || !filePath) return { status: 'cancelled' }
      name = basename(filePath)
      const target = await realpath(filePath).catch(() => filePath)
      if ((path !== null && samePath(path, target)) || this.#services.isOpenElsewhere(target, this)) {
        await this.#ask({
          type: 'warning',
          message: `“${name}” is open in Reed.`,
          detail: 'Exporting would replace that document. Choose a different name.',
        })
        return { status: 'cancelled' }
      }
      const page = await embedImages(html, path)
      await writeSafely(filePath, kind === 'pdf' ? await toPdf(page.html) : new TextEncoder().encode(page.html))
      return { status: 'saved', name, missing: page.missing }
    } catch (error) {
      if (!this.window.isDestroyed()) {
        await this.#ask({ type: 'error', message: `Reed could not export “${name}”.`, detail: describeError(error) })
      }
      return { status: 'failed' }
    }
  }

  async print(html: string): Promise<PrintResult> {
    try {
      const page = await embedImages(html, this.#state.path)
      return (await toPrinter(page.html)) ? { status: 'printed', missing: page.missing } : { status: 'cancelled' }
    } catch (error) {
      if (!this.window.isDestroyed()) {
        await this.#ask({ type: 'error', message: `Reed could not print “${this.name}”.`, detail: describeError(error) })
      }
      return { status: 'failed' }
    }
  }

  #encode(text: string): Uint8Array {
    const { exactBytes, savedText, format } = this.#state
    return exactBytes && text === savedText ? exactBytes : encodeText(text, format)
  }

  #savedResult(): SaveResult {
    return { status: 'saved', name: this.name, format: this.#state.format, imageBase: this.#imageBase }
  }

  get #imageBase(): string {
    return `${IMAGE_SCHEME}://${this.#imageToken}/`
  }

  async #chooseName(): Promise<string | null> {
    const { canceled, filePath } = await dialog.showSaveDialog(this.window, {
      defaultPath: this.#state.path ?? 'Untitled.md',
      filters: MARKDOWN_FILTERS,
    })
    if (canceled || !filePath) return null
    // The same file can have several names, through links or short Windows names.
    if (this.#services.isOpenElsewhere(await realpath(filePath).catch(() => filePath), this)) {
      await this.#ask({
        type: 'warning',
        message: `“${basename(filePath)}” is open in another window.`,
        detail: 'Close that window first, or choose a different name.',
      })
      return null
    }
    return filePath
  }

  #replace(state: DocumentState, place: Place | null = null): void {
    this.#imageToken = randomUUID()
    this.#state = state
    this.#behind = false
    this.#watch(state.path)
    this.#dirty = state.text !== state.savedText
    this.#updateTitle()
    // Before the page has loaded nothing hears this, and the page then asks for the document itself.
    this.window.webContents.send(CHANNELS.document, { ...this.document(), place })
  }

  #onClose(event: Electron.Event): void {
    if (this.#dirty && !this.#closeConfirmed) {
      event.preventDefault()
      void this.#confirmClose()
      return
    }
    const now = this.window.getNormalBounds()
    const untouched = this.#placed !== null && sameBounds(now, this.#placed.got)
    const placement: Placement = {
      bounds: untouched && this.#placed ? this.#placed.asked : now,
      maximized: this.window.isMaximized(),
    }
    try {
      writeJson(this.#placementFile, placement)
    } catch (error) {
      console.error('Could not remember the window position', error)
    }
  }

  async #confirmClose(): Promise<void> {
    if (this.#asking) return
    this.#asking = true
    try {
      this.focus()
      const choice = await this.#askToSave()
      if (choice === 0) this.send('saveAndClose')
      else if (choice === 1) {
        this.#closeConfirmed = true
        this.window.close()
      } else this.#services.onCloseCancelled()
    } finally {
      this.#asking = false
    }
  }

  /** 0 to save, 1 to lose the changes, 2 to cancel. */
  #askToSave(): Promise<number> {
    return this.#ask({
      type: 'warning',
      message: `Save the changes to “${this.name}”?`,
      detail: 'If you don’t save, the changes will be lost.',
      buttons: ['Save', 'Don’t Save', 'Cancel'],
      defaultId: 0,
      cancelId: 2,
    })
  }

  /** Reloads the page, which brings back the last recovery copy. Asks first if it keeps happening. */
  async #onPageCrash(): Promise<void> {
    this.leave(false)
    const now = Date.now()
    const again = now - this.#lastCrash < 10_000
    this.#lastCrash = now
    if (again) {
      await this.#ask({
        type: 'error',
        message: 'This window stopped working.',
        detail: 'Reed keeps a copy of unsaved text and will try to bring it back.',
        buttons: ['Try Again'],
      })
    }
    if (!this.window.isDestroyed()) this.window.webContents.reload()
  }

  async #ask(options: MessageBoxOptions): Promise<number> {
    const { response } = await dialog.showMessageBox(this.window, { title: 'Reed', noLink: true, ...options })
    return response
  }

  #updateTitle(): void {
    this.window.setTitle(`${this.#dirty ? '• ' : ''}${this.name} – Reed`)
    this.window.setDocumentEdited(this.#dirty)
    this.window.setRepresentedFilename(this.#state.path ?? '')
  }

  get #placementFile(): string {
    return join(this.#services.dataFolder, 'window.json')
  }
}

/** The same as `--page` in the page's style sheet. */
function pageColour(): string {
  return nativeTheme.shouldUseDarkColors ? '#1e1f1c' : '#ffffff'
}

function isComplete(bounds: Partial<Rectangle>): bounds is Rectangle {
  return bounds.x !== undefined && bounds.y !== undefined && bounds.width !== undefined && bounds.height !== undefined
}

function sameBounds(a: Rectangle, b: Rectangle): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

function stateOf(path: string, file: FileOnDisk): DocumentState {
  return {
    path,
    text: file.text,
    savedText: file.text,
    format: file.format,
    diskHash: file.hash,
    exactBytes: file.format.mixedLineEndings ? file.bytes : null,
    recovered: false,
  }
}

function blankState(): DocumentState {
  return {
    path: null,
    text: '',
    savedText: '',
    format: defaultFormat(process.platform),
    diskHash: null,
    exactBytes: null,
    recovered: false,
  }
}
