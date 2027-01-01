import { createHash, randomBytes } from 'node:crypto'
import { constants, unwatchFile, watchFile, type Stats } from 'node:fs'
import { access, chmod, open, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { decodeText, NotTextError, type DecodedText } from '../../shared/textFormat.ts'

export const MAX_FILE_BYTES = 50 * 1024 * 1024

export interface FileOnDisk extends DecodedText {
  bytes: Uint8Array
  hash: string
}

export function hashBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function readDocument(path: string): Promise<FileOnDisk> {
  const info = await stat(path)
  if (info.isDirectory()) throw new NotTextError('This is a folder, not a file.')
  if (info.size > MAX_FILE_BYTES) throw new NotTextError('This file is larger than 50 MB, which is more than Reed can open.')
  const bytes = await readFile(path)
  return { bytes, hash: hashBytes(bytes), ...decodeText(bytes) }
}

/** The hash of the file's current contents, or null if it does not exist. */
export async function hashOnDisk(path: string): Promise<string | null> {
  try {
    return hashBytes(await readFile(path))
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null
    throw error
  }
}

/** How often an open file is checked for changes. */
const WATCH_INTERVAL = 1000

/**
 * Calls `onChange` when the file at a path was written or replaced, until the returned function is called.
 * Looking at the file regularly also works on network drives and when a program swaps in a new file,
 * where notifications from the system do not.
 */
export function watchDocument(path: string, onChange: () => void): () => void {
  const listener = (now: Stats): void => {
    // All zero while there is no file.
    if (now.mtimeMs !== 0) onChange()
  }
  watchFile(path, { interval: WATCH_INTERVAL, persistent: false }, listener)
  return () => unwatchFile(path, listener)
}

/**
 * Writes a temporary file next to the target and then swaps it in, so a crash cannot leave half a file.
 * Where the folder or another program does not allow the swap, an existing file is written directly.
 */
export async function writeSafely(path: string, bytes: Uint8Array): Promise<void> {
  // Follow links, so that saving updates the linked file and leaves the link in place.
  const target = await realpath(path).catch(() => path)
  const existing = await stat(target).catch(() => null)
  if (existing) await access(target, constants.W_OK)

  const temporary = join(dirname(target), `.${basename(target)}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    const file = await open(temporary, 'wx')
    try {
      await file.writeFile(bytes)
      await file.sync()
    } finally {
      await file.close()
    }
    if (existing && process.platform !== 'win32') await chmod(temporary, existing.mode & 0o7777)
    await renameWithRetry(temporary, target)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    if (!existing || !isBlocked(error)) throw error
    await writeFile(target, bytes)
  }
}

/** On Windows, a virus scanner or sync tool can hold a file for a moment. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (const delay of [20, 80, 200]) {
    try {
      return await rename(from, to)
    } catch (error) {
      if (!isBlocked(error)) throw error
      await wait(delay)
    }
  }
  await rename(from, to)
}

function isBlocked(error: unknown): boolean {
  return ['EPERM', 'EACCES', 'EBUSY'].includes(errorCode(error) ?? '')
}

export function errorCode(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error ? String(error.code) : undefined
}

/** A sentence that can be shown to the user. */
export function describeError(error: unknown): string {
  if (error instanceof NotTextError) return error.message
  switch (errorCode(error)) {
    case 'ENOENT':
      return 'The file or its folder no longer exists.'
    case 'EPERM':
    case 'EACCES':
      return 'You do not have permission, or the file is read-only.'
    case 'EBUSY':
      return 'Another program is using the file.'
    case 'ENOSPC':
      return 'The disk is full.'
    default:
      return error instanceof Error ? error.message : String(error)
  }
}
