/** Chinese and Japanese do not put spaces between words, so each character counts, as in most editors. */
const WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{M}\p{N}]+(?:['’._-][\p{L}\p{M}\p{N}]+)*/gu

/** How many words a Markdown text has, without the addresses of its links or its HTML tags. */
export function countWords(markdown: string): number {
  const text = markdown.replace(/\]\([^()\n]*\)/g, ']').replace(/<[^<>\n]*>/g, ' ').replace(/\bhttps?:\/\/\S+/g, ' ')
  let words = 0
  WORD.lastIndex = 0
  while (WORD.test(text)) words++
  return words
}
