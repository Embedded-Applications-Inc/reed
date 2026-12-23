/**
 * The address the page should load for an image in a document, or null if Reed does not show it.
 * `base` is where the host serves files next to the document from.
 */
export function imageUrl(base: string, source: string): string | null {
  const trimmed = source.trim()
  if (trimmed === '') return null
  if (/^https:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed)) return trimmed
  // One letter before the colon is a Windows drive.
  if (/^[a-z][a-z\d+.-]+:/i.test(trimmed) && !/^file:/i.test(trimmed)) return null
  return base + encodeURIComponent(trimmed)
}
