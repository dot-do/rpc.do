import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact } from './portable-ts.mjs'

const backend = 'aedacc78ddcb308fe03529de751cd3d0146d16e6'
const root = fileURLToPath(new URL('../../', import.meta.url))
const clone = value => JSON.parse(JSON.stringify(value))

test('normal TypeScript generator emit preserves suspended inputs and forced cleanup', async () => {
  const scratch = mkdtempSync(join(root, '.typed-generator-'))
  try {
    for (const name of ['portable-generator.mjs', 'portable-operators.mjs']) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show', backend + ':experiments/durable-follow-up/' + name],
        { cwd: root, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { controlFormat, lowerGenerator, startGenerator, stepGenerator } =
      await import(pathToFileURL(join(scratch, 'portable-generator.mjs')))
    const typed = `
      import type { Count } from "./types.js";
      declare function observe(value: Count): void;
      export function* run(cell: Count): Generator<Count, Count, Count> {
        try { cell = yield cell; yield cell + 1; return cell; }
        finally { observe(cell); }
      }`
    const emit = source => {
      const result = emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      })
      const { entry, javascript } = clone(result.moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(result.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
      assert.match(javascript[entry], /export function\* run\(cell\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|Generator</)
      return javascript[entry]
    }
    const plan = clone(lowerGenerator(emit(typed)))
    const step = (state, kind, value) => stepGenerator(plan, clone(state), {
      format: controlFormat, kind, value, step: state.journal.length,
    })
    let state = startGenerator(plan, 4)
    for (const [arg, done, value, observations] of [
      [99, false, 4, []], [8, false, 9, []], [9, true, 8, [8]], [10, true, { kind: 'undefined' }, [8]],
    ]) {
      const next = step(state, 'next', arg)
      assert.deepEqual(next.result, { done, value })
      assert.deepEqual(next.state.observations, observations)
      if (!done) {
        const bad = clone(next.state)
        bad.frame.cell++
        assert.throws(() => step(bad, 'next', 0), /Outside/)
      }
      state = next.state
    }
    for (const started of [false, true]) {
      const initial = startGenerator(plan, 4)
      const suspended = started ? step(initial, 'next', 99).state : initial
      const stopped = step(suspended, 'return', 7)
      assert.deepEqual(stopped.result, { done: true, value: 7 })
      assert.deepEqual(stopped.state.observations, started ? [4] : [])
      const after = step(stopped.state, 'next', 10)
      assert.deepEqual(after.result, { done: true, value: { kind: 'undefined' } })
      assert.deepEqual(after.state, stopped.state)
    }
    assert.throws(() => emit(typed.replace('Generator<Count, Count, Count>', 'Generator<Count, Count, string>')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
