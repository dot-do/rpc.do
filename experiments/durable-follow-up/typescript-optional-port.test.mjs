import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact } from './portable-ts.mjs'

const revision = 'f67c4528bd63169d673ca76064a66207c1dd2ce9'
const root = fileURLToPath(new URL('../../', import.meta.url))
const prefix = 'experiments/durable-follow-up/'
const fixture = {
  './state.ts': 'export {};',
  './types.ts': 'export interface Score { score: number | null; missing?: number }',
  './entry.ts': `
    import type { Score } from "./types.js";
    declare function observe(value: number | boolean | Score | null): void;
    declare function pauseScalar(label: "receiver"): Promise<Score | null>;
    declare function pause(label: "fallback"): Promise<number>;
    export async function run(cell: number | Score | null): Promise<number> {
      try {
        const a: Score = { score: null }, b: Score = a;
        cell = await pauseScalar("receiver");
        observe(cell?.score === undefined);
        observe(a?.missing === undefined);
        observe(b?.score === undefined);
        observe(b?.score === null);
        return a?.missing ?? await pause("fallback");
      } finally { observe(cell); }
    }`,
}
const clone = (value) => JSON.parse(JSON.stringify(value))

test('typed optional access preserves null receiver, missing own field and own null across checkpoints', async () => {
  await withBackend(revision, async ({ lowerPause, scalarReplyFormat, stepExplicitState,
    startSteppedPauseFunction, resumeSteppedPauseFunction }) => {
    const options = { functionPort: true, settledAwait: true }
    const lower = (sources) => {
      const result = emitTypeScriptModuleArtifact(sources)
      const { entry, javascript } = clone(result.moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(result.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
      assert.doesNotMatch(javascript[entry], /import|Scalar>|declare function/)
      return javascript[entry]
    }
    const source = lower(fixture)
    assert.match(source, /observe\(cell\?\.score === undefined\)/)
    assert.match(source, /return a\?\.missing \?\? await pause\("fallback"\);/)
    const plan = clone(lowerPause(source, options))
    const receiver = startSteppedPauseFunction(plan, 4)
    assert.equal(receiver.label, 'receiver')
    const reply = { format: scalarReplyFormat, kind: 'resolve', type: 'null', value: null, step: receiver.step }
    let state = stepExplicitState(plan, clone(receiver.checkpoint), reply).state
    let sawInternalUndefined = false
    for (let i = 0; i < 80 && !state.outcome; i++) {
      if (state.frame.operands.some((value) => value?.kind === 'portable-undefined')) {
        const forged = clone(state)
        const index = forged.frame.operands.findIndex((value) => value?.kind === 'portable-undefined')
        forged.frame.operands[index] = null
        assert.throws(() => stepExplicitState(plan, forged), /Outside/)
        sawInternalUndefined = true
      }
      const next = stepExplicitState(plan, clone(state))
      if (next.kind === 'pause') break
      state = next.state
    }
    assert.ok(sawInternalUndefined)
    const fallback = resumeSteppedPauseFunction(plan, clone(receiver.checkpoint), reply)
    assert.equal(fallback.label, 'fallback')
    const done = resumeSteppedPauseFunction(plan, clone(fallback.checkpoint),
      { kind: 'resolve', value: 9, step: fallback.step })
    // Native semantics model: null receiver and absent field yield undefined,
    // initial defined own null remains null. No undefined egress is asserted.
    assert.deepEqual(done, { result: { kind: 'return', value: 9 },
      observations: [true, true, false, true, null] })

    for (const expr of ['a?.["missing"]', 'a?.score?.toString()']) {
      const rejected = lower({ ...fixture, './entry.ts': fixture['./entry.ts']
        .replace('Promise<number> {', 'Promise<number | string> {')
        .replace('a?.missing ??', expr + ' ??') })
      assert.throws(() => lowerPause(rejected, options), /Outside/)
    }
  })
})

async function withBackend(revision, check, dependencies = []) {
  const scratch = mkdtempSync(join(root, '.typed-optional-'))
  try {
    for (const name of [
      'portable-pause.mjs', 'portable-loop-shape.mjs', 'portable-helper-location.mjs',
      'portable-eager-lowering.mjs', 'portable-operators.mjs', 'portable-completion.mjs',
      'portable-function-port.mjs', 'portable-step-state.mjs', 'portable-promise-reaction.mjs',
      'settled-aggregate.mjs', 'promise-reaction.mjs', ...dependencies,
    ]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + prefix + name],
        { cwd: root, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { lowerPause } = await import(pathToFileURL(join(scratch, 'portable-pause.mjs')))
    const { scalarReplyFormat, valueReplyFormat, exactValueReplyFormat, startExplicitState, stepExplicitState, startSteppedPauseFunction, resumeSteppedPauseFunction } =
      await import(pathToFileURL(join(scratch, 'portable-step-state.mjs')))
    await check({ lowerPause, scalarReplyFormat, valueReplyFormat, exactValueReplyFormat, startExplicitState, stepExplicitState,
      startSteppedPauseFunction, resumeSteppedPauseFunction })
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

test('typed computed optional access skips the awaited key when the receiver is null', async () => {
  await withBackend('fb3094c0d47500f63a72d606c9819c6e86fbfa70', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = `
      import type { Score } from "./types.js";
      declare function observe(value: number): void;
      declare function pause(label: "key"): Promise<number>;
      export async function run(cell: number): Promise<number> {
        try {
          const a: Score = { score: 41 }, b: Score = a;
          return b?.[(cell = cell + await pause("key")) < 10 ? "score" : "missing"] ?? 99;
        } finally { observe(cell); }
      }`;
    const emit = (source) => {
      const result = emitTypeScriptModuleArtifact({ ...fixture, './entry.ts': source })
      const { entry, javascript } = clone(result.moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(result.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    const js = emit(typed)
    assert.match(js, /b\?\.\[\(cell = cell \+ await pause\("key"\)\) < 10 \? "score" : "missing"\] \?\? 99/)
    for (const [present, keyReply, expectedReturn, expectedCell] of [
      [false, null, 99, 4], [true, 3, 41, 7], [true, 8, 99, 12],
    ]) {
      const input = present ? js : emit(typed.replace(
        'return b?.[', 'return (null as Score | null)?.['))
      if (!present) assert.match(input, /null\)?\?\.\[/)
      const plan = clone(lowerPause(input, options))
      let next = startSteppedPauseFunction(plan, 4)
      if (present) {
        assert.equal(next.label, 'key')
        next = resumeSteppedPauseFunction(plan, clone(next.checkpoint), {
          kind: 'resolve', value: keyReply, step: next.step,
        })
      }
      assert.deepEqual(next, { result: { kind: 'return', value: expectedReturn },
        observations: [expectedCell] })
    }

    const dynamic = emit(typed.replace('Promise<number>;','Promise<"score" | "missing">;')
      .replace('(cell = cell + await pause("key")) < 10 ? "score" : "missing"', 'await pause("key")'))
    assert.match(dynamic, /b\?\.\[await pause\("key"\)\]/)
    assert.throws(() => lowerPause(dynamic, options), /Outside/)
  })
})

test('typed assertion erasure preserves grouping and the optional-chain TypeError boundary', async () => {
  await withBackend('db309929a835d9b7e1ee9f1090b2070a39bb83e1', async ({
    lowerPause, scalarReplyFormat, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const sources = (expression) => ({
      './state.ts': 'export {};',
      './types.ts': 'export interface Node { link: { score: number } }',
      './entry.ts': `
        import type { Node } from "./types.js";
        declare function observe(value: number): void;
        declare function pauseScalar(label: "receiver"): Promise<Node | null>;
        declare function pause(label: "cleanup"): Promise<number>;
        export async function run(cell: number | Node | null): Promise<number> {
          try {
            cell = await pauseScalar("receiver");
            return ${expression} ?? 7;
          } finally { observe(await pause("cleanup")); }
        }`,
    })
    const contiguous = { kind: 'return', value: 7 }
    const grouped = { kind: 'throw', value: null, error: 'TypeError' }
    for (const [expression, pattern, pending] of [
      ['cell?.link.score', /return cell\?\.link\.score \?\? 7;/, contiguous],
      ['(cell?.link)!.score', /return \(cell\?\.link\)\.score \?\? 7;/, grouped],
    ]) {
      const artifact = clone(emitTypeScriptModuleArtifact(sources(expression)).moduleArtifact)
      assert.deepEqual(Object.keys(artifact.javascript), ['./entry.js'])
      const javascript = artifact.javascript[artifact.entry]
      assert.match(javascript, pattern)
      assert.doesNotMatch(javascript, /!|import type|declare function/)
      const plan = clone(lowerPause(javascript, { functionPort: true, settledAwait: true }))
      const receiver = startSteppedPauseFunction(plan, 4)
      assert.equal(receiver.label, 'receiver')
      const cleanup = resumeSteppedPauseFunction(plan, clone(receiver.checkpoint), {
        format: scalarReplyFormat, kind: 'resolve', type: 'null', value: null, step: receiver.step,
      })
      assert.equal(cleanup.label, 'cleanup')
      assert.deepEqual(cleanup.checkpoint.pending, pending)
      assert.deepEqual(resumeSteppedPauseFunction(plan, clone(cleanup.checkpoint), {
        kind: 'resolve', step: cleanup.step, value: 9,
      }), { result: pending, observations: [9] })
    }
    assert.throws(() => emitTypeScriptModuleArtifact(sources('(cell?.link).score')), /possibly 'undefined'/)
  })
})

test('typed awaited loop cleanup replaces a pending return or throw across a replay checkpoint', async () => {
  await withBackend('3bc00dc80c9bfb6409c88ce2be64fc21512ab053', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    // Native-model outcomes: break exits after the first cleanup; continue loops
    // twice. In both cases outer finally observes the final value of cell.
    for (const [abrupt, jump, stops, value, observations] of [
      ['return', 'break', 1, 11, [21, 1]],
      ['throw', 'continue', 2, 12, [21, 22, 2]],
    ]) {
      const sources = {
        ...fixture,
        './types.ts': 'export type Count = number; export type Cleanup = "cleanup";',
        './entry.ts': `
          import type { Count, Cleanup } from "./types.js";
          declare function observe(value: Count): void;
          declare function pause(label: Cleanup): Promise<Count>;
          export async function run(cell: Count): Promise<Count> {
            try {
              while (cell < 2) {
                cell = cell + 1;
                try { ${abrupt} cell; }
                finally { observe(await pause("cleanup")); ${jump}; }
              }
              return cell + 10;
            } finally { observe(cell); }
          }`,
      }
      const artifact = clone(emitTypeScriptModuleArtifact(sources).moduleArtifact)
      assert.deepEqual(Object.keys(artifact.javascript), ['./entry.js'])
      const javascript = artifact.javascript[artifact.entry]
      assert.doesNotMatch(javascript, /Count|Cleanup|import|declare/)
      assert.ok(javascript.includes(`${abrupt} cell;`))
      assert.ok(javascript.includes(`${jump};`))
      const plan = clone(lowerPause(javascript, { functionPort: true }))
      let edge = startSteppedPauseFunction(plan, 0)
      for (let i = 1; i <= stops; i++) {
        assert.equal(edge.label, 'cleanup')
        assert.deepEqual(edge.checkpoint.loopPending, { record: { kind: abrupt, value: i }, target: null })
        const reply = { kind: 'resolve', step: edge.step, value: 20 + i }
        const bad = clone(edge.checkpoint)
        bad.loopPending.record.value = 999
        assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
        edge = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply)
      }
      assert.deepEqual(edge, { result: { kind: 'return', value }, observations })
    }
  })
})

test('typed emitted closure factory preserves aliases and separate captures across pauses', async () => {
  await withBackend('f796adcd2fbbb5619bfda7651669348b8e3f9c9b', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = `
      import type { Count } from "./types.js";
      declare function observe(value: Count | boolean): void;
      declare function pause(label: "delta"): Promise<Count>;
      export async function run(cell: Count): Promise<Count> {
        try {
          const make = (x: Count) => async (v: Count): Promise<Count> => {
            x = x + v + await pause("delta");
            return x;
          }, a = make(cell), b = make(cell), c = a;
          observe(a === c);
          observe(a === b);
          observe(await a(1));
          observe(await c(2));
          return await b(3);
        } finally { observe(cell); }
      }`;
    const sources = (source) => ({
      ...fixture, './types.ts': 'export type Count = number;', './entry.ts': source,
    })
    const result = emitTypeScriptModuleArtifact(sources(typed))
    const { entry, javascript } = clone(result.moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.ok(result.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
    assert.match(javascript[entry], /make = \(x\) => async \(v\) =>/)
    assert.doesNotMatch(javascript[entry], /Count|import|declare/)
    const plan = clone(lowerPause(javascript[entry], { functionPort: true, settledAwait: true }))
    let edge = startSteppedPauseFunction(plan, 4)
    const steps = new Set()
    for (const [i, value] of [5, 6, 7].entries()) {
      assert.equal(edge.label, 'delta')
      steps.add(edge.step)
      assert.deepEqual(edge.checkpoint.closures.bindings, [0, 1, 0])
      assert.deepEqual(edge.checkpoint.closures.cells.map(({ value }) => value), [[4, 4], [10, 4], [18, 4]][i])
      const bad = clone(edge.checkpoint)
      bad.frame.closureCall.cell = 1 - bad.frame.closureCall.cell
      const reply = { kind: 'resolve', value, step: edge.step }
      assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
      edge = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply)
    }
    assert.equal(steps.size, 3)
    assert.deepEqual(edge, { result: { kind: 'return', value: 14 }, observations: [true, false, 10, 18, 4] })
    for (const [source, code] of [
      [typed.replace('b(3)', 'b("bad")'), 2345],
      [typed.replace('b(3)', 'b(x)'), 2304],
    ]) {
      assert.throws(() => emitTypeScriptModuleArtifact(sources(source)),
        error => error.phase === 'typecheck' && error.codes.includes(code))
    }
  })
})

test('unchanged typed for-let emit allocates one captured cell per admitted iteration', async () => {
  await withBackend('d09dfef8b83a28355ab8b138564d056277503e5f', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = `
      import type { Count, Next } from "./types.js";
      declare function observe(value: Count): void;
      declare function pause(label: "delta"): Promise<Count>;
      export async function run(cell: Count): Promise<Count> {
        try {
          const f: Next[] = [];
          for (let i: Count = 0; i < 2; i++) {
            f.push(async (v: Count): Promise<Count> => {
              i = i + v + await pause("delta");
              return i;
            });
          }
          observe(await f[0](1));
          return await f[1](0);
        } finally { observe(cell); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Count = number; export type Next = (value: Count) => Promise<Count>;',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /Count|Next|import|declare/)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    const js = emit(typed)
    assert.match(js, /for \(let i = 0; i < 2; i\+\+\)/)
    const plan = clone(lowerPause(js, options))
    let edge = startSteppedPauseFunction(plan, 4)
    const steps = new Set()
    for (const [i, value] of [2, 3].entries()) {
      assert.equal(edge.label, 'delta')
      steps.add(edge.step)
      assert.deepEqual(edge.checkpoint.closures.bindings, [0, 1])
      assert.deepEqual(edge.checkpoint.closures.cells.map(({ value }) => value), [[0, 1], [3, 1]][i])
      assert.equal(edge.checkpoint.frame.closureCall.environment, i)
      const bad = clone(edge.checkpoint)
      bad.closures.bindings[1] = 0
      const reply = { kind: 'resolve', value, step: edge.step }
      assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
      edge = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply)
    }
    assert.equal(steps.size, 2)
    assert.deepEqual(edge, { result: { kind: 'return', value: 4 }, observations: [3, 4] })
    const shared = emit(typed.replace('let i:', 'var i:'))
    assert.match(shared, /for \(var i = 0; i < 2; i\+\+\)/)
    assert.throws(() => lowerPause(shared, options), /Outside/)
  })
})

test('typed optional calls capture closure identity and distinguish null from noncallable', async () => {
  await withBackend('71f99e039ceadecdcbf132d0ed7311908f214a85', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (target, prelude = '') => `
      import type { Count, Fn } from "./types.js";
      declare function observe(value: Count): void;
      declare function pause(label: "arg" | "body"): Promise<Count>;
      export async function run(cell: Count): Promise<Count> {
        try {
          ${prelude}
          return (await ${target}?.(cell = await pause("arg"))) ?? 99;
        } catch { observe(cell); return 77; } finally { observe(cell); }
      }`;
    const prelude = `const make = (x: Count) => async (v: Count) => {
      x = x + v + await pause("body"); return x;
    }, a = make(cell), b = make(cell), c = a;`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Count = number; export type Fn = (value: Count) => Promise<Count>;',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /Count|import|declare| as /)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    for (const [target, setup, labelOrder, expected, observations] of [
      ['c', prelude, ['arg', 'body'], 9, [2]],
      ['(null as Fn | null)', '', [], 99, [4]],
      ['(cell as unknown as Fn)', '', ['arg'], 77, [2, 2]],
    ]) {
      const js = emit(typed(target, setup))
      assert.match(js, /\?\.\(cell = await pause\("arg"\)\)/)
      const plan = clone(lowerPause(js, options))
      let edge = startSteppedPauseFunction(plan, 4)
      for (const label of labelOrder) {
        assert.equal(edge.label, label)
        const reply = { kind: 'resolve', value: label === 'arg' ? 2 : 3, step: edge.step }
        if (target === 'c' && label === 'arg') {
          assert.deepEqual(edge.checkpoint.frame.optionalCallee, { kind: 'closure', id: 0 })
          const bad = clone(edge.checkpoint)
          bad.frame.optionalCallee.id = 1
          assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
        }
        edge = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply)
      }
      assert.deepEqual(edge, { result: { kind: 'return', value: expected }, observations })
    }
    const uncaught = clone(lowerPause(emit(typed('(cell as unknown as Fn)')
      .replace(' catch { observe(cell); return 77; }', '')), options))
    const arg = startSteppedPauseFunction(uncaught, 4)
    assert.equal(arg.label, 'arg')
    assert.deepEqual(resumeSteppedPauseFunction(uncaught, clone(arg.checkpoint), {
      kind: 'resolve', value: 2, step: arg.step,
    }), { result: { kind: 'throw', value: null, error: 'TypeError' }, observations: [2] })
    assert.throws(() => emit(typed('cell')), error => error.phase === 'typecheck' && error.codes.includes(2349))
  })
})

test('typed ESM member calls keep this across an awaited receiver write', async () => {
  await withBackend('6b17ea31ec32470712ea56b94d5e1592eaf363e7', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (target, guarded = false) => `
      import type { Count, Counter } from "./types.js";
      declare function pause(label: "arg"): Promise<Count>;
      declare function observe(value: Count): void;
      export async function run(cell: Count): Promise<Count> {
        try {
          const a = { score: cell, run: async function(this: Counter, v: Count): Promise<Count> {
            return this.score + v;
          } }, b = a, c = a.run;
          return await ${target}(a.score = await pause("arg"));
        } ${guarded ? 'catch { return 77; } ' : ''}finally { observe(cell); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Count = number; export interface Counter { score: Count }',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /async function \(v\)/)
      assert.doesNotMatch(javascript[entry], /this:|Count|Counter|import|declare| as /)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    for (const [target, receiver, guarded, expected] of [
      ['b.run', 0, false, { kind: 'return', value: 14 }],
      ['(c as (v: Count) => Promise<Count>)', null, false, { kind: 'throw', value: null, error: 'TypeError' }],
      ['(c as (v: Count) => Promise<Count>)', null, true, { kind: 'return', value: 77 }],
    ]) {
      const js = emit(typed(target, guarded))
      const plan = clone(lowerPause(js, options))
      const arg = startSteppedPauseFunction(plan, 4)
      assert.equal(arg.label, 'arg')
      assert.deepEqual(arg.checkpoint.frame.methodTarget, { id: 0, receiver })
      assert.equal(arg.checkpoint.heap.objects[0].value, 4)
      const reply = { kind: 'resolve', value: 7, step: arg.step }
      const bad = clone(arg.checkpoint)
      bad.frame.methodTarget.receiver = receiver === 0 ? null : 0
      assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
      assert.deepEqual(resumeSteppedPauseFunction(plan, clone(arg.checkpoint), reply),
        { result: expected, observations: [4] })
    }
    assert.throws(() => emit(typed('c')), error => error.phase === 'typecheck' && error.codes.includes(2684))
  })
})

test('typed lexical shadowing erases unchanged while TDZ and const errors stop at checking', async () => {
  await withBackend('86cd1ca06d44b79129e71dacdcb0fa3448370d72', async ({
    lowerPause, scalarReplyFormat, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const sources = (body) => ({
      ...fixture,
      './types.ts': 'export type Cell = number | null;',
      './entry.ts': `
        import type { Cell } from "./types.js";
        declare function observe(value: Cell): void;
        declare function pauseScalar(label: "init"): Promise<Cell>;
        declare function pause(label: "before" | "rhs"): Promise<number>;
        export async function run(cell: Cell): Promise<Cell> {
          try { { ${body} } return cell; }
          catch { observe(cell); return 99; } finally { observe(cell); }
        }`,
    })
    for (const [body, codes] of [
      ['await pause("before"); observe(cell); let cell: Cell = 7;', [2448, 2454]],
      ['const cell: Cell = 7; cell = await pause("rhs");', [2588]],
    ]) {
      assert.throws(() => emitTypeScriptModuleArtifact(sources(body)),
        error => error.phase === 'typecheck' && codes.every(code => error.codes.includes(code)))
    }
    const { entry, javascript } = clone(emitTypeScriptModuleArtifact(sources(
      'let cell: Cell = await pauseScalar("init"); observe(cell);',
    )).moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.match(javascript[entry], /let cell = await pauseScalar\("init"\);/)
    assert.doesNotMatch(javascript[entry], /import|declare|: Cell/)
    const plan = clone(lowerPause(javascript[entry], { functionPort: true, settledAwait: true }))
    const init = startSteppedPauseFunction(plan, 4)
    assert.equal(init.label, 'init')
    assert.deepEqual(init.checkpoint.frame.lexical, { kind: 'let', initialized: false })
    const reply = { format: scalarReplyFormat, kind: 'resolve', step: init.step, type: 'null', value: null }
    const bad = clone(init.checkpoint)
    bad.frame.lexical = { kind: 'let', initialized: true, value: null }
    assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan, clone(init.checkpoint), reply),
      { result: { kind: 'return', value: 4 }, observations: [null, 4] })
  })
})

test('typed destructuring reads own null and later mutations in unchanged emitted order', async () => {
  await withBackend('915f7575f9058ba4694aefc4075e5c71d6031043', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (fallback, key = 'score') => `
      import type { Row, Cell } from "./types.js";
      declare function observe(value: Cell): void;
      declare function pause(label: "missing" | "must-skip"): Promise<number>;
      export async function run(cell: Cell): Promise<Cell> {
        try {
          const a: Row = { score: null }, b: Row = a;
          ({ missing: cell = ${fallback}, ${key}: cell = await pause("must-skip") } = a);
          return cell;
        } finally { observe(cell); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Cell = number | null; export interface Row { score: Cell; missing?: number }',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /Row|Cell|import|declare/)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    for (const [fallback, expected] of [
      ['await pause("missing")', null],
      ['(b.score = await pause("missing"))', 9],
    ]) {
      const js = emit(typed(fallback))
      assert.match(js, /\(\{ missing: cell = .*score: cell = await pause\("must-skip"\) \} = a\);/)
      const plan = clone(lowerPause(js, options))
      const first = startSteppedPauseFunction(plan, 4)
      assert.equal(first.label, 'missing')
      assert.deepEqual(first.checkpoint.cells, { entry: 4 })
      assert.equal(first.checkpoint.heap.objects[0].value, null)
      const bad = clone(first.checkpoint)
      bad.heap.objects[0].value = 5
      const reply = { kind: 'resolve', value: 9, step: first.step }
      assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
      assert.deepEqual(resumeSteppedPauseFunction(plan, clone(first.checkpoint), reply),
        { result: { kind: 'return', value: expected }, observations: [expected] })
    }
    const computed = emit(typed('await pause("missing")', '["score"]'))
    assert.match(computed, /\["score"\]: cell/)
    assert.throws(() => lowerPause(computed, options), /Outside/)
    assert.throws(() => emit(typed('await pause("undeclared")')),
      error => error.phase === 'typecheck' && error.codes.includes(2345))
  })
})

test('typed object rest copies after a paused default and retains only the shallow reference', async () => {
  await withBackend('4dcf50ac32993586565f3865838ecd7270689ec7', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (excludeScore, result = excludeScore ? 'cell' : 'r.score') => `
      import type { Count, Model } from "./types.js";
      declare function observe(value: Count | boolean): void;
      declare function pause(label: "default" | "skip" | "after"): Promise<Count>;
      export async function run(cell: Count): Promise<Count> {
        try {
          const a: Pick<Model, "score"> = { score: cell }, b: Model = { score: cell, link: a }, c: Model = b;
          let r: Omit<Model, ${excludeScore ? '"missing" | "score"' : '"missing"'}>;
          ({ missing: cell = (b.score = await pause("default")), ${excludeScore ? 'score: cell = await pause("skip"), ' : ''}...r } = b);
          observe("score" in r);
          observe(r.link === a);
          b.score = 99;
          await pause("after");
          return ${result};
        } finally { observe(cell); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Count = number; export interface Model { score: Count; link: { score: Count }; missing?: Count }',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /\.\.\.r \} = b\)/)
      assert.doesNotMatch(javascript[entry], /import|declare|Omit|Pick|Model|Count/)
      return javascript[entry]
    }
    for (const excludeScore of [false, true]) {
      const plan = clone(lowerPause(emit(typed(excludeScore)), { functionPort: true, settledAwait: true }))
      const first = startSteppedPauseFunction(plan, 4)
      assert.equal(first.label, 'default')
      assert.equal(first.checkpoint.heap.rest, undefined)
      const after = resumeSteppedPauseFunction(plan, clone(first.checkpoint), {
        kind: 'resolve', value: 7, step: first.step,
      })
      assert.equal(after.label, 'after')
      assert.deepEqual(after.checkpoint.heap.rest.properties, excludeScore
        ? [{ key: 'link', reference: 0 }]
        : [{ key: 'score', value: 7 }, { key: 'link', reference: 0 }])
      const bad = clone(after.checkpoint)
      bad.heap.rest.properties.at(-1).reference = 1
      const reply = { kind: 'resolve', value: 8, step: after.step }
      assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
      assert.deepEqual(resumeSteppedPauseFunction(plan, clone(after.checkpoint), reply), {
        result: { kind: 'return', value: 7 }, observations: [!excludeScore, true, 7],
      })
    }
    assert.throws(() => emit(typed(true, 'r.score')), error => error.phase === 'typecheck' && error.codes.includes(2339))
  })
})

test('typed bounded array iteration preserves elisions, holes, and paused later reads', async () => {
  await withBackend('c079c0efcd0eca874b7bbf47be8883c27f9ee485', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (remove, pattern, rhs = 'b') => `
      import type { Cell } from "./types.js";
      declare function observe(value: Cell): void;
      declare function pause(label: "first" | "second" | "skip"): Promise<number>;
      export async function run(cell: Cell): Promise<Cell> {
        try {
          const a: Cell[] = [null, cell], b: Cell[] = a;
          ${remove}
          (${pattern} = ${rhs});
          return cell;
        } finally { observe(cell); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Cell = number | null;',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|declare|Cell/)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    for (const [remove, pattern, label, cursor, expected] of [
      ['delete a[0];', '[cell = (b[1] = await pause("first")), cell = await pause("skip")]', 'first', 1, 8],
      ['delete a[1];', '[, cell = await pause("second")]', 'second', 2, 8],
      ['', '[cell = await pause("skip")]', null, null, null],
    ]) {
      const js = emit(typed(remove, pattern))
      assert.ok(js.includes(`(${pattern} = b);`))
      const plan = clone(lowerPause(js, options))
      let edge = startSteppedPauseFunction(plan, 4)
      if (label !== null) {
        assert.equal(edge.label, label)
        assert.deepEqual(edge.checkpoint.frame.arrayIterator, { id: 0, index: cursor, done: false })
        const bad = clone(edge.checkpoint)
        bad.frame.arrayIterator.index = 0
        const reply = { kind: 'resolve', step: edge.step, value: 8 }
        assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
        edge = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply)
      }
      assert.deepEqual(edge, { result: { kind: 'return', value: expected }, observations: [expected] })
    }
    const iterator = emit(typed('', '[cell = await pause("skip")]', 'b.values()'))
    assert.match(iterator, /= b\.values\(\)/)
    assert.throws(() => lowerPause(iterator, options), /Outside/)
    assert.throws(() => emit(typed('', '[cell = await pause("skip")]', '42')),
      error => error.phase === 'typecheck' && error.codes.includes(2488))
  })
})

test('typed array rest turns holes into present undefined after a paused alias write', async () => {
  await withBackend('8588a6cb1825815e9dd64f2b8dcdf245a56e539b', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (result, restType = 'Cell[]') => `
      import type { Cell } from "./types.js";
      declare function observe(value: number | boolean): void;
      declare function pause(label: "fill" | "cleanup"): Promise<number>;
      export async function run(cell: Cell): Promise<Cell | boolean> {
        try {
          const a: Cell[] = [null, cell, 8], b: Cell[] = a;
          let r: ${restType};
          delete b[0];
          delete b[2];
          ([cell = (b[1] = await pause("fill")), ...r] = a);
          observe(1 in r);
          return ${result};
        } finally { observe(await pause("cleanup")); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Cell = number | null | undefined;',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /\[cell = \(b\[1\] = await pause\("fill"\)\), \.\.\.r\] = a/)
      assert.doesNotMatch(javascript[entry], /import|declare|Cell/)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    for (const [expression, expected] of [['r[0]', 7], ['r[1] === undefined', true]]) {
      const plan = clone(lowerPause(emit(typed(expression)), options))
      const fill = startSteppedPauseFunction(plan, 4)
      assert.equal(fill.label, 'fill')
      assert.equal(fill.checkpoint.frame.arrayIterator.index, 1)
      assert.equal(fill.checkpoint.heap.arrayRest, undefined)
      const cleanup = resumeSteppedPauseFunction(plan, clone(fill.checkpoint), {
        kind: 'resolve', value: 7, step: fill.step,
      })
      assert.equal(cleanup.label, 'cleanup')
      assert.deepEqual(cleanup.checkpoint.heap.arrayRest.entries, [7, { kind: 'portable-undefined' }])
      assert.deepEqual(cleanup.checkpoint.pending, { kind: 'return', value: expected })
      const bad = clone(cleanup.checkpoint)
      bad.heap.arrayRest.entries[1] = null
      const reply = { kind: 'resolve', value: 9, step: cleanup.step }
      assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
      assert.deepEqual(resumeSteppedPauseFunction(plan, clone(cleanup.checkpoint), reply),
        { result: { kind: 'return', value: expected }, observations: [true, 9] })
    }
    assert.throws(() => emit(typed('r[0]', 'number[]')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
    const iterator = emit(typed('r[0]').replace('...r] = a)', '...r] = a.values())'))
    assert.throws(() => lowerPause(iterator, options), /Outside/)
  })
})

test('typed authored iterator closes early and preserves the original abrupt initializer', async () => {
  await withBackend('e1cdff16e729301204bbdd8f871e3e4b3507abfc', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (limit, throws) => `
      import type { Count, Next } from "./types.js";
      declare function observe(value: Count): void;
      declare function pause(label: "default"): Promise<Count>;
      export async function run(cell: Count): Promise<Count> {
        try {
          let i: Count = 0;
          const iter = {
            [Symbol.iterator]() { return this; },
            next(): Next { return i++ < ${limit} ? { done: false, value: undefined } : { done: true }; },
            return() { observe(42); ${throws ? 'throw 7;' : 'return {};'} }
          };
          ([cell = await pause("default")] = iter as unknown as Iterable<Count | undefined>);
          return cell;
        } finally { observe(cell); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Count = number; export type Next = { done: false; value: undefined } | { done: true };',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /\[Symbol\.iterator\]\(\) \{ return this; \}/)
      assert.doesNotMatch(javascript[entry], /import|declare|Count|Next| as /)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    for (const [limit, throws, reject, result, observations] of [
      [1, false, false, { kind: 'return', value: 8 }, [42, 8]],
      [1, true, false, { kind: 'throw', value: 7 }, [42, 8]],
      [1, true, true, { kind: 'throw', value: 'initializer' }, [42, 4]],
      [0, true, false, { kind: 'return', value: 8 }, [8]],
    ]) {
      const plan = clone(lowerPause(emit(typed(limit, throws)), options))
      const edge = startSteppedPauseFunction(plan, 4)
      assert.equal(edge.label, 'default')
      assert.equal(edge.checkpoint.frame.customIterator.done, limit === 0)
      const reply = { kind: reject ? 'reject' : 'resolve', value: reject ? 'initializer' : 8, step: edge.step }
      const bad = clone(edge.checkpoint)
      bad.frame.customIterator.done = !(limit === 0)
      assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
      assert.deepEqual(resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply), { result, observations })
    }
    assert.throws(() => emit(typed(1, false).replace(' as unknown as Iterable<Count | undefined>', '')), error => error.phase === 'typecheck' && error.codes.includes(2490))
    const closeObject = emit(typed(1, false).replace('return {};', 'return { done: true, value: undefined };'))
    assert.throws(() => lowerPause(closeObject, options), /Outside/)
    const unadmitted = emit(typed(1, true).replace('observe(42);', 'observe(42); observe(43);'))
    assert.throws(() => lowerPause(unadmitted, options), /Outside/)
  })
})

test('unchanged typed for-of preserves close rules across loop body pauses', async () => {
  await withBackend('c58ed3f84d384a1cbd17c604f26924958988c3ee', async ({
    lowerPause, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = (jump, throws, rhs = 'iter as unknown as Iterable<Count>') => `
      import type { Count, Next } from "./types.js";
      declare function observe(value: Count): void;
      declare function pause(label: "body"): Promise<Count>;
      export async function run(cell: Count): Promise<Count> {
        try {
          let i: Count = 0;
          const iter = {
            [Symbol.iterator]() { return this; },
            next(): Next { return i++ < 2 ? { done: false, value: 3 } : { done: true }; },
            return() { observe(42); ${throws ? 'throw 7;' : 'return {};'} }
          };
          for (const v of ${rhs}) { observe(v); cell = await pause("body"); ${jump}; }
          return cell;
        } finally { observe(cell); }
      }`;
    const emit = (source) => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Count = number; export type Next = { done: false; value: Count } | { done: true };',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|declare|Count|Next| as /)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    for (const [jump, throws, pauses, result, observations] of [
      ['break', false, 1, { kind: 'return', value: 8 }, [3, 42, 8]],
      ['break', true, 1, { kind: 'throw', value: 7 }, [3, 42, 8]],
      ['continue', true, 2, { kind: 'return', value: 8 }, [3, 3, 8]],
      ['throw cell', true, 1, { kind: 'throw', value: 8 }, [3, 42, 8]],
    ]) {
      const js = emit(typed(jump, throws))
      assert.match(js, /for \(const v of iter\)/)
      const plan = clone(lowerPause(js, options))
      let edge = startSteppedPauseFunction(plan, 4)
      let previous
      for (let i = 1; i <= pauses; i++) {
        assert.equal(edge.label, 'body')
        const { index, done, closed } = edge.checkpoint.frame.customIterator
        assert.deepEqual({ index, done, closed }, { index: i, done: false, closed: false })
        const reply = { kind: 'resolve', value: 8, step: edge.step }
        if (previous !== undefined) assert.throws(() => resumeSteppedPauseFunction(plan,
          clone(edge.checkpoint), { ...reply, step: previous }), /Outside/)
        previous = edge.step
        const bad = clone(edge.checkpoint)
        bad.frame.customIterator.closed = true
        assert.throws(() => resumeSteppedPauseFunction(plan, bad, reply), /Outside/)
        edge = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply)
      }
      assert.deepEqual(edge, { result, observations })
    }
    assert.throws(() => emit(typed('break', false, '42')),
      error => error.phase === 'typecheck' && error.codes.includes(2488))
    const unadmitted = emit(typed('break', true).replace('observe(42);', 'observe(42); observe(43);'))
    assert.throws(() => lowerPause(unadmitted, options), /Outside/)
  })
})

test('typed pauseValue keeps actual undefined separate from null and missing reply payload', async () => {
  await withBackend('6d78982b4cd3d86f569359d2e66d6113134f6b3a', async ({
    lowerPause, valueReplyFormat, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const typed = `
      import type { Value } from "./types.js";
      declare function pauseValue(label: "left" | "right" | "inspect"): Promise<Value>;
      declare function observe(value: Value): void;
      export async function run(cell: Value): Promise<Value> {
        try { cell = (await pauseValue("left")) ?? ((await pauseValue("right")) ?? 7); return cell; }
        finally { observe(cell); }
      }`
    const emit = source => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './entry.ts': source,
        './types.ts': 'export type Value = number | boolean | string | null | undefined;',
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|declare|: Value|Promise</)
      return javascript[entry]
    }
    const options = { functionPort: true, settledAwait: true }
    const js = emit(typed)
    assert.match(js, /\?\? \(\(await pauseValue\("right"\)\) \?\? 7\)/)
    const plan = clone(lowerPause(js, options))
    const branded = { kind: 'undefined' }
    const reply = (edge, value) => ({
      format: valueReplyFormat, kind: 'resolve', step: edge.step,
      type: value === null ? 'null' : typeof value, value: value === undefined ? branded : value,
    })
    for (const [left, right] of [[false, null], ['', undefined], [undefined, 'hello 🌍'], [null, undefined]]) {
      const labels = []
      const pause = async label => { labels.push(label); return label === 'left' ? left : right }
      const native = (await pause('left')) ?? ((await pause('right')) ?? 7)
      const first = startSteppedPauseFunction(plan, 0)
      assert.equal(first.replyFormat, 'portable-scalar-reply/2')
      const actualLabels = [first.label]
      let result = resumeSteppedPauseFunction(plan, clone(first.checkpoint), reply(first, left))
      if (result.kind === 'pause') {
        actualLabels.push(result.label)
        result = resumeSteppedPauseFunction(plan, clone(result.checkpoint), reply(result, right))
      }
      assert.deepEqual(actualLabels, labels)
      assert.deepEqual(result, { result: { kind: 'return', value: native }, observations: [native] })
    }
    const inspect = emit(typed.replace(
      /try \{ cell =[^\n]+\n\s*finally \{ observe\(cell\); \}/,
      'return (await pauseValue("inspect")) === undefined;',
    ))
    assert.match(inspect, /=== undefined;/)
    const conditional = emit(typed.replace(
      /try \{ cell =[^\n]+\n\s*finally \{ observe\(cell\); \}/,
      'return (await pauseValue("inspect")) === undefined ? true : false;',
    ))
    assert.throws(() => startSteppedPauseFunction(lowerPause(conditional, options), 0), /Outside/)
    const check = lowerPause(inspect, options)
    const pending = startSteppedPauseFunction(check, 0)
    for (const value of [undefined, null]) {
      assert.equal(resumeSteppedPauseFunction(check, clone(pending.checkpoint), reply(pending, value)).result.value,
        value === undefined)
    }
    const { value: _required, ...omitted } = reply(pending, undefined)
    assert.throws(() => resumeSteppedPauseFunction(check, clone(pending.checkpoint), omitted), /Outside/)
    assert.throws(() => resumeSteppedPauseFunction(check, clone(pending.checkpoint),
      { ...omitted, value: undefined }), /Outside/)
  }, ['portable-array-cursor.mjs'])
})

test('typed scalar reply v2 short-circuits without coercing selected operands', async () => {
  await withBackend('c22cf0adfe252999d5109a0b6318e68ef011908b', async ({
    lowerPause, valueReplyFormat, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const options = { functionPort: true, settledAwait: true }
    const emit = op => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './types.ts': 'export type Value = number | string | boolean | null;',
        './entry.ts': `
          import type { Value } from "./types.js";
          declare function observe(value: Value): void;
          declare function pauseValue(label: "lhs" | "rhs"): Promise<Value>;
          export async function run(cell: Value): Promise<Value> {
            try { cell = (await pauseValue("lhs")) ${op} (await pauseValue("rhs")); return cell; }
            finally { observe(cell); }
          }`,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(javascript[entry].includes(`(await pauseValue("lhs")) ${op} (await pauseValue("rhs"))`))
      assert.doesNotMatch(javascript[entry], /import|declare|: Value|Promise</)
      return javascript[entry]
    }
    const cases = [false, true, 0, -7, '', '0', null]
    for (const op of ['||', '&&']) {
      const plan = clone(lowerPause(emit(op), options))
      for (const lhs of cases) for (const rhs of cases) {
        const expected = [], actual = []
        const pause = async label => { expected.push(label); return label === 'lhs' ? lhs : rhs }
        const native = op === '||' ? (await pause('lhs')) || (await pause('rhs'))
          : (await pause('lhs')) && (await pause('rhs'))
        const resume = (edge, value) => {
          assert.equal(edge.replyFormat, 'portable-scalar-reply/2')
          actual.push(edge.label)
          return resumeSteppedPauseFunction(plan, clone(edge.checkpoint), {
            format: valueReplyFormat, kind: 'resolve', step: edge.step,
            type: value === null ? 'null' : typeof value, value,
          })
        }
        let result = resume(startSteppedPauseFunction(plan, 0), lhs)
        if (result.kind === 'pause') result = resume(result, rhs)
        assert.deepEqual(actual, expected)
        assert.deepEqual(result, { result: { kind: 'return', value: native }, observations: [native] })
      }
      const first = startSteppedPauseFunction(plan, 0)
      for (const value of [-0, NaN, Infinity, 1.1, '0']) {
        assert.throws(() => resumeSteppedPauseFunction(plan, clone(first.checkpoint), {
          format: valueReplyFormat, kind: 'resolve', step: first.step, type: 'number', value,
        }), /Outside/)
      }
    }
  }, ['portable-array-cursor.mjs'])
})

test('typed exact scalar reply v3 preserves special Number truthiness, equality and tagged output', async () => {
  await withBackend('14c622e6198e7dfbe8ce78ad57e4ab98a22c9618', async ({
    lowerPause, exactValueReplyFormat, valueReplyFormat, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const options = { functionPort: true, settledAwait: true }
    const emit = body => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './types.ts': 'export type Value = number | string | boolean | null;',
        './entry.ts': `
          import type { Value } from "./types.js";
          declare function observe(value: Value): void;
          declare function pause(label: "tail"): Promise<number>;
          declare function pauseExactValue(label: "left" | "right"): Promise<Value>;
          declare function pauseValue(label: "left" | "right"): Promise<Value>;
          export async function run(cell: Value): Promise<Value> { ${body} }`,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|declare|: Value|Promise</)
      return javascript[entry]
    }
    const tag = value => ({ kind: 'number-special', value })
    const encode = value => Object.is(value, -0) ? tag('negative-zero') : Number.isNaN(value) ? tag('nan')
      : value === Infinity ? tag('positive-infinity') : value === -Infinity ? tag('negative-infinity') : value
    const send = (plan, edge, actual) => {
      const value = encode(actual)
      assert.equal(edge.replyFormat, 'portable-scalar-reply/3')
      const type = value === null ? 'null' : typeof value === 'object' ? 'number-special' : typeof value
      return resumeSteppedPauseFunction(plan, clone(edge.checkpoint), {
        format: exactValueReplyFormat, kind: 'resolve', step: edge.step, type, value,
      })
    }
    for (const op of ['||', '&&', '??']) {
      const js = emit(`try { cell=(await pauseExactValue("left")) ${op} (await pauseExactValue("right"));
        observe(cell); await pause("tail"); return cell; } finally { observe(cell); }`)
      assert.ok(js.includes(`(await pauseExactValue("left")) ${op} (await pauseExactValue("right"))`))
      const plan = clone(lowerPause(js, options))
      for (const [left, right] of [[-0, Infinity], [NaN, -0], [Infinity, NaN], [-Infinity, null], [null, NaN], [0, 'zero']]) {
        const visits = [], trace = []
        const pause = async label => { visits.push(label); return label === 'left' ? left : right }
        const native = op === '||' ? (await pause('left')) || (await pause('right'))
          : op === '&&' ? (await pause('left')) && (await pause('right')) : (await pause('left')) ?? (await pause('right'))
        let edge = startSteppedPauseFunction(plan, 0)
        trace.push(edge.label)
        edge = send(plan, edge, left)
        if (edge.label === 'right') {
          trace.push(edge.label)
          edge = send(plan, edge, right)
        }
        assert.equal(edge.label, 'tail')
        assert.deepEqual(trace, visits)
        assert.deepEqual(edge.checkpoint.tape, [encode(native)])
        const done = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), { kind: 'resolve', step: edge.step, value: 0 })
        assert.deepEqual(done, { result: { kind: 'return', value: encode(native) }, observations: [encode(native), encode(native)] })
      }
    }
    const compared = clone(lowerPause(emit('return (await pauseExactValue("left")) === (await pauseExactValue("right"));'), options))
    for (const [a, b] of [[NaN, NaN], [-0, 0], [Infinity, Infinity], [-Infinity, Infinity]]) {
      const left = startSteppedPauseFunction(compared, 0)
      const right = send(compared, left, a)
      assert.equal(send(compared, right, b).result.value, a === b)
    }
    const legacy = clone(lowerPause(emit('return await pauseValue("left");'), options))
    const first = startSteppedPauseFunction(legacy, 0)
    assert.equal(first.replyFormat, 'portable-scalar-reply/2')
    assert.throws(() => resumeSteppedPauseFunction(legacy, clone(first.checkpoint), {
      format: valueReplyFormat, kind: 'resolve', step: first.step, type: 'number-special', value: tag('nan'),
    }), /Outside/)
  }, ['portable-array-cursor.mjs', 'portable-special-number.mjs'])
})

test('one typed scalar v4 function per operator preserves BigInt tags without numeric coercion', async () => {
  await withBackend('324450020e28edb5301299fc172b866da2635e2e', async ({
    lowerPause, exactValueReplyFormat, startSteppedPauseFunction, resumeSteppedPauseFunction,
  }) => {
    const options = { functionPort: true, settledAwait: true }
    const emit = body => {
      const { entry, javascript } = clone(emitTypeScriptModuleArtifact({
        ...fixture, './types.ts': 'export type Value = bigint | number | boolean | null;',
        './entry.ts': `
          import type { Value } from "./types.js";
          declare function observe(value: Value): void;
          declare function pause(label: "tail"): Promise<number>;
          declare function pauseBigIntValue(label: "a" | "b"): Promise<Value>;
          declare function pauseExactValue(label: "a"): Promise<Value>;
          export async function run(cell: Value): Promise<Value> { ${body} }`,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.doesNotMatch(javascript[entry], /import|declare|: Value|Promise</)
      return javascript[entry]
    }
    const format = 'portable-scalar-reply/4'
    const tag = value => ({ kind: 'bigint', value })
    const encode = value => typeof value === 'bigint' ? tag(String(value)) : value
    const cases = [0n, 9007199254740992n, 9007199254740993n, -9007199254740993n, 0, false, null]
    for (const op of ['||', '&&', '??', '===']) {
      const expr = `(await pauseBigIntValue("a")) ${op} (await pauseBigIntValue("b"))`
      const js = emit(`try { cell = ${expr}; await pause("tail"); return cell; } finally { observe(cell); }`)
      assert.ok(js.includes(expr))
      const plan = clone(lowerPause(js, options))
      for (const lhs of cases) for (const rhs of cases) {
        const native = [], actual = []
        const pause = async label => { native.push(label); return label === 'a' ? lhs : rhs }
        const expected = op === '||' ? (await pause('a')) || (await pause('b'))
          : op === '&&' ? (await pause('a')) && (await pause('b'))
            : op === '??' ? (await pause('a')) ?? (await pause('b')) : (await pause('a')) === (await pause('b'))
        const send = (edge, value) => {
          assert.equal(edge.replyFormat, format)
          actual.push(edge.label)
          return resumeSteppedPauseFunction(plan, clone(edge.checkpoint), {
            format, kind: 'resolve', step: edge.step, type: value === null ? 'null' : typeof value, value: encode(value),
          })
        }
        let edge = send(startSteppedPauseFunction(plan, 0), lhs)
        if (edge.label === 'b') edge = send(edge, rhs)
        assert.equal(edge.label, 'tail')
        assert.deepEqual(actual, native)
        const end = resumeSteppedPauseFunction(plan, clone(edge.checkpoint), { kind: 'resolve', step: edge.step, value: 0 })
        assert.deepEqual(end, { result: { kind: 'return', value: encode(expected) }, observations: [encode(expected)] })
      }
    }
    const legacy = lowerPause(emit('return await pauseExactValue("a");'), options)
    const old = startSteppedPauseFunction(legacy, 0)
    assert.throws(() => resumeSteppedPauseFunction(legacy, clone(old.checkpoint), {
      format: exactValueReplyFormat, kind: 'resolve', step: old.step, type: 'bigint', value: tag('0'),
    }), /Outside/)
    const identity = lowerPause(emit('return await pauseBigIntValue("a");'), options)
    const first = startSteppedPauseFunction(identity, 0)
    for (const value of [0n, 0, tag('-0'), tag('01'), tag('1e2')]) {
      assert.throws(() => resumeSteppedPauseFunction(identity, clone(first.checkpoint), {
        format, kind: 'resolve', step: first.step, type: 'bigint', value,
      }), /Outside/)
    }
  }, ['portable-array-cursor.mjs', 'portable-special-number.mjs', 'portable-scalar-identity.mjs'])
})
