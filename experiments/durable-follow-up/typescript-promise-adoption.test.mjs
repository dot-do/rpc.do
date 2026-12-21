import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact, typedModuleArtifactFormat } from './portable-ts.mjs'

const revision = '7b9288eaca9a6416faed9977f4c087653a7236d8'
const repository = fileURLToPath(new URL('../../', import.meta.url))
const prefix = 'experiments/durable-follow-up/'
const fixture = (chain) => ({
  './state.ts': 'export {};',
  './types.ts': 'export type Scalar = number;',
  './entry.ts': 'import type { Scalar } from "./types.js"; ' +
    'export async function run(cell: Scalar): Promise<Scalar> { return await ' + chain + '; }',
})
const clone = (value) => JSON.parse(JSON.stringify(value))

test('exact TS emit preserves owned adoption jobs and distinguishes direct throw', async () => {
  const scratch = mkdtempSync(join(repository, '.typed-adoption-'))
  try {
    for (const name of [
      'portable-pause.mjs', 'portable-loop-shape.mjs', 'portable-helper-location.mjs',
      'portable-eager-lowering.mjs', 'portable-operators.mjs', 'portable-completion.mjs',
      'portable-function-port.mjs', 'portable-step-state.mjs', 'portable-promise-reaction.mjs',
    ]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + prefix + name],
        { cwd: repository, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { lowerPause } = await import(pathToFileURL(join(scratch, 'portable-pause.mjs')))
    const { startExplicitState, stepExplicitState } =
      await import(pathToFileURL(join(scratch, 'portable-step-state.mjs')))
    const options = { functionPort: true, settledAwait: true }
    const lower = (source) => {
      const result = emitTypeScriptModuleArtifact(source)
      const module = clone(result.moduleArtifact)
      assert.equal(module.format, typedModuleArtifactFormat)
      assert.deepEqual(Object.keys(module.javascript), ['./entry.js'])
      assert.ok(result.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
      const entry = module.javascript[module.entry]
      assert.doesNotMatch(entry, /import|Scalar|declare function/)
      return entry
    }
    // In the reviewed native control at the pinned Values revision, the
    // downstream job was 3 host turns after the producing adoption callback,
    // versus 1 after direct throw. These witnesses assert owned job sequences;
    // no generated/native fixture source is executed here.
    for (const { authored, emitted, kinds, offset, settled, returned } of [
      {
        authored: 'Promise.resolve(cell).then((x: Scalar) => Promise.reject<Scalar>(x + 2 as Scalar)).catch((x: Scalar) => x + 3)',
        emitted: 'Promise.reject(x + 2)',
        kinds: ['then', 'adopt-promise', 'forward-adoption', 'then', 'resume-await'],
        offset: 3, settled: { kind: 'reject', value: 6 }, returned: 9,
      },
      {
        authored: 'Promise.reject(cell).catch((x: Scalar) => Promise.resolve<Scalar>(x + 2 as Scalar)).then((x: Scalar) => x + 3)',
        emitted: 'Promise.resolve(x + 2)',
        kinds: ['then', 'adopt-promise', 'forward-adoption', 'then', 'resume-await'],
        offset: 3, settled: { kind: 'resolve', value: 6 }, returned: 9,
      },
      {
        authored: 'Promise.resolve(cell).then((x: Scalar) => { throw x; }).catch((x: Scalar) => x + 3)',
        emitted: 'throw x;',
        kinds: ['then', 'then', 'resume-await'],
        offset: 1, settled: { kind: 'reject', value: 4 }, returned: 7,
      },
    ]) {
      const entry = lower(fixture(authored))
      assert.ok(entry.includes(emitted))
      const plan = clone(lowerPause(entry, options))
      let state = startExplicitState(plan, 4)
      const jobs = []
      for (let i = 0; i < 50 && !state.outcome; i++) {
        if (state.frame.reaction) {
          jobs.push(state.frame.reaction)
          assert.throws(() => stepExplicitState(plan, clone(state), { kind: 'reject', value: 'external', step: 0 }), /Outside/)
        }
        state = stepExplicitState(plan, clone(state)).state
      }
      assert.deepEqual(jobs.map(({ kind }) => kind), kinds)
      assert.equal(new Set(jobs.map(({ id }) => id)).size, jobs.length)
      assert.deepEqual(jobs[offset].settled, settled)
      assert.deepEqual(state.outcome, { result: { kind: 'return', value: returned }, observations: [] })
    }

    const denied = fixture('external(cell)')
    denied['./entry.ts'] = 'declare function external(value: number): Promise<number>; ' + denied['./entry.ts']
    assert.throws(() => lowerPause(lower(denied), options), /Outside/)
    assert.throws(() => lowerPause(lower(fixture('Promise.race([Promise.resolve(cell)])')), options), /Outside/)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
