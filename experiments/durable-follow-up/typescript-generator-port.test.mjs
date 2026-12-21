import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact, resizableBufferLibProfile } from './portable-ts.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const clone = value => JSON.parse(JSON.stringify(value))

async function withGenerator(backend, check, implementation = 'portable-generator.mjs', dependencies = []) {
  const scratch = mkdtempSync(join(root, '.typed-generator-'))
  try {
    for (const name of [implementation, 'portable-operators.mjs', ...dependencies]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show', backend + ':experiments/durable-follow-up/' + name],
        { cwd: root, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    await check(await import(pathToFileURL(join(scratch, implementation))))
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

test('unchanged typed async generator emit preserves ordered pending next and resumption input', async () => {
  await withGenerator('f17063d6b33cdf0169decb2474d2e80f9b8c79c2', async ({
    eventFormat, lowerAsyncGenerator, startAsyncGenerator, stepAsyncGenerator,
  }) => {
    const typed = `
      import type { Count } from "./types.js";
      declare function observe(value: Count): void;
      declare function pause(label: "load"): Promise<Count>;
      export async function* run(cell: Count): AsyncGenerator<Count, Count, Count> {
        try { cell = await pause("load"); yield cell; cell = yield cell + 1; return cell; }
        finally { observe(cell); }
      }`
    const emit = (source, state = 'export {};') => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': state, './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /export async function\* run\(cell\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|AsyncGenerator</)
      return javascript[entry]
    }
    const plan = clone(lowerAsyncGenerator(emit(typed)))
    const observations = []
    let release
    const loaded = new Promise(resolve => { release = resolve })
    // Authored native control; emitted source is never evaluated by the host.
    async function* reference(cell) {
      try { cell = await loaded; yield cell; cell = yield cell + 1; return cell }
      finally { observations.push(cell) }
    }
    const native = reference(1)
    const completed = []
    const first = native.next(90).then(result => completed.push({ id: 0, ...result }))
    const second = native.next(91).then(result => completed.push({ id: 1, ...result }))
    await Promise.resolve()
    assert.deepEqual(completed, [])

    let state = startAsyncGenerator(plan, 1)
    const event = (kind, fields) => ({ format: eventFormat, kind, ...fields })
    const step = (kind, fields) => {
      const next = stepAsyncGenerator(plan, clone(state), event(kind, fields))
      state = next.state
      return next
    }
    const drain = () => {
      for (let ticks = 0; state.jobs.length && ticks < 16; ticks++) step('tick')
      assert.equal(state.jobs.length, 0)
    }
    step('next', { id: 0, value: 90 })
    assert.deepEqual(step('tick').request, { step: 0, label: 'load' })
    step('next', { id: 1, value: 91 })
    assert.deepEqual(state.results, [])
    const bad = clone(state)
    bad.queue.reverse()
    assert.throws(() => stepAsyncGenerator(plan, bad,
      event('fixture-resolve', { step: 0, value: 5 })), /Outside/)
    step('fixture-resolve', { step: 0, value: 5 })
    drain()
    release(5)
    await Promise.all([first, second])
    assert.deepEqual(completed, [{ id: 0, done: false, value: 5 }, { id: 1, done: false, value: 6 }])
    assert.deepEqual(state.results, completed)
    step('next', { id: 2, value: 7 })
    drain()
    assert.deepEqual(await native.next(7), { done: true, value: 7 })
    assert.deepEqual(state.results[2], { id: 2, done: true, value: 7 })
    assert.deepEqual(state.observations, observations)
    const excluded = emit(typed.replace('pause("load")', 'Promise.resolve(cell)'))
    assert.throws(() => lowerAsyncGenerator(excluded), /Outside/)
    assert.throws(() => emit(typed, 'import { run } from "./entry.js"; run(0).next("bad");'),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
  }, 'portable-async-generator.mjs')
})

test('typed async-generator rejection or queued return settles in request order after release', async () => {
  await withGenerator('2321a22a30e4c8d4951cc0bb6ab9157bdf7cb6c9', async ({
    eventFormat, lowerAsyncGenerator, startAsyncGenerator, stepAsyncGenerator,
  }) => {
    const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
      './state.ts': 'export {};', './types.ts': 'export type Count = number;',
      './entry.ts': `
        import type { Count } from "./types.js";
        declare function observe(value: Count): void;
        declare function pause(label: "load"): Promise<Count>;
        export async function* run(cell: Count): AsyncGenerator<Count, Count, Count> {
          try { cell = await pause("load"); yield cell; cell = yield cell + 1; return cell; }
          finally { observe(cell); }
        }`,
    }).moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.match(javascript[entry], /export async function\* run\(cell\)/)
    assert.doesNotMatch(javascript[entry], /import|declare|Count|AsyncGenerator</)
    const plan = clone(lowerAsyncGenerator(javascript[entry]))
    for (const rejected of [true, false]) {
      let resolve, reject
      const gate = new Promise((yes, no) => { resolve = yes; reject = no })
      const nativeObservations = []
      async function* reference(cell) {
        try { cell = await gate; yield cell; cell = yield cell + 1; return cell }
        finally { nativeObservations.push(cell) }
      }
      const native = reference(4)
      const actual = []
      const record = (id, promise) => promise.then(
        ({ done, value }) => actual.push({ id, done, value: value === undefined ? { kind: 'undefined' } : value }),
        error => actual.push({ id, done: true, throw: error }),
      )
      const pending = [record(0, native.next(0)), record(1, rejected ? native.next(9) : native.return(19))]
      await Promise.resolve()
      assert.deepEqual([actual, nativeObservations], [[], []])

      let state = startAsyncGenerator(plan, 4)
      const event = (kind, fields) => ({ format: eventFormat, kind, ...fields })
      const step = (kind, fields) => {
        const next = stepAsyncGenerator(plan, clone(state), event(kind, fields))
        state = next.state
        return next
      }
      step('next', { id: 0, value: 0 })
      assert.deepEqual(step('tick').request, { step: 0, label: 'load' })
      step(rejected ? 'next' : 'return', { id: 1, value: rejected ? 9 : 19 })
      assert.deepEqual([state.results, state.observations], [[], []])
      if (rejected) {
        step('fixture-reject', { step: 0, value: 'fail' })
        const bad = clone(state)
        delete bad.jobs[0].abrupt
        assert.throws(() => stepAsyncGenerator(plan, bad, event('tick')), /Outside/)
        step('tick')
        assert.deepEqual(state.results, [])
        step('tick')
        assert.deepEqual(state.results, [{ id: 0, done: true, throw: 'fail' }])
        reject('fail')
      } else {
        step('fixture-resolve', { step: 0, value: 8 })
        for (let i = 0; i < 3; i++) step('tick')
        assert.deepEqual(state.results, [{ id: 0, done: false, value: 8 }])
        assert.deepEqual(state.observations, [])
        step('tick')
        assert.deepEqual(state.observations, [8])
        assert.equal(state.results.length, 1)
        resolve(8)
      }
      for (let i = 0; state.jobs.length && i < 16; i++) step('tick')
      assert.equal(state.jobs.length, 0)
      await Promise.all(pending)
      assert.deepEqual(actual, rejected ? [
        { id: 0, done: true, throw: 'fail' }, { id: 1, done: true, value: { kind: 'undefined' } },
      ] : [{ id: 0, done: false, value: 8 }, { id: 1, done: true, value: 19 }])
      assert.deepEqual(state.results, actual)
      assert.deepEqual(state.observations, nativeObservations)
    }
  }, 'portable-async-generator.mjs')
})

test('unchanged typed async catch yields to the request that owns the abrupt completion', async () => {
  await withGenerator('41000d5edf0738e475dbe52f83bbec317d430d34', async ({
    eventFormat, lowerAsyncGenerator, startAsyncGenerator, stepAsyncGenerator,
  }) => {
    const typed = `
      import type { Count, Yield } from "./types.js";
      declare function observe(value: Count): void;
      declare function pause(label: "load"): Promise<Count>;
      export async function* run(cell: Count): AsyncGenerator<Yield, Count, Count> {
        try { cell = await pause("load"); yield cell; cell = yield cell + 1; return cell; }
        catch (error: unknown) { cell = yield error as Yield; return cell + 1; }
        finally { observe(cell); }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number; export type Yield = Count | string;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /catch \(error\) \{\s*cell = yield error;/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|Yield|unknown| as /)
      return javascript[entry]
    }
    assert.throws(() => emit(typed.replace('yield error as Yield', 'yield error')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    const plan = clone(lowerAsyncGenerator(emit(typed)))
    for (const fixtureReject of [true, false]) {
      let resolve, reject
      const gate = new Promise((yes, no) => { resolve = yes; reject = no })
      const nativeTape = []
      async function* reference(cell) {
        try { cell = await gate; yield cell; cell = yield cell + 1; return cell }
        catch (error) { cell = yield error; return cell + 1 }
        finally { nativeTape.push(cell) }
      }
      const native = reference(4), settled = []
      const first = native.next(0).then(result => settled.push({ id: 0, ...result }))
      const second = (fixtureReject ? native.next(8) : native.throw('injected'))
        .then(result => settled.push({ id: 1, ...result }))
      await Promise.resolve()
      assert.deepEqual([settled, nativeTape], [[], []])
      let state = startAsyncGenerator(plan, 4)
      const event = (kind, fields) => ({ format: eventFormat, kind, ...fields })
      const step = (kind, fields) => {
        const next = stepAsyncGenerator(plan, clone(state), event(kind, fields))
        state = next.state
        return next
      }
      let sawCatch = false
      const drain = () => {
        for (let i = 0; state.jobs.length && i < 16; i++) {
          step('tick')
          if (Object.hasOwn(state.frame, 'error')) {
            sawCatch = true
            const bad = clone(state)
            bad.frame.error = 'swapped'
            assert.throws(() => stepAsyncGenerator(plan, bad, event('tick')), /Outside/)
          }
        }
        assert.equal(state.jobs.length, 0)
      }
      step('next', { id: 0, value: 0 })
      assert.deepEqual(step('tick').request, { step: 0, label: 'load' })
      step(fixtureReject ? 'next' : 'throw', { id: 1, value: fixtureReject ? 8 : 'injected' })
      assert.deepEqual([state.results, state.observations], [[], []])
      if (fixtureReject) {
        step('fixture-reject', { step: 0, value: 'fixture' })
        reject('fixture')
      } else {
        step('fixture-resolve', { step: 0, value: 5 })
        resolve(5)
      }
      drain()
      await Promise.all([first, second])
      assert.deepEqual(settled, fixtureReject ? [
        { id: 0, done: false, value: 'fixture' }, { id: 1, done: true, value: 9 },
      ] : [{ id: 0, done: false, value: 5 }, { id: 1, done: false, value: 'injected' }])
      assert.deepEqual(state.results, settled)
      if (!fixtureReject) {
        assert.deepEqual(state.observations, [])
        step('next', { id: 2, value: 8 })
        drain()
        assert.deepEqual(await native.next(8), { done: true, value: 9 })
        assert.deepEqual(state.results[2], { id: 2, done: true, value: 9 })
      }
      assert.ok(sawCatch)
      assert.deepEqual(state.observations, nativeTape)
      assert.deepEqual(nativeTape, [8])
    }
  }, 'portable-async-generator.mjs')
})

test('unchanged typed for-await demands next before each body and awaits close on break only', async () => {
  await withGenerator('19f646e931d1ee2f6ca267335d9d383e1f3af82e', async ({
    lowerForAwait, replayForAwait,
  }) => {
    const typed = `
      import type { Count } from "./types.js";
      declare function fixture(): AsyncIterable<Count>;
      declare function pause(item: Count): Promise<Count>;
      export async function run(): Promise<Count> {
        let sum: Count = 0;
        for await (const item of fixture()) {
          const reply: Count = await pause(item);
          if (reply === 0) break;
          sum = sum + reply;
        }
        return sum;
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /for await \(const item of fixture\(\)\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|AsyncIterable/)
      return javascript[entry]
    }
    assert.throws(() => emit(typed.replace('AsyncIterable<Count>', 'Count')),
      error => error.phase === 'typecheck' && error.codes.includes(2504))
    const unsupported = emit(typed.replace('const reply: Count = await pause(item);',
      'const reply: Count = await pause(item + 1);'))
    assert.throws(() => lowerForAwait(unsupported), /Outside/)
    const plan = clone(lowerForAwait(emit(typed)))
    for (const values of [[0], [5, 0], [5, 8]]) {
      const trace = []
      let index = 0, closeAck, closeStarted, nativeResult
      const ack = new Promise(resolve => { closeAck = resolve })
      const started = new Promise(resolve => { closeStarted = resolve })
      const fixture = () => ({
        [Symbol.asyncIterator]() { return this },
        async next() { trace.push('next'); return index < 2 ? { done: false, value: ++index } : { done: true } },
        async return() { trace.push('close'); closeStarted(); await ack; return { done: true } },
      })
      const pause = async item => { trace.push(['body', item]); return values[item - 1] }
      async function reference() {
        let sum = 0
        for await (const item of fixture()) {
          const reply = await pause(item)
          if (reply === 0) break
          sum += reply
        }
        return sum
      }
      const native = reference().then(value => { nativeResult = value })
      const journal = []
      let state = replayForAwait(plan, journal)
      const requests = []
      for (let i = 0; state.request && i < 8; i++) {
        const { id, kind, item } = state.request
        requests.push(kind)
        assert.equal(state.result, null)
        if (kind === 'close') {
          await started
          assert.equal(nativeResult, undefined)
          assert.throws(() => replayForAwait(plan, [...journal, { id: id - 1, value: null }]), /Outside/)
          closeAck()
        }
        journal.push({ id, value: kind === 'body' ? values[item - 1] : null })
        state = replayForAwait(plan, journal)
      }
      assert.equal(state.request, null)
      if (!values.includes(0)) closeAck()
      await native
      assert.deepEqual(requests, values.length === 1 ? ['next', 'body', 'close']
        : values.includes(0) ? ['next', 'body', 'next', 'body', 'close']
          : ['next', 'body', 'next', 'body', 'next'])
      assert.deepEqual({ result: state.result, trace: state.trace }, { result: nativeResult, trace })
    }
  }, 'portable-for-await.mjs')
})

test('typed for-await preserves close failure precedence without extra operations', async () => {
  await withGenerator('a7964c29f76e5791d9ab5af28a3b1ed26e17883b', async ({
    lowerForAwait, replayForAwait,
  }) => {
    const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
      './state.ts': 'export {};', './types.ts': 'export type Count = number;',
      './entry.ts': `
        import type { Count } from "./types.js";
        declare function fixture(): AsyncIterable<Count>;
        declare function pause(item: Count): Promise<Count>;
        export async function run(): Promise<Count> {
          let sum: Count = 0;
          for await (const item of fixture()) {
            const reply: Count = await pause(item);
            if (reply === 0) break;
            sum = sum + reply;
          }
          return sum;
        }`,
    }).moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.match(javascript[entry], /for await \(const item of fixture\(\)\)/)
    assert.doesNotMatch(javascript[entry], /import|declare|Count|AsyncIterable/)
    const plan = clone(lowerForAwait(javascript[entry]))
    for (const [values, expected, expectedTrace] of [
      [[null, 0, null], { result: 0 }, ['next', ['body', 1], 'close']],
      [[null, 0, 'close error'], { result: null, error: 'close error' }, ['next', ['body', 1], 'close']],
      [[null, 'body error', 'close error'], { result: null, error: 'body error' }, ['next', ['body', 1], 'close']],
      [['next error'], { result: null, error: 'next error' }, ['next']],
    ]) {
      const trace = []
      let cursor = 0
      const reply = () => {
        assert.ok(cursor < values.length, 'unexpected native operation')
        const value = values[cursor++]
        if (typeof value === 'string') throw value
        return value
      }
      const fixture = () => ({
        [Symbol.asyncIterator]() { return this },
        async next() { trace.push('next'); reply(); return { done: false, value: 1 } },
        async return() { trace.push('close'); reply(); return { done: true } },
      })
      const pause = async item => { trace.push(['body', item]); return reply() }
      async function reference() {
        let sum = 0
        for await (const item of fixture()) {
          const value = await pause(item)
          if (value === 0) break
          sum += value
        }
        return sum
      }
      const outcome = await reference().then(result => ({ result }), error => ({ result: null, error }))
      assert.deepEqual(outcome, expected)
      assert.deepEqual(trace, expectedTrace)
      assert.equal(cursor, values.length)
      const journal = []
      for (const value of values) {
        const state = replayForAwait(plan, journal)
        assert.equal(state.result, null)
        assert.equal(state.error, undefined)
        assert.ok(state.request)
        const { id, kind } = state.request
        assert.equal(kind, ['next', 'body', 'close'][journal.length])
        journal.push(typeof value === 'string' ? { id, reject: value } : { id, value })
      }
      assert.deepEqual(replayForAwait(plan, journal), { request: null, ...expected, trace })
      assert.throws(() => replayForAwait(plan, [...journal, { id: journal.length, value: null }]), /Outside/)
    }
  }, 'portable-for-await.mjs')
})

