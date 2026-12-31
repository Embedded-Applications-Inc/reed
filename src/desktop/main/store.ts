import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/*
 * Small files that Reed keeps for itself. They are written synchronously on purpose:
 * most are written while a window or the app is closing, when later work may not run.
 */

export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return undefined
  }
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.tmp`
  writeFileSync(temporary, JSON.stringify(value))
  renameSync(temporary, path)
}

export function samePath(a: string, b: string, platform: string = process.platform): boolean {
  return platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase()
}

const MAX_RECENT = 10

export class RecentFiles {
  readonly #file: string
  #paths: string[]

  constructor(folder: string) {
    this.#file = join(folder, 'recent.json')
    const saved = readJson(this.#file)
    this.#paths = Array.isArray(saved) ? saved.filter((path) => typeof path === 'string').slice(0, MAX_RECENT) : []
  }

  get paths(): readonly string[] {
    return this.#paths
  }

  add(path: string): void {
    this.#set([path, ...this.#without(path)].slice(0, MAX_RECENT))
  }

  remove(path: string): void {
    this.#set(this.#without(path))
  }

  clear(): void {
    this.#set([])
  }

  #without(path: string): string[] {
    return this.#paths.filter((other) => !samePath(other, path))
  }

  #set(paths: string[]): void {
    this.#paths = paths
    try {
      writeJson(this.#file, paths)
    } catch (error) {
      console.error('Could not save the recent files list', error)
    }
  }
}

export const THEMES = ['system', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

/** Where a linked document opens. */
export const LINK_WINDOWS = ['new', 'same'] as const
export type LinkWindow = (typeof LINK_WINDOWS)[number]

/** Choices that hold for every window. */
export class Settings {
  readonly #file: string
  #theme: Theme
  #linkWindow: LinkWindow

  constructor(folder: string) {
    this.#file = join(folder, 'settings.json')
    const saved = readJson(this.#file) as { theme?: unknown; linkWindow?: unknown } | null | undefined
    this.#theme = THEMES.find((theme) => theme === saved?.theme) ?? 'system'
    this.#linkWindow = LINK_WINDOWS.find((choice) => choice === saved?.linkWindow) ?? 'new'
  }

  get theme(): Theme {
    return this.#theme
  }

  set theme(theme: Theme) {
    this.#theme = theme
    this.#save()
  }

  get linkWindow(): LinkWindow {
    return this.#linkWindow
  }

  set linkWindow(choice: LinkWindow) {
    this.#linkWindow = choice
    this.#save()
  }

  #save(): void {
    try {
      writeJson(this.#file, { theme: this.#theme, linkWindow: this.#linkWindow })
    } catch (error) {
      console.error('Could not save the settings', error)
    }
  }
}

export interface RecoveryCopy {
  id: string
  /** Null for a document that was never saved. */
  path: string | null
  /** Hash of the file the edits were based on. */
  baseHash: string | null
  text: string
}

export class RecoveryStore {
  readonly #folder: string

  constructor(folder: string) {
    this.#folder = join(folder, 'recovery')
  }

  keep(copy: RecoveryCopy): void {
    writeJson(this.#path(copy.id), copy)
  }

  discard(id: string): void {
    rmSync(this.#path(id), { force: true })
  }

  /** Copies left behind by a crash. */
  list(): RecoveryCopy[] {
    let names: string[]
    try {
      names = readdirSync(this.#folder)
    } catch {
      return []
    }
    return names
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson(join(this.#folder, name)))
      .filter(isRecoveryCopy)
  }

  #path(id: string): string {
    return join(this.#folder, `${id}.json`)
  }
}

function isRecoveryCopy(value: unknown): value is RecoveryCopy {
  if (typeof value !== 'object' || value === null) return false
  const copy = value as Record<string, unknown>
  return (
    typeof copy.id === 'string' &&
    /^[\w-]+$/.test(copy.id) &&
    typeof copy.text === 'string' &&
    (copy.path === null || typeof copy.path === 'string') &&
    (copy.baseHash === null || typeof copy.baseHash === 'string')
  )
}
