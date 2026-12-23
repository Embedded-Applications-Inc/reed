import { resolve } from 'node:path'

/**
 * The files named on a command line. A packaged app is started as `reed file.md`,
 * and during development as `electron . file.md`, which has one more leading entry.
 */
export function filesFromArguments(argv: readonly string[], folder: string, packaged: boolean): string[] {
  const names: string[] = []
  let literal = false
  for (const argument of argv) {
    if (!literal && argument === '--') literal = true
    else if (literal || !argument.startsWith('-')) names.push(argument)
  }
  return names.slice(packaged ? 1 : 2).map((name) => resolve(folder, name))
}
