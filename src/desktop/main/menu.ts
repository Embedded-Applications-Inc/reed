import { basename, dirname } from 'node:path'
import { app, Menu, type BaseWindow, type MenuItemConstructorOptions } from 'electron'
import type { HostCommand } from '../../shared/fileHost.ts'

export interface MenuActions {
  newWindow(): void
  open(from: BaseWindow | undefined): void
  openRecent(path: string, from: BaseWindow | undefined): void
  clearRecent(): void
  command(command: HostCommand, window: BaseWindow | undefined): void
}

export function buildMenu(actions: MenuActions, recent: readonly string[]): Menu {
  const mac = process.platform === 'darwin'
  const separator: MenuItemConstructorOptions = { type: 'separator' }
  // The editor handles these keys itself, so the menu only shows them.
  const shownOnly = { registerAccelerator: false }

  const command = (name: HostCommand) => (_item: unknown, window: BaseWindow | undefined) => actions.command(name, window)

  const recentItems: MenuItemConstructorOptions[] =
    recent.length === 0
      ? [{ label: 'No recent files', enabled: false }]
      : [
          ...recent.map((path) => ({
            label: `${basename(path)}  (${dirname(path)})`.replaceAll('&', '&&'),
            click: (_item: unknown, window: BaseWindow | undefined) => actions.openRecent(path, window),
          })),
          separator,
          { label: 'Clear list', click: () => actions.clearRecent() },
        ]

  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: 'appMenu' } as const] : []),
    {
      label: '&File',
      submenu: [
        { id: 'new', label: '&New', accelerator: 'CmdOrCtrl+N', click: () => actions.newWindow() },
        { id: 'open', label: '&Open…', accelerator: 'CmdOrCtrl+O', click: (_item, window) => actions.open(window) },
        { id: 'recent', label: 'Open &Recent', submenu: recentItems },
        separator,
        { id: 'save', label: '&Save', accelerator: 'CmdOrCtrl+S', click: command('save') },
        { id: 'saveAs', label: 'Save &As…', accelerator: 'CmdOrCtrl+Shift+S', click: command('saveAs') },
        separator,
        { label: '&Close Window', role: 'close' },
        ...(mac ? [] : [{ label: 'E&xit', role: 'quit' } as const]),
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { id: 'undo', label: '&Undo', accelerator: 'CmdOrCtrl+Z', ...shownOnly, click: command('undo') },
        {
          id: 'redo',
          label: '&Redo',
          accelerator: mac ? 'Cmd+Shift+Z' : 'Ctrl+Y',
          ...shownOnly,
          click: command('redo'),
        },
        separator,
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        separator,
        { role: 'selectAll' },
      ],
    },
    {
      label: '&View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        separator,
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [separator, { role: 'toggleDevTools' } as const]),
      ],
    },
    ...(mac ? [{ role: 'windowMenu' } as const] : []),
    ...(mac ? [] : [{ label: '&Help', submenu: [{ role: 'about' as const }] }]),
  ]
  return Menu.buildFromTemplate(template)
}
