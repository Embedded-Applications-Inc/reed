import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const at = (path: string): string => resolve(import.meta.dirname, path)

/** Builds the desktop page with a stand-in for files, to try the editor in a phone's browser. */
export default defineConfig({
  root: at('src/ui'),
  base: './',
  plugins: [
    {
      name: 'reed-trial-host',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => html.replace('src="./main.ts"', 'src="../web/main.ts"'),
      },
    },
  ],
  build: { outDir: at('out/phone'), emptyOutDir: true, assetsInlineLimit: 0 },
  preview: { port: 4173 },
})
