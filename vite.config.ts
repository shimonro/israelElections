import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
// Vercel provides the commit; locally, ask git.
const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? safe(() => execSync('git rev-parse HEAD').toString()) ?? '').trim().slice(0, 7)

function safe<T>(fn: () => T) {
  try {
    return fn()
  } catch {
    return undefined
  }
}

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit),
    // The music track is added by hand (public/music); until then the sound button stays disabled.
    __HAS_MUSIC__: JSON.stringify(existsSync('public/music/times-they-are-a-changin.mp3')),
  },
  test: {
    // Component tests opt in to jsdom with `// @vitest-environment jsdom`; data and script tests run in node.
    setupFiles: ['test/setup.ts'],
    coverage: {
      provider: 'v8',
      // The app and every script, command-line ones included (they are tested by importing them against a temporary folder).
      include: ['src/**/*.{ts,tsx}', 'scripts/**/*.mjs'],
      exclude: ['src/**/*.test.*', 'src/env.d.ts'],
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
})
