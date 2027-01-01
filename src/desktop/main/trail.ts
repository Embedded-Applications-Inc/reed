import { basename, dirname } from 'node:path'
import type { Place, TrailView } from '../../shared/fileHost.ts'
import { samePath } from './store.ts'

export interface Stop {
  path: string
  /** Where the reader was in it. */
  place: Place
}

/** The documents a window showed before and after the current one, by following links in the same window. */
export class Trail {
  #before: Stop[] = []
  #after: Stop[] = []

  /** The document a number of steps back (negative) or forward. */
  at(steps: number): Stop | undefined {
    return steps < 0 ? this.#before.at(steps) : this.#after[steps - 1]
  }

  /** A link was followed from `here`. */
  follow(here: Stop): void {
    this.#before.push(here)
    this.#after = []
  }

  /** Moves from `here` to the document `at(steps)`. */
  go(steps: number, here: Stop): void {
    const all = [...this.#before, here, ...this.#after]
    const to = this.#before.length + steps
    this.#before = all.slice(0, to)
    this.#after = all.slice(to + 1)
  }

  view(here: string | null): TrailView {
    if (here === null) return { names: [], current: 0 }
    return { names: namesOf([...this.#before.map(({ path }) => path), here, ...this.#after.map(({ path }) => path)]), current: this.#before.length }
  }
}

/** File names, with the folder in front where different files have the same name. */
export function namesOf(paths: readonly string[]): string[] {
  return paths.map((path) => {
    const name = basename(path)
    const shared = paths.some((other) => samePath(basename(other), name) && !samePath(other, path))
    return shared ? `${basename(dirname(path))}/${name}` : name
  })
}
