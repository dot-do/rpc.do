import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lowerPause, startPause, resumePause, startPauseFunction, resumePauseFunction } from './portable-pause.mjs'

const roundTrip = (value) => JSON.parse(JSON.stringify(value))

test('explicit pauses and JSON resumes preserve left-to-right evaluation', async () => {
  const source = "export async function run() { return 10 - (await pause('left') - await pause('right')); }"
  const plan = roundTrip(lowerPause(source))
  let next = startPause(plan)
  const trace = [next.label]
  next = resumePause(plan, roundTrip(next.checkpoint), { kind: 'resolve', step: next.step, value: 7 })
  trace.push(next.label)
  next = resumePause(plan, roundTrip(next.checkpoint), { kind: 'resolve', step: next.step, value: 2 })
  const controlTrace = []
  const pause = async (label) => { controlTrace.push(label); return label === 'left' ? 7 : 2 }
  const native = async () => 10 - (await pause('left') - await pause('right'))
  assert.deepEqual(next, { kind: 'return', value: await native() })
  assert.deepEqual(trace, controlTrace)
  assert.deepEqual(trace, ['left', 'right'])
})

test('rejection is abrupt, and repeated labels have distinct instruction identities', () => {
  const plan = lowerPause("export async function run(){ return await pause('step') + await pause('step'); }")
  const first = startPause(plan)
  const second = resumePause(plan, roundTrip(first.checkpoint), { kind: 'resolve', step: first.step, value: 1 })
  assert.equal(first.label, second.label)
  assert.notEqual(first.step, second.step)
  assert.deepEqual(resumePause(plan, roundTrip(first.checkpoint), { kind: 'reject', step: first.step, value: 'denied' }),
    { kind: 'throw', value: 'denied' })
  assert.throws(() => resumePause(plan, second.checkpoint, { kind: 'resolve', step: first.step, value: 3 }), /Outside/)
})

test('entire plan is admitted before pause and a checkpoint cannot target a different plan', () => {
  for (const source of [
    "export async function run(){ return await fetch('external'); }",
    "export async function run(){ return await pause('left') * 7; }",
  ]) assert.throws(() => lowerPause(source), /Outside/)
  const firstPlan = lowerPause("export async function run(){ return await pause('left') + 7; }")
  const otherPlan = lowerPause("export async function run(){ return await pause('right') + 7; }")
  const first = startPause(firstPlan)
  assert.throws(() => resumePause(otherPlan, first.checkpoint, { kind: 'resolve', step: first.step, value: 1 }), /Outside/)
  const malformed = roundTrip(firstPlan)
  malformed.instructions.splice(-1, 0, ['network'])
  assert.throws(() => startPause(malformed), /Outside/)
  const tampered = roundTrip(first.checkpoint)
  tampered.replies.push({ kind: 'resolve', step: first.step + 1, value: 7 })
  assert.throws(() => resumePause(firstPlan, tampered, { kind: 'resolve', step: first.step, value: 1 }), /Outside/)
})

test('return waits for normal paused finally, matching authored native order', async () => {
  const plan = lowerPause("export async function run(){ try { return 1 + await pause('body'); } finally { await pause('clean'); } }")
  const body = startPause(plan)
  const clean = resumePause(plan, roundTrip(body.checkpoint), { kind: 'resolve', step: body.step, value: 4 })
  assert.deepEqual([body.label, clean.label], ['body', 'clean'])
  assert.equal(clean.kind, 'pause')
  const trace = []
  const pause = async (label) => { trace.push(label); return label === 'body' ? 4 : 99 }
  async function native() {
    try { return 1 + await pause('body') }
    finally { await pause('clean') }
  }
  const result = resumePause(plan, roundTrip(clean.checkpoint), { kind: 'resolve', step: clean.step, value: 99 })
  assert.deepEqual(result, { kind: 'return', value: await native() })
  assert.deepEqual(trace, [body.label, clean.label])
})

