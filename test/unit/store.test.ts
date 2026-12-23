import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { filesFromArguments } from '../../src/desktop/main/args.ts'
import { RecentFiles, RecoveryStore, samePath } from '../../src/desktop/main/store.ts'
import { placeWindow } from '../../src/desktop/main/windowPlacement.ts'

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'reed-test-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('recent files', () => {
  it('keeps the newest first, without duplicates, up to ten, across restarts', () => {
    const recent = new RecentFiles(folder)
    for (let i = 0; i < 12; i++) recent.add(`/docs/${i}.md`)
    recent.add('/docs/5.md')
    expect(new RecentFiles(folder).paths).toEqual([5, 11, 10, 9, 8, 7, 6, 4, 3, 2].map((i) => `/docs/${i}.md`))
  })

  it('starts empty when its file is damaged', () => {
    writeFileSync(join(folder, 'recent.json'), '{oops')
    expect(new RecentFiles(folder).paths).toEqual([])
  })

  it('ignores letter case only where the system does', () => {
    expect(samePath('C:\\A.md', 'c:\\a.md', 'win32')).toBe(true)
    expect(samePath('/A.md', '/a.md', 'linux')).toBe(false)
  })
})

describe('recovery copies', () => {
  it('lists what was kept until it is discarded', () => {
    const store = new RecoveryStore(folder)
    expect(store.list()).toEqual([])
    const copy = { id: 'abc-1', path: null, baseHash: null, text: 'draft' }
    store.keep(copy)
    store.keep({ ...copy, text: 'draft two' })
    writeFileSync(join(folder, 'recovery', 'bad.json'), '{"id":"../x","text":1}')
    expect(new RecoveryStore(folder).list()).toEqual([{ ...copy, text: 'draft two' }])
    store.discard('abc-1')
    expect(store.list()).toEqual([])
    expect(readdirSync(join(folder, 'recovery'))).toEqual(['bad.json'])
  })
})

describe('command line', () => {
  const here = resolve('/work')
  it('finds files in packaged and development runs', () => {
    expect(filesFromArguments(['reed.exe', 'a.md', '--flag', 'b.md'], here, true)).toEqual([
      resolve(here, 'a.md'),
      resolve(here, 'b.md'),
    ])
    expect(filesFromArguments(['electron.exe', '--inspect=0', '.', 'a.md'], here, false)).toEqual([resolve(here, 'a.md')])
    expect(filesFromArguments(['reed.exe', '--', '-odd.md'], here, true)).toEqual([resolve(here, '-odd.md')])
  })
})

describe('window placement', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 }
  const saved = { bounds: { x: 100, y: 50, width: 900, height: 700 }, maximized: true }

  it('returns to the last place and steps later windows', () => {
    expect(placeWindow(saved, [screen], 0)).toEqual({ ...saved.bounds, maximized: true })
    expect(placeWindow(saved, [screen], 2)).toEqual({ x: 156, y: 106, width: 900, height: 700, maximized: false })
  })

  it('does not reopen on a screen that is gone', () => {
    const away = { bounds: { x: 2500, y: 50, width: 900, height: 700 }, maximized: false }
    expect(placeWindow(away, [screen], 0)).toEqual({ width: 900, height: 700, maximized: false })
  })

  it('ignores damaged settings', () => {
    expect(placeWindow({ bounds: { x: 'a' }, maximized: false }, [screen], 0)).toMatchObject({ width: 960 })
    expect(placeWindow(undefined, [screen], 0)).toMatchObject({ width: 960 })
  })
})