test('unchanged typed class emit waits before construction and preserves receiver identity', async () => {
  await withGenerator('2711f37f1cc9a4813e49e32813a4d9260a861f20', async ({
    lowerClass, beginClass, finishClass,
  }) => {
    const typed = `
      import type { Count, Readings } from "./types.js";
      declare function pause(label: "delta"): Promise<Count>;
      export async function run(): Promise<Readings> {
        class Counter {
          public value: Count = 3;
          constructor(delta: Count) { this.value = this.value + delta; }
          public read(): Count { return this.value; }
        }
        const a = new Counter(await pause("delta"));
        const b = new Counter(8);
        return [a.read(), b.read(), a === b];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number; export type Readings = [Count, Count, boolean];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /class Counter\s*\{(?:\s*static kind = 1;)?\s*value = 3;/)
      assert.doesNotMatch(javascript[entry], /import|declare|public|Count:|Readings/)
      return javascript[entry]
    }
    const plan = clone(lowerClass(emit(typed)))
    const frame = beginClass(plan)
    assert.deepEqual(frame, { format: 'portable-class-frame/1', plan, request: { id: 0, label: 'delta' }, heap: [] })
    for (const delta of [4, 8]) {
      const observations = []
      let release
      const gate = new Promise(resolve => { release = resolve })
      async function reference() {
        class Counter {
          value = (observations.push('field'), 3)
          constructor(delta) { observations.push(['ctor', this.value, delta]); this.value += delta }
          read() { return this.value }
        }
        const a = new Counter(await gate)
        const b = new Counter(8)
        return [a.read(), b.read(), a === b]
      }
      const native = reference()
      await Promise.resolve()
      assert.deepEqual(observations, [])
      release(delta)
      const actual = finishClass(plan, { id: 0, value: delta })
      assert.deepEqual(actual.result, await native)
      assert.deepEqual(actual.result, [3 + delta, 11, false])
      assert.deepEqual(actual.heap, [{ id: 0, fields: { value: 3 + delta } }, { id: 1, fields: { value: 11 } }])
      assert.deepEqual(observations, ['field', ['ctor', 3, delta], 'field', ['ctor', 3, 8]])
    }
    assert.throws(() => finishClass(plan, { id: 1, value: 4 }), /Outside/)
    assert.throws(() => emit(typed.replace('new Counter(8)', 'new Counter("bad")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    const outside = emit(typed.replace('public value: Count = 3;', 'static kind = 1; public value: Count = 3;'))
    assert.match(outside, /static kind = 1;/)
    assert.throws(() => lowerClass(outside), /Outside/)
  }, 'portable-class.mjs')
})

test('typed derived class emit preserves base and derived initialization around super', async () => {
  await withGenerator('2c939c025a34c008722c03cda02583d2c9f45e50', async ({
    lowerDerivedClass, beginDerivedClass, finishDerivedClass,
  }) => {
    const typed = `
      import type { Count, Fields } from "./types.js";
      declare function pause(label: "delta"): Promise<Count>;
      export async function run(): Promise<Fields> {
        class Base {
          public base: Count = 3;
          constructor(delta: Count) { this.base = this.base + delta; }
        }
        class Derived extends Base {
          public derived: Count = this.base + 7;
          constructor(delta: Count) { super(delta + 2); this.derived = this.derived + 5; }
        }
        const obj = new Derived(await pause("delta"));
        return [obj.base, obj.derived];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number; export type Fields = [Count, Count];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /class Derived extends Base/)
      assert.match(javascript[entry], /derived = this\.base \+ 7;/)
      assert.doesNotMatch(javascript[entry], /import|declare|public|Count|Fields/)
      return javascript[entry]
    }
    const plan = clone(lowerDerivedClass(emit(typed)))
    const initial = beginDerivedClass(plan)
    assert.deepEqual(initial.heap, [])
    assert.deepEqual(initial.request, { id: 0, label: 'delta' })
    for (const value of [-3, 4]) {
      const trace = []
      let release
      const gate = new Promise(resolve => { release = resolve })
      class Base {
        base = (trace.push('base-field'), 3)
        constructor(delta) { trace.push('base-body'); this.base += delta }
      }
      class Derived extends Base {
        derived = (trace.push('derived-field'), this.base + 7)
        constructor(delta) { super(delta + 2); trace.push('derived-body'); this.derived += 5 }
      }
      const reference = (async () => new Derived(await gate))()
      await Promise.resolve()
      assert.deepEqual(trace, [])
      release(value)
      const instance = await reference
      const actual = finishDerivedClass(plan, { id: 0, value })
      assert.deepEqual(actual.result, [instance.base, instance.derived])
      assert.deepEqual(actual.result, [value + 5, value + 17])
      assert.deepEqual(trace, ['base-field', 'base-body', 'derived-field', 'derived-body'])
      assert.deepEqual(actual.trace, trace)
    }
    assert.throws(() => finishDerivedClass(plan, { id: 1, value: 4 }), /Outside/)
    assert.throws(() => emit(typed.replace('super(delta + 2); this.derived = this.derived + 5;',
      'this.derived = this.derived + 5; super(delta + 2);')),
    error => error.phase === 'typecheck' && error.codes.includes(17009))
    const outside = emit(typed.replace('public base: Count = 3;', 'static kind = 1; public base: Count = 3;'))
    assert.match(outside, /static kind = 1;/)
    assert.throws(() => lowerDerivedClass(outside), /Outside/)
  }, 'portable-class.mjs')
})

test('typed private fields retain distinct runtime brands after assertion erasure', async () => {
  await withGenerator('1e9952762d53609ef82bbdac484c3f739cab9eb7', ({
    lowerPrivateClass, runPrivateClass,
  }) => {
    const typed = (first, second) => `
      import type { Count } from "./types.js";
      export function run(): (Count | boolean)[] {
        class A { #x: Count = ${first}; static read(o: A): Count { return o.#x; } }
        class B { #x: Count = ${second}; static read(o: B): Count { return o.#x; } }
        const a = new A(), b = new B();
        const out: (Count | boolean)[] = [A.read(a), B.read(b)];
        try { A.read(b as unknown as A); } catch (error: unknown) { out.push(error instanceof TypeError); }
        return out;
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /A\.read\(b\);/)
      assert.match(javascript[entry], /return o\.#x;/)
      assert.doesNotMatch(javascript[entry], /import|Count|: unknown| as /)
      return javascript[entry]
    }
    const reference = (first, second) => {
      class A { #x = first; static read(o) { return o.#x } }
      class B { #x = second; static read(o) { return o.#x } }
      const a = new A(), b = new B()
      const out = [A.read(a), B.read(b)]
      try { A.read(b) } catch (error) { out.push(error instanceof TypeError) }
      return out
    }
    for (const [first, second] of [[4, 4], [9, 7]]) {
      const plan = clone(lowerPrivateClass(emit(typed(first, second))))
      const actual = runPrivateClass(plan)
      assert.deepEqual(actual.result, reference(first, second))
      assert.deepEqual(actual.result, [first, second, true])
      assert.deepEqual(actual.heap.map(({ id, brand, value }) => [id, brand, value]),
        [[0, 0, first], [1, 1, second]])
      assert.throws(() => runPrivateClass({ ...plan, brands: [0, 0] }), /Outside/)
    }
    assert.throws(() => emit(typed(4, 4).replace('b as unknown as A', 'b')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
  }, 'portable-class.mjs')
})

test('typed super method retains derived receiver after override modifier erasure', async () => {
  await withGenerator('e81354af0bed8c7f39745639c44ca34be348f0c5', async ({
    lowerDerivedClass, beginDerivedClass, finishDerivedClass,
  }) => {
    const typed = `
      import type { Count, Fields } from "./types.js";
      declare function pause(label: "delta"): Promise<Count>;
      export async function run(): Promise<Fields> {
        class Base {
          public base: Count = 3;
          constructor(delta: Count) { this.base = this.base + delta; }
          read(): Count { return this.base; }
        }
        class Derived extends Base {
          public derived: Count = this.base + 7;
          constructor(delta: Count) { super(delta + 2); this.derived = this.derived + 5; }
          override read(): Count { return super.read() + this.derived; }
        }
        const obj = new Derived(await pause("delta"));
        return [obj.base, obj.read()];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number; export type Fields = [Count, Count];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /class Derived extends Base/)
      assert.doesNotMatch(javascript[entry], /import|declare|public|override|Count|Fields/)
      return javascript[entry]
    }
    const js = emit(typed)
    assert.match(js, /return super\.read\(\) \+ this\.derived;/)
    const plan = clone(lowerDerivedClass(js))
    assert.deepEqual(beginDerivedClass(plan).heap, [])
    for (const delta of [0, 6]) {
      const trace = []
      class Base {
        base = 3
        constructor(delta) { this.base += delta }
        read() { trace.push('base-method'); return this.base }
      }
      class Derived extends Base {
        derived = this.base + 7
        constructor(delta) { super(delta + 2); this.derived += 5 }
        read() { trace.push('derived-method'); return super.read() + this.derived }
      }
      const obj = new Derived(await Promise.resolve(delta))
      const actual = finishDerivedClass(plan, { id: 0, value: delta })
      assert.deepEqual(actual.result, [obj.base, obj.read()])
      assert.deepEqual(actual.result, [delta + 5, 2 * delta + 22])
      assert.deepEqual(actual.trace.slice(-2), trace)
      assert.deepEqual(trace, ['derived-method', 'base-method'])
      assert.deepEqual(actual.heap, [{ id: 0, fields: { base: obj.base, derived: obj.derived } }])
    }
    assert.throws(() => emit(typed.replace('override read(): Count', 'override other(): Count')),
      error => error.phase === 'typecheck' && error.codes.includes(4113))
    const outside = emit(typed.replace('super.read()', 'this.read()'))
    assert.match(outside, /return this\.read\(\) \+ this\.derived;/)
    assert.throws(() => lowerDerivedClass(outside), /Outside/)
  }, 'portable-class.mjs')
})

test('typed private inheritance retains both lexical slots on the super receiver', async () => {
  await withGenerator('35a91e60e7fdd4eff7fb3211e97b5081ea9ac26a', ({
    lowerPrivateInheritance, runPrivateInheritance,
  }) => {
    const typed = input => `
      import type { Count, Pair } from "./types.js";
      export function run(): Pair {
        class A {
          #x: Count = 3;
          constructor(n: Count) { this.#x = this.#x + n; }
          read(): Count | Pair { return this.#x; }
        }
        class B extends A {
          #x: Count = 7;
          constructor(n: Count) { super(n + 2); this.#x = this.#x + n; }
          override read(): Pair { return [super.read() as Count, this.#x]; }
        }
        const o = new B(${input});
        return o.read();
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number; export type Pair = [Count, Count];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /return \[super\.read\(\), this\.#x\];/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|Pair|override| as /)
      return javascript[entry]
    }
    for (const input of [0, 4]) {
      const tape = []
      class A {
        #x = (tape.push(['initialize', 0]), 3)
        constructor(n) { this.#x += n; tape.push(['write', 0, this.#x]) }
        read() { tape.push(['read', 0]); return this.#x }
      }
      class B extends A {
        #x = (tape.push(['initialize', 1]), 7)
        constructor(n) { super(n + 2); this.#x += n; tape.push(['write', 1, this.#x]) }
        read() { const base = super.read(); tape.push(['read', 1]); return [base, this.#x] }
      }
      const plan = clone(lowerPrivateInheritance(emit(typed(input))))
      const actual = runPrivateInheritance(plan)
      assert.deepEqual(actual.result, new B(input).read())
      assert.deepEqual(actual.result, [input + 5, input + 7])
      assert.deepEqual(actual.trace, tape)
      assert.deepEqual(actual.heap, [{ id: 0, slots: [
        { brand: 0, value: input + 5 }, { brand: 1, value: input + 7 },
      ] }])
      assert.throws(() => runPrivateInheritance({ ...plan, brands: [0, 0] }), /Outside/)
    }
    assert.throws(() => emit(typed(4).replace('read(): Count | Pair', 'read(): Count')),
      error => error.phase === 'typecheck' && error.codes.includes(2416))
    assert.throws(() => emit(typed(4).replace('super.read() as Count', 'super.read()')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  }, 'portable-class.mjs')
})

test('typed static class initialization precedes instantiation and stops publication on throw', async () => {
  await withGenerator('4fd9f867be62a138a88b0bbb21189082e1c53046', ({
    lowerStaticClass, runStaticClass,
  }) => {
    const typed = `
      import type { Count } from "./types.js";
      declare function observe(value: Count): Count;
      export function run(fail: boolean): boolean | Count {
        try {
          class A {
            static first: Count = observe(3);
            static { if (fail) throw 17; observe(this.first + 2); }
            static second: Count = observe(this.first + 4);
            own: Count = observe(7);
            constructor() { observe(this.own + 8); }
          }
          const a = new A(), b = new A();
          return a === b;
        } catch (error: unknown) { return error as Count; }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /static \{/)
      assert.match(javascript[entry], /static first = observe\(3\);/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as /)
      return javascript[entry]
    }
    const plan = clone(lowerStaticClass(emit(typed)))
    const reference = fail => {
      const trace = []
      const observe = value => { trace.push(value); return value }
      try {
        class A {
          static first = observe(3)
          static { if (fail) throw 17; observe(this.first + 2) }
          static second = observe(this.first + 4)
          own = observe(7)
          constructor() { observe(this.own + 8) }
        }
        const a = new A(), b = new A()
        return { result: a === b, trace }
      } catch (error) { return { result: error, trace } }
    }
    for (const fail of [false, true]) {
      const { result, trace, heap, classState } = runStaticClass(plan, fail)
      assert.deepEqual({ result, trace }, reference(fail))
      assert.deepEqual(trace, fail ? [3] : [3, 5, 7, 7, 15, 7, 15])
      assert.deepEqual(classState, fail ? null : { first: 3, second: 7 })
      assert.deepEqual(heap, fail ? [] : [{ id: 0, own: 7 }, { id: 1, own: 7 }])
    }
    assert.throws(() => emit(typed.replace('return error as Count', 'return error')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    const outside = emit(typed.replace('observe(this.first + 2);', 'observe(this.first + 2); observe(9);'))
    assert.throws(() => lowerStaticClass(outside), /Outside/)
  }, 'portable-class.mjs')
})

test('normal typed BigInt emit preserves exact bigint and tagged Number values', async () => {
  await withGenerator('a6c4f486e3066d647632ed8b8c1a998b3281aa74', ({
    lowerNumeric, runNumeric,
  }) => {
    const emit = expression => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Numeric = bigint | number;',
        './entry.ts': `import type { Numeric } from "./types.js";
          export function run(): Numeric { return ${expression}; }`,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|Numeric|unknown| as /)
      return javascript[entry]
    }
    for (const [source, native, type] of [
      ['9007199254740993n + 4n', () => 9007199254740993n + 4n, 'bigint'],
      ['-7n / 2n', () => -7n / 2n, 'bigint'],
      ['-0', () => -0, 'number'],
      ['0 / 0', () => 0 / 0, 'number'],
    ]) {
      const result = runNumeric(clone(lowerNumeric(emit(source))))
      const value = native()
      assert.deepEqual(result, {
        kind: 'normal', value: { type, value: Object.is(value, -0) ? '-0' : String(value) },
      })
    }
    assert.throws(() => emit('1n + 2'), error => error.phase === 'typecheck' && error.codes.includes(2365))
    const mixed = emit('1n + (2 as unknown as bigint)')
    assert.match(mixed, /return 1n \+ \(?2\)?;/)
    let thrown
    try { void (1n + 2) } catch (error) { thrown = { kind: 'throw', name: error.name } }
    assert.deepEqual(thrown, { kind: 'throw', name: 'TypeError' })
    assert.deepEqual(runNumeric(clone(lowerNumeric(mixed))), thrown)
    assert.throws(() => lowerNumeric(emit('1n ** 200n')), /Outside/)
  }, 'portable-numeric.mjs')
})

test('typed primitive comparisons retain exact cross-type semantics after union erasure', async () => {
  await withGenerator('4dd0ef64c321ea231eadd1795950b94d99772b57', ({
    lowerNumeric, runNumeric,
  }) => {
    const emit = expression => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Numeric = bigint | number | string;',
        './entry.ts': `import type { Numeric } from "./types.js";
          export function run(): boolean { return ${expression}; }`,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|Numeric| as /)
      return javascript[entry]
    }
    const cases = [
      ['9007199254740993n', '==', '9007199254740993', false],
      ['9007199254740993n', '>', '9007199254740993', true],
      ['9007199254740993n', '==', '"9007199254740993"', true],
      ['9007199254740993n', '<', '"9007199254740994"', true],
      ['2n', '<', '"2.5"', false],
      ['2', '<', '"2.5"', true],
      ['"10"', '<', '"2"', true],
    ]
    const native = [
      9007199254740993n == 9007199254740993,
      9007199254740993n > 9007199254740993,
      9007199254740993n == "9007199254740993",
      9007199254740993n < "9007199254740994",
      2n < "2.5",
      2 < "2.5",
      "10" < "2",
    ]
    for (const [i, [left, op, right, expected]] of cases.entries()) {
      const expression = i === cases.length - 1 ? `${left} ${op} ${right}`
        : op === '==' ? `(${left} as Numeric) ${op} (${right} as Numeric)`
        : `(${left} as unknown as number) ${op} (${right} as unknown as number)`
      const plan = clone(lowerNumeric(emit(expression)))
      assert.equal(native[i], expected)
      assert.deepEqual(runNumeric(plan), { kind: 'normal', value: { type: 'boolean', value: native[i] } })
    }
    assert.throws(() => emit('9007199254740993n == 9007199254740993'),
      error => error.phase === 'typecheck' && error.codes.includes(2367))
  }, 'portable-numeric.mjs')
})

