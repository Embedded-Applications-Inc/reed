import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Each app test runs its own Electron, so more at once would only slow the computer down.
    maxWorkers: 4,
    projects: [
      { test: { name: 'unit', include: ['test/unit/**/*.test.ts'] } },
      {
        // Drives the built app, so each test starts Electron.
        test: {
          name: 'app',
          include: ['test/app/**/*.test.ts'],
          testTimeout: 15_000,
          hookTimeout: 15_000,
          expect: { poll: { timeout: 5_000 } },
        },
      },
    ],
  },
})
