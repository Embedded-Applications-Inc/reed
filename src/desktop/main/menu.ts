import { basename, dirname } from 'node:path'
import { app, Menu, type BaseWindow, type MenuItemConstructorOptions } from 'electron'
import type { HostCommand } from '../../shared/fileHost.ts'
import { LINK_WINDOWS, THEMES, type LinkWindow, type Theme } from './store.ts'

export interface MenuActions {
  newWindow(): void
  open(from: BaseWindow | undefined): void
  openRecent(path: string, from: BaseWindow | undefined): void
  clearRecent(): void
  reload(window: BaseWindow | undefined): void
  setTheme(theme: Theme): void
  setLinkWindow(choice: LinkWindow): void
  command(command: HostCommand, window: BaseWindow | undefined): void
}

export function buildMenu(actions: MenuActions, recent: readonly string[], theme: Theme, linkWindow: LinkWindow): Menu {
  const mac = process.platform === 'darwin'
  const separator: MenuItemConstructorOptions = { type: 'separator' }
  // The page handles these keys itself, so the menu only shows them.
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
        { id: 'reload', label: '&Reload from Disk', accelerator: mac ? 'Cmd+R' : 'F5', click: (_item, window) => actions.reload(window) },
        separator,
        {
          label: '&Export',
          submenu: [
            { id: 'exportPdf', label: '&PDF…', click: command('exportPdf') },
            { id: 'exportHtml', label: '&HTML…', click: command('exportHtml') },
          ],
        },
        { id: 'print', label: '&Print…', accelerator: 'CmdOrCtrl+P', click: command('print') },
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
        separator,
        { id: 'find', label: '&Find…', accelerator: 'CmdOrCtrl+F', ...shownOnly, click: command('find') },
        { id: 'replace', label: 'R&eplace…', accelerator: 'CmdOrCtrl+H', ...shownOnly, click: command('replace') },
        { id: 'findNext', label: 'Find &Next', accelerator: 'F3', ...shownOnly, click: command('findNext') },
        { id: 'findPrevious', label: 'Find Pre&vious', accelerator: 'Shift+F3', ...shownOnly, click: command('findPrevious') },
      ],
    },
    {
      label: 'F&ormat',
      submenu: [
        { id: 'bold', label: '&Bold', accelerator: 'CmdOrCtrl+B', ...shownOnly, click: command('bold') },
        { id: 'italic', label: '&Italic', accelerator: 'CmdOrCtrl+I', ...shownOnly, click: command('italic') },
        { id: 'strikethrough', label: '&Strikethrough', click: command('strikethrough') },
        { id: 'code', label: '&Code', click: command('code') },
        { id: 'link', label: '&Link', accelerator: 'CmdOrCtrl+K', ...shownOnly, click: command('link') },
        separator,
        ...([1, 2, 3, 4, 5, 6] as const).map((level) => ({
          id: `heading${level}`,
          label: `Heading &${level}`,
          accelerator: `CmdOrCtrl+${level}`,
          ...shownOnly,
          click: command(`heading${level}`),
        })),
        separator,
        { id: 'insertTable', label: 'Insert &Table', accelerator: 'CmdOrCtrl+T', ...shownOnly, click: command('insertTable') },
        { id: 'tidyTable', label: 'Tid&y Table', click: command('tidyTable') },
      ],
    },
    {
      label: '&View',
      submenu: [
        { id: 'back', label: '&Back', accelerator: mac ? 'Cmd+[' : 'Alt+Left', ...shownOnly, click: command('back') },
        { id: 'forward', label: '&Forward', accelerator: mac ? 'Cmd+]' : 'Alt+Right', ...shownOnly, click: command('forward') },
        {
          label: 'Open &Links In',
          submenu: LINK_WINDOWS.map((name) => ({
            id: `links-${name}`,
            label: { new: '&New Window', same: '&Same Window' }[name],
            type: 'radio' as const,
            checked: name === linkWindow,
            click: () => actions.setLinkWindow(name),
          })),
        },
        separator,
        { id: 'outline', label: '&Outline', accelerator: 'CmdOrCtrl+Shift+O', ...shownOnly, click: command('outline') },
        { id: 'sourceView', label: '&Source View', accelerator: 'CmdOrCtrl+/', ...shownOnly, click: command('sourceView') },
        separator,
        {
          label: '&Theme',
          submenu: THEMES.map((name) => ({
            id: `theme-${name}`,
            label: { system: '&Same as System', light: '&Light', dark: '&Dark' }[name],
            type: 'radio' as const,
            checked: name === theme,
            click: () => actions.setTheme(name),
          })),
        },
        separator,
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
