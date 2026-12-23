import { realpath } from 'node:fs/promises'
import { basename } from 'node:path'
import {
  app,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  session,
  shell,
  type BaseWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron'
import { CHANNELS } from '../channels.ts'
import { filesFromArguments } from './args.ts'
import { DocumentWindow, MARKDOWN_FILTERS, type WindowServices } from './documentWindow.ts'
import { describeError, readDocument } from './files.ts'
import { registerSchemes, serveImages } from './images.ts'
import { linkAction } from './localLinks.ts'
import { buildMenu } from './menu.ts'
import { RecentFiles, RecoveryStore, samePath, Settings } from './store.ts'

// Lets the tests, or a second copy of Reed, keep separate settings.
const dataFolderOverride = process.env['REED_DATA_DIR']
if (dataFolderOverride) app.setPath('userData', dataFolderOverride)
// Reed under development can then run next to an installed Reed, and leaves its files alone.
else if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')} (development)`)

registerSchemes()

const documents = new Set<DocumentWindow>()
const openAtStart: string[] = []
let quitting = false
let ready = false

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.setAppUserModelId('com.embeddedinc.reed')
  app.on('second-instance', (_event, argv, folder) => {
    const paths = filesFromArguments(argv, folder, app.isPackaged)
    if (!ready) openAtStart.push(...paths)
    else if (paths.length > 0) void openAll(paths)
    else newWindow()
  })
  // macOS sends files this way instead of on the command line.
  app.on('open-file', (event, path) => {
    event.preventDefault()
    if (ready) void openAll([path])
    else openAtStart.push(path)
  })
  app.on('before-quit', () => {
    quitting = true
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('activate', () => {
    if (ready && documents.size === 0) newWindow()
  })
  app.on('web-contents-created', (_event, contents) => {
    // The page never leaves Reed or opens another window.
    contents.on('will-navigate', (event) => event.preventDefault())
    contents.on('will-attach-webview', (event) => event.preventDefault())
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })
  void app.whenReady().then(start)
}

async function start(): Promise<void> {
  const dataFolder = app.getPath('userData')
  const recent = new RecentFiles(dataFolder)
  const recovery = new RecoveryStore(dataFolder)
  settings = new Settings(dataFolder)
  nativeTheme.themeSource = settings.theme
  nativeTheme.on('updated', () => {
    for (const open of documents) open.updateBackground()
  })
  services = {
    dataFolder,
    recent,
    recovery,
    isOpenElsewhere: (path, self) => {
      const other = findOpen(path)
      return other !== undefined && other !== self
    },
    onClosed: (window) => {
      documents.delete(window)
      // Closing was paused to ask about unsaved changes, so carry on with the rest.
      if (quitting) app.quit()
    },
    onCloseCancelled: () => {
      quitting = false
    },
  }

  session.defaultSession.setPermissionRequestHandler((_contents, _permission, decide) => decide(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  serveImages((token) => [...documents].find((open) => open.imageToken === token))
  listen()
  refreshMenu()

  await restoreRecovered()
  ready = true
  await openAll([...filesFromArguments(process.argv, process.cwd(), app.isPackaged), ...openAtStart])
  if (documents.size === 0) newWindow()
}

let services: WindowServices
let settings: Settings

function newWindow(): DocumentWindow {
  const created = new DocumentWindow(services, documents.size)
  documents.add(created)
  return created
}

function findOpen(path: string): DocumentWindow | undefined {
  return [...documents].find((open) => open.path !== null && samePath(open.path, path))
}

function documentIn(window: BaseWindow | undefined): DocumentWindow | undefined {
  return [...documents].find((open) => open.window === window)
}

async function openAll(paths: readonly string[], from?: DocumentWindow): Promise<void> {
  for (const path of paths) await openFile(path, from)
}

/** Shows a file in the window it is already open in, in `from` if that is untouched, or in a new window. */
async function openFile(requested: string, from?: DocumentWindow): Promise<void> {
  try {
    const path = await realpath(requested)
    const file = findOpen(path) ? null : await readDocument(path)
    // Checked again, because the file may have been opened while it was being read.
    const open = findOpen(path)
    if (open) open.focus()
    else if (file) {
      const target = from && documents.has(from) && from.isBlank ? from : newWindow()
      target.showFile(path, file)
      target.focus()
    }
    services.recent.add(path)
  } catch (error) {
    services.recent.remove(requested)
    const options = {
      type: 'error' as const,
      title: 'Reed',
      message: `Reed could not open “${basename(requested)}”.`,
      detail: describeError(error),
    }
    const parent = from && documents.has(from) ? from.window : undefined
    await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options))
  }
  refreshMenu()
}

async function openWithDialog(from: DocumentWindow | undefined): Promise<void> {
  const options = { filters: MARKDOWN_FILTERS, properties: ['openFile' as const, 'multiSelections' as const] }
  const { canceled, filePaths } = await (from ? dialog.showOpenDialog(from.window, options) : dialog.showOpenDialog(options))
  if (!canceled) await openAll(filePaths, from)
}

/** Brings back text that was not saved when Reed last stopped. */
async function restoreRecovered(): Promise<void> {
  for (const copy of services.recovery.list()) {
    const file = copy.path === null ? null : await readDocument(copy.path).catch(() => null)
    if (copy.text === (file?.text ?? '')) services.recovery.discard(copy.id)
    else newWindow().showRecovered(copy, file)
  }
}

async function followLink(target: string, from: DocumentWindow): Promise<void> {
  const action = linkAction(target, from.path)
  if (action?.open === 'web') await shell.openExternal(action.url)
  // Always in a window of its own, so a document cannot replace what is in this one.
  else if (action?.open === 'document') await openFile(action.path)
  else if (action?.open === 'folder') shell.showItemInFolder(action.path)
  else {
    await dialog.showMessageBox(from.window, {
      type: 'info',
      title: 'Reed',
      message: 'Reed cannot open this link.',
      detail: from.path === null ? `${target}\n\nSave this document first if the link is to a file next to it.` : target,
    })
  }
}

function refreshMenu(): void {
  const menu = buildMenu(
    {
      newWindow: () => void newWindow(),
      open: (window) => void openWithDialog(documentIn(window)),
      openRecent: (path, window) => void openFile(path, documentIn(window)),
      clearRecent: () => {
        services.recent.clear()
        refreshMenu()
      },
      setTheme: (theme) => {
        settings.theme = theme
        nativeTheme.themeSource = theme
        refreshMenu()
      },
      command: (command, window) => documentIn(window)?.send(command),
    },
    services.recent.paths,
    settings.theme,
  )
  Menu.setApplicationMenu(menu)
}

/** Answers the page. Only the main frame of one of Reed's own windows is heard, and what it sends is checked. */
function listen(): void {
  const sender = (event: IpcMainEvent | IpcMainInvokeEvent): DocumentWindow | undefined => {
    if (event.senderFrame === null || event.senderFrame.parent !== null) return undefined
    return [...documents].find((open) => !open.window.isDestroyed() && open.window.webContents === event.sender)
  }
  const required = (event: IpcMainInvokeEvent): DocumentWindow => {
    const found = sender(event)
    if (!found) throw new Error('Unknown sender')
    return found
  }
  const requireText = (value: unknown): string => {
    if (typeof value !== 'string') throw new TypeError('Expected text')
    return value
  }

  ipcMain.handle(CHANNELS.load, (event) => required(event).document())
  for (const [channel, chooseName] of [[CHANNELS.save, false], [CHANNELS.saveAs, true]] as const) {
    ipcMain.handle(channel, async (event, text: unknown) => {
      const result = await required(event).save(requireText(text), chooseName)
      refreshMenu()
      if (result.status !== 'saved') quitting = false
      return result
    })
  }
  ipcMain.handle(CHANNELS.exportAs, (event, kind: unknown, html: unknown) => {
    if (kind !== 'html' && kind !== 'pdf') throw new TypeError('Unknown format')
    return required(event).exportAs(kind, requireText(html))
  })
  ipcMain.on(CHANNELS.openLink, (event, target: unknown) => {
    const from = sender(event)
    if (from && typeof target === 'string') followLink(target, from).catch((error: unknown) => console.error('Could not open a link', error))
  })
  ipcMain.on(CHANNELS.setDirty, (event, dirty: unknown) => sender(event)?.setDirty(dirty === true))
  ipcMain.on(CHANNELS.keepRecoveryCopy, (event, text: unknown) => {
    if (typeof text === 'string') sender(event)?.keepRecoveryCopy(text)
  })
  ipcMain.on(CHANNELS.close, (event) => sender(event)?.window.close())
  ipcMain.on(CHANNELS.openDropped, (event, paths: unknown) => {
    const from = sender(event)
    if (from && Array.isArray(paths)) void openAll(paths.filter((path) => typeof path === 'string'), from)
  })
}
