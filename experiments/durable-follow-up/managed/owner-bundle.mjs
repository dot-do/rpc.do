import { build } from 'esbuild'
import { resolve } from 'node:path'
import { program } from './program.mjs'

// Build both sides of the comparison from the same v4 and primitives pins.
// The optional gateway is linked only into this trusted local fixture.
const builds = new Map()
export function ownerBundle(localWake, measure) {
  const runtime = process.env.DOTDO_RUNTIME
  const key = JSON.stringify([runtime, localWake, measure])
  if (!builds.has(key)) {
    const source = [
      "import gateway, {Owner as Base, Registry as Routes, withOwnerWake} from 'runtime-entry'",
      localWake ? "import {WakeOwner} from './wake-owner.mjs'" : '',
      measure ? "import {metered} from './meter-entry.mjs'" : 'const metered = Base => Base',
      "export const Registry = metered(Routes,'registry')",
      localWake
        ? "export const Owner = metered(WakeOwner,'owner')"
        : "export const Owner = metered(Base,'owner')",
      localWake ? 'export default withOwnerWake()' : 'export default gateway',
    ].join('\n')
    const result = build({
      stdin: { contents: source, resolveDir: import.meta.dirname },
      alias: { 'runtime-entry': resolve(runtime, 'src/worker.ts') },
      nodePaths: [resolve(runtime, 'node_modules')],
      define: { APPROVED_PROGRAMS: JSON.stringify([program(), program('follow-up@2')]) },
      bundle: true,
      external: ['cloudflare:*', 'node:*'],
      format: 'esm',
      platform: 'neutral',
      conditions: ['browser'],
      mainFields: ['module', 'main'],
      write: false,
    }).then((r) => r.outputFiles[0].text)
    builds.set(key, result)
  }
  return builds.get(key)
}
