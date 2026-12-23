import { markdown } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import type { Extension } from '@codemirror/state'
import { GFM } from '@lezer/markdown'
import { math } from './math.ts'

/** GitHub's Markdown with math. Languages for code blocks load when a document first uses them. */
export const reedMarkdown: Extension = markdown({ extensions: [GFM, math], codeLanguages: languages, addKeymap: false })