test('paused finally preserves a throw or overrides pending with a new completion', async () => {
  const first = async (override, reject) => {
    const suffix = override ? "return await pause('clean');" : "await pause('clean');"
    const plan = lowerPause("export async function run(){ try { throw await pause('body'); } finally { " + suffix + " } }")
    const body = startPause(plan)
    const clean = resumePause(plan, roundTrip(body.checkpoint), { kind: 'resolve', step: body.step, value: 3 })
    const reply = reject ? { kind: 'reject', step: clean.step, value: 'clean rejected' }
      : { kind: 'resolve', step: clean.step, value: 8 }
    const trace = []
    const pause = async (label) => {
      trace.push(label)
      if (label === 'clean' && reject) throw 'clean rejected'
      return label === 'body' ? 3 : 8
    }
    const native = async () => {
      try { throw await pause('body') }
      finally {
        if (override) return await pause('clean')
        await pause('clean')
      }
    }
    const expected = await native().then((value) => ({ kind: 'return', value }), (value) => ({ kind: 'throw', value }))
    assert.deepEqual(resumePause(plan, roundTrip(clean.checkpoint), reply), expected)
    assert.deepEqual(trace, [body.label, clean.label])
    assert.throws(() => resumePause(plan, { ...clean.checkpoint, replies: [] }, reply), /Outside/)
    assert.throws(() => resumePause(plan, roundTrip(clean.checkpoint), { ...reply, step: body.step }), /Outside/)
  }
  await first(false, false)
  await first(true, false)
  await first(false, true)
})

test('body rejection enters finally but an out-of-language abort does not', () => {
  const plan = lowerPause("export async function run(){ try { return 999999 + await pause('body'); } finally { await pause('clean'); } }")
  const body = startPause(plan)
  const clean = resumePause(plan, roundTrip(body.checkpoint), { kind: 'reject', step: body.step, value: 'body rejected' })
  assert.equal(clean.label, 'clean')
  assert.deepEqual(resumePause(plan, roundTrip(clean.checkpoint), { kind: 'resolve', step: clean.step, value: 1 }),
    { kind: 'throw', value: 'body rejected' })
  assert.throws(() => resumePause(plan, roundTrip(body.checkpoint), { kind: 'resolve', step: body.step, value: 10 }), /Outside/)
  const malformed = roundTrip(plan)
  malformed.cleanup.unshift(['bad'])
  assert.throws(() => startPause(malformed), /Outside/)
})

test('one active entry invocation retains its mutable lexical cell across both pauses', async () => {
  const source = "export async function run(){ let cell = 2; try { cell = cell + await pause('body'); return cell; } finally { await pause('cleanup'); ifunavailable; } }"
  // Unresolved variables must not become implicit host reads.
  assert.throws(() => lowerPause(source), /Outside/)
  const plan = lowerPause(source.replace('ifunavailable;', 'return cell = cell + 3;'))
  const body = startPause(plan)
  const clean = resumePause(plan, roundTrip(body.checkpoint), { kind: 'resolve', step: body.step, value: 7 })
  const result = resumePause(plan, roundTrip(clean.checkpoint), { kind: 'resolve', step: clean.step, value: 0 })
  const trace = []
  const pause = async (label) => { trace.push(label); return label === 'body' ? 7 : 0 }
  async function native() {
    let cell = 2
    try { cell = cell + await pause('body'); return cell }
    finally { await pause('cleanup'); return cell = cell + 3 }
  }
  assert.deepEqual(result, { kind: 'return', value: await native() })
  assert.deepEqual(trace, [body.label, clean.label])
  assert.deepEqual(result, { kind: 'return', value: 12 })
  assert.throws(() => resumePause({ ...plan, initial: 4 }, roundTrip(clean.checkpoint),
    { kind: 'resolve', step: clean.step, value: 0 }), /Outside/)
  const other = resumePause(plan, roundTrip(startPause(plan).checkpoint), { kind: 'resolve', step: body.step, value: 4 })
  assert.deepEqual(resumePause(plan, roundTrip(other.checkpoint), { kind: 'resolve', step: clean.step, value: 0 }),
    { kind: 'return', value: 9 })
})

test('pending primitive return is captured before cleanup changes the cell', () => {
  const plan = lowerPause("export async function run(){ let cell = 2; try { return cell; } finally { cell = await pause('new-value'); } }")
  const pending = startPause(plan)
  assert.deepEqual(resumePause(plan, roundTrip(pending.checkpoint), { kind: 'resolve', step: pending.step, value: 9 }),
    { kind: 'return', value: 2 })
  const invalid = { ...plan, initial: null }
  assert.throws(() => startPause(invalid), /Outside/)
})

