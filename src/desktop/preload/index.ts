import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { FileHost } from '../../shared/fileHost.ts'
import { CHANNELS } from '../channels.ts'

/*
 * The page gets these named operations and nothing else. It never sends a path of its own:
 * paths come from the main process, or from files the user really dropped on the window.
 */
const host: FileHost = {
  load: () => ipcRenderer.invoke(CHANNELS.load),
  onDocument: (listener) => {
    ipcRenderer.on(CHANNELS.document, (_event, document) => listener(document))
  },
  onCommand: (listener) => {
    ipcRenderer.on(CHANNELS.command, (_event, command) => listener(command))
  },
  onConflict: (listener) => {
    ipcRenderer.on(CHANNELS.conflict, () => listener())
  },
  save: (text) => ipcRenderer.invoke(CHANNELS.save, text),
  saveAs: (text) => ipcRenderer.invoke(CHANNELS.saveAs, text),
  exportAs: (kind, html) => ipcRenderer.invoke(CHANNELS.exportAs, kind, html),
  print: (html) => ipcRenderer.invoke(CHANNELS.print, html),
  openDropped: (files) => {
    const paths = files.map((file) => webUtils.getPathForFile(file)).filter((path) => path !== '')
    if (paths.length > 0) ipcRenderer.send(CHANNELS.openDropped, paths)
  },
  openLink: (target, otherWindow, place) => ipcRenderer.send(CHANNELS.openLink, target, otherWindow, place),
  go: (steps, place) => ipcRenderer.send(CHANNELS.go, steps, place),
  leave: (saved) => ipcRenderer.send(CHANNELS.leave, saved),
  setDirty: (dirty) => ipcRenderer.send(CHANNELS.setDirty, dirty),
  keepRecoveryCopy: (text) => ipcRenderer.send(CHANNELS.keepRecoveryCopy, text),
  close: () => ipcRenderer.send(CHANNELS.close),
}

contextBridge.exposeInMainWorld('reedHost', host)
