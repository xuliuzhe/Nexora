import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { build as esbuild } from 'esbuild'
import type { Plugin } from 'vite'

// Vite 8 / rolldown breaks externalizeDepsPlugin's mergeConfig for the
// `external` field, so we build the list ourselves.
const pkg = require('./package.json')
const deps = Object.keys(pkg.dependencies ?? {})
const allExternal = [...deps, 'electron', '@anthropic-ai/sdk']
const externalModules = [
  ...allExternal,
  new RegExp(`^(${allExternal.map(d => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(/|$)`)
]

/**
 * Build AgentWorkerEntry as a standalone CJS bundle via esbuild,
 * so it has zero dependency on the main index.js bundle.
 */
function buildWorkerEntryPlugin(): Plugin {
  return {
    name: 'build-worker-entry',
    async writeBundle() {
      await esbuild({
        entryPoints: [resolve(__dirname, 'src/main/worker/AgentWorkerEntry.ts')],
        bundle: true,
        platform: 'node',
        format: 'cjs',
        outfile: resolve(__dirname, 'out/main/lib/AgentWorkerEntry.js'),
        external: allExternal,
        logLevel: 'warning'
      })
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin(), buildWorkerEntryPlugin()],
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/main/index.ts'),
        output: { format: 'cjs', entryFileNames: '[name].js' },
        external: externalModules
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/preload.ts'),
        output: { format: 'cjs', entryFileNames: '[name].js' },
        external: ['electron']
      }
    }
  },
  renderer: {
    plugins: [react()],
    root: resolve(__dirname, 'src/renderer'),
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/renderer/index.html')
      }
    }
  }
})