test('a nested paused helper retains caller operands and the captured cell', async () => {
  const plan = lowerPause("export async function run(){ let cell = 1; const helper = async () => { cell = cell + await pause('helper'); return cell; }; try { return cell + await helper(); } finally { await pause('cleanup'); } }")
  const nested = startPause(plan)
  const cleanup = resumePause(plan, roundTrip(nested.checkpoint), { kind: 'resolve', step: nested.step, value: 8 })
  const result = resumePause(plan, roundTrip(cleanup.checkpoint), { kind: 'resolve', step: cleanup.step, value: 0 })
  const trace = []
  const pause = async (label) => { trace.push(label); return label === 'helper' ? 8 : 0 }
  async function native() {
    let cell = 1
    const helper = async () => { cell = cell + await pause('helper'); return cell }
    try { return cell + await helper() }
    finally { await pause('cleanup') }
  }
  assert.deepEqual(result, { kind: 'return', value: await native() })
  assert.deepEqual(result, { kind: 'return', value: 10 })
  assert.deepEqual(trace, [nested.label, cleanup.label])
  const rejected = resumePause(plan, roundTrip(nested.checkpoint), { kind: 'reject', step: nested.step, value: 'nested rejection' })
  assert.equal(rejected.label, 'cleanup')
  assert.deepEqual(resumePause(plan, roundTrip(rejected.checkpoint), { kind: 'resolve', step: rejected.step, value: 0 }),
    { kind: 'throw', value: 'nested rejection' })
  const invalid = roundTrip(plan)
  invalid.helper.unshift(['callHelper'])
  assert.throws(() => startPause(invalid), /Outside/)
})

test('sync and paused Functions share the scalar completion and buffered observation boundary', async () => {
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const asyncSource = "export async function run(cell){ try { observe(cell); cell = cell + await pause('delta'); return cell ** 1; } finally { observe(cell); } }"
  // The pause fixture does not admit exponentiation.
  assert.throws(() => lowerPause(asyncSource, { functionPort: true }), /Outside/)
  const plan = roundTrip(lowerPause(asyncSource.replace('cell ** 1', 'cell'), { functionPort: true }))
  const stopped = startPauseFunction(plan, 4)
  assert.equal(stopped.label, 'delta')
  assert(!Object.hasOwn(stopped, 'observations'))
  assert.throws(() => startPause(plan), /Outside/)
  assert.throws(() => resumePauseFunction(plan, roundTrip(stopped.checkpoint), { kind: 'resolve', step: stopped.step + 1, value: 8 }), /Outside/)
  const output = resumePauseFunction(plan, roundTrip(stopped.checkpoint), { kind: 'resolve', step: stopped.step, value: 8 })
  const syncSource = 'export function run(cell){ try { observe(cell); cell = cell + 8; return cell; } finally { observe(cell); } }'
  assert.deepEqual(output, runValuesFunction(lowerValues(syncSource, { functionPort: true }), 4))
  const nativeTape = []
  const observe = n => nativeTape.push(n)
  const pause = async () => 8
  const native = async (cell) => {
    try { observe(cell); cell = cell + await pause('delta'); return cell }
    finally { observe(cell) }
  }
  assert.deepEqual(output, { result: { kind: 'return', value: await native(4) }, observations: nativeTape })
  assert.deepEqual(output, { result: { kind: 'return', value: 12 }, observations: [4, 12] })
})