test('typed symbol widening preserves actual local and registered identity across emit', async () => {
  await withGenerator('f4a91fa46a75bc393d952ed260777ac9bdc783fe', ({ lowerSymbol, runSymbol }) => {
    const typed = key => `
      import type { Result } from "./types.js";
      export function run(): Result {
        const a: symbol = Symbol("typed-fixture"), b: symbol = Symbol("typed-fixture"),
          c: symbol = Symbol.for("typed-fixture"), d: symbol = Symbol.for("${key}");
        return [a === b, c === d, a === c, Symbol.keyFor(a), Symbol.keyFor(c)];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Result = [boolean, boolean, boolean, string | undefined, string | undefined];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Symbol\.for\("typed-fixture"\)/)
      assert.doesNotMatch(javascript[entry], /import|Result|: symbol/)
      return javascript[entry]
    }
    for (const key of ['typed-fixture', 'typed-other']) {
      const plan = clone(lowerSymbol(emit(typed(key))))
      // Native model only; portable results carry booleans, a string and a
      // branded absence, not raw native symbols or a global-registry promise.
      const a = Symbol('typed-fixture'), b = Symbol('typed-fixture')
      const c = Symbol.for('typed-fixture'), d = Symbol.for(key)
      const tag = value => value === undefined ? { kind: 'undefined' } : value
      const native = [a === b, c === d, a === c, tag(Symbol.keyFor(a)), tag(Symbol.keyFor(c))]
      assert.deepEqual(runSymbol(plan), native)
      assert.deepEqual(native, [false, key === 'typed-fixture', false, { kind: 'undefined' }, 'typed-fixture'])
    }
    assert.throws(() => emit(typed('typed-fixture').replaceAll(': symbol', '')),
      error => error.phase === 'typecheck' && error.codes.includes(2367))
    assert.throws(() => lowerSymbol(emit(typed('typed-fixture').replace('a === b', 'a == b'))), /Outside/)
  }, 'portable-symbol.mjs')
})

test('normal typed RegExp emit keeps alias state, fresh literals and sticky reset', async () => {
  await withGenerator('bf2c094dbd585cfb317a0f5f4be5079c7cac5245', ({ lowerRegExp, runRegExp }) => {
    const typed = (pattern, input) => `
      import type { Result } from "./types.js";
      export function run(): Result {
        const a: RegExp = ${pattern}, alias: RegExp = a, fresh: RegExp = ${pattern};
        return [a.test("${input}"), alias.lastIndex, alias.test("${input}"), a.lastIndex,
          fresh.lastIndex, fresh.test("no"), alias.test("${input}"), a.lastIndex];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Result = [boolean, number, boolean, number, number, boolean, boolean, number];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /alias = a, fresh = \//)
      assert.doesNotMatch(javascript[entry], /import|Result|: RegExp/)
      return javascript[entry]
    }
    const reference = (a, fresh, input) => {
      const alias = a
      return [a.test(input), alias.lastIndex, alias.test(input), a.lastIndex, fresh.lastIndex,
        fresh.test('no'), alias.test(input), a.lastIndex]
    }
    for (const [pattern, input, native, expected] of [
      ['/ab/g', 'zabab', reference(/ab/g, /ab/g, 'zabab'), [true, 3, true, 5, 0, false, false, 0]],
      ['/ab/y', 'abab', reference(/ab/y, /ab/y, 'abab'), [true, 2, true, 4, 0, false, false, 0]],
      ['/ab/y', 'zabab', reference(/ab/y, /ab/y, 'zabab'), [false, 0, false, 0, 0, false, false, 0]],
    ]) {
      const plan = clone(lowerRegExp(emit(typed(pattern, input))))
      assert.deepEqual(native, expected)
      assert.deepEqual(runRegExp(plan), native)
      assert.deepEqual(runRegExp(plan), native)
    }
    const excluded = emit(typed('/a[b]/y', 'ab'))
    assert.ok(excluded.includes('/a[b]/y'))
    assert.throws(() => lowerRegExp(excluded), /Outside/)
    assert.throws(() => emit(typed('/ab/g', 'abab').replace('a.test("abab")', 'a.test(3)')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
  }, 'portable-regexp.mjs')
})

test('typed compound accessor pins the getter read before await and sets only on success', async () => {
  await withGenerator('61aa6f0b817cfa15fe3c6ee35c9d89ccb78f7956', async ({
    lowerAccessor, beginAccessor, finishAccessor,
  }) => {
    const typed = `
      import type { Count } from "./types.js";
      declare function pause(label: "rhs"): Promise<Count>;
      export async function run(fail: boolean): Promise<Count> {
        const target = {
          v: 4,
          get p(): Count { if (fail) throw 12; return this.v; },
          set p(n: Count) { this.v = n; }
        };
        try { target.p += await pause("rhs"); return target.v; }
        catch (error: unknown) { return error as Count; }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /get p\(\)/)
      assert.match(javascript[entry], /set p\(n\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as /)
      return javascript[entry]
    }
    const js = emit(typed)
    assert.match(js, /target\.p \+= await pause\("rhs"\);/)
    const plan = clone(lowerAccessor(js))
    const reference = async (fail, reject) => {
      const trace = []
      const target = {
        v: 4,
        get p() { trace.push('get'); if (fail) throw 12; return this.v },
        set p(value) { trace.push('set'); this.v = value },
      }
      let release
      const gate = new Promise(resolve => { release = resolve })
      const pause = async () => { trace.push('rhs'); await gate; if (reject) throw 42; return 5 }
      const running = (async () => {
        try { target.p += await pause(); return target.v }
        catch (error) { return error }
      })()
      await Promise.resolve()
      assert.deepEqual(trace, fail ? ['get'] : ['get', 'rhs'])
      assert.equal(target.v, 4)
      release()
      return { result: await running, trace, heap: [{ id: 0, v: target.v }] }
    }
    const paused = beginAccessor(plan, false)
    assert.deepEqual(paused.request, { id: 0, label: 'rhs' })
    assert.deepEqual(paused.trace, ['get', 'rhs'])
    assert.deepEqual(paused.heap, [{ id: 0, v: 4 }])
    for (const [fail, reject, expected] of [
      [false, false, { result: 9, trace: ['get', 'rhs', 'set'], heap: [{ id: 0, v: 9 }] }],
      [false, true, { result: 42, trace: ['get', 'rhs'], heap: [{ id: 0, v: 4 }] }],
      [true, false, { result: 12, trace: ['get'], heap: [{ id: 0, v: 4 }] }],
    ]) {
      const actual = fail ? beginAccessor(plan, true) : finishAccessor(plan, clone(paused),
        reject ? { id: 0, reject: 42 } : { id: 0, value: 5 })
      const { result, trace, heap } = actual
      assert.deepEqual({ result, trace, heap }, await reference(fail, reject))
      assert.deepEqual({ result, trace, heap }, expected)
      assert.equal(actual.request, null)
    }
    assert.throws(() => finishAccessor(plan, { ...paused, prior: 8 }, { id: 0, value: 5 }), /Outside/)
    const outside = emit(typed.replace('target.p +=', 'target["p"] +='))
    assert.match(outside, /target\["p"\] \+=/)
    assert.throws(() => lowerAccessor(outside), /Outside/)
    assert.throws(() => emit(typed.replace('return error as Count', 'return error')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  }, 'portable-accessor.mjs')
})

test('typed logical assignment uses real nullable scalars and preserves single getter evaluation', async () => {
  await withGenerator('c814cc79aaea24fdced856e4f80ba1f60f33bdc1', async ({
    lowerAccessor, beginAccessor, finishAccessor,
  }) => {
    const typed = (op, value) => `
      import type { Cell } from "./types.js";
      declare function pause(label: "rhs"): Promise<Cell>;
      export async function run(fail: boolean): Promise<Cell> {
        const target = {
          v: ${value} as Cell,
          get p(): Cell { if (fail) throw 12; return this.v; },
          set p(n: Cell) { this.v = n; }
        };
        try { target.p ${op} await pause("rhs"); return target.v; }
        catch (error: unknown) { return error as Cell; }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Cell = number | boolean | null;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|declare|Cell|unknown| as /)
      return javascript[entry]
    }
    const reference = async (op, value, replacement) => {
      const trace = []
      const target = {
        v: value,
        get p() { trace.push('get'); return this.v },
        set p(value) { trace.push('set'); this.v = value },
      }
      const pause = async () => { trace.push('rhs'); return replacement }
      if (op === '??=') target.p ??= await pause()
      else if (op === '||=') target.p ||= await pause()
      else target.p &&= await pause()
      return { result: target.v, trace }
    }
    for (const [op, value, replacement, requests] of [
      ['??=', false, 7, false], ['??=', 0, 7, false], ['??=', null, false, true],
      ['||=', false, null, true], ['||=', 7, false, false], ['&&=', false, null, false],
      ['&&=', 7, null, true],
    ]) {
      const js = emit(typed(op, value))
      assert.ok(js.includes(`target.p ${op} await pause("rhs");`))
      const plan = clone(lowerAccessor(js))
      const initial = beginAccessor(plan, false)
      assert.deepEqual(initial.trace, requests ? ['get', 'rhs'] : ['get'])
      assert.equal(initial.heap[0].v, value)
      assert.deepEqual(initial.request, requests ? { id: 0, label: 'rhs' } : null)
      const finished = requests ? finishAccessor(plan, clone(initial), { id: 0, value: replacement }) : initial
      const { result, trace } = finished
      assert.deepEqual({ result, trace }, await reference(op, value, replacement))
      assert.deepEqual(trace, requests ? ['get', 'rhs', 'set'] : ['get'])
      assert.equal(result, requests ? replacement : value)
      if (requests) {
        const rejected = finishAccessor(plan, clone(initial), { id: 0, reject: 42 })
        assert.equal(rejected.result, 42)
        assert.equal(rejected.heap[0].v, value)
        assert.deepEqual(rejected.trace, ['get', 'rhs'])
        assert.throws(() => finishAccessor(plan, clone(initial), {
          id: 0, value: { kind: String(replacement) },
        }), /Outside/)
      } else {
        assert.throws(() => finishAccessor(plan, clone(initial), { id: 0, value: replacement }), /Outside/)
      }
    }
    assert.throws(() => emit(typed('??=', null).replace('pause("rhs")', 'pause("wrong")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
  }, 'portable-accessor.mjs')
})

test('typed computed read coerces its property key before getter and await', async () => {
  await withGenerator('b2a48cb813bbe443f880c4935e6f166e5fa31080', ({
    lowerPropertyKey, beginPropertyKey, finishPropertyKey,
  }) => {
    const typed = `
      import type { Count } from "./types.js";
      declare function observe(label: string): void;
      declare function pause(label: "rhs"): Promise<Count>;
      export async function run(fail: boolean): Promise<Count> {
        const key = { [Symbol.toPrimitive](hint: string): "p" {
          observe(hint); if (fail) throw 12; return "p";
        } };
        const target = { v: 4, get p(): Count { observe("get"); return this.v; } };
        try { return target[key as unknown as "p"] + await pause("rhs"); }
        catch (error: unknown) { return error as Count; }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /\[Symbol\.toPrimitive\]\(hint\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as /)
      return javascript[entry]
    }
    const js = emit(typed)
    assert.match(js, /target\[key\] \+ await pause\("rhs"\)/)
    const plan = clone(lowerPropertyKey(js))
    const native = JSON.parse(execFileSync('node', [
      fileURLToPath(new URL('./typescript-property-key-native.control.mjs', import.meta.url)),
    ], { timeout: 2000, maxBuffer: 4096, encoding: 'utf8' }))
    assert.deepEqual(native.map(({ result, trace }) => [result, trace]),
      [[9, ['string', 'get', 'rhs']], [42, ['string', 'get', 'rhs']], [12, ['string']]])
    for (const { fail, reject, result, trace } of native) {
      const first = beginPropertyKey(plan, fail)
      assert.deepEqual(first.request, fail ? null : { id: 0, label: 'rhs' })
      assert.deepEqual(first.trace, trace)
      const actual = first.request ? finishPropertyKey(plan, clone(first),
        reject ? { id: 0, reject: 42 } : { id: 0, value: 5 }) : first
      assert.deepEqual({ result: actual.result, trace: actual.trace }, { result, trace })
      assert.equal(actual.request, null)
    }
    assert.throws(() => emit(typed.replace('key as unknown as "p"', 'key')),
      error => error.phase === 'typecheck' && error.codes.includes(2538))
    // Computed compound writes are excluded at this older pin; engines disagree in
    // separately reviewed controls; this fixture does not choose a winner.
    const write = emit(typed.replace('return this.v; }', 'return this.v; }, set p(n: Count) { this.v = n; }')
      .replace(' + await pause', ' += await pause'))
    assert.match(write, /target\[key\] \+= await pause\("rhs"\)/)
    assert.throws(() => lowerPropertyKey(write), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed computed compound writes reuse the standards-pinned converted property reference', async () => {
  await withGenerator('f4db5863ec2a248d584ed03851395e57af77fb0a', ({
    lowerPropertyKey, beginPropertyKey, finishPropertyKey,
  }) => {
    const source = `
      import type { Count } from "./types.js";
      declare function observe(label: string): void;
      declare function pause(label: "rhs"): Promise<Count>;
      export async function run(fail: boolean): Promise<Count> {
        const key = { [Symbol.toPrimitive](hint: string): "p" {
          observe(hint); if (fail) throw 12; return "p";
        } };
        const target = {
          v: 4, get p(): Count { observe("get"); return this.v; },
          set p(n: Count) { observe("set"); this.v = n; }
        };
        try { target[key as unknown as "p"] += await pause("rhs"); return target.v; }
        catch (error: unknown) { return error as Count; }
      }`
    const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
      './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
    }).moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.match(javascript[entry], /target\[key\] \+= await pause\("rhs"\);/)
    assert.match(javascript[entry], /\[Symbol\.toPrimitive\]\(hint\)/)
    assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as /)
    const plan = clone(lowerPropertyKey(javascript[entry]))
    const control = fileURLToPath(new URL('./typescript-property-key-native.control.mjs', import.meta.url))
    const bun = JSON.parse(execFileSync(process.execPath, [control, 'write'],
      { timeout: 2000, maxBuffer: 8192, encoding: 'utf8' }))
    assert.deepEqual(bun.map(({ result, trace }) => [result, trace]), [
      [9, ['string', 'get', 'rhs', 'set']], [42, ['string', 'get', 'rhs']], [12, ['string']],
    ])
    for (const { fail, reject, result, trace, heap } of bun) {
      const first = beginPropertyKey(plan, fail)
      if (!fail) {
        assert.deepEqual(first.request, { id: 0, label: 'rhs' })
        assert.deepEqual(first.reference, { receiver: 0, key: 'p' })
        assert.deepEqual(first.trace, ['string', 'get', 'rhs'])
        for (const reference of [{ receiver: 0, key: 'v' }, { receiver: 1, key: 'p' }]) {
          assert.throws(() => finishPropertyKey(plan, { ...first, reference }, { id: 0, value: 5 }), /Outside/)
        }
      }
      const actual = first.request ? finishPropertyKey(plan, clone(first),
        reject ? { id: 0, reject: 42 } : { id: 0, value: 5 }) : first
      assert.deepEqual({ result: actual.result, trace: actual.trace, heap: actual.heap }, { result, trace, heap })
    }
    // Node's second coercion is a version-specific diagnostic, never an
    // alternate contract or a claim that native engines always disagree.
    const nodeVersion = execFileSync('node', ['--version'], { timeout: 2000, encoding: 'utf8' }).trim()
    if (nodeVersion === 'v26.9.0') {
      const node = JSON.parse(execFileSync('node', [control, 'write'],
        { timeout: 2000, maxBuffer: 8192, encoding: 'utf8' }))
      assert.deepEqual(node[0].trace, ['string', 'get', 'rhs', 'string', 'set'])
      assert.deepEqual(node.slice(1), bun.slice(1))
    }
  }, 'portable-accessor.mjs')
})

test('typed descriptor inspection preserves strict writes, deletion and enumerability without invoking getter', async () => {
  await withGenerator('39f655d0246867a8b5f8bd916f2361f3da57f799', ({ lowerDescriptor, runDescriptor }) => {
    const typed = (w, c, e) => `
      import type { Result, Shape } from "./types.js";
      declare function observe(label: "called"): void;
      export function run(): Result {
        const o = { get q(): number { observe("called"); return 0; } } as Shape;
        Object.defineProperty(o, "p", { value: 4, writable: ${w}, configurable: ${c}, enumerable: ${e} });
        let write: boolean = false, drop: boolean = false;
        try { o.p = 9; } catch (error) { write = error instanceof TypeError; }
        const d = Object.getOwnPropertyDescriptor(o, "p")!, q = Object.getOwnPropertyDescriptor(o, "q")!;
        const count = Object.keys(o).length;
        try { delete o.p; } catch (error) { drop = error instanceof TypeError; }
        return [write, drop, count, d.value, d.writable, d.configurable, d.enumerable, typeof q.get, Object.hasOwn(o, "p")];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Result = (number | boolean | string | undefined)[]; export interface Shape { q: number; p?: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.defineProperty\(o, "p"/)
      assert.doesNotMatch(javascript[entry], /import|declare|Result|Shape| as |!/)
      return javascript[entry]
    }
    const reference = (w, c, e) => {
      const trace = []
      const o = { get q() { trace.push('called'); return 0 } }
      Object.defineProperty(o, 'p', { value: 4, writable: w, configurable: c, enumerable: e })
      let write = false, drop = false
      try { o.p = 9 } catch (error) { write = error instanceof TypeError }
      const d = Object.getOwnPropertyDescriptor(o, 'p'), q = Object.getOwnPropertyDescriptor(o, 'q')
      const count = Object.keys(o).length
      try { delete o.p } catch (error) { drop = error instanceof TypeError }
      return { result: [write, drop, count, d.value, d.writable, d.configurable, d.enumerable,
        typeof q.get, Object.hasOwn(o, 'p')], trace }
    }
    for (const w of [false, true]) for (const c of [false, true]) for (const e of [false, true]) {
      const plan = clone(lowerDescriptor(emit(typed(w, c, e))))
      const actual = runDescriptor(plan)
      assert.deepEqual(actual, reference(w, c, e))
      assert.deepEqual(actual, {
        result: [!w, !c, e ? 2 : 1, w ? 9 : 4, w, c, e, 'function', !c], trace: [],
      })
    }
    assert.throws(() => emit(typed(true, true, true).replace(' as Shape', '')),
      error => error.phase === 'typecheck' && error.codes.includes(2339))
    assert.throws(() => emit(typed(true, true, true).replaceAll('")!', '")')),
      error => error.phase === 'typecheck' && error.codes.includes(18048))
    const invocation = emit(typed(true, true, true).replace('typeof q.get', 'q.get!()'))
    assert.match(invocation, /q\.get\(\)/)
    assert.throws(() => lowerDescriptor(invocation), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed strict ESM distinguishes object integrity from static mutability', async () => {
  await withGenerator('ad56b94afd3972f508577ba57a82aa12c2cc7616', ({ lowerIntegrity, runIntegrity }) => {
    const typed = mode => `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const o = { p: 3 } as Shape;
        Object.${mode}(o);
        let write: boolean = false, add: boolean = false, drop: boolean = false;
        try { o.p = 8; } catch (error) { write = error instanceof TypeError; }
        try { o.q = 5; } catch (error) { add = error instanceof TypeError; }
        const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)];
        const value = o.p;
        try { delete o.p; } catch (error) { drop = error instanceof TypeError; }
        return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, "q")];
      }`
    const emit = (source, shape = 'export interface Shape { p?: number; q?: number }') => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': shape, './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /try \{\s*delete o\.p;/)
      assert.doesNotMatch(javascript[entry], /import|declare|Shape| as /)
      return javascript[entry]
    }
    const native = mode => {
      const o = { p: 3 }
      Object[mode](o)
      let write = false, add = false, drop = false
      try { o.p = 8 } catch (e) { write = e instanceof TypeError }
      try { o.q = 5 } catch (e) { add = e instanceof TypeError }
      const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)]
      const value = o.p
      try { delete o.p } catch (e) { drop = e instanceof TypeError }
      return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, 'q')]
    }
    for (const [mode, expected] of [
      ['preventExtensions', [false, true, false, [false, false, false], 8, [], false]],
      ['seal', [false, true, true, [false, true, false], 8, ['p'], false]],
      ['freeze', [true, true, true, [false, true, true], 3, ['p'], false]],
    ]) {
      const js = emit(typed(mode))
      assert.ok(js.includes(`Object.${mode}(o);`))
      const plan = clone(lowerIntegrity(js))
      assert.deepEqual(runIntegrity(plan), native(mode))
      assert.deepEqual(runIntegrity(plan), expected)
    }
    assert.throws(() => emit(typed('seal'), 'export interface Shape { readonly p?: number; q?: number }'),
      error => error.phase === 'typecheck' && error.codes.includes(2540))
    assert.throws(() => emit(typed('seal'), 'export interface Shape { p: number; q?: number }'),
      error => error.phase === 'typecheck' && error.codes.includes(2790))
    assert.throws(() => lowerIntegrity(emit(typed('isExtensible'))), /Outside/)
  }, 'portable-accessor.mjs')
})

test('unchanged typed ESM composes a nonenumerable descriptor with seal and freeze', async () => {
  await withGenerator('8b50af42ebdaf579e96b6edb21e680f5109860f0', ({ lowerIntegrity, runIntegrity }) => {
    const typed = mode => `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const o = {} as Shape;
        Object.defineProperty(o, "p", { value: 3, writable: true, configurable: true, enumerable: false });
        Object.${mode}(o);
        let write: boolean = false, add: boolean = false, drop: boolean = false;
        try { o.p = 8; } catch (error) { write = error instanceof TypeError; }
        try { o.q = 5; } catch (error) { add = error instanceof TypeError; }
        const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)];
        const value = o.p;
        try { delete o.p; } catch (error) { drop = error instanceof TypeError; }
        return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, "q")];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export interface Shape { p?: number; q?: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.defineProperty\(o, "p", \{ value: 3, writable: true, configurable: true, enumerable: false \}\);/)
      assert.doesNotMatch(javascript[entry], /import|Shape| as /)
      return javascript[entry]
    }
    const reference = mode => {
      const o = {}
      Object.defineProperty(o, 'p', { value: 3, writable: true, configurable: true, enumerable: false })
      Object[mode](o)
      let write = false, add = false, drop = false
      try { o.p = 8 } catch (error) { write = error instanceof TypeError }
      try { o.q = 5 } catch (error) { add = error instanceof TypeError }
      const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)]
      const value = o.p
      try { delete o.p } catch (error) { drop = error instanceof TypeError }
      return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, 'q')]
    }
    for (const [mode, expected] of [
      ['seal', [false, true, true, [false, true, false], 8, [], false]],
      ['freeze', [true, true, true, [false, true, true], 3, [], false]],
    ]) {
      const plan = clone(lowerIntegrity(emit(typed(mode))))
      assert.deepEqual(runIntegrity(plan), reference(mode))
      assert.deepEqual(runIntegrity(plan), expected)
      assert.throws(() => runIntegrity({ ...plan, enumerable: 0 }), /Outside/)
    }
    assert.throws(() => emit(typed('seal').replace(' as Shape', '')),
      error => error.phase === 'typecheck' && error.codes.includes(2339))
  }, 'portable-accessor.mjs')
})

test('typed frozen own accessor still updates captured state through its receiver', async () => {
  await withGenerator('a97649f9f990ca14ae5072e75d5d9ee4b5b8e035', ({
    lowerFrozenAccessor, runFrozenAccessor,
  }) => {
    const typed = input => `
      import type { Count } from "./types.js";
      export function run(): unknown[] {
        let captured: Count = 2;
        const o = { p: 4, get q(): Count { return captured; },
          set q(n: Count) { captured = n + this.p; } };
        Object.freeze(o);
        let blocked: boolean = false;
        try { o.p = 5; } catch (error) { blocked = error instanceof TypeError; }
        o.q = ${input};
        const d = Object.getOwnPropertyDescriptor(o, "q")!;
        return [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o)];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /set q\(n\) \{ captured = n \+ this\.p; \}/)
      assert.doesNotMatch(javascript[entry], /import|Count|!/)
      return javascript[entry]
    }
    const native = input => {
      let captured = 2
      const o = { p: 4, get q() { return captured }, set q(n) { captured = n + this.p } }
      Object.freeze(o)
      let blocked = false
      try { o.p = 5 } catch (error) { blocked = error instanceof TypeError }
      o.q = input
      const d = Object.getOwnPropertyDescriptor(o, 'q')
      return [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o)]
    }
    for (const input of [8, 3]) {
      const js = emit(typed(input))
      assert.match(js, /Object\.freeze\(o\);/)
      const plan = clone(lowerFrozenAccessor(js))
      assert.deepEqual(runFrozenAccessor(plan), native(input))
      assert.deepEqual(runFrozenAccessor(plan), [true, 4, input + 4, false, 'function', true])
      assert.throws(() => runFrozenAccessor({ ...plan, ordinary: Infinity }), /Outside/)
    }
    assert.throws(() => emit(typed(8).replace('o.p = 5', '(o as Readonly<{ p: Count }>).p = 5')),
      error => error.phase === 'typecheck' && error.codes.includes(2540))
    assert.throws(() => emit(typed(8).replace('"q")!', '"q")')),
      error => error.phase === 'typecheck' && error.codes.includes(18048))
  }, 'portable-accessor.mjs')
})

