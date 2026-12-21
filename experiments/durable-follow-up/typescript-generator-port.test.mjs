import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact } from './portable-ts.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const clone = value => JSON.parse(JSON.stringify(value))

async function withGenerator(backend, check) {
  const scratch = mkdtempSync(join(root, '.typed-generator-'))
  try {
    for (const name of ['portable-generator.mjs', 'portable-operators.mjs']) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show', backend + ':experiments/durable-follow-up/' + name],
        { cwd: root, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    await check(await import(pathToFileURL(join(scratch, 'portable-generator.mjs'))))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

test('normal TypeScript generator emit preserves suspended inputs and forced cleanup', async () => {
  await withGenerator('aedacc78ddcb308fe03529de751cd3d0146d16e6', ({
    controlFormat, lowerGenerator, startGenerator, stepGenerator,
  }) => {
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
  })
})

test('typed generator throw resumes in catch and preserves yield-before-finally order', async () => {
  await withGenerator('a737f92d29c361c71b29c8096d80dcbea974e4f1', ({
    controlFormat, lowerGenerator, startGenerator, stepGenerator,
  }) => {
    const source = `
      import type { Count } from "./types.js";
      declare function observe(value: Count): void;
      export function* run(cell: Count): Generator<Count, Count, Count> {
        try { cell = yield cell; return cell; }
        catch (error: unknown) { cell = yield (error as Count); return cell; }
        finally { observe(cell); }
      }`
    const emit = code => {
      const result = emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': code,
      })
      const { entry, javascript } = clone(result.moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /catch \(error\) \{\s*cell = yield \(?error\)?;/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as /)
      return javascript[entry]
    }
    const plan = clone(lowerGenerator(emit(source)))
    const control = (state, kind, value) => ({ format: controlFormat, kind, value, step: state.journal.length })
    for (const sequence of [
      [['throw', 6, { done: true, throw: 6 }, []]],
      [['next', 0, { done: false, value: 4 }, []],
        ['throw', 6, { done: false, value: 6 }, []],
        ['next', 9, { done: true, value: 9 }, [9]]],
      [['next', 0, { done: false, value: 4 }, []],
        ['throw', 6, { done: false, value: 6 }, []],
        ['throw', 9, { done: true, throw: 9 }, [4]]],
    ]) {
      let state = startGenerator(plan, 4)
      let previous
      for (const [kind, value, expected, observations] of sequence) {
        if (previous) assert.throws(() => stepGenerator(plan, clone(state), previous), /Outside/)
        const request = control(state, kind, value)
        const next = stepGenerator(plan, clone(state), request)
        assert.deepEqual(next.result, expected)
        assert.deepEqual(next.state.observations, observations)
        if (kind === 'throw' && !expected.done) {
          assert.equal(next.state.frame.error, 6)
          const bad = clone(next.state)
          bad.frame.error = 7
          assert.throws(() => stepGenerator(plan, bad, control(next.state, 'next', 9)), /Outside/)
        }
        previous = request
        state = next.state
      }
    }
    assert.throws(() => emit(source.replace('(error as Count)', 'error')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  })
})

test('unchanged typed yield-star forwards next and pauses forced return in delegate cleanup', async () => {
  await withGenerator('6fb908b5e9653b2cd0eedebc244654c8ff388f3d', ({
    controlFormat, lowerGenerator, startGenerator, stepGenerator,
  }) => {
    const typed = yieldingCleanup => `
      import type { Count } from "./types.js";
      declare function observe(value: Count): void;
      export function* run(cell: Count): Generator<Count, Count, Count> {
        function* inner(cell: Count): Generator<Count, Count, Count> {
          try { cell = yield cell; return cell + 2; }
          finally { ${yieldingCleanup ? 'cell = yield cell + 1;' : ''} observe(cell); }
        }
        try { cell = yield* inner(cell); return cell + 1; }
        finally { observe(cell); }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /function\* inner\(cell\)/)
      assert.match(javascript[entry], /cell = yield\* inner\(cell\);/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|Generator</)
      return javascript[entry]
    }
    const request = (state, kind, value) => ({ format: controlFormat, kind, value, step: state.journal.length })
    for (const [yieldingCleanup, actions] of [
      [false, [['next', 99, false, 4, []], ['next', 8, true, 11, [8, 10]]]],
      [false, [['next', 0, false, 4, []], ['return', 7, true, 7, [4, 4]]]],
      [true, [['next', 0, false, 4, []], ['return', 7, false, 5, []], ['next', 9, true, 8, [9, 7]]]],
    ]) {
      const plan = clone(lowerGenerator(emit(typed(yieldingCleanup))))
      let state = startGenerator(plan, 4)
      for (const [kind, arg, done, value, observed] of actions) {
        const next = stepGenerator(plan, clone(state), request(state, kind, arg))
        assert.deepEqual(next.result, { done, value })
        assert.deepEqual(next.state.observations, observed)
        if (!done) {
          assert.ok(next.state.frame.delegate)
          const bad = clone(next.state)
          bad.frame.delegate.frame.cell++
          assert.throws(() => stepGenerator(plan, bad, request(next.state, 'next', 0)), /Outside/)
        }
        state = next.state
      }
    }
    assert.throws(() => emit(typed(false).replace(
      'function* inner(cell: Count): Generator<Count, Count, Count>',
      'function* inner(cell: Count): Generator<Count, Count, 0>',
    )), error => error.phase === 'typecheck' && error.codes.includes(2766))
  })
})

test('typed delegated throw enters the matching handler only after the proper cleanup', async () => {
  await withGenerator('485671cf9c14d53cac5cba748328ab03ac923d5c', ({
    controlFormat, lowerGenerator, startGenerator, stepGenerator,
  }) => {
    const handler = 'catch (error: unknown) { cell = yield error as Count; return cell + 2; }'
    const typed = (inner, outer) => `
      import type { Count } from "./types.js";
      declare function observe(value: Count): void;
      export function* run(cell: Count): Generator<Count, Count, Count> {
        function* inner(cell: Count): Generator<Count, Count, Count> {
          try { yield cell; return cell; }
          ${inner ? handler : ''}
          finally { observe(cell); }
        }
        try { cell = yield* inner(cell); return cell + 1; }
        ${outer ? handler : ''}
        finally { observe(cell); }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /cell = yield\* inner\(cell\);/)
      assert.match(javascript[entry], /catch \(error\) \{\s*cell = yield error;/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as /)
      return javascript[entry]
    }
    const step = (plan, state, kind, value) => stepGenerator(plan, state, {
      format: controlFormat, kind, value, step: state.journal.length,
    })
    for (const [inner, outer, suspendedTape, lastControl, result, tape] of [
      [true, false, [], 'next', { done: true, value: 12 }, [9, 11]],
      [true, false, [], 'throw', { done: true, throw: 9 }, [4, 4]],
      [false, true, [4], 'next', { done: true, value: 11 }, [4, 9]],
    ]) {
      const plan = clone(lowerGenerator(emit(typed(inner, outer))))
      const initial = step(plan, startGenerator(plan, 4), 'next', 99)
      assert.deepEqual(initial.result, { done: false, value: 4 })
      const yielded = step(plan, clone(initial.state), 'throw', 6)
      assert.deepEqual(yielded.result, { done: false, value: 6 })
      assert.deepEqual(yielded.state.observations, suspendedTape)
      assert.equal(Boolean(yielded.state.frame.delegate), inner)
      const bad = clone(yielded.state)
      if (inner) bad.frame.delegate.frame.error = 17
      else bad.frame.error = 17
      assert.throws(() => step(plan, bad, 'next', 9), /Outside/)
      const terminal = step(plan, clone(yielded.state), lastControl, 9)
      assert.deepEqual(terminal.result, result)
      assert.deepEqual(terminal.state.observations, tape)
    }
    assert.throws(() => emit(typed(true, false).replace('yield error as Count', 'yield error')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  })
})