test('same synchronous Function source runs to completion in both engines', async () => {
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const { runStackFunction } = await import('./portable-pause.mjs')
  const fixtures = [
    [
      'export function run(cell) { try { observe(cell); cell = cell + 3; return 10 - (cell - 2); } finally { observe(cell + 1); } }',
      (cell, observe) => { try { observe(cell); cell += 3; return 10 - (cell - 2) } finally { observe(cell + 1) } },
    ],
    [
      'export function run(cell) { try { observe(cell); throw cell + 2; } finally { observe(cell + 3); return cell + 4; } }',
      (cell, observe) => { try { observe(cell); throw cell + 2 } finally { observe(cell + 3); return cell + 4 } },
    ],
    [
      'export function run(cell) { try { observe(cell); return cell; } finally { observe(cell - 2); throw cell + 1; } }',
      (cell, observe) => { try { observe(cell); return cell } finally { observe(cell - 2); throw cell + 1 } },
    ],
  ]
  for (const [source, native] of fixtures) {
    const tree = roundTrip(lowerValues(source, { functionPort: true }))
    const stack = roundTrip(lowerPause(source, { functionPort: true, sync: true }))
    for (const input of [-5, 0, 23, 41]) {
      const observations = []
      let result
      try { result = { kind: 'return', value: native(input, (v) => observations.push(v)) } }
      catch (value) { result = { kind: 'throw', value } }
      const expected = { result, observations }
      assert.deepEqual(runStackFunction(stack, input), expected)
      assert.deepEqual(runValuesFunction(tree, input), expected)
    }
  }
  const suspending = lowerPause("export async function run(cell) { return cell + await pause('x'); }", { functionPort: true })
  assert.throws(() => runStackFunction(suspending, 4), /Outside/)
  assert.throws(() => lowerPause("export function run(cell) { return cell + await pause('x'); }",
    { functionPort: true, sync: true }), /Outside/)
})

test('common VM overlap preserves short-circuit effects and ordered observations', async () => {
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const { runStackFunction } = await import('./portable-pause.mjs')
  const src = 'export function run(cell) { try { observe(false && (cell = 90)); observe(cell); observe(true || (cell = 91)); observe(cell); observe(cell && (cell = cell + 2)); observe(false || (cell = cell + 4)); return cell; } finally { observe(cell + 1); } }'
  const tree = lowerValues(src, { functionPort: true })
  const stack = roundTrip(lowerPause(src, { functionPort: true, sync: true }))
  for (const [input, value, observations] of [
    [0, 4, [false, 0, true, 0, 0, 4, 5]],
    [3, 9, [false, 3, true, 3, 5, 9, 10]],
  ]) {
    const expected = { result: { kind: 'return', value }, observations }
    assert.deepEqual(runStackFunction(stack, input), expected)
    assert.deepEqual(runValuesFunction(tree, input), expected)
  }
  const malformed = roundTrip(stack)
  const branch = malformed.instructions.find(([op]) => op === '&&')
  branch[1] = 0
  assert.throws(() => runStackFunction(malformed, 3), /Outside/)
})

test('a skipped operand does not request a portable pause', () => {
  const plan = lowerPause("export async function run(cell){ return (false && await pause('unselected')) || await pause('selected'); }", { functionPort: true })
  const first = startPauseFunction(plan, 4)
  assert.equal(first.label, 'selected')
  const out = resumePauseFunction(plan, roundTrip(first.checkpoint), { kind: 'resolve', step: first.step, value: 9 })
  assert.deepEqual(out, { result: { kind: 'return', value: 9 }, observations: [] })
})

test('conditional overlaps preserve selected effects and pending completion', async () => {
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const { runStackFunction } = await import('./portable-pause.mjs')
  const source = 'export function run(cell) { try { return cell ? (cell = cell + 3) : (cell = 4); } finally { observe(cell ? cell + 1 : 99); } }'
  const stack = lowerPause(source, { functionPort: true, sync: true })
  const tree = lowerValues(source, { functionPort: true })
  for (const [input, value] of [[0, 4], [5, 8]]) {
    const expected = { result: { kind: 'return', value }, observations: [value + 1] }
    assert.deepEqual(runStackFunction(stack, input), expected)
    assert.deepEqual(runValuesFunction(tree, input), expected)
  }
})

