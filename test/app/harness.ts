import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { _electron, type ElectronApplication, type Page } from 'playwright-core'

const root = resolve(import.meta.dirname, '../..')
/** A packed Reed to test instead of the built files, made by `node scripts/package.mjs --for-tests`. */
const packed = process.env['REED_APP']
const executablePath = packed ? resolve(root, packed) : (createRequire(import.meta.url)('electron') as unknown as string)
const before = packed ? [] : [root]
const isMac = process.platform === 'darwin'

interface DialogLog {
  answers: number[]
  savePath: string | null
  asked: string[]
}

/** A real Reed with its own settings folder. System dialogs are answered from a list. */
export class Reed {
  readonly folder: string
  app!: ElectronApplication
  #pid: number | undefined

  private constructor(folder: string) {
    this.folder = folder
  }

  static async create(): Promise<Reed> {
    return new Reed(await mkdtemp(join(tmpdir(), 'reed-app-')))
  }

  get environment(): Record<string, string> {
    const inherited = Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)
    return { ...Object.fromEntries(inherited), REED_DATA_DIR: join(this.folder, 'data') }
  }

  file(name: string): string {
    return join(this.folder, name)
  }

  async write(name: string, content: string | Uint8Array): Promise<string> {
    await mkdir(dirname(this.file(name)), { recursive: true })
    await writeFile(this.file(name), content)
    return this.file(name)
  }

  read(name: string): Promise<string> {
    return readFile(this.file(name), 'utf8')
  }

  async start(...files: string[]): Promise<Page> {
    this.app = await _electron.launch({ executablePath, args: [...before, ...files], env: this.environment, colorScheme: null })
    this.#pid = await this.app.evaluate(() => process.pid)
    await this.app.evaluate(({ dialog }) => {
      const log: DialogLog = { answers: [], savePath: null, asked: [] }
      Object.assign(globalThis, { dialogLog: log })
      dialog.showMessageBox = (async (...args: unknown[]) => {
        log.asked.push((args.at(-1) as { message: string }).message)
        const response = log.answers.shift()
        if (response === undefined) return new Promise(() => undefined)
        return { response, checkboxChecked: false }
      }) as typeof dialog.showMessageBox
      dialog.showSaveDialog = (async () => ({
        canceled: log.savePath === null,
        filePath: log.savePath ?? '',
      })) as typeof dialog.showSaveDialog
    })
    return this.ready(await this.app.firstWindow())
  }

  async ready(page: Page): Promise<Page> {
    await page.locator('.cm-content').waitFor()
    await page.waitForFunction(() => document.querySelector('#line-ending')?.textContent !== '')
    return page
  }

  /** Starts Reed again while it is running, as double-clicking a file does. */
  async startAgain(...files: string[]): Promise<void> {
    await new Promise((done) => spawn(executablePath, [...before, ...files], { env: this.environment }).once('exit', done))
  }

  async answer(...answers: number[]): Promise<void> {
    await this.app.evaluate((_electron, next) => {
      ;(globalThis as unknown as { dialogLog: DialogLog }).dialogLog.answers.push(...next)
    }, answers)
  }

  async saveTo(path: string | null): Promise<void> {
    await this.app.evaluate((_electron, next) => {
      ;(globalThis as unknown as { dialogLog: DialogLog }).dialogLog.savePath = next
    }, path)
  }

  asked(): Promise<string[]> {
    return this.app.evaluate(() => (globalThis as unknown as { dialogLog: DialogLog }).dialogLog.asked)
  }

  async menu(id: string, page: Page): Promise<void> {
    const window = await this.app.browserWindow(page)
    await window.evaluate((target, itemId) => {
      const { Menu } = process.getBuiltinModule('node:module').createRequire(process.execPath)('electron') as typeof Electron
      Menu.getApplicationMenu()?.getMenuItemById(itemId)?.click({}, target, target.webContents)
    }, id)
  }

  async title(page: Page): Promise<string> {
    return (await this.app.browserWindow(page)).evaluate((window) => window.getTitle())
  }

  async close(page: Page): Promise<void> {
    await (await this.app.browserWindow(page)).evaluate((window) => window.close()).catch(() => undefined)
  }

  /** Waits until the process is gone. A new start before that would be handed to the old one. */
  async exited(): Promise<void> {
    if (this.#pid === undefined) return
    while (isRunning(this.#pid)) await wait(20)
    this.#pid = undefined
  }

  recoveryCopies(): Promise<string[]> {
    return readdir(this.file('data/recovery')).catch(() => [])
  }

  /** Ends the process at once, as a crash or power cut would. */
  async kill(): Promise<void> {
    // Not `app.process()`: on Windows that is a command shell around Electron.
    if (this.#pid === undefined) return
    if (isRunning(this.#pid)) process.kill(this.#pid, 'SIGKILL')
    await this.exited()
  }

  async dispose(): Promise<void> {
    await this.kill()
    await rm(this.folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function typeAtEnd(page: Page, text: string): Promise<void> {
  await page.locator('.cm-content').focus()
  await page.keyboard.press(isMac ? 'Meta+ArrowDown' : 'Control+End')
  await page.keyboard.type(text)
}

export function shown(page: Page): Promise<string> {
  return page.locator('.cm-content').evaluate((content) =>
    [...content.querySelectorAll('.cm-line')].map((line) => line.textContent).join('\n'),
  )
}