test('typed frozen computed accessor updates captured state only after successful resume', async () => {
  await withGenerator('4208f1fe3e5de29aa82f4ac2c7075cfa57d39daf', async ({
    lowerFrozenAccessor, beginFrozenAccessor, finishFrozenAccessor,
  }) => {
    const source = `
      import type { Count } from "./types.js";
      declare function observe(hint: string): void;
      declare function pause(label: "rhs"): Promise<Count>;
      export async function run(fail: boolean): Promise<unknown[]> {
        let captured: Count = 2;
        const o = { p: 4, get q(): Count { return captured; },
          set q(n: Count) { captured = n + this.p; } };
        Object.freeze(o);
        let blocked: boolean = false;
        try { o.p = 5; } catch (error) { blocked = error instanceof TypeError; }
        const key = { [Symbol.toPrimitive](hint: string): "q" {
          observe(hint); if (fail) throw 17; return "q";
        } };
        let errorCode: Count = 0;
        try { o[key as unknown as "q"] += await pause("rhs"); }
        catch (error: unknown) { errorCode = error as Count; }
        const d = Object.getOwnPropertyDescriptor(o, "q")!;
        return [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o), errorCode];
      }`
    const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
      './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
    }).moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.match(javascript[entry], /o\[key\] \+= await pause\("rhs"\);/)
    assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as |!/)
    const plan = clone(lowerFrozenAccessor(javascript[entry]))
    // A controlled Bun native comparison. The separately measured Node
    // double-coercion on successful writes is not this portable contract.
    const reference = async (fail, reject) => {
      const trace = []
      let captured = 2
      const o = { p: 4, get q() { trace.push('get'); return captured },
        set q(n) { trace.push('set'); captured = n + this.p } }
      Object.freeze(o)
      let blocked = false
      try { o.p = 5 } catch (error) { blocked = error instanceof TypeError }
      const key = { [Symbol.toPrimitive](hint) { trace.push(hint); if (fail) throw 17; return 'q' } }
      const pause = async () => { trace.push('rhs'); if (reject) throw 9; return 8 }
      let errorCode = 0
      try { o[key] += await pause() } catch (error) { errorCode = error }
      const d = Object.getOwnPropertyDescriptor(o, 'q')
      return { result: [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o), errorCode], trace }
    }
    for (const [fail, reject, captured, errorCode, trace] of [
      [false, false, 14, 0, ['string', 'get', 'rhs', 'set', 'get']],
      [false, true, 2, 9, ['string', 'get', 'rhs', 'get']],
      [true, false, 2, 17, ['string', 'get']],
    ]) {
      const first = beginFrozenAccessor(plan, fail)
      if (!fail) {
        assert.equal(first.prior, 2)
        assert.equal(first.captured, 2)
        assert.deepEqual(first.reference, { receiver: 0, key: 'q' })
        assert.deepEqual(first.request, { id: 0, label: 'rhs' })
        const reply = { id: 0, value: 8 }
        assert.throws(() => finishFrozenAccessor(plan, { ...first, captured: 6 }, reply), /Outside/)
        assert.throws(() => finishFrozenAccessor(plan, {
          ...first, reference: { receiver: 1, key: 'q' },
        }, reply), /Outside/)
      } else assert.equal(first.request, null)
      const { result, trace: actualTrace } = first.request ? finishFrozenAccessor(plan, clone(first),
        reject ? { id: 0, reject: 9 } : { id: 0, value: 8 }) : first
      assert.deepEqual({ result, trace: actualTrace }, await reference(fail, reject))
      assert.deepEqual(result, [true, 4, captured, false, 'function', true, errorCode])
      assert.deepEqual(actualTrace, trace)
    }
  }, 'portable-accessor.mjs')
})