test('conditional requests only its chosen await and admits both arms before activity', () => {
  const src = "export async function run(cell){ try { return cell ? await pause('taken') : await pause('alternate'); } finally { observe(cell); } }"
  const plan = lowerPause(src, { functionPort: true })
  for (const [input, label] of [[1, 'taken'], [0, 'alternate']]) {
    const pending = startPauseFunction(plan, input)
    assert.equal(pending.label, label)
    const reply = { kind: 'resolve', step: pending.step, value: 7 }
    assert.deepEqual(resumePauseFunction(plan, roundTrip(pending.checkpoint), reply),
      { result: { kind: 'return', value: 7 }, observations: [input] })
    const divergent = roundTrip(plan)
    divergent.instructions.find(([op, label]) => op === 'await' && label !== pending.label)[1] = 'replacement'
    assert.throws(() => resumePauseFunction(divergent, roundTrip(pending.checkpoint), reply), /Outside/)
  }
  assert.throws(() => lowerPause(src.replace("await pause('alternate')", "await unknown('alternate')"), { functionPort: true }), /Outside/)
  const bad = roundTrip(plan)
  bad.instructions.find(([op, label]) => op === 'await' && label === 'alternate')[0] = 'unsupported'
  assert.throws(() => startPauseFunction(bad, 1), /Outside/)
  const badPair = roundTrip(plan)
  badPair.instructions.find(([op]) => op === 'ifFalse')[1]++
  assert.throws(() => startPauseFunction(badPair, 1), /Outside/)
})

test('a selected suspended helper throws into catch before cleanup, matching a native trace', async () => {
  const source = "export async function run(cell) { const helper = async () => { observe(cell); throw await pause('inside'); }; try { return cell ? await helper() : 3; } catch { observe(cell + 10); return cell + 20; } finally { observe(cell + 30); } }"
  const plan = roundTrip(lowerPause(source, { functionPort: true }))
  for (const input of [0, 1]) {
    const trace = []
    const observations = []
    const observe = (value) => observations.push(value)
    const pause = async (label) => { trace.push(label); return 11 }
    const native = async (cell) => {
      const helper = async () => { observe(cell); throw await pause('inside') }
      try { return cell ? await helper() : 3 }
      catch { observe(cell + 10); return cell + 20 }
      finally { observe(cell + 30) }
    }
    const expected = { result: { kind: 'return', value: await native(input) }, observations }
    const start = startPauseFunction(plan, input)
    const actual = start.kind === 'pause'
      ? resumePauseFunction(plan, roundTrip(start.checkpoint), { kind: 'resolve', step: start.step, value: 11 })
      : start
    assert.deepEqual(actual, expected)
    assert.deepEqual(start.kind === 'pause' ? [start.label] : [], trace)
  }
  assert.deepEqual(startPauseFunction(plan, 0), { result: { kind: 'return', value: 3 }, observations: [30] })
  const site = startPauseFunction(plan, 1)
  assert.deepEqual(resumePauseFunction(plan, roundTrip(site.checkpoint), { kind: 'reject', step: site.step, value: 'rejected' }),
    { result: { kind: 'return', value: 21 }, observations: [1, 11, 31] })
  assert.throws(() => resumePauseFunction(plan, roundTrip(site.checkpoint), { kind: 'resolve', step: site.step, value: Infinity }), /Outside/)
  const bad = roundTrip(plan)
  bad.handler.unshift(['unsupported'])
  assert.throws(() => startPauseFunction(bad, 0), /Outside/)
  const changed = roundTrip(plan)
  changed.handler.find(([op, value]) => op === 'push' && value === 20)[1] = 25
  assert.throws(() => resumePauseFunction(changed, roundTrip(site.checkpoint), { kind: 'resolve', step: site.step, value: 11 }), /Outside/)
})

test('runtime arithmetic limit is outside catch and cleanup completion', () => {
  const plan = lowerPause("export async function run(cell){ try { throw 999999 + await pause('delta'); } catch { return 7; } finally { return 8; } }", { functionPort: true })
  const pending = startPauseFunction(plan, 0)
  assert.throws(() => resumePauseFunction(plan, roundTrip(pending.checkpoint),
    { kind: 'resolve', step: pending.step, value: 10 }), /Outside/)
})

