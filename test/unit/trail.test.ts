import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Settings } from '../../src/desktop/main/store.ts'
import { namesOf, Trail } from '../../src/desktop/main/trail.ts'

const stop = (path: string, top = 0) => ({ path, place: { cursor: 0, top } })

it('goes back and forward, and forgets what was ahead when another link is followed', () => {
  const trail = new Trail()
  expect(trail.view('/a.md')).toEqual({ names: ['a.md'], current: 0 })
  expect([trail.at(-1), trail.at(0), trail.at(1)]).toEqual([undefined, undefined, undefined])
  trail.follow(stop('/a.md', 7))
  trail.follow(stop('/b.md'))
  expect(trail.view('/c.md')).toEqual({ names: ['a.md', 'b.md', 'c.md'], current: 2 })

  expect(trail.at(-2)).toEqual(stop('/a.md', 7))
  trail.go(-2, stop('/c.md', 9))
  expect(trail.view('/a.md')).toEqual({ names: ['a.md', 'b.md', 'c.md'], current: 0 })
  expect(trail.at(2)).toEqual(stop('/c.md', 9))
  trail.go(1, stop('/a.md'))
  expect(trail.view('/b.md')).toEqual({ names: ['a.md', 'b.md', 'c.md'], current: 1 })

  trail.follow(stop('/b.md'))
  expect(trail.view('/d.md')).toEqual({ names: ['a.md', 'b.md', 'd.md'], current: 2 })
})

it('puts the folder in front of names that more than one file has', () => {
  expect(namesOf(['/x/README.md', '/y/README.md', '/x/a.md', '/x/README.md'])).toEqual(['x/README.md', 'y/README.md', 'a.md', 'x/README.md'])
})

it('remembers the theme and where links open, each without losing the other', () => {
  const folder = mkdtempSync(join(tmpdir(), 'reed-test-'))
  try {
    const settings = new Settings(folder)
    expect([settings.theme, settings.linkWindow]).toEqual(['system', 'new'])
    settings.linkWindow = 'same'
    new Settings(folder).theme = 'dark'
    const again = new Settings(folder)
    expect([again.theme, again.linkWindow]).toEqual(['dark', 'same'])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
