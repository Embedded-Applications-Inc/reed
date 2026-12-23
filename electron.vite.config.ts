import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

const at = (path: string): string => resolve(import.meta.dirname, path)

export default defineConfig({
  main: {
    build: { outDir: at('out/main'), lib: { entry: at('src/desktop/main/index.ts') } },
  },
  preload: {
    build: {
      outDir: at('out/preload'),
      // A sandboxed preload script must be CommonJS.
      lib: { entry: at('src/desktop/preload/index.ts'), formats: ['cjs'], fileName: () => 'index.cjs' },
    },
  },
  renderer: {
    root: at('src/ui'),
    build: { outDir: at('out/ui'), rolldownOptions: { input: at('src/ui/index.html') } },
  },
})