test('one completion algebra catches language throws but never converts host aborts', async () => {
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const { runStackFunction } = await import('./portable-pause.mjs')
  const { completion, afterCleanup } = await import('./portable-completion.mjs')
  const source = 'export function run(cell) { try { observe(cell); throw cell + 1; } catch { observe(cell + 2); return cell + 3; } finally { observe(cell + 4); } }'
  const stack = roundTrip(lowerPause(source, { functionPort: true, sync: true }))
  const tree = roundTrip(lowerValues(source, { functionPort: true }))
  const nativeTrace = []
  const observe = (value) => nativeTrace.push(value)
  const native = (cell) => {
    try { observe(cell); throw cell + 1 }
    catch { observe(cell + 2); return cell + 3 }
    finally { observe(cell + 4) }
  }
  const expected = { result: { kind: 'return', value: native(4) }, observations: nativeTrace }
  assert.deepEqual(runStackFunction(stack, 4), expected)
  assert.deepEqual(runValuesFunction(tree, 4), expected)
  assert.deepEqual(expected, { result: { kind: 'return', value: 7 }, observations: [4, 6, 8] })

  // In both engines the entire artifact is admitted before a source catch
  // may run; corrupting the protected block is an out-of-language abort.
  const corruptStack = roundTrip(stack)
  corruptStack.instructions.unshift(['unsupported'])
  const corruptTree = roundTrip(tree)
  corruptTree.code[0][1].unshift(['unsupported'])
  assert.throws(() => runStackFunction(corruptStack, 4), /Outside/)
  assert.throws(() => runValuesFunction(corruptTree, 4), /Outside/)
  assert.throws(() => afterCleanup(completion('throw', 5), { kind: 'host-abort' }), /Expected language/)
  assert.throws(() => afterCleanup(completion('return', 5), { kind: 'pause' }), /Expected language/)
})

test('shared eager semantics preserve numeric specials, scalar coercion and operand order', async () => {
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const { runStackFunction } = await import('./portable-pause.mjs')
  const source = 'export function run(cell) { try { observe((0 / 0) === (0 / 0)); observe(1 / (0 * (0 - 1)) < 0); observe(true + 1); return (cell = cell + 1) * (cell = cell + 2); } finally { observe(cell); } }'
  const stack = roundTrip(lowerPause(source, { functionPort: true, sync: true }))
  const tree = roundTrip(lowerValues(source, { functionPort: true }))
  const observations = []
  const observe = (v) => observations.push(v)
  const native = (cell) => {
    try {
      observe((0 / 0) === (0 / 0));
      observe(1 / (0 * (0 - 1)) < 0); observe(true + 1)
      return (cell = cell + 1) * (cell = cell + 2)
    } finally { observe(cell) }
  }
  const expected = { result: { kind: 'return', value: native(4) }, observations }
  assert.deepEqual(expected, { result: { kind: 'return', value: 35 }, observations: [false, true, 2, 7] })
  assert.deepEqual(runStackFunction(stack, 4), expected)
  assert.deepEqual(runValuesFunction(tree, 4), expected)
  for (const expression of ['0 / 0', '0 * (0 - 1)', '1 / 0']) {
    const invalidResult = 'export function run(cell) { return ' + expression + '; }'
    assert.throws(() => runStackFunction(lowerPause(invalidResult, { functionPort: true, sync: true }), 4), /Outside/)
    assert.throws(() => runValuesFunction(lowerValues(invalidResult, { functionPort: true }), 4), /Outside/)
  }
})

test('shared eager lowering relocates branch-bearing operand fragments left first', async () => {
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const { runStackFunction } = await import('./portable-pause.mjs')
  const source = 'export function run(cell){ try { observe(cell); return (cell ? (cell = cell + 1) : (cell = 2)) * (cell && (cell = cell + 3)); } finally { observe(cell); } }'
  const tree = roundTrip(lowerValues(source, { functionPort: true }))
  const stack = roundTrip(lowerPause(source, { functionPort: true, sync: true }))
  for (const [input, value, end] of [[0, 10, 5], [4, 40, 8]]) {
    const observations = []
    const observe = (n) => observations.push(n)
    const native = (cell) => {
      try { observe(cell); return (cell ? (cell = cell + 1) : (cell = 2)) * (cell && (cell = cell + 3)) }
      finally { observe(cell) }
    }
    const expected = { result: { kind: 'return', value: native(input) }, observations }
    assert.deepEqual(expected, { result: { kind: 'return', value }, observations: [input, end] })
    assert.deepEqual(runValuesFunction(tree, input), expected)
    assert.deepEqual(runStackFunction(stack, input), expected)
  }
  const [index, branch] = stack.instructions.entries().find(([, [op]]) => op === '&&')
  assert(branch[1] > index + 1)
  const malformed = roundTrip(stack)
  malformed.instructions[index][1] -= index
  assert.throws(() => runStackFunction(malformed, 4), /Outside/)
})