test('unchanged typed descriptor redefinition uses SameValue and distinguishes Object from Reflect', async () => {
  await withGenerator('0e5b06d6fed0813a49bb331d5d37c4570b10bacd', ({ lowerRedefinition, runRedefinition }) => {
    const typed = (first, next, writable) => `
      import type { Result } from "./types.js";
      export function run(): Result {
        const o: object = {};
        Object.defineProperty(o, "p", { value: ${first}, writable: ${writable}, configurable: false });
        let threw: boolean = false;
        try { Object.defineProperty(o, "p", { value: ${next} }); }
        catch (error: unknown) { threw = error instanceof TypeError; }
        const locked: boolean = Reflect.defineProperty(o, "p", { writable: false });
        const unlocked: boolean = Reflect.defineProperty(o, "p", { writable: true });
        const d = Object.getOwnPropertyDescriptor(o, "p")!;
        return [threw, locked, unlocked, Object.is(d.value, NaN), Object.is(d.value, -0), d.writable];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Result = (boolean | undefined)[];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.is\(d\.value, -0\)/)
      assert.doesNotMatch(javascript[entry], /import|Result|: boolean|: unknown|!/)
      return javascript[entry]
    }
    const reference = (first, next, writable) => {
      const o = {}
      Object.defineProperty(o, 'p', { value: first, writable, configurable: false })
      let threw = false
      try { Object.defineProperty(o, 'p', { value: next }) }
      catch (error) { threw = error instanceof TypeError }
      const locked = Reflect.defineProperty(o, 'p', { writable: false })
      const unlocked = Reflect.defineProperty(o, 'p', { writable: true })
      const d = Object.getOwnPropertyDescriptor(o, 'p')
      return [threw, locked, unlocked, Object.is(d.value, NaN), Object.is(d.value, -0), d.writable]
    }
    for (const [initial, next, writable, expected] of [
      ['NaN', 'NaN', false, [false, true, false, true, false, false]],
      ['0', '-0', false, [true, true, false, false, false, false]],
      ['-0', '0', false, [true, true, false, false, true, false]],
      ['0', '-0', true, [false, true, false, false, true, false]],
      ['-0', '-0', false, [false, true, false, false, true, false]],
    ]) {
      const plan = clone(lowerRedefinition(emit(typed(initial, next, writable))))
      assert.deepEqual(runRedefinition(plan), reference(Number(initial), Number(next), writable))
      assert.deepEqual(runRedefinition(plan), expected)
      assert.throws(() => runRedefinition({ ...plan, initial: NaN }), /Outside/)
    }
    assert.throws(() => emit(typed('0', '-0', false).replace('writable: false', 'writable: "false"')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    assert.throws(() => lowerRedefinition(emit(typed('undefined', '-0', true))), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed own-key order sorts only array indices and projects symbol identity as strings', async () => {
  await withGenerator('39bbc640eb6f065c6aef61028bf8f161f669f95c', ({ lowerOwnKeys, runOwnKeys }) => {
    const typed = key => `
      import type { Result } from "./types.js";
      export function run(): Result {
        const a: symbol = Symbol("same"), b: symbol = Symbol("same"),
          c: symbol = Symbol.for("same"), d: symbol = Symbol.for("${key}");
        const o: object = {};
        Object.defineProperty(o, "z", { value: 0, enumerable: true });
        Object.defineProperty(o, a, { value: 0, enumerable: true });
        Object.defineProperty(o, "10", { value: 0, enumerable: true });
        Object.defineProperty(o, "01", { value: 0, enumerable: true });
        Object.defineProperty(o, b, { value: 0, enumerable: true });
        Object.defineProperty(o, "2", { value: 0, enumerable: false });
        Object.defineProperty(o, c, { value: 0, enumerable: true });
        Object.defineProperty(o, "4294967295", { value: 0, enumerable: true });
        Object.defineProperty(o, "4294967294", { value: 0, enumerable: true });
        return [Object.getOwnPropertyNames(o), Object.keys(o),
          Reflect.ownKeys(o).map(k => k === a ? "a" : k === b ? "b" : k === c ? "c" : k), c === d];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Result = [string[], string[], (string | symbol)[], boolean];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Reflect\.ownKeys\(o\)\.map/)
      assert.doesNotMatch(javascript[entry], /import|Result|: symbol|: object/)
      return javascript[entry]
    }
    for (const key of ['same', 'other']) {
      const a = Symbol('same'), b = Symbol('same'), c = Symbol.for('same'), d = Symbol.for(key)
      const o = {}
      for (const [name, enumerable] of [['z', true], [a, true], ['10', true], ['01', true], [b, true],
        ['2', false], [c, true], ['4294967295', true], ['4294967294', true]]) {
        Object.defineProperty(o, name, { value: 0, enumerable })
      }
      const expected = [Object.getOwnPropertyNames(o), Object.keys(o),
        Reflect.ownKeys(o).map(k => k === a ? 'a' : k === b ? 'b' : k === c ? 'c' : k), c === d]
      const actual = runOwnKeys(clone(lowerOwnKeys(emit(typed(key)))))
      assert.deepEqual(actual, expected)
      assert.deepEqual(actual, [
        ['2', '10', '4294967294', 'z', '01', '4294967295'],
        ['10', '4294967294', 'z', '01', '4294967295'],
        ['2', '10', '4294967294', 'z', '01', '4294967295', 'a', 'b', 'c'], key === 'same',
      ])
    }
    assert.throws(() => emit(typed('same').replace('o, "01"', 'o, {}')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    assert.throws(() => lowerOwnKeys(emit(typed('same').replace('o, "01"', 'o, "10"'))), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed inherited setter keeps its receiver while inherited data may shadow or block', async () => {
  await withGenerator('0d3bd60839216c59bc7b8f453a192d608204b6e3', ({ lowerInheritedSet, runInheritedSet }) => {
    const typed = value => `
      import type { Model } from "./types.js";
      export function run(): unknown[] {
        const proto: Model = { data: 2, set via(n: number) { this.own = n + this.data; } };
        Object.defineProperty(proto, "locked", { value: 4, writable: false });
        const o = Object.create(proto) as Model;
        o.data = ${value};
        o.via = 5;
        let blocked: boolean = false;
        try { o.locked = 9; } catch (error) { blocked = error instanceof TypeError; }
        return [o.own, o.data, o.locked, proto.data, proto.locked, Object.hasOwn(proto, "own"), Object.keys(o), blocked];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export interface Model { data: number; via: number; own?: number; locked?: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.create\(proto\);/)
      assert.doesNotMatch(javascript[entry], /import|Model| as |: number/)
      return javascript[entry]
    }
    const native = value => {
      const proto = { data: 2, set via(n) { this.own = n + this.data } }
      Object.defineProperty(proto, 'locked', { value: 4, writable: false })
      const o = Object.create(proto)
      o.data = value
      o.via = 5
      let blocked = false
      try { o.locked = 9 } catch (error) { blocked = error instanceof TypeError }
      return [o.own, o.data, o.locked, proto.data, proto.locked, Object.hasOwn(proto, 'own'), Object.keys(o), blocked]
    }
    for (const value of [0, 8]) {
      const js = emit(typed(value))
      assert.match(js, /set via\(n\) \{ this\.own = n \+ this\.data; \}/)
      const plan = clone(lowerInheritedSet(js))
      assert.deepEqual(runInheritedSet(plan), native(value))
      assert.deepEqual(runInheritedSet(plan), [5 + value, value, 4, 2, 4, false, ['data', 'own'], true])
      assert.throws(() => runInheritedSet({ ...plan, parent: 0 }), /Outside/)
    }
    assert.throws(() => emit(typed(8).replace('o.via = 5', 'o.via = "bad"')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    const outside = emit(typed(8).replace('this.own = n + this.data', 'proto.own = n + this.data'))
    assert.throws(() => lowerInheritedSet(outside), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed Reflect.get separates two-hop property lookup from its explicit receiver', async () => {
  await withGenerator('3b0b6533684dbe401dbab932d6654edfb43dfee3', ({ lowerReflectGet, runReflectGet }) => {
    const typed = value => `
      import type { Model } from "./types.js";
      export function run(): unknown[] {
        const base: Model = { data: 2, get view(): number { return this.data; } };
        const mid = Object.create(base) as Model;
        mid.data = 5;
        const leaf = Object.create(mid) as Model;
        const other: { data: number } = { data: ${value} };
        const before = [leaf.view, Reflect.get(leaf, "view", other), Reflect.get(leaf, "data", other)];
        leaf.data = 7;
        return [before, leaf.view, mid.view, base.view, Object.keys(leaf), Object.keys(mid)];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export interface Model { data: number; readonly view: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const leaf = Object\.create\(mid\);/)
      assert.doesNotMatch(javascript[entry], /import|Model| as |: number/)
      return javascript[entry]
    }
    const native = value => {
      const base = { data: 2, get view() { return this.data } }
      const mid = Object.create(base)
      mid.data = 5
      const leaf = Object.create(mid), other = { data: value }
      const before = [leaf.view, Reflect.get(leaf, 'view', other), Reflect.get(leaf, 'data', other)]
      leaf.data = 7
      return [before, leaf.view, mid.view, base.view, Object.keys(leaf), Object.keys(mid)]
    }
    for (const value of [9, 0]) {
      const plan = clone(lowerReflectGet(emit(typed(value))))
      assert.deepEqual(runReflectGet(plan), native(value))
      assert.deepEqual(runReflectGet(plan), [[5, value, 5], 7, 5, 2, ['data'], ['data']])
      assert.throws(() => runReflectGet({ ...plan, receiver: 'host' }), /Outside/)
    }
    assert.throws(() => emit(typed(9).replace('leaf.data = 7', 'leaf.view = 7')),
      error => error.phase === 'typecheck' && error.codes.includes(2540))
    const outside = emit(typed(9).replace('Reflect.get(leaf, "view", other)', 'Reflect.get(leaf, "view", base)'))
    assert.throws(() => lowerReflectGet(outside), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed Reflect.set separates lookup and write receiver and does not turn refusal into throw', async () => {
  await withGenerator('bf9a340c283f3dbe52f5e3ce8ccda640312838f7', ({ lowerReflectSet, runReflectSet }) => {
    const typed = `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const base: Shape = { data: 2, set via(n: number) { this.own = n + this.data; } };
        const leaf = Object.create(base) as Shape, other: Shape = { data: 9 };
        const setter = Reflect.set(leaf, "via", 4, other);
        const shadow = Reflect.set(leaf, "data", 6, other);
        const fixed = Object.create(base) as Shape;
        Object.preventExtensions(fixed);
        const noAdd = Reflect.set(leaf, "data", 7, fixed);
        let threw: boolean = false;
        try { fixed.data = 7; } catch (error) { threw = error instanceof TypeError; }
        const locked = {} as Shape;
        Object.defineProperty(locked, "data", { value: 11, writable: false });
        const noWrite = Reflect.set(leaf, "data", 8, locked);
        return [setter, shadow, noAdd, threw, noWrite, other.own, other.data, base.data,
          Object.hasOwn(leaf, "own"), Object.hasOwn(fixed, "data"), locked.data];
      }`
    const emit = (source, shape = 'export interface Shape { data: number; via?: number; own?: number }') => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': shape, './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.create\(base\), other = \{ data: 9 \}/)
      assert.doesNotMatch(javascript[entry], /import|Shape| as |: number/)
      return javascript[entry]
    }
    const reference = () => {
      const base = { data: 2, set via(n) { this.own = n + this.data } }
      const leaf = Object.create(base), other = { data: 9 }
      const setter = Reflect.set(leaf, 'via', 4, other), shadow = Reflect.set(leaf, 'data', 6, other)
      const fixed = Object.create(base)
      Object.preventExtensions(fixed)
      const noAdd = Reflect.set(leaf, 'data', 7, fixed)
      let threw = false
      try { fixed.data = 7 } catch (error) { threw = error instanceof TypeError }
      const locked = {}
      Object.defineProperty(locked, 'data', { value: 11, writable: false })
      const noWrite = Reflect.set(leaf, 'data', 8, locked)
      return [setter, shadow, noAdd, threw, noWrite, other.own, other.data, base.data,
        Object.hasOwn(leaf, 'own'), Object.hasOwn(fixed, 'data'), locked.data]
    }
    const plan = clone(lowerReflectSet(emit(typed)))
    assert.deepEqual(runReflectSet(plan), reference())
    assert.deepEqual(runReflectSet(plan), [true, true, false, true, false, 13, 6, 2, false, false, 11])
    assert.throws(() => runReflectSet({ ...plan, receiver: null }), /Outside/)
    assert.throws(() => emit(typed, 'export interface Shape { readonly data: number; via?: number; own?: number }'),
      error => error.phase === 'typecheck' && error.codes.includes(2540))
    const outside = emit(typed.replace('Reflect.set(leaf, "via", 4, other)', 'Reflect.set(leaf, "via", 4, leaf)'))
    assert.throws(() => lowerReflectSet(outside), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed local prototype replacement handles lookup, own shadow, cycles and unchanged identity', async () => {
  await withGenerator('9a9ee4adfa2cf0a8222e085fcce40b5847bf1ebf', ({
    lowerPrototypeChange, runPrototypeChange,
  }) => {
    const typed = value => `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const base: Shape = { p: 2 }, alt: Shape = { p: 4 }, leaf = Object.create(base) as Shape;
        const before: number = leaf.p;
        const changed = Reflect.setPrototypeOf(leaf, alt);
        const inherited: number = leaf.p;
        leaf.p = ${value};
        let cycle: boolean = false;
        try { Object.setPrototypeOf(alt, leaf); }
        catch (error: unknown) { cycle = error instanceof TypeError; }
        Object.preventExtensions(leaf);
        const same = Object.setPrototypeOf(leaf, alt) === leaf;
        const refused = Reflect.setPrototypeOf(leaf, base);
        return [before, changed, inherited, leaf.p, base.p, alt.p, cycle, same, refused, Object.getPrototypeOf(leaf) === alt];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export interface Shape { p: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Reflect\.setPrototypeOf\(leaf, alt\)/)
      assert.doesNotMatch(javascript[entry], /import|Shape| as |: number|: unknown/)
      return javascript[entry]
    }
    const reference = value => {
      const base = { p: 2 }, alt = { p: 4 }, leaf = Object.create(base)
      const before = leaf.p, changed = Reflect.setPrototypeOf(leaf, alt), inherited = leaf.p
      leaf.p = value
      let cycle = false
      try { Object.setPrototypeOf(alt, leaf) } catch (error) { cycle = error instanceof TypeError }
      Object.preventExtensions(leaf)
      const same = Object.setPrototypeOf(leaf, alt) === leaf
      const refused = Reflect.setPrototypeOf(leaf, base)
      return [before, changed, inherited, leaf.p, base.p, alt.p, cycle, same, refused, Object.getPrototypeOf(leaf) === alt]
    }
    for (const value of [0, 8]) {
      const plan = clone(lowerPrototypeChange(emit(typed(value))))
      assert.deepEqual(runPrototypeChange(plan), reference(value))
      assert.deepEqual(runPrototypeChange(plan), [2, true, 4, value, 2, 4, true, true, false, true])
      assert.throws(() => runPrototypeChange({ ...plan, newPrototype: 0 }), /Outside/)
    }
    assert.throws(() => emit(typed(8).replace('leaf.p = 8', 'leaf.p = "bad"')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    const outside = emit(typed(8).replace('Reflect.setPrototypeOf(leaf, base)', 'Reflect.setPrototypeOf(leaf, null)'))
    assert.throws(() => lowerPrototypeChange(outside), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed Map emit preserves SameValueZero, absence, and reinsertion order', async () => {
  await withGenerator('a20d5544062690cb88540cf7e9aa11a0c9c14b4b', ({ lowerMap, runMap }) => {
    const typed = `
      import type { Key } from "./types.js";
      export function run(): unknown[] {
        const m = new Map<Key, string>();
        m.set(NaN, "first");
        m.set(-0, "zero");
        m.set("0", "string");
        m.set(7, "tail");
        m.set(0, "updated");
        m.set(NaN, "second");
        m.delete("0");
        m.set("0", "reinserted");
        return [m.size, m.get(-0), m.get(NaN), m.has("0"), m.get("missing"), Array.from(m.keys())];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Key = number | string;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /new Map\(\)/)
      assert.doesNotMatch(javascript[entry], /import|Map</)
      return javascript[entry]
    }
    const plan = clone(lowerMap(emit(typed)))
    const map = new Map()
    for (const [key, value] of [
      [NaN, 'first'], [-0, 'zero'], ['0', 'string'], [7, 'tail'], [0, 'updated'], [NaN, 'second'],
    ]) map.set(key, value)
    map.delete('0')
    map.set('0', 'reinserted')
    const tag = value => Number.isNaN(value) ? { kind: 'nan' } : value === undefined ? { kind: 'undefined' } : value
    const keys = Array.from(map.keys())
    assert.equal(Object.is(keys[1], 0), true)
    const actual = runMap(plan)
    assert.deepEqual(actual, [map.size, map.get(-0), map.get(NaN), map.has('0'), tag(map.get('missing')), keys.map(tag)])
    assert.deepEqual(actual, [4, 'updated', 'second', true, { kind: 'undefined' }, [{ kind: 'nan' }, 0, 7, '0']])
    const bad = clone(plan)
    bad.writes[0][1] = ['number', NaN]
    assert.throws(() => runMap(bad), /Outside/)
    assert.throws(() => emit(typed.replace('m.set(NaN, "first")', 'm.set({}, "first")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    const negative = 'export function run() { const m = new Map<object, string>(); m.set({}, "first"); return [m.size]; }'
    assert.throws(() => lowerMap(emit(negative)), /Outside/)
  }, 'portable-map.mjs')
})

test('unchanged typed object-key Map distinguishes equal shape from aliased identity', async () => {
  await withGenerator('2eb518c1a8e5d4f7431fbed6325f34d372e8b24b', ({ lowerMap, runMap }) => {
    const typed = `
      import type { Key } from "./types.js";
      export function run(): unknown[] {
        const m = new Map<Key, string>();
        const a: Key = { n: 4 }, b: Key = { n: 4 }, alias: Key = a;
        m.set(a, "a");
        m.set(b, "b");
        m.set(alias, "update");
        return [m.size, m.get(a), m.get(b), m.get(alias), m.has(alias), Array.from(m.keys())];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export interface Key { n: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /new Map\(\)/)
      assert.match(javascript[entry], /alias = a;/)
      assert.doesNotMatch(javascript[entry], /import|Map<|: Key/)
      return javascript[entry]
    }
    const plan = clone(lowerMap(emit(typed)))
    const a = { n: 4 }, b = { n: 4 }, alias = a, map = new Map()
    map.set(a, 'a'); map.set(b, 'b'); map.set(alias, 'update')
    const keys = Array.from(map.keys(), key => ({ kind: 'object-key', id: key === a ? 0 : 1 }))
    const expected = [map.size, map.get(a), map.get(b), map.get(alias), map.has(alias), keys]
    assert.deepEqual(runMap(plan), expected)
    assert.deepEqual(runMap(plan), [2, 'update', 'b', 'update', true,
      [{ kind: 'object-key', id: 0 }, { kind: 'object-key', id: 1 }]])
    const bad = clone(plan)
    bad.writes[0][1] = ['ref', 20]
    assert.throws(() => runMap(bad), /Outside/)
    assert.throws(() => emit(typed.replace('m.set(a, "a")', 'm.set(a, b)')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    const outside = emit(typed.replace('Map<Key, string>', 'Map<Key, Key | string>').replace('m.set(a, "a")', 'm.set(a, b)'))
    assert.throws(() => lowerMap(outside), /Outside/)
  }, 'portable-map.mjs')
})

test('unchanged typed Map iterator observes its live insertion queue after an owned pause', async () => {
  await withGenerator('6b54d657928b55a9e152d74adde42156b3436964', async ({
    lowerMapIterator, beginMapIterator, finishMapIterator,
  }) => {
    const typed = `
      import type { Key } from "./types.js";
      declare function pause(label: "append"): Promise<Key>;
      export async function run(): Promise<unknown[]> {
        const m = new Map<Key, number>();
        m.set("a", 1); m.set("b", 2); m.set("c", 3);
        const it = m.keys();
        const first: Key | undefined = it.next().value;
        const key: Key = await pause("append");
        m.delete("b");
        m.set("b", 4);
        m.set(key, 5);
        return [first, it.next().value, it.next().value, it.next().value, it.next().done];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Key = string | number;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const key = await pause\("append"\);/)
      assert.doesNotMatch(javascript[entry], /import|declare|Map<|: Key/)
      return javascript[entry]
    }
    const plan = clone(lowerMapIterator(emit(typed)))
    const initial = beginMapIterator(plan)
    assert.deepEqual(initial.request, { id: 0, label: 'append' })
    assert.equal(initial.cursor, 1)
    assert.deepEqual(initial.entries.map(({ key }) => key), ['a', 'b', 'c'])
    let release
    const wait = new Promise(resolve => { release = resolve })
    async function native() {
      const m = new Map([['a', 1], ['b', 2], ['c', 3]])
      const it = m.keys(), first = it.next().value
      const key = await wait
      m.delete('b'); m.set('b', 4); m.set(key, 5)
      return [first, it.next().value, it.next().value, it.next().value, it.next().done]
    }
    let result
    const reference = native().then(value => { result = value })
    await Promise.resolve()
    assert.equal(result, undefined)
    release(9)
    await reference
    const reply = { id: 0, value: 9 }
    assert.deepEqual(finishMapIterator(plan, clone(initial), reply), result)
    assert.deepEqual(result, ['a', 'c', 'b', 9, true])
    assert.throws(() => finishMapIterator(plan, { ...initial, cursor: 0 }, reply), /Outside/)
    assert.throws(() => finishMapIterator(plan, initial, { ...reply, id: 1 }), /Outside/)
    const changed = clone(plan)
    changed.values[4] = 99
    assert.throws(() => finishMapIterator(changed, initial, reply), /Outside/)
    assert.throws(() => emit(typed.replace('pause("append")', 'pause("missing")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    const escaped = emit(typed.replace(
      'return [first, it.next().value, it.next().value, it.next().value, it.next().done];', 'return [it];'))
    assert.throws(() => lowerMapIterator(escaped), /Outside/)
  }, 'portable-map.mjs')
})

test('typed byte views share one bounded ArrayBuffer after unchanged emit', async () => {
  await withGenerator('dec3e4f3ea35f6206e546818db1ed4c0317536a1', ({ lowerByteView, runByteView }) => {
    const typed = value => `
      import type { Reading } from "./types.js";
      export function run(): Reading[] {
        const buffer: ArrayBuffer = new ArrayBuffer(4),
          whole: Uint8Array<ArrayBuffer> = new Uint8Array(buffer),
          sub: Uint8Array<ArrayBuffer> = new Uint8Array(buffer, 1, 2);
        whole[1] = ${value};
        sub[1] = -1;
        sub[2] = 13;
        return [whole[1], whole[2], whole[3], sub[0], sub[1], sub[2], sub.byteOffset, sub.length];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = number | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const buffer = new ArrayBuffer\(4\), whole = new Uint8Array\(buffer\), sub = new Uint8Array\(buffer, \d+, 2\)/)
      assert.doesNotMatch(javascript[entry], /import|Reading|Uint8Array</)
      return javascript[entry]
    }
    for (const value of [257, -257]) {
      const buffer = new ArrayBuffer(4), whole = new Uint8Array(buffer), sub = new Uint8Array(buffer, 1, 2)
      whole[1] = value; sub[1] = -1; sub[2] = 13
      const first = value > 0 ? 1 : 255
      const plan = clone(lowerByteView(emit(typed(value))))
      const actual = runByteView(plan)
      assert.deepEqual(actual, { bytes: Array.from(whole), result: [whole[1], whole[2], whole[3],
        sub[0], sub[1], sub[2] === undefined ? { kind: 'undefined' } : sub[2], sub.byteOffset, sub.length] })
      assert.deepEqual(actual, {
        bytes: [0, first, 255, 0], result: [first, 255, 0, first, 255, { kind: 'undefined' }, 1, 2],
      })
      const bad = clone(plan)
      bad.writes[0][0] = -1
      assert.throws(() => runByteView(bad), /Outside/)
    }
    assert.throws(() => emit(typed(257).replace('sub[1] = -1;', 'sub[1] = "bad";')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    assert.throws(() => lowerByteView(emit(typed(257).replace('buffer, 1, 2', 'buffer, 3, 2'))), /Outside/)
  }, 'portable-byte-view.mjs')
})

test('typed DataView emits unchanged endian and bounds operations over shared bytes', async () => {
  await withGenerator('914ec30e939bc90a56d282f7deefe1a77c4ab9fe', ({ lowerDataView, runDataView }) => {
    const typed = (endian, offset) => `
      import type { Reading } from "./types.js";
      export function run(): Reading[] {
        const buffer: ArrayBuffer = new ArrayBuffer(5),
          whole: Uint8Array<ArrayBuffer> = new Uint8Array(buffer),
          view: DataView<ArrayBuffer> = new DataView(buffer, 1, 3);
        view.setUint16(0, 4660, ${endian});
        const little: number = view.getUint16(0, true), big: number = view.getUint16(0, false);
        let readFailed: boolean = false, writeFailed: boolean = false;
        try { view.getUint16(${offset}, false); }
        catch (error: unknown) { readFailed = error instanceof RangeError; }
        try { view.setUint16(${offset}, 999, false); }
        catch (error: unknown) { writeFailed = error instanceof RangeError; }
        return [little, big, whole[1], whole[2], whole[5], readFailed, writeFailed, view.byteOffset, view.byteLength];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = number | boolean | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /new DataView\(buffer, 1, 3\)/)
      assert.doesNotMatch(javascript[entry], /import|Reading|DataView<|Uint8Array<|: unknown/)
      return javascript[entry]
    }
    for (const [littleEndian, offset] of [[true, 2], [false, 2], [true, 1]]) {
      const buffer = new ArrayBuffer(5), whole = new Uint8Array(buffer), view = new DataView(buffer, 1, 3)
      view.setUint16(0, 4660, littleEndian)
      const little = view.getUint16(0, true), big = view.getUint16(0, false)
      let readFailed = false, writeFailed = false
      try { view.getUint16(offset, false) } catch (error) { readFailed = error instanceof RangeError }
      try { view.setUint16(offset, 999, false) } catch (error) { writeFailed = error instanceof RangeError }
      const plan = clone(lowerDataView(emit(typed(littleEndian, offset))))
      const actual = runDataView(plan)
      assert.equal(whole[5], undefined)
      assert.deepEqual(actual, { bytes: Array.from(whole), result: [little, big, whole[1], whole[2],
        { kind: 'undefined' }, readFailed, writeFailed, view.byteOffset, view.byteLength] })
      assert.deepEqual(actual.result.slice(0, 2), littleEndian ? [4660, 13330] : [13330, 4660])
      assert.deepEqual(actual.result.slice(5, 7), [offset === 2, offset === 2])
      assert.deepEqual(actual.bytes, offset === 1 ? [0, 52, 3, 231, 0]
        : littleEndian ? [0, 52, 18, 0, 0] : [0, 18, 52, 0, 0])
      assert.throws(() => runDataView({ ...plan, write: [0, 10, 1] }), /Outside/)
    }
    assert.throws(() => emit(typed(true, 2).replace('4660, true', '4660, 1')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    assert.throws(() => lowerDataView(emit(typed(true, 2).replace('4660, true', '4660, Boolean(1)'))), /Outside/)
  }, 'portable-byte-view.mjs')
})

test('bundled resizable ArrayBuffer declarations enable unchanged ES2022 output without runtime shims', async () => {
  await withGenerator('25b17a584e299cc3c4c3c247abc8db94cfc3bb24', ({
    lowerResizableView, runResizableView,
  }) => {
    const typed = `
      import type { Row } from "./types.js";
      export function run(): Row[] {
        const buffer: ArrayBuffer = new ArrayBuffer(4, { maxByteLength: 8 });
        const whole: Uint8Array<ArrayBuffer> = new Uint8Array(buffer),
          fixed: Uint8Array<ArrayBuffer> = new Uint8Array(buffer, 1, 3),
          tracking: Uint8Array<ArrayBuffer> = new Uint8Array(buffer, 1);
        whole[1] = 7; whole[3] = 99;
        const before: Row = [fixed.length, fixed.byteOffset, fixed[0], tracking.length, tracking[0]];
        buffer.resize(2);
        const shrunk: Row = [fixed.length, fixed.byteOffset, fixed[0], tracking.length, tracking[0]];
        fixed[0] = 9; tracking[0] = 8;
        buffer.resize(4);
        return [before, shrunk, [fixed.length, fixed.byteOffset, fixed[0], fixed[2], tracking.length, tracking[0], tracking[2]]];
      }`
    const sources = source => ({
      './state.ts': 'export {};', './types.ts': 'export type Row = (number | undefined)[];', './entry.ts': source,
    })
    assert.throws(() => emitTypeScriptModuleArtifact(sources(typed)),
      error => error.phase === 'typecheck' && error.codes.includes(2550) && error.codes.includes(2554))
    assert.throws(() => emitTypeScriptModuleArtifact(sources(typed), { libProfile: 'esnext' }),
      error => error.phase === 'compiler-input')
    const emit = source => {
      const { moduleArtifact, checkerGraph } = emitTypeScriptModuleArtifact(sources(source), {
        libProfile: resizableBufferLibProfile,
      })
      const { entry, javascript } = clone(moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(checkerGraph.semanticInputs.bundledDeclarations.includes('lib.es2024.arraybuffer.d.ts'))
      assert.match(javascript[entry], /new ArrayBuffer\(4, \{ maxByteLength: 8 \}\)/)
      assert.doesNotMatch(javascript[entry], /import|: Row|Uint8Array<|__/)
      return javascript[entry]
    }
    const js = emit(typed)
    assert.match(js, /buffer\.resize\(2\);/)
    assert.match(js, /buffer\.resize\(4\);/)
    const plan = clone(lowerResizableView(js))
    const buffer = new ArrayBuffer(4, { maxByteLength: 8 })
    const whole = new Uint8Array(buffer), fixed = new Uint8Array(buffer, 1, 3), tracking = new Uint8Array(buffer, 1)
    whole[1] = 7; whole[3] = 99
    const before = [fixed.length, fixed.byteOffset, fixed[0], tracking.length, tracking[0]]
    buffer.resize(2)
    const shrunk = [fixed.length, fixed.byteOffset, fixed[0], tracking.length, tracking[0]]
    fixed[0] = 9; tracking[0] = 8
    buffer.resize(4)
    const grown = [fixed.length, fixed.byteOffset, fixed[0], fixed[2], tracking.length, tracking[0], tracking[2]]
    const encode = row => row.map(value => value === undefined ? { kind: 'undefined' } : value)
    assert.deepEqual(runResizableView(plan), { bytes: Array.from(whole), result: [before, shrunk, grown].map(encode) })
    assert.deepEqual(runResizableView(plan), { bytes: [0, 8, 0, 0], result: [
      [3, 1, 7, 3, 7], [0, 0, { kind: 'undefined' }, 1, 7], [3, 1, 8, 0, 3, 8, 0],
    ] })
    assert.throws(() => emit(typed.replace('resize(2)', 'resize("bad")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    assert.throws(() => lowerResizableView(emit(typed.replace('resize(2)', 'transfer(2)'))), /Outside/)
  }, 'portable-byte-view.mjs')
})

test('typed object spread creates own data without running the overwritten setter', async () => {
  await withGenerator('e960daa423b439eb1991af47fc85366badf6dce4', ({ lowerObjectSpread, runObjectSpread }) => {
    const typed = `
      import type { Reading } from "./types.js";
      declare function observe(label: "get" | "set"): void;
      export function run(): Reading[] {
        const source = { z: 3, "10": 4, get x(): number { observe("get"); return 7; }, "2": 5 };
        Object.defineProperty(source, "hidden", { value: 9 });
        const target = { set x(n: number) { observe("set"); }, first: 1, ...source, z: 8 };
        const d = Object.getOwnPropertyDescriptor(target, "x")!;
        return [Object.keys(target), target.z, d.value, d.writable, d.enumerable, d.configurable, Object.hasOwn(target, "hidden")];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = string[] | number | boolean | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /set x\(n\) \{ observe\("set"\); \}/)
      assert.doesNotMatch(javascript[entry], /import|declare|Reading|: number|!/)
      return javascript[entry]
    }
    const trace = []
    const source = { z: 3, '10': 4, get x() { trace.push('get'); return 7 }, '2': 5 }
    Object.defineProperty(source, 'hidden', { value: 9 })
    const target = { set x(n) { trace.push('set') }, first: 1, ...source, z: 8 }
    const d = Object.getOwnPropertyDescriptor(target, 'x')
    const js = emit(typed)
    assert.match(js, /\.\.\.source, z: 8/)
    const plan = clone(lowerObjectSpread(js))
    const actual = runObjectSpread(plan)
    assert.deepEqual(actual, { trace, result: [Object.keys(target), target.z, d.value, d.writable,
      d.enumerable, d.configurable, Object.hasOwn(target, 'hidden')] })
    assert.deepEqual(actual, { trace: ['get'], result: [['2', '10', 'x', 'first', 'z'], 8, 7, true, true, true, false] })
    assert.throws(() => emit(typed.replace('"x")!', '"x")')),
      error => error.phase === 'typecheck' && error.codes.includes(18048))
    const outside = emit(typed.replace('...source, z: 8', '...source, extra: 10, z: 8'))
    assert.throws(() => lowerObjectSpread(outside), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed sparse array spread densifies holes while preserving shallow aliases', async () => {
  await withGenerator('2452b83a1d82b2f019573194abe048ce635983ca', ({
    lowerArraySpread, runArraySpread,
  }) => {
    const typed = `
      import type { Child, Slot } from "./types.js";
      export function run(): unknown[] {
        const child: Child = { n: 3 };
        const source: Slot[] = [, null, child], alias: Slot[] = source;
        alias.push(child);
        const copy = [...source];
        child.n = 7;
        source[1] = 8 as unknown as null;
        return [0 in source, 0 in copy, copy[0] === undefined, copy[1] === null, source.length, copy.length,
          copy[2] === copy[3], copy[2] === child, copy[2]!.n, source === copy, source[1], copy[1]];
      }`
    const emit = code => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export interface Child { n: number } export type Slot = Child | null | undefined;',
        './entry.ts': code,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /source = \[, null, child\], alias = source;/)
      assert.doesNotMatch(javascript[entry], /import|Child|Slot| as |!/)
      return javascript[entry]
    }
    const child = { n: 3 }, source = [, null, child], alias = source
    alias.push(child)
    const copy = [...source]
    child.n = 7; source[1] = 8
    const expected = [0 in source, 0 in copy, copy[0] === undefined, copy[1] === null, source.length, copy.length,
      copy[2] === copy[3], copy[2] === child, copy[2].n, source === copy, source[1], copy[1]]
    const js = emit(typed)
    assert.match(js, /\[\.\.\.source\]/)
    assert.match(js, /source\[1\] = 8;/)
    const plan = clone(lowerArraySpread(js))
    assert.deepEqual(runArraySpread(plan), expected)
    assert.deepEqual(expected, [false, true, true, true, 4, 4, true, true, 7, false, 8, null])
    assert.throws(() => emit(typed.replace('copy[2]!.n', 'copy[2].n')),
      error => error.phase === 'typecheck' && error.codes.includes(2533))
    assert.throws(() => lowerArraySpread(emit(typed.replace('[...source]', '[...source.values()]'))), /Outside/)
  }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs'])
})

test('typed object spread copies enumerable symbol identities without exposing raw keys', async () => {
  await withGenerator('04ce3e812d4765a1c42b46dbf9e3522131419d3b', ({
    lowerSymbolSpread, runSymbolSpread,
  }) => {
    const typed = key => `
      import type { SymbolData } from "./types.js";
      export function run(): unknown[] {
        const local: symbol = Symbol("same"), other: symbol = Symbol("same"),
          reg: symbol = Symbol.for("shared"), alias: symbol = Symbol.for("${key}"), hidden: symbol = Symbol("same");
        const source: SymbolData = {};
        Object.defineProperty(source, local, { value: 2, enumerable: true });
        Object.defineProperty(source, reg, { value: 3, enumerable: true });
        Object.defineProperty(source, other, { value: 4, enumerable: true });
        Object.defineProperty(source, hidden, { value: 5 });
        const copy: SymbolData = { ...source };
        const d = Object.getOwnPropertyDescriptor(copy, local)!;
        return [copy[local], copy[other], copy[alias], Object.hasOwn(copy, hidden), Object.keys(copy).length,
          Reflect.ownKeys(copy).map(k => k === local ? "local" : k === reg ? "reg" : k === other ? "other" : "unknown"),
          d.writable, d.enumerable, d.configurable];
      }`
    const emit = (source, shape = 'export type SymbolData = Record<symbol, number | undefined>;') => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': shape, './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const copy = \{ \.\.\.source \};/)
      assert.doesNotMatch(javascript[entry], /import|SymbolData|: symbol|!/)
      return javascript[entry]
    }
    for (const key of ['shared', 'different']) {
      const local = Symbol('same'), other = Symbol('same'), reg = Symbol.for('shared')
      const alias = Symbol.for(key), hidden = Symbol('same'), source = {}
      Object.defineProperty(source, local, { value: 2, enumerable: true })
      Object.defineProperty(source, reg, { value: 3, enumerable: true })
      Object.defineProperty(source, other, { value: 4, enumerable: true })
      Object.defineProperty(source, hidden, { value: 5 })
      const copy = { ...source }
      const d = Object.getOwnPropertyDescriptor(copy, local)
      const expected = [copy[local], copy[other], copy[alias] ?? { kind: 'undefined' },
        Object.hasOwn(copy, hidden), Object.keys(copy).length,
        Reflect.ownKeys(copy).map(k => k === local ? 'local' : k === reg ? 'reg' : k === other ? 'other' : 'unknown'),
        d.writable, d.enumerable, d.configurable]
      const plan = clone(lowerSymbolSpread(emit(typed(key))))
      assert.deepEqual(runSymbolSpread(plan), expected)
      assert.deepEqual(expected, [2, 4, key === 'shared' ? 3 : { kind: 'undefined' },
        false, 0, ['local', 'reg', 'other'], true, true, true])
      assert.throws(() => runSymbolSpread({ ...plan, symbols: ['a', 'b', {}, 'c', 'd'] }), /Outside/)
    }
    assert.throws(() => emit(typed('shared'), 'export type SymbolData = Record<string, number>;'),
      error => error.phase === 'typecheck' && error.codes.includes(2538))
    const raw = emit(typed('shared').replace(/\.map\(k => [^\n]+\),/, ','))
    assert.throws(() => lowerSymbolSpread(raw), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed live Array.values distinguishes sparse undefined before done and sticks after exhaustion', async () => {
  await withGenerator('23c56c4a8f2b8a6a417ea8b45918773ccea8c3a1', async ({
    lowerLiveArrayIterator, beginLiveArrayIterator, finishLiveArrayIterator,
  }) => {
    const typed = `
      import type { Slot } from "./types.js";
      declare function pause(label: "length"): Promise<number>;
      export async function run(): Promise<unknown[]> {
        const source: Slot[] = [4, , 6], alias: Slot[] = source;
        const it: ArrayIterator<Slot> = source.values();
        const first = it.next().value;
        const length: number = await pause("length");
        alias.length = length;
        alias.push(9);
        const a = it.next(), b = it.next(), c = it.next();
        alias.push(8);
        const later = it.next();
        return [first, a.value, a.done, b.value, b.done, c.value, c.done, later.value, later.done];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Slot = number | undefined;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const length = await pause\("length"\);/)
      assert.doesNotMatch(javascript[entry], /import|Slot|ArrayIterator<|declare/)
      return javascript[entry]
    }
    const plan = clone(lowerLiveArrayIterator(emit(typed)))
    const frame = beginLiveArrayIterator(plan)
    assert.deepEqual(frame.request, { id: 0, label: 'length' })
    assert.equal(frame.index, 1)
    const absent = { kind: 'undefined' }
    for (const value of [0, 1, 2, 3, 4]) {
      let release
      const wait = new Promise(resolve => { release = resolve })
      async function reference() {
        const source = [4, , 6], alias = source, it = source.values(), first = it.next().value
        alias.length = await wait
        alias.push(9)
        const a = it.next(), b = it.next(), c = it.next()
        alias.push(8)
        const later = it.next()
        return [first, a.value, a.done, b.value, b.done, c.value, c.done, later.value, later.done]
          .map(slot => slot === undefined ? absent : slot)
      }
      let expected
      const native = reference().then(result => { expected = result })
      await Promise.resolve()
      assert.equal(expected, undefined)
      release(value)
      await native
      const actual = finishLiveArrayIterator(plan, clone(frame), { id: 0, value })
      assert.deepEqual(actual, expected)
      if (value === 2) assert.deepEqual(actual, [4, absent, false, 9, false, absent, true, absent, true])
      if (value === 4) assert.deepEqual(actual, [4, absent, false, 6, false, absent, false, 9, false])
    }
    assert.throws(() => finishLiveArrayIterator(plan, { ...frame, index: 0 }, { id: 0, value: 2 }), /Outside/)
    assert.throws(() => finishLiveArrayIterator(plan, frame, { id: 0, value: 5 }), /Outside/)
    assert.throws(() => emit(typed.replace('pause("length")', 'pause("other")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    assert.throws(() => lowerLiveArrayIterator(emit(typed.replace('source.values()', 'source.keys()'))), /Outside/)
  }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs'])
})

test('typed argument spread follows the awaited leading mutation and precedes trailing push', async () => {
  await withGenerator('abce727a49f083bee9044a6482308f5b68a088c2', async ({
    lowerArgumentSpread, beginArgumentSpread, finishArgumentSpread,
  }) => {
    const typed = `
      import type { Slot } from "./types.js";
      declare function pause(label: "lead"): Promise<number>;
      export async function run(): Promise<unknown[]> {
        const collect = (...args: Slot[]): Slot[] => args;
        const source: Slot[] = [, null, 6], alias: Slot[] = source;
        const result = collect((alias[2] = await pause("lead")), ...source, (alias.push(8), 9));
        return [result.length, result[0], 1 in result, result[1] === undefined, result[2] === null,
          result[3], result[4], source.length, source[3]];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Slot = number | null | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const collect = \(\.\.\.args\) => args;/)
      assert.doesNotMatch(javascript[entry], /import|declare|Slot/)
      return javascript[entry]
    }
    const js = emit(typed)
    assert.match(js, /collect\(\(alias\[2\] = await pause\("lead"\)\), \.\.\.source, \(alias\.push\(8\), 9\)\)/)
    const plan = clone(lowerArgumentSpread(js))
    const frame = beginArgumentSpread(plan)
    assert.deepEqual(frame.request, { id: 0, label: 'lead' })
    assert.equal(frame.initialThird, 6)
    for (const value of [0, 15]) {
      let release
      const gate = new Promise(resolve => { release = resolve })
      const trace = [], source = [, null, 6], alias = source
      const collect = (...args) => { trace.push('collect'); return args }
      const pause = () => { trace.push('lead'); return gate }
      const native = (async () => collect((alias[2] = await pause()), ...source,
        (trace.push('trailing'), alias.push(8), 9)))()
      assert.deepEqual(trace, ['lead'])
      assert.deepEqual(source, [, null, 6])
      release(value)
      const result = await native
      assert.deepEqual(trace, ['lead', 'trailing', 'collect'])
      const actual = finishArgumentSpread(plan, clone(frame), { id: 0, value })
      assert.deepEqual(actual, [result.length, result[0], 1 in result, result[1] === undefined,
        result[2] === null, result[3], result[4], source.length, source[3]])
      assert.deepEqual(actual, [5, value, true, true, true, value, 9, 4, 8])
    }
    assert.throws(() => finishArgumentSpread(plan, { ...frame, initialThird: 15 }, { id: 0, value: 15 }), /Outside/)
    assert.throws(() => finishArgumentSpread(plan, frame, { id: 1, value: 0 }), /Outside/)
    assert.throws(() => emit(typed.replace('alias.push(8)', 'alias.push("bad")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
    const outside = emit(typed.replace('...source, (alias.push', '...source.values(), (alias.push'))
    assert.throws(() => lowerArgumentSpread(outside), /Outside/)
  }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs'])
})

test('typed sparse arguments preserve ordered defaults and unmapped strict arguments after emit', async () => {
  for (const backend of ['a662ecb5de1c62fa94d4055b2cb75fdd97ecbf7a', '2bdba9242673d39137aae41a13b8e834636505f2']) {
    await withGenerator(backend, ({
      lowerDefaultsFromSpread, runDefaultsFromSpread,
    }) => {
      const typed = `
        import type { Args, Slot } from "./types.js";
        export function run(): unknown[][] {
          function collect(a: Slot = 2, b: Slot = a as number + 3, ...tail: Slot[]): unknown[] {
            const prior = arguments[0];
            a = 8;
            return [prior, arguments[0], b, tail.length, 0 in tail, tail[0] === undefined,
              tail[1] === null, arguments.length, 0 in arguments, a];
          }
          const sparse: Args = [, , , null], nulls: Args = [null, null, , null];
          return [collect(...sparse), collect(...nulls), collect()];
        }`
      const emit = source => {
        const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
          './state.ts': 'export {};',
          './types.ts': 'export type Slot = number | null | undefined; export type Args = [a?: Slot, b?: Slot, ...rest: Slot[]];',
          './entry.ts': source,
        }).moduleArtifact)
        assert.deepEqual(Object.keys(javascript), ['./entry.js'])
        assert.match(javascript[entry], /function collect\(a = 2, b = a \+ 3, \.\.\.tail\)/)
        assert.doesNotMatch(javascript[entry], /import|Args|Slot| as /)
        return javascript[entry]
      }
      const collect = function (a = 2, b = a + 3, ...tail) {
        const prior = arguments[0]
        a = 8
        return [prior, arguments[0], b, tail.length, 0 in tail, tail[0] === undefined,
          tail[1] === null, arguments.length, 0 in arguments, a]
      }
      const sparse = [, , , null], nulls = [null, null, , null]
      const absent = { kind: 'undefined' }
      const expected = [collect(...sparse), collect(...nulls), collect()]
        .map(row => row.map(value => value === undefined ? absent : value))
      const plan = clone(lowerDefaultsFromSpread(emit(typed)))
      assert.deepEqual(runDefaultsFromSpread(plan), expected)
      assert.deepEqual(expected, [
        [absent, absent, 5, 2, true, true, true, 4, true, 8],
        [null, null, null, 2, true, true, true, 4, true, 8],
        [absent, absent, 5, 0, false, true, false, 0, false, 8],
      ])
      assert.throws(() => emit(typed.replace('a as number + 3', 'a + 3')),
        error => error.phase === 'typecheck' && error.codes.includes(18047))
      assert.throws(() => runDefaultsFromSpread({ ...plan, first: null }), /Outside/)
    }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs', 'portable-helper-location.mjs', 'portable-completion.mjs'])
  }
})

test('typed object destructuring skips defaults on nullish source but runs them on missing properties', async () => {
  await withGenerator('42a5a66918a061ddaffdf81ce118e79783808fe3', ({
    lowerDestructureSource, runDestructureSource,
  }) => {
    const typed = `
      import type { Shape, Slot } from "./types.js";
      declare function observe(label: "declare" | "assign"): void;
      export function run(mode: number): unknown[] {
        const source = mode === 0 ? null : mode === 1 ? undefined : mode === 2 ? {} : mode === 3 ? { p: null } : { p: 0 };
        let a: Slot = 9, inner: Slot;
        try {
          { let { p: a = (observe("declare"), 10) } = source as Shape; inner = a; }
          ({ p: a = (observe("assign"), 11) } = source as Shape);
          return [inner, a, false];
        } catch (error: unknown) { return [inner, a, error instanceof TypeError]; }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Slot = number | null | undefined; export interface Shape { p?: Slot }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /= source;/)
      assert.match(javascript[entry], /= source\);/)
      assert.doesNotMatch(javascript[entry], /import|declare function|Shape|Slot| as |: unknown/)
      return javascript[entry]
    }
    const plan = clone(lowerDestructureSource(emit(typed)))
    const absent = { kind: 'undefined' }
    const reference = mode => {
      const trace = []
      const source = mode === 0 ? null : mode === 1 ? undefined : mode === 2 ? {} : mode === 3 ? { p: null } : { p: 0 }
      let a = 9, inner, failed = false
      try {
        { let { p: a = (trace.push('declare'), 10) } = source; inner = a }
        ;({ p: a = (trace.push('assign'), 11) } = source)
      } catch (error) { failed = error instanceof TypeError }
      return { trace, result: [inner === undefined ? absent : inner, a, failed] }
    }
    for (const [mode, expected] of [
      [0, { trace: [], result: [absent, 9, true] }],
      [1, { trace: [], result: [absent, 9, true] }],
      [2, { trace: ['declare', 'assign'], result: [10, 11, false] }],
      [3, { trace: [], result: [null, null, false] }],
      [4, { trace: [], result: [0, 0, false] }],
    ]) {
      assert.deepEqual(runDestructureSource(plan, mode), reference(mode))
      assert.deepEqual(runDestructureSource(plan, mode), expected)
    }
    assert.throws(() => emit(typed.replaceAll('source as Shape', 'source')),
      error => error.phase === 'typecheck' && error.codes.includes(2339))
    assert.throws(() => lowerDestructureSource(emit(typed.replace('let { p: a', 'const { p: a'))), /Outside/)
    assert.throws(() => runDestructureSource(plan, {}), /Outside/)
  }, 'portable-accessor.mjs')
})

test('typed string spread emits unchanged and reports code points rather than graphemes', async () => {
  await withGenerator('6184103bc3c274e56696cc712150a5e890f853c5', ({
    lowerStringIterator, runStringIterator,
  }) => {
    const typed = value => `
      import type { Reading } from "./types.js";
      export function run(): Reading[] {
        const s: string = ${JSON.stringify(value)};
        const parts: string[] = [...s];
        return [s.length, s[1].charCodeAt(0), parts.length,
          parts.map(x => [x.length, x.codePointAt(0)]), s[2].charCodeAt(0)];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = number | [number, number | undefined][];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const parts = \[\.\.\.s\];/)
      assert.doesNotMatch(javascript[entry], /import|Reading|: string/)
      return javascript[entry]
    }
    for (const s of ['A😀\uD800X\uDC00', '\uDC00\uD800\uDC00\uD800', '👩‍💻', 'A\uD800Z']) {
      const parts = [...s]
      const plan = clone(lowerStringIterator(emit(typed(s))))
      assert.deepEqual(plan.units, Array.from({ length: s.length }, (_, i) => s.charCodeAt(i)))
      const result = runStringIterator(plan)
      const expected = [s.length, s[1].charCodeAt(0), parts.length,
        parts.map(x => [x.length, x.codePointAt(0)]), s[2].charCodeAt(0)]
      assert.deepEqual(result, expected)
      assert.equal(result.flat(2).every(Number.isInteger), true)
      if (s === '👩‍💻') assert.deepEqual(result, [5, 56425, 3, [[2, 128105], [1, 8205], [2, 128187]], 8205])
      if (s === 'A\uD800Z') assert.deepEqual(result[3], [[1, 65], [1, 55296], [1, 90]])
    }
    assert.throws(() => lowerStringIterator(emit(typed('AB'))), /Outside/)
    assert.throws(() => runStringIterator({ format: 'portable-string-iterator/1', units: [65, 65536, 66] }), /Outside/)
    assert.throws(() => emit(typed('abc').replace('const s: string', 'const s: number')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  }, 'portable-string-iterator.mjs')
})

test('typed lexical destructuring reports a forward reference before portable lowering', async () => {
  await withGenerator('2bdba9242673d39137aae41a13b8e834636505f2', ({
    lowerBindingDefaults,
  }) => {
    const typed = forwardArm => `
      declare function observe(label: "a" | "b"): void;
      export function run(forward: boolean): (number | boolean)[] {
        let b: number = 90;
        try {
          ${forwardArm}
          let [a = (observe("a"), 1), b = (observe("b"), a + 2)] = [,];
          return [a, b];
        } catch (error: unknown) { return [error instanceof ReferenceError, b]; }
      }`
    const emit = source => emitTypeScriptModuleArtifact({ './entry.ts': source, './state.ts': 'export {};' })
    const invalid = typed(`
      if (forward) {
        let [a = (observe("a"), b), b = (observe("b"), 2)] = [,];
        return [a, b];
      }`)
    assert.throws(() => emit(invalid), error => error.phase === 'typecheck' && error.codes.includes(2448))
    const { entry, javascript } = emit(typed('')).moduleArtifact
    assert.match(javascript[entry], /b = \(observe\("b"\), a \+ 2\)/)
    assert.doesNotMatch(javascript[entry], /declare|: boolean|: unknown/)
    // The exact portable grammar requires the TS-invalid arm too. The
    // existing typed parameter-default fixture exercises the same checked
    // earlier-binding evaluator at this pin without suppressing that error.
    assert.throws(() => lowerBindingDefaults(javascript[entry]), /Outside/)
  }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs', 'portable-helper-location.mjs', 'portable-completion.mjs'])
})

test('typed standalone lexical destructuring reaches the pinned evaluator unchanged', async () => {
  await withGenerator('a54b328d18435e44c5311a7ec72bb68e3863cb00', ({
    lowerBindingDefaults, runBindingDefaults,
  }) => {
    const typed = (literal, initializer, observed) => `
      import type { Pair } from "./types.js";
      declare function observe(label: "a" | "b"): void;
      export function run(): Pair {
        let [a = ${observed ? `(observe("a"), ${literal})` : literal},
          b = ${observed ? `(observe("b"), ${initializer})` : initializer}]: Pair = [,];
        return [a, b];
      }`
    // Optional tuple elements describe the sparse source; defaulted
    // bindings themselves infer numbers after assignment.
    const emit = source => emitTypeScriptModuleArtifact({
      './state.ts': 'export {};', './types.ts': 'export type Pair = [number?, number?];',
      './entry.ts': source,
    }).moduleArtifact
    for (const [first, observed] of [[3, false], [5, true]]) {
      const { entry, javascript } = clone(emit(typed(first, 'a + 4', observed)))
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /let \[a = [^\n]+a \+ 4/)
      assert.doesNotMatch(javascript[entry], /import|declare|Pair/)
      const plan = clone(lowerBindingDefaults(javascript[entry]))
      assert.equal(plan.format, 'portable-array-binding-defaults/2')
      const trace = []
      const observe = label => trace.push(label)
      const reference = observed ? (() => {
        let [a = (observe('a'), first), b = (observe('b'), a + 4)] = [,]
        return [a, b]
      })() : (() => {
        let [a = first, b = a + 4] = [,]
        return [a, b]
      })()
      assert.deepEqual(runBindingDefaults(plan), { result: reference, trace })
      assert.deepEqual(reference, [first, first + 4])
      assert.deepEqual(trace, observed ? ['a', 'b'] : [])
    }
    const invalid = typed(3, 'a + 4', true).replace('observe("a"), 3', 'observe("a"), b')
    assert.throws(() => emit(invalid), error => error.phase === 'typecheck' && error.codes.includes(2448))
  }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs', 'portable-helper-location.mjs', 'portable-completion.mjs'])
})

test('typed ArraySetLength preserves partial deletions and optional locking after truncation fails', async () => {
  await withGenerator('d992ea7adbf00aa110f0f82f77976dc764734689', ({
    lowerProtectedArrayLength, runProtectedArrayLength,
  }) => {
    const typed = `
      import type { Flags } from "./types.js";
      export function run(reflect: boolean, writable: boolean): unknown[] {
        const a: number[] = [1, 2, 3, 4];
        Object.defineProperty(a, "1", { configurable: false });
        let outcome: Flags = null, threw: boolean = false;
        if (reflect) outcome = Reflect.defineProperty(a, "length", { value: 0, writable: writable });
        else try { Object.defineProperty(a, "length", { value: 0, writable: writable }); }
        catch (e: unknown) { threw = e instanceof TypeError; }
        const stopped = [a.length, 1 in a, 2 in a, 3 in a, Object.getOwnPropertyDescriptor(a, "length")!.writable];
        let blocked: boolean = false;
        try { a.length = 3; } catch (e: unknown) { blocked = e instanceof TypeError; }
        return [outcome, threw, stopped, blocked, a.length, 2 in a, a[1]];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Flags = boolean | null;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.getOwnPropertyDescriptor\(a, "length"\)\.writable/)
      assert.doesNotMatch(javascript[entry], /import|Flags|: boolean|: unknown|!/)
      return javascript[entry]
    }
    const js = emit(typed)
    assert.match(js, /Reflect\.defineProperty\(a, "length"/)
    const plan = clone(lowerProtectedArrayLength(js))
    const reference = (reflect, writable) => {
      const a = [1, 2, 3, 4]
      Object.defineProperty(a, '1', { configurable: false })
      let outcome = null, threw = false
      if (reflect) outcome = Reflect.defineProperty(a, 'length', { value: 0, writable })
      else try { Object.defineProperty(a, 'length', { value: 0, writable }) }
      catch (e) { threw = e instanceof TypeError }
      const stopped = [a.length, 1 in a, 2 in a, 3 in a, Object.getOwnPropertyDescriptor(a, 'length').writable]
      let blocked = false
      try { a.length = 3 } catch (e) { blocked = e instanceof TypeError }
      return [outcome, threw, stopped, blocked, a.length, 2 in a, a[1]]
    }
    for (const reflect of [false, true]) for (const writable of [false, true]) {
      const result = runProtectedArrayLength(plan, reflect, writable)
      assert.deepEqual(result, reference(reflect, writable))
      assert.deepEqual(result, [reflect ? false : null, !reflect,
        [2, true, false, false, writable], !writable, writable ? 3 : 2, false, 2])
    }
    assert.throws(() => runProtectedArrayLength(plan, true, 0), /Outside/)
    assert.throws(() => emit(typed.replace('"length")!.writable', '"length").writable')),
      error => error.phase === 'typecheck' && error.codes.includes(2532))
    assert.throws(() => lowerProtectedArrayLength(emit(typed.replace('configurable: false', 'configurable: true'))), /Outside/)
  }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs', 'portable-helper-location.mjs', 'portable-completion.mjs'])
})

test('typed indexed array definitions respect length locking without filling gaps', async () => {
  await withGenerator('aa39d3bbbb01b588ce86029ff68da113c8d8efa7', ({ lowerArrayIndexDefine, runArrayIndexDefine }) => {
    const typed = `
      import type { Reading } from "./types.js";
      export function run(writable: boolean): Reading[] {
        const a: number[] = [11];
        Object.defineProperty(a, "length", { writable: writable });
        const reflected: boolean = Reflect.defineProperty(a, "2", { value: 12, configurable: true });
        let threw: boolean = false, assignmentThrew: boolean = false;
        try { Object.defineProperty(a, "3", { value: 13, configurable: true }); } catch (e: unknown) { threw = e instanceof TypeError; }
        try { a[4] = 14; } catch (e: unknown) { assignmentThrew = e instanceof TypeError; }
        a[0] = 15;
        const reflectedDescriptor = Object.getOwnPropertyDescriptor(a, "2"), ordinaryDescriptor = Object.getOwnPropertyDescriptor(a, "4");
        return [reflected, threw, assignmentThrew, a.length, 1 in a, 2 in a, 3 in a, 4 in a, a[0],
          reflectedDescriptor === undefined ? null : reflectedDescriptor.writable,
          ordinaryDescriptor === undefined ? null : ordinaryDescriptor.writable];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = number | boolean | null | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.defineProperty\(a, "length", \{ writable: writable \}\);/)
      assert.doesNotMatch(javascript[entry], /import|Reading|: unknown|: boolean/)
      return javascript[entry]
    }
    const reference = writable => {
      const a = [11]
      Object.defineProperty(a, 'length', { writable })
      const reflected = Reflect.defineProperty(a, '2', { value: 12, configurable: true })
      let threw = false, assignmentThrew = false
      try { Object.defineProperty(a, '3', { value: 13, configurable: true }) } catch (e) { threw = e instanceof TypeError }
      try { a[4] = 14 } catch (e) { assignmentThrew = e instanceof TypeError }
      a[0] = 15
      const d = Object.getOwnPropertyDescriptor(a, '2'), ordinary = Object.getOwnPropertyDescriptor(a, '4')
      return [reflected, threw, assignmentThrew, a.length, 1 in a, 2 in a, 3 in a, 4 in a, a[0],
        d === undefined ? null : d.writable, ordinary === undefined ? null : ordinary.writable]
    }
    const plan = clone(lowerArrayIndexDefine(emit(typed)))
    for (const writable of [true, false]) {
      const actual = runArrayIndexDefine(plan, writable)
      assert.deepEqual(actual, reference(writable))
      assert.deepEqual(actual, [writable, !writable, !writable, writable ? 5 : 1, false,
        writable, writable, writable, 15, writable ? false : null, writable ? true : null])
    }
    assert.throws(() => emit(typed.replace('a[0] = 15', 'a[0] = "bad"')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    const outside = emit(typed.replace('Reflect.defineProperty(a, "2"', 'Reflect.defineProperty(a, "02"'))
    assert.throws(() => lowerArrayIndexDefine(outside), /Outside/)
    assert.throws(() => runArrayIndexDefine({ ...plan, reflected: {} }, true), /Outside/)
  }, 'portable-array-spread.mjs', ['portable-array-cursor.mjs', 'portable-helper-location.mjs', 'portable-completion.mjs'])
})

test('typed Number and String calls keep exact coercion semantics through ordinary emit', async () => {
  await withGenerator('02ac9f9150358a906eff56d2b83617c534ba168f', ({ lowerNumeric, runNumeric }) => {
    const emit = (expression, output = 'Coerced') => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Coerced = number | string;',
        './entry.ts': `import type { Coerced } from "./types.js";
          export function run(): ${output} { return ${expression}; }`,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /return (?:Number|String)\(/)
      assert.doesNotMatch(javascript[entry], /import|Coerced|: string|: number/)
      return javascript[entry]
    }
    const cases = [
      ['Number(null)', Number(null), 0],
      ['Number(undefined)', Number(undefined), 'NaN'],
      ['Number(" \\u00a0 0x10 ")', Number(' \u00a0 0x10 '), 16],
      ['Number("-0")', Number('-0'), '-0'],
      ['Number(9007199254740993n)', Number(9007199254740993n), 9007199254740992],
      ['String(9007199254740993n)', String(9007199254740993n), '9007199254740993'],
      ['String(null)', String(null), 'null'],
      ['String(undefined)', String(undefined), 'undefined'],
      ['String(-0)', String(-0), '0'],
    ]
    for (const [source, native, expected] of cases) {
      const encoded = typeof native === 'number' && Object.is(native, -0) ? '-0'
        : typeof native === 'number' && !Number.isFinite(native) ? String(native) : native
      const plan = clone(lowerNumeric(emit(source)))
      assert.equal(encoded, expected)
      assert.deepEqual(runNumeric(plan), { kind: 'normal', value: { type: typeof native, value: encoded } })
    }
    assert.throws(() => emit('Number(undefined)', 'string'),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    assert.throws(() => lowerNumeric(emit('Number({})')), /Outside/)
    assert.throws(() => runNumeric({ format: 'portable-numeric/2', code: ['Number', ['literal', null]] }), /Outside/)
  }, 'portable-numeric.mjs')
})

test('typed Boolean, logical not and typeof preserve native primitive semantics', async () => {
  await withGenerator('1cf3a0796f6df02a3ee78e99cbe998b775f23bdc', ({ lowerNumeric, runNumeric }) => {
    const emit = (expression, output = 'Reading') => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = boolean | string;',
        './entry.ts': `import type { Reading } from "./types.js";
          export function run(): ${output} { return ${expression}; }`,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /return (?:Boolean\(|!|typeof )/)
      assert.doesNotMatch(javascript[entry], /import|Reading|: string|: boolean/)
      return javascript[entry]
    }
    for (const [expression, native, expected] of [
      ['Boolean(undefined)', Boolean(undefined), false], ['Boolean(null)', Boolean(null), false],
      ['Boolean(-0)', Boolean(-0), false], ['Boolean(0 / 0)', Boolean(0 / 0), false],
      ['Boolean("")', Boolean(''), false], ['Boolean("0")', Boolean('0'), true],
      ['Boolean(0n)', Boolean(0n), false], ['Boolean(-1n)', Boolean(-1n), true],
      ['!-0', !-0, true], ['!0', !0, true],
      ['typeof null', typeof null, 'object'], ['typeof undefined', typeof undefined, 'undefined'],
      ['typeof 0n', typeof 0n, 'bigint'], ['typeof (0 / 0)', typeof (0 / 0), 'number'],
    ]) {
      const portable = runNumeric(clone(lowerNumeric(emit(expression))))
      assert.equal(native, expected)
      assert.deepEqual(portable, { kind: 'normal', value: { type: typeof native, value: native } })
    }
    assert.throws(() => emit('!undefined'), error => error.phase === 'typecheck' && error.codes.includes(2873))
    assert.throws(() => emit('typeof null', 'boolean'),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    for (const expression of ['Boolean({})', 'typeof {}']) {
      assert.throws(() => lowerNumeric(emit(expression)), /Outside/)
    }
    assert.throws(() => runNumeric({ format: 'portable-numeric/3', code: ['Boolean', ['literal', null]] }), /Outside/)
  }, 'portable-numeric.mjs')
})

test('strict TS refuses unresolved and TDZ reads, while initialized typeof emits unchanged', async () => {
  await withGenerator('95d585130cb8d2979d296ef3e6559736ea8838cc', ({ lowerValues, runValues }) => {
    const emit = body => emitTypeScriptModuleArtifact({
      './entry.ts': `export function run(): string { ${body} }`,
      './state.ts': 'export {};',
    }).moduleArtifact
    for (const [body, code] of [
      ['return typeof portablemiss;', 2304],
      ['try { return portablemiss; } catch (e: unknown) { return "ReferenceError"; }', 2304],
      ['let n: number = 3; try { { let m = typeof (n); let n: number = 4; return m; } } catch (e: unknown) { return "ReferenceError:" + n; }', 2448],
    ]) {
      assert.throws(() => emit(body), error => error.phase === 'typecheck' && error.codes.includes(code))
    }
    const control = fileURLToPath(new URL('./typescript-typeof-native.control.mjs', import.meta.url))
    const diagnostic = JSON.parse(execFileSync('node', ['--max-old-space-size=32', control],
      { timeout: 2000, maxBuffer: 4096, encoding: 'utf8', env: { PATH: process.env.PATH } }))
    assert.deepEqual(diagnostic, {
      ambientOwn: false, unresolved: 'undefined', directRead: 'ReferenceError', tdz: 'ReferenceError:3',
      initialized: 'object', explicitUndefined: 'undefined',
    })
    // Those two JavaScript-only errors never enter the checked pipeline.
    // These separate initialized cases actually pass through emitted bytes.
    for (const [body, expected] of [
      ['let n: null = null; return typeof n;', diagnostic.initialized],
      ['return typeof undefined;', diagnostic.explicitUndefined],
    ]) {
      const { entry, javascript } = clone(emit(body))
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /return typeof (?:n|undefined);/)
      assert.doesNotMatch(javascript[entry], /: string|: null/)
      assert.deepEqual(runValues(clone(lowerValues(javascript[entry]))), { kind: 'return', value: expected })
    }
  }, 'portable-values.mjs', ['portable-eager-lowering.mjs', 'portable-completion.mjs', 'portable-function-port.mjs'])
})

test('typed Object.is, strict equality and Map key equality keep their distinct rules', async () => {
  const revision = '04c64e93244bb33a4d6447cabfd273bfaee80e53'
  const deps = ['portable-scalar-identity.mjs']
  const emit = source => {
    const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
      './state.ts': 'export {};', './types.ts': 'export type Result = boolean | unknown[];',
      './entry.ts': `import type { Result } from "./types.js"; export function run(): Result { ${source} }`,
    }).moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.doesNotMatch(javascript[entry], /import|Result|Map</)
    return javascript[entry]
  }
  await withGenerator(revision, ({ lowerNumeric, runNumeric }) => {
    for (const [expression, native, expected] of [
      ['Object.is(0 / 0, 0 / 0)', Object.is(NaN, NaN), true],
      ['(0 / 0) === (0 / 0)', NaN === NaN, false],
      ['Object.is(0, -0)', Object.is(0, -0), false],
      ['0 === -0', 0 === -0, true],
      ['Object.is(-0, -0)', Object.is(-0, -0), true],
      ['Object.is(0, 0n)', Object.is(0, 0n), false],
      ['Object.is("0", 0)', Object.is('0', 0), false],
      ['Object.is(null, undefined)', Object.is(null, undefined), false],
    ]) {
      const js = emit(`return ${expression};`)
      assert.ok(js.includes(`return ${expression};`))
      assert.equal(native, expected)
      assert.deepEqual(runNumeric(clone(lowerNumeric(js))), { kind: 'normal', value: { type: 'boolean', value: native } })
    }
    assert.throws(() => lowerNumeric(emit('return Object.is({}, {});')), /Outside/)
    assert.throws(() => lowerNumeric(emit('return Object.is?.(0, 0);')), /Outside/)
    assert.throws(() => runNumeric({
      format: 'portable-numeric/4', code: ['Object.is', ['number', '0'], ['number', '0']],
    }), /Outside/)
  }, 'portable-numeric.mjs', deps)
  await withGenerator(revision, ({ lowerMap, runMap }) => {
    const js = emit(`
      const m = new Map<number | string, number>();
      m.set(NaN, 1); m.set(-0, 2); m.set("0", 4);
      m.set(NaN, 5); m.set(0, 6);
      return [m.size, m.get(NaN), m.get(-0), m.get("0")];
    `)
    const m = new Map()
    m.set(NaN, 1); m.set(-0, 2); m.set('0', 4)
    m.set(NaN, 5); m.set(0, 6)
    const native = [m.size, m.get(NaN), m.get(-0), m.get('0')]
    assert.deepEqual(native, [3, 5, 6, 4])
    assert.deepEqual(runMap(clone(lowerMap(js))), native)
    const outside = emit('const m = new Map<bigint, number>(); m.set(0n, 3); return [m.size];')
    assert.throws(() => lowerMap(outside), /Outside/)
  }, 'portable-map.mjs', deps)
})

test('typed Object.fromEntries emits unchanged and creates ordered own data properties', async () => {
  await withGenerator('ce79d9ea04ca7328f5cc6959e5b76adb3388583c', ({ lowerFromEntries, runFromEntries }) => {
    const typed = last => `
      import type { Pair, Data } from "./types.js";
      export function run(): unknown[] {
        const local: symbol = Symbol("key");
        const pairs: Pair[] = [["z", 1], [local, 2], ["a", 3], [2, 4], ["__proto__", 5], [${last}, 6]];
        const o = Object.fromEntries(pairs) as Data;
        const d = Object.getOwnPropertyDescriptor(o, local)!;
        return [Object.keys(o), Reflect.ownKeys(o).map(k => k === local ? "local" : k), o.z, o[local],
          Object.hasOwn(o, "__proto__"), o["__proto__"], d.writable, d.enumerable, d.configurable,
          Object.getPrototypeOf(o) === Object.prototype];
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Pair = [PropertyKey, number]; export type Data = Record<PropertyKey, number>;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const o = Object\.fromEntries\(pairs\);/)
      assert.doesNotMatch(javascript[entry], /import|Pair|: symbol| as |!/)
      return javascript[entry]
    }
    for (const symbolLast of [false, true]) {
      const local = Symbol('key')
      const o = Object.fromEntries([['z', 1], [local, 2], ['a', 3], [2, 4], ['__proto__', 5], [symbolLast ? local : 'z', 6]])
      const d = Object.getOwnPropertyDescriptor(o, local)
      const native = [Object.keys(o), Reflect.ownKeys(o).map(k => k === local ? 'local' : k), o.z, o[local],
        Object.hasOwn(o, '__proto__'), o['__proto__'], d.writable, d.enumerable, d.configurable,
        Object.getPrototypeOf(o) === Object.prototype]
      const plan = clone(lowerFromEntries(emit(typed(symbolLast ? 'local' : '"z"'))))
      assert.deepEqual(runFromEntries(plan), native)
      assert.deepEqual(native, [['2', 'z', 'a', '__proto__'], ['2', 'z', 'a', '__proto__', 'local'],
        symbolLast ? 1 : 6, symbolLast ? 6 : 2, true, 5, true, true, true, true])
    }
    assert.throws(() => emit(typed('{}')), error => error.phase === 'typecheck' && error.codes.includes(2322))
  }, 'portable-accessor.mjs', ['portable-scalar-identity.mjs', 'portable-array-cursor.mjs'])
})

test('typed Object.entries and values snapshot keys but consult later own descriptors live', async () => {
  await withGenerator('e7bee8a1eb0c7569e9d9dafb17f46c1939e51fea', ({
    lowerObjectEnumeration, runObjectEnumeration,
  }) => {
    const typed = `
      import type { Shape } from "./types.js";
      declare function observe(label: "get"): void;
      export function run(pairs: boolean): unknown[] {
        const local = Symbol("local");
        const o: Shape = { z: 1, get gate(): number { observe("get"); delete this.later; this.added = 9; return 7; },
          later: 3, "2": 4, [local]: 8 };
        Object.defineProperty(o, "hidden", { value: 6 });
        const projected = pairs ? Object.entries(o) : Object.values(o);
        return [projected, Object.keys(o), Object.hasOwn(o, "later"), Object.hasOwn(o, "added")];
      }`
    const emit = (shape = 'later?: number') => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': `export interface Shape { z: number; gate: number; ${shape}; added?: number; "2": number; [key: symbol]: number }`,
        './entry.ts': typed,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.entries\(o\) : Object\.values\(o\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Shape|: number|: boolean/)
      return javascript[entry]
    }
    const plan = clone(lowerObjectEnumeration(emit()))
    for (const pairs of [false, true]) {
      const trace = [], local = Symbol('local')
      const o = { z: 1, get gate() { trace.push('get'); delete this.later; this.added = 9; return 7 },
        later: 3, '2': 4, [local]: 8 }
      Object.defineProperty(o, 'hidden', { value: 6 })
      const projected = pairs ? Object.entries(o) : Object.values(o)
      const native = { trace, result: [projected, Object.keys(o), Object.hasOwn(o, 'later'), Object.hasOwn(o, 'added')] }
      assert.deepEqual(runObjectEnumeration(plan, pairs), native)
      assert.deepEqual(native, { trace: ['get'], result: [
        pairs ? [['2', 4], ['z', 1], ['gate', 7]] : [4, 1, 7], ['2', 'z', 'gate', 'added'], false, true,
      ] })
    }
    assert.throws(() => emit('later: number'), error => error.phase === 'typecheck' && error.codes.includes(2790))
    assert.throws(() => runObjectEnumeration(plan, 0), /Outside/)
  }, 'portable-accessor.mjs', ['portable-scalar-identity.mjs', 'portable-array-cursor.mjs'])
})

test('typed ordinary coercion observes hint order and rejects two nonprimitive results', async () => {
  await withGenerator('64473a119b8204fa468c9af74fbf3fc7b59c9f19', ({
    lowerOrdinaryCoercion, runOrdinaryCoercion,
  }) => {
    const typed = `
      import type { Outcome } from "./types.js";
      declare function observe(label: "valueOf" | "toString"): void;
      export function run(stringHint: boolean, valueUseful: boolean, textUseful: boolean): Outcome {
        const o = {
          n: 4,
          valueOf(): number | object { observe("valueOf"); return valueUseful ? this.n : {}; },
          toString(): string | object { observe("toString"); return textUseful ? "12" : {}; }
        };
        try { return stringHint ? String(o) : Number(o); }
        catch (error: unknown) { return error instanceof TypeError; }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Outcome = number | string | boolean;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /stringHint \? String\(o\) : Number\(o\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Outcome|: unknown|: boolean/)
      return javascript[entry]
    }
    const plan = clone(lowerOrdinaryCoercion(emit(typed)))
    for (const stringHint of [false, true]) for (const valueUseful of [false, true]) for (const textUseful of [false, true]) {
      const trace = []
      const o = {
        n: 4,
        valueOf() { trace.push('valueOf'); return valueUseful ? this.n : {} },
        toString() { trace.push('toString'); return textUseful ? '12' : {} },
      }
      let result
      try { result = stringHint ? String(o) : Number(o) }
      catch (error) { result = error instanceof TypeError }
      const actual = runOrdinaryCoercion(plan, stringHint, valueUseful, textUseful)
      assert.deepEqual(actual, { result, trace })
      assert.deepEqual(trace, stringHint ? (textUseful ? ['toString'] : ['toString', 'valueOf'])
        : (valueUseful ? ['valueOf'] : ['valueOf', 'toString']))
      assert.equal(result, stringHint ? (textUseful ? '12' : valueUseful ? '4' : true)
        : valueUseful ? 4 : textUseful ? 12 : true)
    }
    assert.throws(() => emit(typed.replace('valueOf(): number | object', 'valueOf(): number')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    const outside = emit(typed.replace('valueUseful ? this.n : {}', 'valueUseful ? this.n + 1 : {}'))
    assert.throws(() => lowerOrdinaryCoercion(outside), /Outside/)
    assert.throws(() => runOrdinaryCoercion(plan, 'string', true, true), /Outside/)
  }, 'portable-accessor.mjs', ['portable-scalar-identity.mjs', 'portable-array-cursor.mjs'])
})
