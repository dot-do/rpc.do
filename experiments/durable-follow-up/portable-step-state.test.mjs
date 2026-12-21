import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lowerPause, startPauseFunction, resumePauseFunction } from './portable-pause.mjs'
import { startExplicitState, stepExplicitState } from './portable-step-state.mjs'

const clone = (v) => JSON.parse(JSON.stringify(v))
function runToEdge(plan, state) {
  let next
  do { next = stepExplicitState(plan, clone(state)); state = next.state } while (next.kind === 'continue')
  return next
}

test('serialized frame, cell, stack, tape and pending completion match qualified stack path', () => {
  const source = "export async function run(cell) { try { observe(cell); cell = 2 + await pause('delta'); return cell; } finally { observe(cell); cell = await pause('clean'); observe(cell); } }"
  const plan = lowerPause(source, { functionPort: true })
  const start = runToEdge(plan, startExplicitState(plan, 3))
  assert.equal(start.label, 'delta')
  assert.deepEqual(start.state.frame.operands, [2])
  assert.deepEqual(start.state.tape, [3])
  assert.deepEqual(start.state.cells, { entry: 3 })
  const firstReply = { kind: 'resolve', value: 5, step: start.step }
  const after = stepExplicitState(plan, clone(start.state), firstReply)
  const cleanup = runToEdge(plan, after.state)
  assert.equal(cleanup.label, 'clean')
  assert.deepEqual(cleanup.state.pending, { kind: 'return', value: 7 })
  assert.deepEqual(cleanup.state.cells, { entry: 7 })
  assert.deepEqual(cleanup.state.tape, [3, 7])
  const secondReply = { kind: 'resolve', value: 8, step: cleanup.step }
  const complete = runToEdge(plan, stepExplicitState(plan, Object.fromEntries(Object.entries(clone(cleanup.state)).reverse()), secondReply).state)
  const baseline = resumePauseFunction(plan, startPauseFunction(plan, 3).checkpoint, firstReply)
  assert.deepEqual(complete.state.outcome, resumePauseFunction(plan, baseline.checkpoint, secondReply))
  assert.deepEqual(complete.state.outcome, { result: { kind: 'return', value: 7 }, observations: [3, 7, 8] })
  assert.equal(complete.state.frame, null)

  for (const mutate of [
    (s) => s.frame.pc++,
    (s) => { s.cells.entry = 99 },
    (s) => s.tape.push(99),
    (s) => { s.pending.value = 99 },
  ]) {
    const forged = clone(cleanup.state)
    mutate(forged)
    assert.throws(() => stepExplicitState(plan, forged, secondReply), /Outside/)
  }
})

test('rejected reply crosses cleanup; unsupported branch does not admit', () => {
  const plan = lowerPause("export async function run(cell) { try { return await pause('body'); } finally { observe(cell); } }", { functionPort: true })
  const body = runToEdge(plan, startExplicitState(plan, 4))
  const rejected = stepExplicitState(plan, body.state, { kind: 'reject', value: 'no', step: body.step })
  const done = runToEdge(plan, rejected.state)
  assert.deepEqual(done.state.outcome, { result: { kind: 'throw', value: 'no' }, observations: [4] })
  const branch = lowerPause('export function run(cell) { return cell ? 1 : 2; }', { functionPort: true, sync: true })
  assert.throws(() => startExplicitState(branch, 4), /Outside/)
})

test('physical stepped route follows the same selected awaits and cleanup chronology', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){ try { return cell && await pause('selected'); } finally { observe(cell); cell = await pause('cleanup'); observe(cell); } }"
  const plan = clone(lowerPause(source, { functionPort: true }))
  for (const input of [0, 4]) {
    let stepped = startSteppedPauseFunction(plan, input)
    let old = startPauseFunction(plan, input)
    const chronology = []
    while (stepped.kind === 'pause') {
      assert.equal(old.kind, 'pause')
      assert.deepEqual([stepped.step, stepped.label], [old.step, old.label])
      chronology.push(stepped.label)
      if (stepped.label === 'cleanup') {
        assert.deepEqual(stepped.checkpoint.pending, { kind: 'return', value: input === 0 ? 0 : 7 })
        assert.deepEqual(stepped.checkpoint.tape, [input])
      }
      const reply = { kind: 'resolve', step: stepped.step, value: stepped.label === 'selected' ? 7 : 9 }
      stepped = resumeSteppedPauseFunction(plan, clone(stepped.checkpoint), reply)
      old = resumePauseFunction(plan, clone(old.checkpoint), reply)
    }
    assert.deepEqual(chronology, input === 0 ? ['cleanup'] : ['selected', 'cleanup'])
    assert.deepEqual(stepped, old)
    assert.deepEqual(stepped, { result: { kind: 'return', value: input === 0 ? 0 : 7 }, observations: [input, 9] })
  }
  const malformed = clone(plan)
  malformed.instructions.find(([op]) => op === '&&')[1] = 0
  assert.throws(() => startSteppedPauseFunction(malformed, 4), /Outside/)
  const past = startSteppedPauseFunction(plan, 4)
  assert.throws(() => resumeSteppedPauseFunction(plan, clone(past.checkpoint), { kind: 'resolve', step: past.step + 1, value: 7 }), /Outside/)
})

test('nested helper frame and binding-free handler survive stepped replay', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell) { const helper = async () => { observe(cell); throw await pause('inside'); }; try { return 10 + (cell && await helper()); } catch { observe(cell + 10); return cell + 20; } finally { observe(cell + 30); await pause('cleanup'); } }"
  const plan = clone(lowerPause(source, { functionPort: true }))
  for (const input of [0, 1]) {
    let stepped = startSteppedPauseFunction(plan, input)
    let old = startPauseFunction(plan, input)
    const chronology = []
    while (stepped.kind === 'pause') {
      assert.deepEqual([stepped.label, stepped.step], [old.label, old.step])
      chronology.push(stepped.label)
      if (stepped.label === 'inside') {
        assert.equal(stepped.checkpoint.frame.phase, 'helper')
        assert.equal(stepped.checkpoint.caller.phase, 'body')
        assert.deepEqual(stepped.checkpoint.caller.operands, [10])
        assert.deepEqual(stepped.checkpoint.cells, { entry: 1 })
        const untouched = clone(stepped.checkpoint)
        assert.throws(() => resumeSteppedPauseFunction(plan, stepped.checkpoint,
          { kind: 'resolve', step: stepped.step + 1, value: 0 }), /Outside/)
        assert.deepEqual(stepped.checkpoint, untouched)
        const forged = clone(untouched)
        forged.caller.operands[0] = 99
        assert.throws(() => resumeSteppedPauseFunction(plan, forged,
          { kind: 'resolve', step: stepped.step, value: 0 }), /Outside/)
      } else {
        assert.equal(stepped.checkpoint.frame.phase, 'cleanup')
        assert.equal(stepped.checkpoint.caller, null)
        assert.deepEqual(stepped.checkpoint.pending, { kind: 'return', value: input ? 21 : 10 })
      }
      const reply = { kind: 'resolve', step: stepped.step, value: 7 }
      stepped = resumeSteppedPauseFunction(plan, clone(stepped.checkpoint), reply)
      old = resumePauseFunction(plan, clone(old.checkpoint), reply)
    }
    assert.deepEqual(chronology, input ? ['inside', 'cleanup'] : ['cleanup'])
    assert.deepEqual(stepped, old)
    assert.deepEqual(stepped, input
      ? { result: { kind: 'return', value: 21 }, observations: [1, 11, 31] }
      : { result: { kind: 'return', value: 10 }, observations: [30] })
  }
})

test('sequential helper calls share cells but restore distinct caller frames and reply sites', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell) { const helper = async () => { observe(cell); cell = cell + await pause('delta'); return cell; }; return await helper() + await helper(); }"
  const plan = clone(lowerPause(source, { functionPort: true }))
  const original = startSteppedPauseFunction(plan, 3)
  assert.deepEqual(original.checkpoint.caller.operands, [])
  const second = resumeSteppedPauseFunction(plan, clone(original.checkpoint),
    { kind: 'resolve', step: original.step, value: 4 })
  assert.equal(second.label, original.label)
  assert.notEqual(second.step, original.step)
  assert.deepEqual(second.checkpoint.caller.operands, [7])
  assert.deepEqual(second.checkpoint.cells, { entry: 7 })
  const preserved = clone(second.checkpoint)
  assert.throws(() => resumeSteppedPauseFunction(plan, second.checkpoint,
    { kind: 'resolve', step: original.step, value: 6 }), /Outside/)
  assert.deepEqual(second.checkpoint, preserved)
  const result = resumeSteppedPauseFunction(plan, clone(second.checkpoint),
    { kind: 'resolve', step: second.step, value: 6 })
  const initialOld = startPauseFunction(plan, 3)
  assert.equal(original.step, initialOld.step)
  const secondOld = resumePauseFunction(plan, clone(initialOld.checkpoint), { kind: 'resolve', step: initialOld.step, value: 4 })
  assert.equal(second.step, secondOld.step)
  assert.deepEqual(result, resumePauseFunction(plan, clone(secondOld.checkpoint), { kind: 'resolve', step: secondOld.step, value: 6 }))

  const observations = []
  const trace = []
  const pause = async (label) => { trace.push(label); return trace.length === 1 ? 4 : 6 }
  const native = async (initialCell) => {
    let cell = initialCell
    const helper = async () => { observations.push(cell); cell += await pause('delta'); return cell }
    return await helper() + await helper()
  }
  assert.deepEqual(result, { result: { kind: 'return', value: await native(3) }, observations })
  assert.deepEqual(result, { result: { kind: 'return', value: 20 }, observations: [3, 7] })
  assert.deepEqual(trace, [original.label, second.label])
  for (const bad of [
    source.replace('return cell; };', 'return await helper(); };'),
    source.replace('await helper() + await helper()', 'await helper() + await helper() + await helper()'),
    source.replace('await helper() + await helper()', 'await Promise.all([helper(), helper()])'),
  ]) assert.throws(() => lowerPause(bad, { functionPort: true }), /Outside/)
})

test('tree, stack and stepped while agree with native condition and body order', async () => {
  const { runStackFunction } = await import('./portable-pause.mjs')
  const { startSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const src = 'export function run(cell){ try { while ((cell = cell + 1) < 4) { observe(cell); cell = cell + 1; } return cell; } finally { observe(cell * 2); } }'
  const plan = clone(lowerPause(src, { functionPort: true, sync: true }))
  const tree = clone(lowerValues(src, { functionPort: true }))
  for (const input of [0, 3, 8]) {
    const observations = []
    const observe = (n) => observations.push(n)
    const native = (cell) => {
      try { while ((cell = cell + 1) < 4) { observe(cell); cell = cell + 1 } return cell }
      finally { observe(cell * 2) }
    }
    const expected = { result: { kind: 'return', value: native(input) }, observations }
    assert.deepEqual(runValuesFunction(tree, input), expected)
    assert.deepEqual(runStackFunction(plan, input), expected)
    assert.deepEqual(startSteppedPauseFunction(plan, input), expected)
  }
  let state = startExplicitState(plan, 0)
  for (let i = 0; i < 12; i++) state = stepExplicitState(plan, clone(state)).state
  assert.deepEqual(runToEdge(plan, clone(state)).state.outcome, startSteppedPauseFunction(plan, 0))
  const invalid = clone(plan)
  invalid.instructions.find(([op]) => op === 'loopBack')[1] = invalid.instructions.length
  assert.throws(() => startSteppedPauseFunction(invalid, 0), /Outside/)
  assert.throws(() => runStackFunction(invalid, 0), /Outside/)
})

test('loop fuel is not catchable and cannot be overwritten by finally', async () => {
  const { runStackFunction } = await import('./portable-pause.mjs')
  const { startSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const { lowerValues, runValuesFunction } = await import('./portable-values.mjs')
  const infinite = 'export function run(cell){ try { while (true) { cell = cell; } return 1; } catch { return 2; } finally { return 3; } }'
  const plan = lowerPause(infinite, { functionPort: true, sync: true })
  assert.throws(() => runStackFunction(plan, 0), /Outside/)
  assert.throws(() => startSteppedPauseFunction(plan, 0), /Outside/)
  assert.throws(() => runValuesFunction(lowerValues(infinite, { functionPort: true }), 0), /Outside/)
  assert.throws(() => lowerPause(infinite.replace('cell = cell;', 'break named;'), { functionPort: true, sync: true }), /Outside/)
})

test('repeated loop pauses have stable distinct occurrences across restores', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell) { try { while (cell < 4) { observe(cell); cell = cell + await pause('delta'); } return cell; } finally { observe(cell + 10); } }"
  const plan = clone(lowerPause(source, { functionPort: true }))
  const replies = [1, 1, 2]
  const tape = []
  const nativeLabels = []
  const observe = (value) => tape.push(value)
  const pause = async (label) => { nativeLabels.push(label); return replies[nativeLabels.length - 1] }
  const native = async (cell) => {
    try { while (cell < 4) { observe(cell); cell = cell + await pause('delta') } return cell }
    finally { observe(cell + 10) }
  }
  const expected = { result: { kind: 'return', value: await native(0) }, observations: tape }
  let stepped = startSteppedPauseFunction(plan, 0)
  let old = startPauseFunction(plan, 0)
  const steps = []
  const labels = []
  for (const value of replies) {
    assert.equal(stepped.kind, 'pause')
    assert.deepEqual([stepped.label, stepped.step], [old.label, old.step])
    if (steps.length > 0) {
      const replayed = clone(stepped.checkpoint)
      const wrong = { kind: 'resolve', step: steps.at(-1), value }
      assert.throws(() => resumeSteppedPauseFunction(plan, replayed, wrong), /Outside/)
      assert.deepEqual(replayed, stepped.checkpoint)
      assert.throws(() => resumePauseFunction(plan, clone(old.checkpoint), wrong), /Outside/)
    }
    steps.push(stepped.step)
    labels.push(stepped.label)
    const reply = { kind: 'resolve', step: stepped.step, value }
    stepped = resumeSteppedPauseFunction(plan, clone(stepped.checkpoint), reply)
    old = resumePauseFunction(plan, clone(old.checkpoint), reply)
  }
  assert.equal(new Set(steps).size, 3)
  assert.deepEqual(labels, nativeLabels)
  assert.deepEqual(stepped, expected)
  assert.deepEqual(old, expected)
  assert.deepEqual(expected, { result: { kind: 'return', value: 4 }, observations: [0, 1, 2, 14] })
})

test('fuel aborts an async loop without reaching its pause or source rescue', async () => {
  const { startSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const plan = lowerPause("export async function run(cell){ try { while (true) { cell = cell; } return await pause('unreachable'); } catch { return 2; } finally { return 3; } }", { functionPort: true })
  assert.throws(() => startSteppedPauseFunction(plan, 0), /Outside/)
  assert.throws(() => startPauseFunction(plan, 0), /Outside/)
})

test('break and continue before and after pause preserve loop order and final cleanup', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){ try { while (cell < 5) { cell = cell + 1; if (cell === 1) { continue; } await pause('tick'); if (cell === 2) { continue; } if (cell === 4) { break; } observe(cell); } return cell; } finally { observe(cell + 10); } }"
  const plan = clone(lowerPause(source, { functionPort: true }))
  const labels = []
  const observations = []
  const observe = (value) => observations.push(value)
  const pause = async (label) => { labels.push(label); return 0 }
  const native = async (cell) => {
    try {
      while (cell < 5) {
        cell++
        if (cell === 1) continue
        await pause('tick')
        if (cell === 2) continue
        if (cell === 4) break
        observe(cell)
      }
      return cell
    } finally { observe(cell + 10) }
  }
  const expected = { result: { kind: 'return', value: await native(0) }, observations }
  let stepped = startSteppedPauseFunction(plan, 0)
  let old = startPauseFunction(plan, 0)
  const occurrences = []
  while (stepped.kind === 'pause') {
    assert.deepEqual([stepped.label, stepped.step], [old.label, old.step])
    occurrences.push([stepped.label, stepped.step])
    const reply = { kind: 'resolve', value: 0, step: stepped.step }
    stepped = resumeSteppedPauseFunction(plan, clone(stepped.checkpoint), reply)
    old = resumePauseFunction(plan, clone(old.checkpoint), reply)
  }
  assert.deepEqual(occurrences.map(([label]) => label), labels)
  assert.equal(new Set(occurrences.map(([, step]) => step)).size, 3)
  assert.deepEqual(stepped, old)
  assert.deepEqual(stepped, expected)
  assert.deepEqual(expected, { result: { kind: 'return', value: 4 }, observations: [3, 14] })

  for (const body of [
    'try { break; } catch { observe(cell); }',
    'break named;',
  ]) assert.throws(() => lowerPause(source.replace('await pause(\'tick\');', body), { functionPort: true }), /Outside/)
  const invalid = clone(plan)
  invalid.instructions.find(([op]) => op === 'loopBreak')[1] = 0
  assert.throws(() => startSteppedPauseFunction(invalid, 0), /Outside/)
  assert.throws(() => startPauseFunction(invalid, 0), /Outside/)
})

test('paused cleanup keeps or replaces an explicitly pending loop target', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const preserve = "export async function run(cell){ try { while (cell < 3) { cell = cell + 1; if (cell < 2) { try { continue; } finally { observe(await pause('continue')); } } try { break; } finally { observe(await pause('break')); } } return cell; } finally { observe(cell + 20); } }"
  const keep = async (cell, observe, pause) => {
    try {
      while (cell < 3) {
        cell++
        if (cell < 2) { try { continue } finally { observe(await pause('continue')) } }
        try { break } finally { observe(await pause('break')) }
      }
      return cell
    } finally { observe(cell + 20) }
  }
  const override = (token) => "export async function run(cell){ try { while (cell < 2) { try { continue; } finally { " + token +
    " await pause('override'); } } return cell; } finally { observe(cell + 10); } }"
  const replace = (shouldThrow) => async (cell, observe, pause) => {
    try {
      while (cell < 2) {
        try { continue }
        finally {
          const value = await pause('override')
          if (shouldThrow) throw value
          return value
        }
      }
      return cell
    } finally { observe(cell + 10) }
  }
  for (const [source, native, pendingKinds, replies] of [
    [preserve, keep, ['continue', 'break'], [7, 8]],
    [override('return'), replace(false), ['continue'], [9]],
    [override('throw'), replace(true), ['continue'], [9]],
  ]) {
    const plan = clone(lowerPause(source, { functionPort: true }))
    const observations = []
    const labels = []
    const expected = await native(0, (value) => observations.push(value), async (label) => {
      labels.push(label)
      return replies[labels.length - 1]
    }).then((value) => ({ result: { kind: 'return', value }, observations }),
      (value) => ({ result: { kind: 'throw', value }, observations }))
    let stepped = startSteppedPauseFunction(plan, 0)
    let old = startPauseFunction(plan, 0)
    for (let index = 0; index < replies.length; index++) {
      assert.deepEqual([stepped.step, stepped.label], [old.step, labels[index]])
      assert.equal(stepped.checkpoint.loopPending.record.kind, pendingKinds[index])
      const forged = clone(stepped.checkpoint)
      forged.loopPending.target++
      const reply = { kind: 'resolve', value: replies[index], step: stepped.step }
      assert.throws(() => resumeSteppedPauseFunction(plan, forged, reply), /Outside/)
      stepped = resumeSteppedPauseFunction(plan, clone(stepped.checkpoint), reply)
      old = resumePauseFunction(plan, clone(old.checkpoint), reply)
    }
    assert.deepEqual(stepped, old)
    assert.deepEqual(stepped, expected)
  }
  const bad = clone(lowerPause(preserve, { functionPort: true }))
  bad.instructions.find(([op]) => op === 'loopProtect')[1]++
  assert.throws(() => startSteppedPauseFunction(bad, 0), /Outside/)
  for (const source of [
    preserve.replace("observe(await pause('continue'));", 'break;'),
    preserve.replace("observe(await pause('continue'));", 'try { observe(cell); } finally { observe(cell); }'),
    preserve.replace('try { continue; }', 'try { observe(cell); continue; }'),
  ]) assert.throws(() => lowerPause(source, { functionPort: true }), /Outside/)
})

test('nested loops keep break and continue local and replay distinct inner visits', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){ try { while (cell < 8) { cell = cell + 1; while (cell % 3 < 2) { cell = cell + 1; await pause('inner'); if (cell % 3 < 2) { continue; } break; } observe(cell); } return cell; } finally { observe(cell + 10); } }"
  const plan = clone(lowerPause(source, { functionPort: true }))
  const observations = []
  const labels = []
  const observe = (value) => observations.push(value)
  const pause = async (label) => { labels.push(label); return 0 }
  const native = async (cell) => {
    try {
      while (cell < 8) {
        cell++
        while (cell % 3 < 2) {
          cell++
          await pause('inner')
          if (cell % 3 < 2) continue
          break
        }
        observe(cell)
      }
      return cell
    } finally { observe(cell + 10) }
  }
  const expected = { result: { kind: 'return', value: await native(0) }, observations }
  let a = startSteppedPauseFunction(plan, 0)
  let b = startPauseFunction(plan, 0)
  const seen = []
  while (a.kind === 'pause') {
    assert.deepEqual([a.label, a.step], [b.label, b.step])
    if (seen.length) assert.throws(() =>
      resumeSteppedPauseFunction(plan, clone(a.checkpoint), { kind: 'resolve', value: 0, step: seen.at(-1)[1] }), /Outside/)
    seen.push([a.label, a.step])
    const reply = { kind: 'resolve', value: 0, step: a.step }
    a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
    b = resumePauseFunction(plan, clone(b.checkpoint), reply)
  }
  assert.deepEqual(a, b)
  assert.deepEqual(a, expected)
  assert.deepEqual(expected, { result: { kind: 'return', value: 8 }, observations: [2, 5, 8, 18] })
  assert.deepEqual(seen.map(([label]) => label), labels)
  assert.equal(new Set(seen.map(([, id]) => id)).size, 5)

  for (const targetType of ['loopBreak', 'loopContinue']) {
    const invalid = clone(plan)
    const outerExit = invalid.instructions.find(([op]) => op === 'loopFalse')[1]
    invalid.instructions.find(([op]) => op === targetType)[1] =
      targetType === 'loopBreak' ? outerExit : 0
    assert.throws(() => startSteppedPauseFunction(invalid, 0), /Outside/)
    assert.throws(() => startPauseFunction(invalid, 0), /Outside/)
  }
})

test('three loop scopes preserve the native trace and disallow ancestral loop targets', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){ try { while(cell < 6){ while(cell < 5){ while(cell){ cell = cell + 1; await pause('deep'); if(cell < 4){continue;} break; } cell = cell + 2; break; } observe(cell); } return cell; } finally { observe(cell); } }"
  const plan = clone(lowerPause(source, { functionPort: true }))
  const observed = []
  const labels = []
  const pause = async (label) => labels.push(label)
  const native = async (cell) => {
    try {
      while (cell < 6) {
        while (cell < 5) {
          while (cell) {
            cell++
            await pause('deep')
            if (cell < 4) continue
            break
          }
          cell += 2
          break
        }
        observed.push(cell)
      }
      return cell
    } finally { observed.push(cell) }
  }
  const expected = { result: { kind: 'return', value: await native(1) }, observations: observed }
  let a = startSteppedPauseFunction(plan, 1)
  let b = startPauseFunction(plan, 1)
  const seen = new Set()
  while (a.kind === 'pause') {
    assert.deepEqual([a.label, a.step], [b.label, b.step])
    assert.equal(a.label, labels[seen.size])
    for (const step of seen) {
      const stale = {kind: 'resolve', value: 0, step}
      assert.throws(() => resumeSteppedPauseFunction(plan, clone(a.checkpoint), stale), /Outside/)
      assert.throws(() => resumePauseFunction(plan, clone(b.checkpoint), stale), /Outside/)
    }
    seen.add(a.step)
    const reply = { kind: 'resolve', value: 0, step: a.step }
    a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
    b = resumePauseFunction(plan, clone(b.checkpoint), reply)
  }
  assert.equal(seen.size, 3)
  assert.deepEqual(a, expected)
  assert.deepEqual(b, expected)
  const scopes = plan.instructions.filter(([op]) => op === 'loopFalse')
    .map(([,exit]) => ({ exit, header: plan.instructions[exit - 1][1] }))
  for (const ancestor of scopes.slice(0, 2)) {
    for (const [op, target] of [['loopBreak', ancestor.exit], ['loopContinue', ancestor.header]]) {
      const invalid = clone(plan)
      invalid.instructions.find(([code]) => code === op)[1] = target
      assert.throws(() => startSteppedPauseFunction(invalid, 1), /Outside/)
      assert.throws(() => startPauseFunction(invalid, 1), /Outside/)
    }
  }
})

test('nested loop depth is bounded independently from instruction count', async () => {
  const { startSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = (depth) => 'export async function run(cell){try{' +
    'while(cell){'.repeat(depth) + "await pause('deep');" + '}'.repeat(depth) + 'return cell;}finally{observe(cell);}}'
  const plan = clone(lowerPause(source(8), { functionPort: true }))
  assert.equal(startSteppedPauseFunction(plan, 1).label, 'deep')
  assert.throws(() => lowerPause(source(9), { functionPort: true }), /Outside/)
  const instructions = (levels) => {
    const body = [['await', 'deep'], ['drop']]
    for (let depth = levels - 1; depth >= 0; depth--) {
      // Assemble from the inside out using absolute offsets for all headers.
      body.unshift(['getCell'], ['loopFalse', depth * 2 + body.length + 3])
      body.push(['loopBack', depth * 2])
    }
    return [...body, ['getCell'], ['return']]
  }
  assert.deepEqual(instructions(8), plan.instructions)
  const invalid = { ...plan, instructions: instructions(9) }
  assert(invalid.instructions.length <= 42)
  assert.throws(() => startSteppedPauseFunction(invalid, 1), /Outside/)
  assert.throws(() => startPauseFunction(invalid, 1), /Outside/)
})

test('labeled ancestor jumps and unlabeled local jumps agree with native paused control', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){try{outer:while(cell < 5){ inner:while(true){ cell = cell + 1; await pause('nested'); if(cell < 2){continue outer;} if(cell < 3){break;} break outer; } observe(cell); } return cell;}finally{observe(cell + 10);}}"
  const plan = clone(lowerPause(source, { functionPort: true }))
  const tape = []
  const labels = []
  const observe = (value) => tape.push(value)
  const pause = async (label) => labels.push(label)
  const native = async (cell) => {
    try {
      outer: while (cell < 5) {
        inner: while (true) {
          cell++
          await pause('nested')
          if (cell < 2) continue outer
          if (cell < 3) break
          break outer
        }
        observe(cell)
      }
      return cell
    } finally { observe(cell + 10) }
  }
  const expected = { result: {kind: 'return', value: await native(0)}, observations: tape }
  let a = startSteppedPauseFunction(plan, 0)
  let b = startPauseFunction(plan, 0)
  const pauses = []
  while (a.kind === 'pause') {
    assert.deepEqual([a.label, a.step], [b.label, b.step])
    if (pauses.length) assert.throws(() => resumeSteppedPauseFunction(plan, clone(a.checkpoint),
      {kind: 'resolve', value: 0, step: pauses.at(-1)[1]}), /Outside/)
    pauses.push([a.label, a.step])
    const reply = {kind: 'resolve', value: 0, step: a.step}
    a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
    b = resumePauseFunction(plan, clone(b.checkpoint), reply)
  }
  assert.deepEqual(pauses.map(([label]) => label), labels)
  assert.equal(new Set(pauses.map(([, step]) => step)).size, 3)
  assert.deepEqual(a, expected)
  assert.deepEqual(b, expected)
  assert.deepEqual(expected, {result: {kind: 'return', value: 3}, observations: [2, 13]})

  for (const invalid of [
    source.replace('continue outer', 'continue missing'),
    source.replace('inner:', 'outer:'),
    source.replace('inner:while(true)', 'inner:'),
  ]) assert.throws(() => lowerPause(invalid, { functionPort: true }), /Outside/)
  for (const mutate of [
    (rows) => { rows.find(([op, , label]) => op === 'loopContinue' && label === 'outer')[2] = 'missing' },
    (rows) => { rows.find(([op, , label]) => op === 'loopFalse' && label === 'inner')[2] = 'outer' },
    (rows) => { rows.find(([op, , label]) => op === 'loopBreak' && label === 'outer')[2] = 'inner' },
    (rows) => { rows.find(([op, , label]) => op === 'loopBreak' && label === 'outer').pop() },
    (rows) => { rows.find(([op, , label]) => op === 'loopBreak' && label === 'outer')[1] =
      rows.find(([op, , label]) => op === 'loopFalse' && label === 'inner')[1] },
  ]) {
    const invalid = clone(plan)
    mutate(invalid.instructions)
    assert.throws(() => startPauseFunction(invalid, 0), /Outside/)
    assert.throws(() => startSteppedPauseFunction(invalid, 0), /Outside/)
  }
})

test('labeled pending completion survives paused finally or is replaced by cleanup', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = (jump, cleanup) => "export async function run(cell){try{outer:while(cell < 2){inner:while(true){cell = cell + 1; try{" +
    jump + " outer;}finally{" + cleanup + "} } observe(40); } return cell;}finally{observe(cell + 10);}}"
  const native = async (jump, override, observe, pause) => {
    let cell = 0
    try {
      outer: while (cell < 2) {
        inner: while (true) {
          cell++
          try {
            if (jump === 'continue') continue outer
            break outer
          } finally {
            const value = await pause('cleanup')
            if (override === 'return') return value
            if (override === 'throw') throw value
            observe(value)
          }
        }
        observe(40)
      }
      return cell
    } finally { observe(cell + 10) }
  }
  for (const [jump, override, replies] of [
    ['continue', null, [7, 8]], ['break', null, [9]], ['continue', 'return', [11]], ['break', 'throw', [13]],
  ]) {
    const cleanup = override ? override + " await pause('cleanup');" : "observe(await pause('cleanup'));"
    const plan = clone(lowerPause(source(jump, cleanup), { functionPort: true }))
    const observations = []
    const labels = []
    const expected = await native(jump, override, (value) => observations.push(value), async (label) => {
      labels.push(label)
      return replies[labels.length - 1]
    }).then((value) => ({ result: {kind: 'return', value}, observations }),
      (value) => ({ result: {kind: 'throw', value}, observations }))
    let a = startSteppedPauseFunction(plan, 0)
    let b = startPauseFunction(plan, 0)
    let previous
    for (const [i, value] of replies.entries()) {
      assert.deepEqual([a.label, a.step], [labels[i], b.step])
      assert.equal(a.checkpoint.loopPending.label, 'outer')
      assert.equal(a.checkpoint.loopPending.record.kind, jump)
      const reply = {kind: 'resolve', value, step: a.step}
      if (previous !== undefined) assert.throws(() => resumeSteppedPauseFunction(plan, clone(a.checkpoint),
        { ...reply, step: previous }), /Outside/)
      previous = a.step
      for (const mutate of [
        (p) => { p.label = 'inner' }, (p) => { delete p.label }, (p) => { p.target++ },
      ]) {
        const forged = clone(a.checkpoint)
        mutate(forged.loopPending)
        assert.throws(() => resumeSteppedPauseFunction(plan, forged, reply), /Outside/)
      }
      a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
      b = resumePauseFunction(plan, clone(b.checkpoint), reply)
    }
    assert.deepEqual(a, expected)
    assert.deepEqual(b, expected)
    for (const mutate of [
      (p) => { p[4] = 'inner' }, (p) => { p[4] = 'missing' }, (p) => { p.pop() }, (p) => { p[1]++ },
    ]) {
      const invalid = clone(plan)
      mutate(invalid.instructions.find(([op]) => op === 'loopProtect'))
      assert.throws(() => startSteppedPauseFunction(invalid, 0), /Outside/)
      assert.throws(() => startPauseFunction(invalid, 0), /Outside/)
    }
  }
  for (const [jump, cleanup] of [['continue', 'break outer;'], ['continue', 'continue inner;'], ['continue', "await pause('cleanup');"]]) {
    const target = cleanup.startsWith('await') ? 'missing' : 'outer'
    assert.throws(() => lowerPause(source(jump, cleanup).replace(jump + ' outer;', jump + ' ' + target + ';'),
      { functionPort: true }), /Outside/)
  }
})

test('helper parameters are evaluated left-to-right and preserved independently from a mutable capture', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){ const helper = async (a,b) => { observe(a); observe(b); cell = cell + a + await pause('helper'); return b + cell; }; try { return 10 + await helper(cell = cell + 1, cell = cell * 2); } finally { observe(cell); } }"
  const observations = []
  const labels = []
  const observe = (value) => observations.push(value)
  const pause = async (label) => { labels.push(label); return 3 }
  const native = async (cell) => {
    const helper = async (a, b) => {
      observe(a)
      observe(b)
      cell = cell + a + await pause('helper')
      return b + cell
    }
    try { return 10 + await helper(cell = cell + 1, cell = cell * 2) }
    finally { observe(cell) }
  }
  const expected = { result: {kind: 'return', value: await native(2)}, observations }
  const plan = clone(lowerPause(source, {functionPort: true}))
  const a = startSteppedPauseFunction(plan, 2)
  const b = startPauseFunction(plan, 2)
  assert.deepEqual([a.label, a.step], [labels[0], b.step])
  assert.deepEqual(a.checkpoint.frame.parameters, [3, 6])
  assert.deepEqual(a.checkpoint.caller.operands, [10])
  assert.deepEqual(a.checkpoint.cells, {entry: 6})
  assert.deepEqual(a.checkpoint.tape, [3, 6])
  const reply = {kind: 'resolve', value: 3, step: a.step}
  const forged = clone(a.checkpoint)
  forged.frame.parameters.reverse()
  assert.throws(() => resumeSteppedPauseFunction(plan, forged, reply), /Outside/)
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply), expected)
  assert.deepEqual(resumePauseFunction(plan, clone(b.checkpoint), reply), expected)
  assert.deepEqual(expected, {result: {kind: 'return', value: 28}, observations: [3,6,12]})

  for (const bad of [
    source.replace('(a,b)', '(a,a)'),
    source.replace('(a,b)', '(a,...b)'),
    source.replace('observe(a)', 'a = 7'), source.replace(', cell = cell * 2', ''),
    source.replace('return b + cell', 'return await helper(a,b)'),
  ]) assert.throws(() => lowerPause(bad, {functionPort: true}), /Outside/)

  for (const mutate of [
    (p) => { p.helper.find(([op]) => op === 'getHelperParam')[1] = 2 },
    (p) => { p.instructions.find(([op]) => op === 'callHelper')[1] = 1 },
    (p) => { p.instructions[0] = ['getHelperParam', 0] },
  ]) {
    const bad = clone(plan)
    mutate(bad)
    assert.throws(() => startSteppedPauseFunction(bad, 2), /Outside/)
    assert.throws(() => startPauseFunction(bad, 2), /Outside/)
  }
})

test('argument suspension retains caller state until the helper is entered', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const plan = clone(lowerPause("export async function run(cell){ const helper = async (arg) => { return arg + await pause('body'); }; return await helper(cell + await pause('argument')); }",
    {functionPort: true}))
  const trace = []
  const pause = async (label) => { trace.push(label); return label === 'argument' ? 3 : 4 }
  const native = async (cell) => {
    const helper = async (arg) => arg + await pause('body')
    return await helper(cell + await pause('argument'))
  }
  const value = await native(2)
  const before = startSteppedPauseFunction(plan, 2)
  const oldBefore = startPauseFunction(plan, 2)
  assert.deepEqual([before.label, before.step], [trace[0], oldBefore.step])
  assert.equal(before.checkpoint.caller, null)
  assert.deepEqual(before.checkpoint.frame.operands, [2])
  const reply = {kind: 'resolve', value: 3, step: before.step}
  const inside = resumeSteppedPauseFunction(plan, clone(before.checkpoint), reply)
  const oldInside = resumePauseFunction(plan, clone(oldBefore.checkpoint), reply)
  assert.deepEqual([inside.label, inside.step], [trace[1], oldInside.step])
  assert.deepEqual(inside.checkpoint.frame.parameters, [5])
  const finish = {kind: 'resolve', value: 4, step: inside.step}
  const expected = {result: {kind: 'return', value}, observations: []}
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(inside.checkpoint), finish), expected)
  assert.deepEqual(resumePauseFunction(plan, clone(oldInside.checkpoint), finish), expected)
})

test('static helper defaults distinguish undefined from null and finish arguments before initialization', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  for (const [args, invoke] of [
    ['', (fn) => fn()], ['undefined', (fn) => fn(undefined)], ['null', (fn) => fn(null)],
  ]) {
    const source = "export async function run(cell){const helper = async (a = 7) => { observe(a); return await pause('body'); };return await helper(" + args + ");}"
    const observations = []
    const labels = []
    const expected = {result: {kind: 'return', value: await invoke(async (a = 7) => {
      observations.push(a); labels.push('body'); return 9
    })}, observations}
    const plan = clone(lowerPause(source, {functionPort: true}))
    const a = startSteppedPauseFunction(plan, 0)
    const b = startPauseFunction(plan, 0)
    assert.deepEqual([a.label, a.step, a.checkpoint.frame.parameters], [labels[0], b.step, observations])
    const reply = {kind: 'resolve', value: 9, step: a.step}
    assert.deepEqual(resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply), expected)
    assert.deepEqual(resumePauseFunction(plan, clone(b.checkpoint), reply), expected)
  }
  const failureSource = "export async function run(cell){const helper = async (a = (() => { throw 13; })(), b) => { observe(999); return cell; };try { return await helper(undefined, cell = await pause('argument')); } finally { observe(cell); }}"
  const trace = []
  const seen = []
  const observe = (v) => seen.push(v)
  const pause = async (label) => { trace.push(label); return 5 }
  const native = async (cell) => {
    const helper = async (a = (() => { throw 13 })(), b) => { observe(999); return cell }
    try { return await helper(undefined, cell = await pause('argument')) }
    finally { observe(cell) }
  }
  const expected = await native(0).then((value) => ({result: {kind: 'return', value}, observations: seen}),
    (value) => ({result: {kind: 'throw', value}, observations: seen}))
  const plan = clone(lowerPause(failureSource, {functionPort: true}))
  const a = startSteppedPauseFunction(plan, 0)
  const b = startPauseFunction(plan, 0)
  assert.deepEqual([a.label, a.step, a.checkpoint.caller], [trace[0], b.step, null])
  const reply = {kind: 'resolve', value: 5, step: a.step}
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply), expected)
  assert.deepEqual(resumePauseFunction(plan, clone(b.checkpoint), reply), expected)
  assert.deepEqual(expected, {result: {kind: 'throw', value: 13}, observations: [5]})
  for (const extra of ['(() => { observe(1); throw 13; })()']) {
    assert.throws(() => lowerPause(failureSource.replace('(() => { throw 13; })()', extra), {functionPort: true}), /Outside/)
  }
  for (const mutate of [
    (p) => { p.helper.find(([op]) => op === 'defaultHelperParam')[1] = 1 },
    (p) => { p.helper.find(([op]) => op === 'defaultHelperParam')[2] = 'await' },
    (p) => { p.instructions.find(([op]) => op === 'callHelper')[2] = 1 },
  ]) {
    const invalid = clone(plan)
    mutate(invalid)
    assert.throws(() => startPauseFunction(invalid, 0), /Outside/)
    assert.throws(() => startSteppedPauseFunction(invalid, 0), /Outside/)
  }
})


test('default parameters initialize left to right, skipping a supplied first default', () => {
  const source = (first) => "export async function run(cell){const helper = async (a = (() => { throw 13; })(), b = (() => { throw 17; })()) => { return 99; }; return await helper(" + first + ");}"
  const native = (a = (() => { throw 13 })(), b = (() => { throw 17 })()) => 99
  for (const [first, value] of [['undefined', undefined], ['null', null]]) {
    let thrown
    try { native(value) } catch (error) { thrown = error }
    const plan = clone(lowerPause(source(first), {functionPort: true}))
    assert.deepEqual(startPauseFunction(plan, 0), {result: {kind: 'throw', value: thrown}, observations: []})
  }
})

test('defaults read initialized earlier bindings and capture after all argument effects', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  for (const [actual, initial, observeExpected] of [
    ['', 4, [4, 4, 4]],
    ['null', 4, [null, null, 4]],
    ['undefined, cell = cell + 3', 4, [7, 7, 7]],
  ]) {
    const source = "export async function run(cell){const helper = async (a = cell, b = a) => { observe(a); observe(b); observe(cell); return await pause('body'); };return await helper(" + actual + ");}"
    const observations = []
    const observe = (value) => observations.push(value)
    const pause = async () => 15
    const native = async (cell) => {
      const helper = async (a = cell, b = a) => { observe(a); observe(b); observe(cell); return await pause() }
      if (!actual) return await helper()
      if (actual === 'null') return await helper(null)
      return await helper(undefined, cell = cell + 3)
    }
    const expected = { result: {kind: 'return', value: await native(initial)}, observations }
    const plan = clone(lowerPause(source, {functionPort: true}))
    const a = startSteppedPauseFunction(plan, initial)
    const b = startPauseFunction(plan, initial)
    assert.deepEqual([a.label, a.step], [b.label, b.step])
    assert.deepEqual(a.checkpoint.frame.parameters, observeExpected.slice(0, 2))
    const forged = clone(a.checkpoint)
    forged.frame.parameters[1] = 111
    const reply = {kind: 'resolve', value: 15, step: a.step}
    assert.throws(() => resumeSteppedPauseFunction(plan, forged, reply), /Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply), expected)
    assert.deepEqual(resumePauseFunction(plan, clone(b.checkpoint), reply), expected)
    assert.deepEqual(expected.observations, observeExpected)
    for (const index of [2, -1]) {
      const invalid = clone(plan)
      invalid.helper.find(([, , kind]) => kind === 'parameter')[3] = index
      assert.throws(() => startPauseFunction(invalid, initial), /Outside/)
      assert.throws(() => startSteppedPauseFunction(invalid, initial), /Outside/)
    }
    for (const init of ['await pause("bad")', 'missing', 'cell = 5']) {
      assert.throws(() => lowerPause(source.replace('b = a', 'b = ' + init), {functionPort: true}), /Outside/)
    }
  }
})

test('self and forward default references throw a catchable TDZ error after arguments', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  for (const [params, args, entry] of [
    ['a = a', '', 0],
    ['cell = cell', '', 42],
    ['a = b, b', "undefined, cell = await pause('argument')", 0],
  ]) {
    const source = "export async function run(cell){const helper = async (" + params + ") => {observe(99); return 99;}; try {return await helper(" +
      args + ");} catch {observe(cell); return 11;} finally {observe(12);} }"
    const tape = []
    const labels = []
    const observe = (v) => tape.push(v)
    const pause = async (label) => { labels.push(label); return 9 }
    const native = async (cell) => {
      try {
        if (params === 'a = a') return await (async (a = a) => { observe(99); return 99 })()
        if (params === 'cell = cell') return await (async (cell = cell) => { observe(99); return 99 })()
        return await (async (a = b, b) => { observe(99); return 99 })(undefined, cell = await pause('argument'))
      } catch (caught) {
        assert.equal(caught.name, 'ReferenceError')
        observe(cell); return 11
      } finally { observe(12) }
    }
    const expected = {result: {kind: 'return', value: await native(entry)}, observations: tape}
    const plan = clone(lowerPause(source, {functionPort: true}))
    let a = startSteppedPauseFunction(plan, entry)
    let b = startPauseFunction(plan, entry)
    if (args) {
      assert.deepEqual([a.label, a.step, a.checkpoint.caller], [labels[0], b.step, null])
      const reply = {kind: 'resolve', value: 9, step: a.step}
      a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
      b = resumePauseFunction(plan, clone(b.checkpoint), reply)
    }
    assert.deepEqual(a, expected)
    assert.deepEqual(b, expected)
  }
})

test('uncaught default TDZ survives a finally pause as a distinct error completion', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){const helper = async (cell = cell) => {observe(cell); return cell;}; try {return await helper();} finally {observe(await pause('cleanup'));} }"
  const observations = []
  const observe = (value) => observations.push(value)
  const pause = async () => 8
  const native = async (cell) => {
    const helper = async (cell = cell) => { observe(cell); return cell }
    try { return await helper() }
    finally { observe(await pause()) }
  }
  const expected = await native(42).then(() => assert.fail('expected native TDZ'), (caught) => ({
    result: {kind: 'throw', value: null, error: caught.name}, observations,
  }))
  const plan = clone(lowerPause(source, {functionPort: true}))
  const a = startSteppedPauseFunction(plan, 42)
  const b = startPauseFunction(plan, 42)
  assert.deepEqual([a.label, a.step], ['cleanup', b.step])
  assert.deepEqual(a.checkpoint.pending, expected.result)
  for (const error of [null, 'TypeError']) {
    const forged = clone(a.checkpoint)
    forged.pending.error = error
    assert.throws(() => resumeSteppedPauseFunction(plan, forged, {kind: 'resolve', value: 8, step: a.step}), /Outside/)
  }
  const reply = {kind: 'resolve', value: 8, step: a.step}
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply), expected)
  assert.deepEqual(resumePauseFunction(plan, clone(b.checkpoint), reply), expected)
  const supplied = clone(lowerPause(source.replace('helper();', 'helper(6);'), {functionPort: true}))
  const c = startSteppedPauseFunction(supplied, 42)
  assert.deepEqual(resumeSteppedPauseFunction(supplied, c.checkpoint, {...reply, step: c.step}),
    {result: {kind: 'return', value: 6}, observations: [6, 8]})
})

test('default expressions share eager semantics and only read the selected conditional arm', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){const helper = async (a = (cell < 2 ? cell + 3 : b + 1), b = a * 2) => {observe(b); return await pause('body');}; try {return await helper();} catch {observe(cell); return 51;} finally {observe(12);} }"
  const plan = clone(lowerPause(source, {functionPort: true}))
  for (const input of [1, 2]) {
    const tape = []
    const labels = []
    const observe = (v) => tape.push(v)
    const pause = async (label) => { labels.push(label); return 7 }
    const native = async (cell) => {
      const helper = async (a = (cell < 2 ? cell + 3 : b + 1), b = a * 2) => { observe(b); return await pause('body') }
      try { return await helper() }
      catch (error) { assert.equal(error.name, 'ReferenceError'); observe(cell); return 51 }
      finally { observe(12) }
    }
    const expected = {result: {kind: 'return', value: await native(input)}, observations: tape}
    let a = startSteppedPauseFunction(plan, input)
    let b = startPauseFunction(plan, input)
    if (labels.length) {
      assert.deepEqual(a.checkpoint.frame.parameters, [4, 8])
      assert.deepEqual([a.label, a.step], [labels[0], b.step])
      const reply = {kind: 'resolve', value: 7, step: a.step}
      const forged = clone(a.checkpoint)
      forged.frame.parameters[1] = 10
      assert.throws(() => resumeSteppedPauseFunction(plan, forged, reply), /Outside/)
      a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
      b = resumePauseFunction(plan, clone(b.checkpoint), reply)
    }
    assert.deepEqual(a, expected)
    assert.deepEqual(b, expected)
  }
  for (const expr of ["cell < 2 ? 3 : pause('hidden')", 'cell + unknown', '(cell = 5) + 1', 'cell / 2']) {
    assert.throws(() => lowerPause(source.replace('(cell < 2 ? cell + 3 : b + 1)', expr), {functionPort: true}), /Outside/)
  }
  const overBudgetValue = lowerPause(source.replace('(cell < 2 ? cell + 3 : b + 1)', '999999 * 999999'),
    {functionPort: true})
  for (const start of [startPauseFunction, startSteppedPauseFunction])
    assert.throws(() => start(overBudgetValue, 1), /Outside/)
  for (const alter of [
    (expr) => { expr[2][1] = '/' },
    (expr) => { expr[3][2][1] = 2 },  // invalid formal slot in unselected arm
    (expr) => { expr[3][0] = 'eval' },
  ]) {
    const invalid = clone(plan)
    alter(invalid.helper[0][3])
    assert.throws(() => startSteppedPauseFunction(invalid, 1), /Outside/)
    assert.throws(() => startPauseFunction(invalid, 1), /Outside/)
  }
})

test('read-only rest arrays are fresh at sequential helper activations across pauses', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){const helper = async (a = 9, ...r) => {observe(a); observe(r[0]); observe(r.length); return r[1] + await pause('rest');}; try {return await helper(undefined, cell = cell + 1, cell = cell * 2) + await helper(null, cell = cell + 1, cell = cell * 2);} finally {observe(cell);} }"
  const plan = clone(lowerPause(source, {functionPort: true}))
  const tape = []
  const labels = []
  const observe = (value) => tape.push(value)
  const pause = async (label) => { labels.push(label); return 5 }
  const native = async (cell) => {
    const helper = async (a = 9, ...r) => {
      observe(a); observe(r[0]); observe(r.length); return r[1] + await pause('rest')
    }
    try {
      return await helper(undefined, cell = cell + 1, cell = cell * 2) +
        await helper(null, cell = cell + 1, cell = cell * 2)
    } finally { observe(cell) }
  }
  const expected = {result: {kind: 'return', value: await native(2)}, observations: tape}
  let a = startSteppedPauseFunction(plan, 2)
  let b = startPauseFunction(plan, 2)
  let carried
  const ids = new Set()
  for (const [i, rest] of [[3, 6], [7, 14]].entries()) {
    assert.deepEqual([a.label, a.step, a.checkpoint.frame.rest], [labels[i], b.step, rest])
    assert.notEqual(a.checkpoint.frame.rest, carried)
    carried = a.checkpoint.frame.rest
    ids.add(a.step)
    const reply = {kind: 'resolve', value: 5, step: a.step}
    for (const mutate of [(r) => r.reverse(), (r) => r.push(null), (r) => r.pop()]) {
      const forged = clone(a.checkpoint)
      mutate(forged.frame.rest)
      assert.throws(() => resumeSteppedPauseFunction(plan, forged, reply), /Outside/)
    }
    a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
    b = resumePauseFunction(plan, clone(b.checkpoint), reply)
  }
  assert.equal(ids.size, 2)
  assert.deepEqual(a, expected)
  assert.deepEqual(b, expected)
  assert.deepEqual(expected, {result: {kind: 'return', value: 30}, observations: [9,3,2,null,7,2,14]})
  for (const count of [-1, 1, 4, 2.5]) {
    const invalid = clone(plan)
    invalid.instructions.find(([op]) => op === 'callHelper')[3] = count
    assert.throws(() => startSteppedPauseFunction(invalid, 2), /Outside/)
    assert.throws(() => startPauseFunction(invalid, 2), /Outside/)
  }
  for (const expression of ['r', 'r === r', 'r[0] = 5', 'r[3]', 'r[cell]', 'r.push(9)']) {
    assert.throws(() => lowerPause(source.replace('observe(r[0])', 'observe(' + expression + ')'), {functionPort: true}), /Outside/)
  }
  assert.throws(() => lowerPause(source.replace('...r)', '...r,)'), {functionPort: true}), /Outside/)
  assert.throws(() => lowerPause(source.replace('cell = cell + 1, cell = cell * 2)', 'undefined, null)'), {functionPort: true}), /Outside/)
})

test('empty rest and null entries are distinguishable without general undefined values', async () => {
  const { startSteppedPauseFunction } = await import('./portable-step-state.mjs')
  for (const actual of ['', 'null']) {
    const source = "export async function run(cell){const helper = async (...r) => {observe(r.length); return r[0] === undefined;}; return await helper(" + actual + ");}"
    const tape = []
    const native = async (...r) => { tape.push(r.length); return r[0] === undefined }
    const result = actual ? await native(null) : await native()
    const expected = {result: {kind: 'return', value: result}, observations: tape}
    const plan = clone(lowerPause(source, {functionPort: true}))
    assert.deepEqual(startSteppedPauseFunction(plan, 0), expected)
    assert.deepEqual(startPauseFunction(plan, 0), expected)
    if (!actual) assert.throws(() => lowerPause(source.replace('r[0] === undefined', 'r[0]'), {functionPort: true}), /Outside/)
  }
})

test('rest frames keep present undefined distinct from null and absent indices', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = (actual) => "export async function run(cell){const helper = async (...r) => {observe(r.length); observe(0 in r); observe(1 in r); observe(r[0] === undefined); observe(r[1] === undefined); return await pause('body');}; return await helper(" + actual + ");}"
  for (const [actual, values] of [['', []], ['undefined, null', [undefined, null]], ['null', [null]]]) {
    const tape = []
    const observe = (v) => tape.push(v)
    const native = async (...r) => {
      observe(r.length); observe(0 in r); observe(1 in r); observe(r[0] === undefined); observe(r[1] === undefined)
      return 6
    }
    const expected = {result: {kind: 'return', value: await native(...values)}, observations: tape}
    const plan = clone(lowerPause(source(actual), {functionPort: true}))
    const a = startSteppedPauseFunction(plan, 0)
    const b = startPauseFunction(plan, 0)
    assert.deepEqual([a.label, a.step], [b.label, b.step])
    const encoded = values.map((v) => v === undefined ? {kind: 'portable-rest-undefined'} : v)
    assert.deepEqual(a.checkpoint.frame.rest, encoded)
    const reply = {kind: 'resolve', value: 6, step: a.step}
    assert.deepEqual(resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply), expected)
    assert.deepEqual(resumePauseFunction(plan, clone(b.checkpoint), reply), expected)
    assert.throws(() => startSteppedPauseFunction(plan, undefined), /Outside/)
    assert.throws(() => startPauseFunction(plan, undefined), /Outside/)
    assert.throws(() => resumeSteppedPauseFunction(plan, clone(a.checkpoint), {...reply, value: undefined}), /Outside/)
    assert.throws(() => resumePauseFunction(plan, clone(b.checkpoint), {...reply, value: undefined}), /Outside/)
    if (actual === 'undefined, null') {
      for (const entry of [null, {kind:'fake'}, {kind:'portable-rest-undefined',extra:1}]) {
        const forged = clone(a.checkpoint)
        forged.frame.rest[0] = entry
        assert.throws(() => resumeSteppedPauseFunction(plan, forged, reply), /Outside/)
      }
      for (const mutate of [
        (p) => { p.instructions.find(([op]) => op === 'callHelper')[4] = 4 },
        (p) => { p.instructions[0] = ['push', {kind:'portable-rest-undefined'}] },
      ]) {
        const changed = clone(plan)
        mutate(changed)
        assert.throws(() => startSteppedPauseFunction(changed, 0), /Outside/)
        assert.throws(() => startPauseFunction(changed, 0), /Outside/)
      }
      assert.throws(() => lowerPause(source(actual).replace('observe(r[0] === undefined)', 'observe(r[0])'), {functionPort: true}), /Outside/)
    }
  }
})

test('dense literal argument spread preserves caller order and explicit undefined across pauses', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){const helper = async (a = 9, ...r) => {observe(a); observe(r[0] === undefined); observe(0 in r); observe(r[1]); observe(r[2]); return r.length + await pause('body');}; return await helper(cell = await pause('first'), ...[undefined, cell = cell + await pause('spread')], cell = cell * 2);}"
  const tape = []
  const labels = []
  const values = [2, 3, 4]
  const observe = (value) => tape.push(value)
  const pause = async (label) => { labels.push(label); return values[labels.length - 1] }
  const native = async (cell) => {
    const helper = async (a = 9, ...r) => {
      observe(a); observe(r[0] === undefined); observe(0 in r); observe(r[1]); observe(r[2])
      return r.length + await pause('body')
    }
    return await helper(cell = await pause('first'), ...[undefined, cell = cell + await pause('spread')], cell = cell * 2)
  }
  const expected = {result: {kind: 'return', value: await native(0)}, observations: tape}
  const plan = clone(lowerPause(source, {functionPort: true}))
  let a = startSteppedPauseFunction(plan, 0)
  let b = startPauseFunction(plan, 0)
  for (let index = 0; index < values.length; index++) {
    assert.deepEqual([a.label, a.step], [labels[index], b.step])
    if (index < 2) {
      assert.equal(a.checkpoint.caller, null)
      assert.equal(a.checkpoint.frame.phase, 'body')
    } else {
      assert.deepEqual(a.checkpoint.frame.rest, [{kind: 'portable-rest-undefined'}, 5, 10])
      assert.deepEqual(a.checkpoint.frame.parameters, [2])
    }
    const reply = {kind: 'resolve', value: values[index], step: a.step}
    a = resumeSteppedPauseFunction(plan, clone(a.checkpoint), reply)
    b = resumePauseFunction(plan, clone(b.checkpoint), reply)
  }
  assert.deepEqual(a, expected)
  assert.deepEqual(b, expected)
  assert.deepEqual(expected, {result: {kind: 'return', value: 7}, observations: [2,true,true,5,10]})
  const original = "...[undefined, cell = cell + await pause('spread')]"
  const flat = source.replace(original, "undefined, cell = cell + await pause('spread')")
  assert.deepEqual(plan, lowerPause(flat, {functionPort: true}))
  const first = startSteppedPauseFunction(plan, 0)
  const during = resumeSteppedPauseFunction(plan, first.checkpoint, {kind: 'resolve', value: 2, step: first.step})
  assert.equal(during.label, 'spread')
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(during.checkpoint),
    {kind: 'reject', value: 'stop', step: during.step}),
    {result: {kind: 'throw', value: 'stop'}, observations: []})
  for (const replacement of ['...[, 1]', '...cell', "...pause('dynamic')", '...[...[], 1]', '...[1,2,3,4]']) {
    assert.throws(() => lowerPause(source.replace(original, replacement), {functionPort: true}), /Outside/)
  }
  const emptyAndDefault = "export async function run(cell){const helper = async (a = 8) => {return a;};return await helper(...[], ...([undefined]));}"
  const defaultPlan = clone(lowerPause(emptyAndDefault, {functionPort: true}))
  assert.deepEqual(startSteppedPauseFunction(defaultPlan, 0), {result: {kind: 'return', value: 8}, observations: []})
  assert.throws(() => lowerPause(emptyAndDefault.replace('[undefined]', '[1,2]'), {functionPort: true}), /Outside/)
})

test('settled await creates an internal replayable reaction, not a host reply', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const source = "export async function run(cell){try{observe(cell); false && await Promise.reject(99); cell = cell + await Promise.resolve(2); observe(cell); return await Promise.reject(8);}catch{observe(cell + 10); return cell;}finally{observe(await pause('cleanup')); observe(cell + await Promise.resolve(1));}}"
  const options = {functionPort: true, settledAwait: true}
  const plan = clone(lowerPause(source, options))
  assert.throws(() => lowerPause(source, {functionPort: true}), /Outside/)
  assert.throws(() => startPauseFunction(plan, 3), /Outside/)
  let state = startExplicitState(plan, 3)
  const jobs = []
  let paused
  for (let n = 0; n < 60; n++) {
    const step = stepExplicitState(plan, clone(state))
    if (step.kind === 'pause') { paused = step; break }
    state = step.state
    if (state.frame?.reaction) {
      jobs.push(state.frame.reaction)
      assert.equal(state.replies.length, 0)
      assert.equal(state.frame.reaction.pc, state.frame.pc)
      assert.throws(() => stepExplicitState(plan, clone(state), {kind:'resolve', value: 7, step: 0}), /Outside/)
      const forged = clone(state)
      forged.frame.reaction.settled.value++
      assert.throws(() => stepExplicitState(plan, forged), /Outside/)
    }
  }
  assert.deepEqual(jobs.map((job) => job.settled), [{kind:'resolve',value:2}, {kind:'reject',value:8}])
  assert(jobs.every((job) => job.kind === 'resume-await'))
  assert.equal(paused?.label, 'cleanup')
  const edge = startSteppedPauseFunction(plan, 3)
  assert.deepEqual(edge.checkpoint, paused.state)
  const tape = []
  const labels = []
  const observe = (v) => tape.push(v)
  const pause = async (label) => { labels.push(label); return 7 }
  const native = async (cell) => {
    try {
      observe(cell); false && await Promise.reject(99)
      cell = cell + await Promise.resolve(2)
      observe(cell)
      return await Promise.reject(8)
    } catch { observe(cell + 10); return cell }
    finally { observe(await pause('cleanup')); observe(cell + await Promise.resolve(1)) }
  }
  const value = await native(3)
  assert.deepEqual(labels, [edge.label])
  const reply = {kind:'resolve', value:7, step:edge.step}
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply),
    {result:{kind:'return',value},observations:tape})
  assert.deepEqual(tape, [3,5,15,7,6])
})

test('settled await only admits pinned intrinsics and preserves abrupt cleanup replacement', async () => {
  const { startSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const options = {functionPort: true, settledAwait: true}
  const fixture = (expression) => 'export async function run(cell){try{return await ' + expression + ';}finally{return await Promise.reject(false);}}'
  const plan = clone(lowerPause(fixture('Promise.resolve(null)'), options))
  const native = async () => { try { return await Promise.resolve(null) } finally { return await Promise.reject(false) } }
  const expected = await native().then(() => assert.fail('expected rejection'), (value) => ({result:{kind:'throw',value},observations:[]}))
  assert.deepEqual(startSteppedPauseFunction(plan, 0), expected)
  const invalid = clone(plan)
  invalid.instructions.find(([op]) => op === 'awaitSettled')[1] = 'host'
  assert.throws(() => startSteppedPauseFunction(invalid, 0), /Outside/)
  for (const expr of ['new Promise(cell)', 'Promise.resolve({ then(){} })', 'Promise.resolve()', "Promise['resolve'](1)", 'Promise.any(1)', 'Promise.resolve?.(1)', 'Promise.resolve = 9']) {
    assert.throws(() => lowerPause(fixture(expr), options), /Outside/)
  }
})

test('intrinsic then and await are separate internal reactions and do not consume host replies', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const options = {functionPort: true, settledAwait: true}
  const source = "export async function run(cell){try{ cell = await Promise.resolve(cell + await pause('input')).then(x => x + 2); observe(cell); return await Promise.reject(8).then(x => x + 4); } catch { observe(cell + 10); return cell; } finally { observe(await Promise.resolve(1).then(x => x + 5)); }} "
  const plan = clone(lowerPause(source, options))
  const tape = []
  const labels = []
  const observe = (v) => tape.push(v)
  const pause = async (label) => { labels.push(label); return 5 }
  const native = async (cell) => {
    try {
      cell = await Promise.resolve(cell + await pause('input')).then(x => x + 2)
      observe(cell)
      return await Promise.reject(8).then(x => x + 4)
    } catch { observe(cell + 10); return cell }
    finally { observe(await Promise.resolve(1).then(x => x + 5)) }
  }
  const expected = {result: {kind:'return', value: await native(3)}, observations:tape}
  const edge = startSteppedPauseFunction(plan, 3)
  assert.deepEqual([edge.label], labels)
  const reply = {kind:'resolve', value:5, step:edge.step}
  const resumed = stepExplicitState(plan, clone(edge.checkpoint), reply)
  const kinds = []
  const settled = []
  let state = resumed.state
  for (let n = 0; n < 60 && !state.outcome; n++) {
    if (state.frame.reaction) {
      kinds.push(state.frame.reaction.kind)
      settled.push(state.frame.reaction.settled)
      const injected = clone(state)
      injected.frame.reaction.kind = injected.frame.reaction.kind === 'then' ? 'resume-await' : 'then'
      assert.throws(() => stepExplicitState(plan, injected), /Outside/)
      assert.throws(() => stepExplicitState(plan, clone(state), reply), /Outside/)
    }
    const next = stepExplicitState(plan, clone(state))
    assert.notEqual(next.kind, 'pause')
    state = next.state
  }
  assert.deepEqual(kinds, ['then','resume-await','then','resume-await','then','resume-await'])
  assert.deepEqual(settled, [
    {kind:'resolve',value:8}, {kind:'resolve',value:10},
    {kind:'reject',value:8}, {kind:'reject',value:8},
    {kind:'resolve',value:1}, {kind:'resolve',value:6},
  ])
  assert.deepEqual(state.replies, [reply])
  assert.deepEqual(state.outcome, expected)
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply), expected)
  assert.throws(() => startPauseFunction(plan, 3), /Outside/)
  for (const callback of ['x => cell + 2', 'x => x + x', 'x => x + {}', 'async x => x + 2',
    'function(x){return x + 2}', 'x => { return x + 2; }']) {
    assert.throws(() => lowerPause(source.replace('x => x + 2', callback), options), /Outside/)
  }
  for (const change of [
    source.replace('.then(x => x + 2)', '.then?.(x => x + 2)'),
    source.replace('Promise.resolve(cell', 'Other.resolve(cell'),
    source.replace('Promise.resolve(cell', 'Promise.resolve?.(cell'),
  ]) assert.throws(() => lowerPause(change, options), /Outside/)
  const broken = clone(plan)
  broken.instructions.find(([op]) => op === 'awaitThenSettled')[2].op = '*'
  assert.throws(() => startSteppedPauseFunction(broken, 3), /Outside/)
})

test('intrinsic then and catch select only an owned handler and recover before cleanup', async () => {
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await import('./portable-step-state.mjs')
  const options = {functionPort: true, settledAwait: true}
  const cases = [
    ['Promise.resolve(2).then(x => x + 3, x => x + 999999)', () => Promise.resolve(2).then(x => x + 3, x => x + 999999)],
    ['Promise.reject(2).then(x => x + 999999, x => x + 3)', () => Promise.reject(2).then(x => x + 999999, x => x + 3)],
    ['Promise.reject(null).catch(x => 5)', () => Promise.reject(null).catch(x => 5)],
    ['Promise.resolve(5).catch(x => 6)', () => Promise.resolve(5).catch(x => 6)],
    ['Promise.resolve(5).then(undefined, x => 6)', () => Promise.resolve(5).then(undefined, x => 6)],
    ['Promise.reject(5).then(null, x => x + 1)', () => Promise.reject(5).then(null, x => x + 1)],
    ['Promise.reject(5).then(x => 6)', () => Promise.reject(5).then(x => 6)],
    ['Promise.resolve(3).then(x => {throw 6;}, x => x + 7)', () => Promise.resolve(3).then(x => {throw 6}, x => x + 7)],
    ['Promise.reject(5).catch(x => {throw x;})', () => Promise.reject(5).catch(x => {throw x})],
  ]
  for (const [expression, chain] of cases) {
    const source = 'export async function run(cell){try { cell = await ' + expression +
      "; observe(cell); return cell; } catch { observe(31); return 32; } finally { observe(await pause('cleanup')); }}"
    const plan = clone(lowerPause(source, options))
    const tape = []
    const native = async (cell) => {
      try { cell = await chain(); tape.push(cell); return cell }
      catch { tape.push(31); return 32 }
      finally { tape.push(8) }
    }
    const expected = {result: {kind:'return', value: await native(0)}, observations:tape}
    const edge = startSteppedPauseFunction(plan, 0)
    assert.equal(edge.label, 'cleanup')
    assert.deepEqual(edge.checkpoint.tape, tape.slice(0, -1))
    assert.deepEqual(edge.checkpoint.replies, [])
    const reply = {kind:'resolve', value:8, step:edge.step}
    assert.deepEqual(resumeSteppedPauseFunction(plan, clone(edge.checkpoint), reply), expected)
  }
  for (const [chain, value] of [
    ['Promise.reject(5).catch(x => {throw x;})', 5],
    ['Promise.resolve(3).then(x => {throw 6;}, x => x + 7)', 6],
  ]) {
    const plan = lowerPause('export async function run(cell){return await ' + chain + ';}', options)
    assert.deepEqual(startSteppedPauseFunction(plan, 0), {result:{kind:'throw',value},observations:[]})
  }
  const source = (chain) => 'export async function run(cell){try{return await ' + chain + ';}catch{return 44;}}'
  const hostFault = lowerPause(source('Promise.reject(2).catch(x => x + 999999)'), options)
  assert.throws(() => startSteppedPauseFunction(hostFault, 0), /Outside/)
  const good = clone(lowerPause(source('Promise.reject(2).then(x => x + 1, x => x + 2)'), options))
  const chain = good.instructions.find(([op]) => op === 'awaitThenSettled')
  chain[3].op = 'external'
  assert.throws(() => startSteppedPauseFunction(good, 0), /Outside/)
  for (const bad of ['Promise.reject(2).catch(x => cell + 1)', 'Promise.reject(2).catch?.(x => 4)',
    'Promise.reject(2).catch(x => await pause("host"))', 'Promise.reject(2).then(x => 4, x => unknown)',
    'Promise.reject(2).then(x => 4, x => 5, x => 6)', 'Promise.reject(2).catch(x => {observe(3); throw x;})']) {
    assert.throws(() => lowerPause(source(bad), options), /Outside/)
  }
})

test('two owned stages replay a throw and recovery before cleanup', async () => {
  const {startSteppedPauseFunction, resumeSteppedPauseFunction} = await import('./portable-step-state.mjs')
  const options = {functionPort: true, settledAwait: true}
  const expression = "Promise.resolve(await pause('input')).then(x => {throw x;}).catch(x => x + 2)"
  const source = "export async function run(cell){try {cell = await " + expression +
    "; observe(cell); return cell === 7;} finally {observe(await pause('cleanup'));}}"
  const plan = clone(lowerPause(source, options))
  const tape = []
  const labels = []
  const pause = async (label) => {labels.push(label); return label === 'input' ? 5 : 9}
  const native = async (cell) => {
    try {
      cell = await Promise.resolve(await pause('input')).then(x => {throw x}).catch(x => x + 2)
      tape.push(cell)
      return cell === 7
    } finally {tape.push(await pause('cleanup'))}
  }
  const expected = {result: {kind:'return', value:await native(0)}, observations:tape}
  const first = startSteppedPauseFunction(plan, 0)
  assert.equal(first.label, labels[0])
  const reply = {kind:'resolve', value:5, step:first.step}
  let state = stepExplicitState(plan, clone(first.checkpoint), reply).state
  const jobs = []
  let edge
  for (let n=0; n<50; n++) {
    if (state.frame.reaction) {
      jobs.push(state.frame.reaction)
      assert.throws(() => stepExplicitState(plan, clone(state), reply), /Outside/)
      const forged = clone(state)
      forged.frame.reaction.phase++
      assert.throws(() => stepExplicitState(plan, forged), /Outside/)
    }
    const next = stepExplicitState(plan, clone(state))
    if (next.kind === 'pause') {edge = next; break}
    state = next.state
  }
  assert.deepEqual(jobs.map(({kind,phase,settled}) => [kind,phase,settled]), [
    ['then',0,{kind:'resolve',value:5}], ['then',1,{kind:'reject',value:5}], ['resume-await',2,{kind:'resolve',value:7}],
  ])
  assert.equal(new Set(jobs.map(({id}) => id)).size, 3)
  assert.equal(new Set(jobs.map(({site}) => site)).size, 1)
  assert.equal(edge?.label, labels[1])
  assert.deepEqual(edge.state.replies, [reply])
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(edge.state),
    {kind:'resolve', value:9, step:edge.step}), expected)
  for (const replacement of [expression+'.then(x => x + 1)'.repeat(3), expression.replace('x => x + 2','x => Promise.resolve(x)')])
    assert.throws(() => lowerPause(source.replace(expression,replacement), options), /Outside/)
  const bad = clone(plan)
  bad.instructions.find(([op]) => op === 'awaitSettledChain')[2].push(...Array.from({length:3}, () => [{op:'value',literal:1}]))
  assert.throws(() => startSteppedPauseFunction(bad, 0), /Outside/)
})


test('three-stage chain passes rejection through to late recovery before a host pause', async () => {
  const {startSteppedPauseFunction, resumeSteppedPauseFunction} = await import('./portable-step-state.mjs')
  const options = {functionPort: true, settledAwait: true}
  const expression = 'Promise.resolve(cell).then(x => {throw x;}).then(x => x + 999999).catch(x => x + 3)'
  const source = "export async function run(cell){try{return await " + expression +
    ";}finally{observe(await pause('cleanup'));}}"
  const plan = clone(lowerPause(source, options))
  const expected = await Promise.resolve(5).then(x => {throw x}).then(x => x + 999999).catch(x => x + 3)
  let state = startExplicitState(plan, 5)
  const jobs = []
  let edge
  for (let n=0; n<50; n++) {
    if (state.frame.reaction) jobs.push(state.frame.reaction)
    const next = stepExplicitState(plan, clone(state))
    if (next.kind === 'pause') {edge = next; break}
    state = next.state
  }
  assert.deepEqual(jobs.map(({kind,phase,settled}) => [kind,phase,settled]), [
    ['then',0,{kind:'resolve',value:5}], ['then',1,{kind:'reject',value:5}],
    ['then',2,{kind:'reject',value:5}], ['resume-await',3,{kind:'resolve',value:8}],
  ])
  assert.equal(new Set(jobs.map(({id}) => id)).size, 4)
  assert.equal(edge?.label, 'cleanup')
  assert.deepEqual(edge.state.replies, [])
  assert.deepEqual(resumeSteppedPauseFunction(plan, clone(edge.state), {kind:'resolve',value:9,step:edge.step}),
    {result:{kind:'return',value:expected},observations:[9]})
  const four = clone(lowerPause(source.replace(expression, expression+'.then(x => x + 1)'), options))
  assert.equal(startSteppedPauseFunction(four, 5).checkpoint.pending.value, 9)
  const bad = clone(plan)
  bad.instructions.find(([op]) => op === 'awaitSettledChain')[2][1][0].op = 'unknown'
  assert.throws(() => startSteppedPauseFunction(bad, 5), /Outside/)
  assert.throws(() => startPauseFunction(plan, 5), /Outside/)
})

test('owned Promise adoption forwards in two separate jobs before downstream recovery', async () => {
  const {resumeSteppedPauseFunction} = await import('./portable-step-state.mjs')
  const chain = 'Promise.reject(cell).catch(x => Promise.resolve(x + 2)).then(x => x + 3)'
  const source = "export async function run(cell){try{return await " + chain + ";}finally{observe(await pause('cleanup'));}}"
  const options = {functionPort:true, settledAwait:true}
  const plan = clone(lowerPause(source, options))
  let tick = 0
  let first, next
  const pulse = () => {if (++tick < 16) queueMicrotask(pulse)}
  queueMicrotask(pulse)
  const value = await Promise.reject(4).catch(x => {first = tick; return Promise.resolve(x + 2)})
    .then(x => {next = tick; return x + 3})
  assert.equal(next-first, 3)
  let state = startExplicitState(plan, 4)
  const jobs = []
  let edge
  for (let i=0; i<50; i++) {
    if (state.frame.reaction) {
      const job = state.frame.reaction
      jobs.push(job)
      const bad = clone(state)
      bad.frame.reaction.id += ':bad'
      assert.throws(() => stepExplicitState(plan,bad), /Outside/)
      assert.throws(() => stepExplicitState(plan,clone(state),{kind:'resolve',value:0,step:0}), /Outside/)
    }
    const result = stepExplicitState(plan, clone(state))
    if (result.kind === 'pause') {edge=result; break}
    state=result.state
  }
  assert.deepEqual(jobs.map(({kind})=>kind), ['then','adopt-promise','forward-adoption','then','resume-await'])
  assert.deepEqual(jobs.map(({settled})=>settled.value), [4,6,6,6,9])
  assert.equal(new Set(jobs.map(({id})=>id)).size, 5)
  assert.equal(edge?.label, 'cleanup')
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.state),{kind:'resolve',value:8,step:edge.step}),
    {result:{kind:'return',value}, observations:[8]})
  for (const unsupported of ['Promise.reject(Promise.reject(x + 2))','Promise.resolve(Promise.resolve(x + 2))','({then:x})'])
    assert.throws(() => lowerPause(source.replace('Promise.resolve(x + 2)',unsupported),options), /Outside/)
})

test('rejected adoption differs from direct throw by two owned turns', async () => {
  const options = {functionPort:true, settledAwait:true}
  for (const adopted of [true,false]) {
    const action = adopted ? 'x => Promise.reject(x + 2)' : 'x => {throw x;}'
    const plan = clone(lowerPause('export async function run(cell){return await Promise.resolve(cell).then(' +
      action + ').catch(x => x + 3);}', options))
    let tick = 0
    let first, next
    const pulse = () => { if (++tick < 16) queueMicrotask(pulse) }
    queueMicrotask(pulse)
    const value = await Promise.resolve(4).then(x => {
      first=tick
      if (adopted) return Promise.reject(x + 2)
      throw x
    }).catch(x => {next=tick; return x+3})
    assert.equal(next-first, adopted ? 3 : 1)
    let state = startExplicitState(plan, 4)
    const jobs = []
    for (let i=0; i<50 && !state.outcome; i++) {
      if (state.frame.reaction) {
        jobs.push(state.frame.reaction)
        assert.throws(() => stepExplicitState(plan, clone(state), {kind:'reject',value:'external',step:0}), /Outside/)
      }
      state = stepExplicitState(plan,clone(state)).state
    }
    assert.deepEqual(jobs.map(({kind})=>kind), adopted ?
      ['then','adopt-promise','forward-adoption','then','resume-await'] : ['then','then','resume-await'])
    assert.deepEqual(jobs[adopted ? 3 : 1].settled, {kind:'reject',value:adopted ? 6 : 4})
    assert.deepEqual(state.outcome, {result:{kind:'return',value},observations:[]})
  }
})

test('intrinsic finally preserves or replaces settlement with native reaction timing', async () => {
  const {startSteppedPauseFunction} = await import('./portable-step-state.mjs')
  for (const abrupt of [false,true]) for (const rejected of [false,true]) {
    const method = rejected ? 'reject' : 'resolve'
    const callback = abrupt ? '() => {throw 7;}' : '() => 99'
    const source = 'export async function run(cell){return await Promise.' + method +
      '(cell).finally(' + callback + ').then(x => x + 1, x => x + 2);}'
    const options = {functionPort:true,settledAwait:true}
    const plan = clone(lowerPause(source,options))
    let tick=0, first, next
    const pulse = () => {if (++tick < 20) queueMicrotask(pulse)}
    queueMicrotask(pulse)
    const value = await Promise[method](4).finally(() => {
      first=tick
      if (abrupt) throw 7
      return 99
    }).then(x => {next=tick; return x+1}, x => {next=tick; return x+2})
    assert.equal(next-first, abrupt ? 1 : 3)
    let state = startExplicitState(plan,4)
    const kinds=[]
    for (let i=0; i<50 && !state.outcome; i++) {
      if (state.frame.reaction) kinds.push(state.frame.reaction.kind)
      if (state.frame.reaction?.kind === 'finally-frontier') {
        const job = state.frame.reaction
        assert.deepEqual(job.frontier, [{kind:'restore-original', settlement:{kind:method,value:4}}, {kind:'adopt-promise'}])
        const forged = clone(state)
        forged.frame.reaction.frontier.reverse()
        assert.throws(() => stepExplicitState(plan,forged), /Outside/)
        assert.throws(() => stepExplicitState(plan,clone(state),{kind:'resolve',value:0,step:0}), /Outside/)
        const next = stepExplicitState(plan,clone(state)).state.frame.reaction
        assert.equal(next.kind,'forward-adoption')
        assert.equal(next.phase,job.phase+1)
      }
      state=stepExplicitState(plan,clone(state)).state
    }
    assert.deepEqual(kinds, abrupt ? ['then','then','resume-await'] :
      ['then','finally-frontier','forward-adoption','then','resume-await'])
    assert.deepEqual(state.outcome,{result:{kind:'return',value},observations:[]})
    const control = 'export async function run(cell){try {return await Promise.'+method+
      '(cell);}finally {' + (abrupt ? 'throw 7;' : '99;') + '}}'
    const result = startSteppedPauseFunction(lowerPause(control,options),4).result
    assert.deepEqual(result,{kind:abrupt || rejected ? 'throw' : 'return',value:abrupt ? 7 : 4})
    for (const bad of ['() => Promise.resolve(1)','x => x+1','() => ({then:1})'])
      assert.throws(()=>lowerPause(source.replace(callback,bad),options),/Outside/)
  }
})

test('fixed Promise.all input jobs retain position and first queued rejection', async () => {
  const {resumeSteppedPauseFunction} = await import('./portable-step-state.mjs')
  const options = {functionPort:true, settledAwait:true}
  for (const methods of [['resolve','resolve'],['reject','reject'],['resolve','reject']]) {
    for (const index of [0,1]) {
      const [left,right] = methods
      const expr = 'Promise.all([Promise.'+left+'(cell = cell + 1), Promise.'+right+'(cell = cell * 2)])'
      const source = "export async function run(cell){try{return (await "+expr+")["+index+"]; } finally {observe(cell); observe(await pause('cleanup'));}}"
      const plan = clone(lowerPause(source,options))
      let cell=2
      const expected=await Promise.all([Promise[left](cell=cell+1),Promise[right](cell=cell*2)])
        .then(a=>({kind:'return',value:a[index]}),value=>({kind:'throw',value}))
      let state=startExplicitState(plan,2)
      const jobs=[]
      let edge
      for(let i=0;i<60;i++){
        if(state.frame.reaction) {
          jobs.push(state.frame.reaction)
          assert.throws(()=>stepExplicitState(plan,clone(state),{kind:'resolve',value:0,step:0}),/Outside/)
        }
        const next=stepExplicitState(plan,clone(state))
        if(next.kind==='pause'){edge=next; break}
        state=next.state
      }
      assert.deepEqual(jobs.map(({kind,phase})=>[kind,phase]),[['all-input',0],['all-input',1],['resume-await',2]])
      assert.equal(new Set(jobs.map(({id})=>id)).size,3)
      assert.equal(edge?.label,'cleanup')
      assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.state),{kind:'resolve',value:8,step:edge.step}),
        {result:expected, observations:[cell,8]})
      for (const bad of [source.replace(expr,'Promise.all(cell)'), source.replace(expr,'Promise.all([Promise.resolve(await pause("argument")), Promise.resolve(1)])'),source.replace(')['+index+']',')')])
        assert.throws(()=>lowerPause(bad,options),/Outside/)
    }
  }
})

test('fixed Promise.race records winner before the loser job and retains it', async () => {
  const {resumeSteppedPauseFunction} = await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [left,right] of [['resolve','reject'],['reject','resolve'],['resolve','resolve']]){
    const native = Promise.race([Promise[left](3),Promise[right](6)])
      .then(value=>({kind:'return',value}),value=>({kind:'throw',value}))
    const all = Promise.all([Promise[left](3),Promise[right](6)])
      .then(values=>({kind:'return',value:values[1]}),value=>({kind:'throw',value}))
    const plan=clone(lowerPause("export async function run(cell){try{return await Promise.race([Promise."+left+
      "(cell = cell + 1),Promise."+right+"(cell = cell * 2)]);}finally{observe(cell);observe(await pause('cleanup'));}}",options))
    let state=startExplicitState(plan,2)
    const jobs=[]
    let edge
    for(let i=0;i<50;i++){
      if(state.frame.reaction) {
        jobs.push(state.frame.reaction)
        assert.throws(()=>stepExplicitState(plan,clone(state),{kind:'resolve',value:0,step:0}),/Outside/)
      }
      const next=stepExplicitState(plan,clone(state))
      if(next.kind==='pause'){edge=next;break}
      state=next.state
    }
    assert.deepEqual(jobs.map(({kind})=>kind),['race-input','race-input','resume-await'])
    assert.equal(jobs[0].winner,null)
    assert.deepEqual(jobs[1].winner,{kind:left,value:3})
    assert.deepEqual(jobs[2].settled,jobs[1].winner)
    assert.equal(edge?.label,'cleanup')
    const expected=await native
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.state),{kind:'resolve',value:8,step:edge.step}),
      {result:expected,observations:[6,8]})
    if(left==='resolve') assert.notDeepEqual(expected,await all)
  }
})

test('allSettled projects only present fields and fulfills even after two rejections', async () => {
  const {resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [left,right] of [['reject','reject'],['resolve','reject'],['reject','resolve']])
    for(const index of [0,1]) {
      const native = await Promise.allSettled([Promise[left](null),Promise[right](6)])
      const item=native[index]
      const chain='(await Promise.allSettled([Promise.'+left+'(null),Promise.'+right+'(6)]))['+index+']'
      const source=(access)=>"export async function run(cell){try{return "+access+";}finally{observe(await pause('cleanup'));}}"
      for(const field of ['status',item.status==='fulfilled'?'value':'reason']){
        const plan=clone(lowerPause(source(chain+'.'+field),options))
        let state=startExplicitState(plan,0)
        const jobs=[]
        let edge
        for(let i=0;i<40;i++){
          if(state.frame.reaction){
            jobs.push(state.frame.reaction)
            assert.throws(()=>stepExplicitState(plan,clone(state),{kind:'resolve',value:0,step:0}),/Outside/)
          }
          const next=stepExplicitState(plan,clone(state))
          if(next.kind==='pause'){edge=next;break}
          state=next.state
        }
        assert.deepEqual(jobs.map(({kind,phase})=>[kind,phase]),[['all-settled-input',0],['all-settled-input',1],['resume-await',2]])
        assert.deepEqual(jobs[2].settled,{kind:'resolve',value:item[field]})
        assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.state),{kind:'resolve',value:8,step:edge.step}),
          {result:{kind:'return',value:item[field]},observations:[8]})
      }
      for(const access of [chain,chain+'.unknown',chain+(item.status==='fulfilled'?'.reason':'.value')])
        assert.throws(()=>lowerPause(source(access),options),/Outside/)
    }
})

test('fixed Promise.any fulfills with the first winner or tags ordered double rejection', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [left,right] of [['reject','resolve'],['resolve','resolve'],['resolve','reject'],['reject','reject']]){
    const chain='Promise.any([Promise.'+left+'(null),Promise.'+right+'(6)])'
    const plan=clone(lowerPause("export async function run(cell){try{return await "+chain+
      ";}finally{observe(await pause('cleanup'));}}",options))
    const expected=await Promise.any([Promise[left](null),Promise[right](6)])
      .then(value=>({kind:'return',value}),error=>({kind:'throw',value:null,error:error.name,errors:error.errors}))
    let state=startExplicitState(plan,0)
    const jobs=[]
    let edge
    for(let i=0;i<50;i++){
      if(state.frame.reaction){
        jobs.push(state.frame.reaction)
        assert.throws(()=>stepExplicitState(plan,clone(state),{kind:'resolve',value:0,step:0}),/Outside/)
      }
      const next=stepExplicitState(plan,clone(state))
      if(next.kind==='pause'){edge=next;break}
      state=next.state
    }
    assert.deepEqual(jobs.map(({kind})=>kind),['any-input','any-input','resume-await'])
    assert.equal(jobs[0].winner,null)
    assert.deepEqual(jobs[1].winner,left==='resolve'?{kind:'resolve',value:null}:null)
    assert.equal(edge?.label,'cleanup')
    assert.deepEqual(edge.state.pending,expected)
    const reply={kind:'resolve',value:8,step:edge.step}
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.state),reply),{result:expected,observations:[8]})
    if(expected.kind==='throw'){
      const forged=clone(edge.state)
      forged.pending.errors.reverse()
      assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
      const guarded=lowerPause('export async function run(cell){try{return await '+chain+';}catch{return 99;}}',options)
      assert.deepEqual(startSteppedPauseFunction(guarded,0),{result:{kind:'return',value:99},observations:[]})
    }
  }
})

test('common settled aggregate corpus agrees with native scalar projections', async () => {
  const {startSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [a,b] of [[null,false],[true,0],[3,6]]) for(const left of [false,true]) for(const right of [false,true]){
    const settled=(ok,v)=>Promise[ok?'resolve':'reject'](v)
    const input='[Promise.'+(left?'resolve':'reject')+'('+JSON.stringify(a)+'), Promise.'+
      (right?'resolve':'reject')+'('+JSON.stringify(b)+')]'
    for(const mode of ['all','race','allSettled','any']){
      const chain='Promise.'+mode+'('+input+')'
      const indexed=mode==='all'||mode==='allSettled'
      for(const index of indexed?[0,1]:[null]){
        const status=mode==='allSettled'?'.status':''
        const expression=indexed?'(await '+chain+')['+index+']'+status:'await '+chain
        const source='export async function run(cell){return '+expression+';}'
        const plan=lowerPause(source,options)
        const expected=await Promise[mode]([settled(left,a),settled(right,b)]).then(
          value=>({kind:'return',value:indexed?(status?value[index].status:value[index]):value}),
          error=>error instanceof AggregateError?{kind:'throw',value:null,error:'AggregateError',errors:error.errors}:
            {kind:'throw',value:error})
        assert.deepEqual(startSteppedPauseFunction(plan,0),{result:expected,observations:[]})
      }
    }
  }
})

test('both aggregate admission profiles produce the same prefix transitions on their intersection', async () => {
  const {reduceSettledAggregate}=await import('./settled-aggregate.mjs')
  for(const mode of ['all','race','allSettled','any']) for(const left of [false,true]) for(const right of [false,true]){
    if(!left&&!right&&['all','race'].includes(mode)) continue
    const descriptor={mode,inputs:[[left,3],[right,6]]}
    const transitions=[0,1,2].map(n=>reduceSettledAggregate(descriptor,n))
    assert.deepEqual([0,1,2].map(n=>reduceSettledAggregate(descriptor,n,{functionScalars:true})),transitions)
    assert.equal(transitions.filter(t=>t.completion).length,1)
    assert.deepEqual(transitions.map(t=>t.state.remaining),[2,1,0])
  }
  const wider={mode:'any',inputs:[[false,null],[false,false]]}
  assert.throws(()=>reduceSettledAggregate(wider,2),/Invalid/)
  assert.deepEqual(reduceSettledAggregate(wider,2,{functionScalars:true}).completion,
    {fulfilled:false,payload:{name:'AggregateError',errors:[null,false]}})
})

test('fixture race exposes both request identities and detaches the loser without resettling', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{return await Promise.race([pause('a'),pause('b')]);}finally{observe(await pause('cleanup'));}}"
  const options={functionPort:true,settledAwait:true}
  const plan=clone(lowerPause(source,options))
  for(const [index,kind] of [[0,'resolve'],[1,'resolve'],[1,'reject']]){
    const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
    const requests=[deferred(),deferred()]
    const expected=Promise.race(requests.map(x=>x.promise)).then(value=>({kind:'return',value}),value=>({kind:'throw',value}))
    const first=startSteppedPauseFunction(plan,0)
    assert.deepEqual(first.requests.map(({label})=>label),['a','b'])
    const value=kind==='resolve'?8:'failed'
    requests[index][kind](value)
    await Promise.resolve()
    requests[1-index].resolve(99)
    const reply={kind,value,step:first.requests[index].step}
    assert.throws(()=>resumeSteppedPauseFunction(plan,clone(first.checkpoint),{...reply,step:first.step}),/Outside/)
    const internal=stepExplicitState(plan,clone(first.checkpoint),reply).state
    assert.equal(internal.frame.reaction.kind,'resume-await')
    assert.throws(()=>stepExplicitState(plan,clone(internal),reply),/Outside/)
    const cleanup=resumeSteppedPauseFunction(plan,clone(first.checkpoint),reply)
    assert.equal(cleanup.label,'cleanup')
    assert.deepEqual(cleanup.checkpoint.requestRace.requests.map(r=>r.status),index===0?['settled','detached']:['detached','settled'])
    const loser={kind:'resolve',value:99,step:first.requests[1-index].step}
    assert.throws(()=>resumeSteppedPauseFunction(plan,clone(cleanup.checkpoint),loser),/Outside/)
    const next={kind:'resolve',value:3,step:cleanup.step}
    const forged=clone(cleanup.checkpoint)
    forged.requestRace.winner=loser.step
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,next),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(cleanup.checkpoint),next),
      {result:await expected,observations:[3]})
  }
})

test('separate terminal loser drain records one delivery without touching Function state', async () => {
  const {startDetachedRaceDrain}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const plan=lowerPause("export async function run(cell){try{return await Promise.race([pause('a'), pause('b')]);}finally{observe(await pause('cleanup'));}}",options)
  const first=runToEdge(plan,startExplicitState(plan,0,{raceOwner:'invocation-one'}))
  const [winner,loser]=first.requests
  const cleanup=runToEdge(plan,stepExplicitState(plan,clone(first.state),{step:winner.step,kind:'resolve',value:5}).state)
  const delivery={owner:'invocation-one',step:loser.step,kind:'reject',value:'late'}
  assert.throws(()=>startDetachedRaceDrain(plan,clone(cleanup.state)),/Outside/)
  assert.throws(()=>stepExplicitState(plan,clone(cleanup.state),{kind:delivery.kind,step:delivery.step,value:delivery.value}),/Outside/)
  const terminal=runToEdge(plan,stepExplicitState(plan,clone(cleanup.state),{step:cleanup.step,kind:'resolve',value:8}).state).state
  const frozen=clone(terminal)
  const drain=startDetachedRaceDrain(plan,terminal)
  assert.throws(()=>drain.deliver({...delivery,owner:'other-invocation'}),/Outside/)
  assert.throws(()=>drain.deliver({...delivery,step:winner.step}),/Outside/)
  assert.deepEqual(drain.deliver(delivery),{kind:'detached-race-delivery',owner:'invocation-one',step:loser.step,
    settled:{kind:'reject',value:'late'}})
  assert.throws(()=>drain.deliver(delivery),/Outside/)
  assert.deepEqual(terminal,frozen)
  assert.deepEqual(stepExplicitState(plan,terminal).state.outcome,{result:{kind:'return',value:5},observations:[8]})
})

test('pending Promise.any keeps the other input live and orders total rejection by slot', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{return await Promise.any([pause('a'),pause('b')]);}finally{observe(await pause('cleanup'));}}"
  const plan=lowerPause(source,{functionPort:true,settledAwait:true})
  for(const [firstIndex,lastKind] of [[1,'reject'],[0,'reject'],[1,'resolve']]){
    const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
    const native=[deferred(),deferred()]
    const expected=Promise.any(native.map(x=>x.promise)).then(value=>({kind:'return',value}),
      error=>({kind:'throw',value:null,error:error.name,errors:error.errors}))
    const first=startSteppedPauseFunction(plan,0)
    const a={step:first.requests[firstIndex].step,kind:'reject',value:'slot-'+firstIndex}
    native[firstIndex].reject(a.value)
    await Promise.resolve()
    const next=resumeSteppedPauseFunction(plan,clone(first.checkpoint),a)
    assert.deepEqual(next.requests,[first.requests[1-firstIndex]])
    assert.equal(next.checkpoint.requestRace.winner,null)
    assert.throws(()=>resumeSteppedPauseFunction(plan,clone(next.checkpoint),a),/Outside/)
    const b={step:next.requests[0].step,kind:lastKind,value:lastKind==='resolve'?9:'slot-'+(1-firstIndex)}
    native[1-firstIndex][lastKind](b.value)
    const forged=clone(next.checkpoint)
    forged.requestRace.received[0].step=b.step
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,b),/Outside/)
    const cleanup=resumeSteppedPauseFunction(plan,clone(next.checkpoint),b)
    assert.equal(cleanup.label,'cleanup')
    assert.deepEqual(cleanup.checkpoint.pending,await expected)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(cleanup.checkpoint),{step:cleanup.step,kind:'resolve',value:8}),
      {result:await expected,observations:[8]})
  }
  const early=startSteppedPauseFunction(plan,0)
  const after=resumeSteppedPauseFunction(plan,early.checkpoint,{step:early.requests[1].step,kind:'resolve',value:5})
  assert.equal(after.label,'cleanup')
  assert.deepEqual(after.checkpoint.requestRace.requests.map(({status})=>status),['detached','settled'])
})

test('pending all joins reverse fulfillments by slot and detaches on first rejection', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [index,reject] of [[0,false],[1,false],[0,true]]){
    const plan=lowerPause("export async function run(cell){try{return (await Promise.all([pause('a'),pause('b')]))["+index+
      "];}finally{observe(await pause('cleanup'));}}",options)
    let nativeA,nativeB
    const a=new Promise(resolve=>{nativeA=resolve})
    const b=new Promise((resolve,deny)=>{nativeB=reject?deny:resolve})
    const expected=Promise.all([a,b]).then(values=>({kind:'return',value:values[index]}),value=>({kind:'throw',value}))
    const first=startSteppedPauseFunction(plan,0)
    const right={step:first.requests[1].step,kind:reject?'reject':'resolve',value:reject?'stop':6}
    nativeB(right.value)
    await Promise.resolve()
    let edge=resumeSteppedPauseFunction(plan,clone(first.checkpoint),right)
    if(!reject){
      assert.deepEqual(edge.requests,[first.requests[0]])
      assert.throws(()=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),right),/Outside/)
      const last={step:edge.requests[0].step,kind:'resolve',value:3}
      const forged=clone(edge.checkpoint)
      forged.requestRace.received[0].value=999
      assert.throws(()=>resumeSteppedPauseFunction(plan,forged,last),/Outside/)
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),last)
    } else assert.deepEqual(edge.checkpoint.requestRace.requests.map(({status})=>status),['detached','settled'])
    nativeA(3)
    assert.equal(edge.label,'cleanup')
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{step:edge.step,kind:'resolve',value:8}),
      {result:await expected,observations:[8]})
  }
})

test('pending allSettled projects status by slot after reversed mixed or rejected receipts', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const index of [0,1]) for(const bothReject of [false,true]){
    const source="export async function run(cell){return (await Promise.allSettled([pause('a'),pause('b')]))["+index+"].status;}"
    const plan=lowerPause(source,options)
    let left,right
    const a=new Promise((resolve,reject)=>{left=bothReject?reject:resolve})
    const b=new Promise((_,reject)=>{right=reject})
    const expected=Promise.allSettled([a,b]).then(results=>results[index].status)
    const first=startSteppedPauseFunction(plan,0)
    const early={step:first.requests[1].step,kind:'reject',value:'right'}
    right('right')
    const second=resumeSteppedPauseFunction(plan,clone(first.checkpoint),early)
    assert.deepEqual(second.requests,[first.requests[0]])
    assert.throws(()=>resumeSteppedPauseFunction(plan,clone(second.checkpoint),early),/Outside/)
    const late={step:second.requests[0].step,kind:bothReject?'reject':'resolve',value:bothReject?'left':3}
    left(late.value)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(second.checkpoint),late),
      {result:{kind:'return',value:await expected},observations:[]})
    for(const field of ['value','reason','unknown'])
      assert.throws(()=>lowerPause(source.replace('.status','.'+field),options),/Outside/)
  }
})

test('shared pending reducer matches native and both profiles across ordered prefixes', async () => {
  const {reducePendingAggregate}=await import('./settled-aggregate.mjs')
  for(const mode of ['race','any','all','allSettled'])
    for(const order of [[0,1],[1,0]]) for(const flags of [[true,true],[false,true],[true,false],[false,false]]){
      const deliveries=[]
      const promises=flags.map((_,slot)=>new Promise((resolve,reject)=>{
        deliveries[slot]=()=>flags[slot]?resolve(slot+1):reject(slot+1)
      }))
      const native=Promise[mode](promises).then(payload=>({fulfilled:true,payload}),
        error=>({fulfilled:false,payload:error instanceof AggregateError?
          {name:error.name,errors:error.errors}:error}))
      const journal=[]
      const completions=[]
      for(const slot of order){
        deliveries[slot]()
        journal.push([slot,flags[slot],slot+1])
        const base=reducePendingAggregate(mode,journal)
        assert.deepEqual(reducePendingAggregate(mode,journal,2,{functionReplies:true}),base)
        assert.deepEqual(base.state.arrived,journal.map(([index])=>index))
        if(base.completion) completions.push(base.completion)
        await Promise.resolve()
      }
      assert.deepEqual(completions,[await native])
    }
})

test('three pending inputs settle in reverse arrival while retaining original positions', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const mode of ['all','any']){
    const expression="Promise."+mode+"([pause('a'),pause('b'),pause('c')])"
    const source='export async function run(cell){return '+(mode==='all'?'(await '+expression+')[2]':'await '+expression)+';}'
    const plan=clone(lowerPause(source,options))
    const native=[]
    const promises=Array.from({length:3},(_,index)=>new Promise((resolve,reject)=>{
      native[index]=mode==='all'?()=>resolve(index+1):()=>reject('slot-'+index)
    }))
    const expected=Promise[mode](promises).then(value=>({kind:'return',value:value[2]}),
      error=>({kind:'throw',value:null,error:error.name,errors:error.errors}))
    let edge=startSteppedPauseFunction(plan,0)
    const requests=edge.requests
    for(const i of [2,1,0]){
      const reply={step:requests[i].step,kind:mode==='all'?'resolve':'reject',value:mode==='all'?i+1:'slot-'+i}
      assert.throws(()=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{...reply,step:requests[2].step+1}),/Outside/)
      native[i]()
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
      if(i>0){
        assert.deepEqual(edge.requests,requests.slice(0,i))
        assert.throws(()=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),/Outside/)
        const wrongCount=clone(plan)
        wrongCount.instructions.find(([op])=>op.endsWith('Requests'))[1].push('extra')
        assert.throws(()=>resumeSteppedPauseFunction(wrongCount,clone(edge.checkpoint),
          {...reply,step:requests[i-1].step}),/Outside/)
      }
    }
    assert.deepEqual(edge,{result:await expected,observations:[]})
    assert.throws(()=>lowerPause(source.replace("pause('c')","pause('c'),pause('d'),pause('e')"),options),/Outside/)
  }
})

test('two sequential pending aggregates reuse labels but not child reply identities', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try {cell = await Promise.race([pause('a'),pause('b')]); observe(cell); return cell + (await Promise.all([pause('a'),pause('b')]))[1];}finally{observe(await pause('cleanup'));}}"
  const options={functionPort:true,settledAwait:true}
  const plan=clone(lowerPause(source,options))
  const requests=[]
  const tape=[]
  const pause=label=>new Promise(resolve=>requests.push({label,resolve}))
  const native=async(cell)=>{
    try {cell=await Promise.race([pause('a'),pause('b')]); tape.push(cell); return cell+(await Promise.all([pause('a'),pause('b')]))[1]}
    finally{tape.push(await pause('cleanup'))}
  }
  const expected=native(0)
  const first=startSteppedPauseFunction(plan,0,{raceOwner:'two-groups'})
  requests[1].resolve(5)
  const firstReply={step:first.requests[1].step,kind:'resolve',value:5}
  const second=resumeSteppedPauseFunction(plan,clone(first.checkpoint),firstReply)
  assert.deepEqual(second.requests.map(({label})=>label),first.requests.map(({label})=>label))
  assert.equal(new Set([...first.requests,...second.requests].map(({step})=>step)).size,4)
  for(const req of first.requests)
    assert.throws(()=>resumeSteppedPauseFunction(plan,clone(second.checkpoint),{...firstReply,step:req.step}),/Outside/)
  for(let turns=0;requests.length<4&&turns<8;turns++) await Promise.resolve()
  requests[3].resolve(7)
  const last=resumeSteppedPauseFunction(plan,clone(second.checkpoint),{step:second.requests[1].step,kind:'resolve',value:7})
  assert.equal(last.checkpoint.requestRaceHistory[0].winner,firstReply.step)
  const a={step:last.requests[0].step,kind:'resolve',value:4}
  const forged=clone(last.checkpoint)
  forged.requestRaceHistory[0].winner=a.step
  assert.throws(()=>resumeSteppedPauseFunction(plan,forged,a),/Outside/)
  requests[2].resolve(4)
  const cleanup=resumeSteppedPauseFunction(plan,clone(last.checkpoint),a)
  for(let turns=0;requests.length<5&&turns<8;turns++) await Promise.resolve()
  requests[4].resolve(9)
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(cleanup.checkpoint),{step:cleanup.step,kind:'resolve',value:9}),
    {result:{kind:'return',value:await expected},observations:tape})
  const loop="export async function run(cell){try{while(cell < 2){cell = await Promise.race([pause('a')]);}return cell;}finally{observe(cell);}}"
  assert.throws(()=>startSteppedPauseFunction(lowerPause(loop,options),0),/Outside/)
})

test('overlapping race groups accept future settlement without advancing current await', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{const a=Promise.race([pause('x'),pause('y')]), b=Promise.race([pause('x'),pause('y')]);cell = await a; observe(cell); return cell + await b;}finally{observe(await pause('cleanup'));}}"
  const options={functionPort:true,settledAwait:true}
  const plan=clone(lowerPause(source,options))
  const requests=[], tape=[]
  const pause=label=>new Promise(resolve=>requests.push({label,resolve}))
  const native=async(cell)=>{
    try{
      const a=Promise.race([pause('x'),pause('y')]),b=Promise.race([pause('x'),pause('y')])
      cell=await a;tape.push(cell);return cell+await b
    }finally{tape.push(await pause('cleanup'))}
  }
  const expected=native(1)
  const first=startSteppedPauseFunction(plan,1)
  assert.deepEqual(first.requests.map(({label,group})=>[label,group]),[['x',0],['y',0],['x',1],['y',1]])
  assert.equal(new Set(first.requests.map(({step})=>step)).size,4)
  requests[3].resolve(7)
  const future={step:first.requests[3].step,kind:'resolve',value:7}
  const pending=resumeSteppedPauseFunction(plan,clone(first.checkpoint),future)
  assert.equal(pending.step,first.step)
  assert.deepEqual(pending.requests,first.requests.slice(0,2))
  assert.deepEqual(pending.checkpoint.overlap[1].settled,future)
  assert.deepEqual(pending.checkpoint.cells,{entry:1})
  assert.deepEqual(pending.checkpoint.tape,[])
  assert.throws(()=>resumeSteppedPauseFunction(plan,clone(pending.checkpoint),future),/Outside/)
  const forged=clone(pending.checkpoint)
  forged.overlap[1].settled.value=99
  const a={step:pending.requests[0].step,kind:'resolve',value:5}
  assert.throws(()=>resumeSteppedPauseFunction(plan,forged,a),/Outside/)
  requests[0].resolve(5)
  const cleanup=resumeSteppedPauseFunction(plan,clone(pending.checkpoint),a)
  assert.equal(cleanup.label,'cleanup')
  for(let i=0;i<10&&requests.length<5;i++) await Promise.resolve()
  requests[4].resolve(9)
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(cleanup.checkpoint),{step:cleanup.step,kind:'resolve',value:9}),
    {result:{kind:'return',value:await expected},observations:tape})
  assert.throws(()=>startSteppedPauseFunction(lowerPause(source.replace('cell = await a','cell = await b'),options),1),/Outside/)
})

test('future overlap rejection stays latent until its own await and then crosses catch/finally', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{const a=Promise.race([pause('x'),pause('y')]), b=Promise.race([pause('x'),pause('y')]);cell = await a; observe(cell); return cell + await b;}catch{observe(cell + 10);return cell + 20;}finally{observe(await pause('cleanup'));}}"
  const plan=clone(lowerPause(source,{functionPort:true,settledAwait:true}))
  const requests=[], tape=[]
  const pause=label=>new Promise((resolve,reject)=>requests.push({label,resolve,reject}))
  const native=async(cell)=>{
    try {
      const a=Promise.race([pause('x'),pause('y')]), b=Promise.race([pause('x'),pause('y')])
      // Only the native oracle observes host-dependent unhandled rejection.
      void b.catch(()=>{})
      cell=await a;tape.push(cell);return cell+await b
    }catch(error){assert.equal(error,'future');tape.push(cell+10);return cell+20}
    finally{tape.push(await pause('cleanup'))}
  }
  const expected=native(1)
  const first=startSteppedPauseFunction(plan,1)
  requests[3].reject('future')
  const future={step:first.requests[3].step,kind:'reject',value:'future'}
  const pending=resumeSteppedPauseFunction(plan,clone(first.checkpoint),future)
  assert.deepEqual([pending.step,pending.requests],[first.step,first.requests.slice(0,2)])
  assert.deepEqual(pending.checkpoint.tape,[])
  assert.deepEqual(pending.checkpoint.cells,{entry:1})
  assert.equal(pending.checkpoint.frame.phase,'body')
  assert.equal(pending.checkpoint.pending,null)
  assert.throws(()=>resumeSteppedPauseFunction(plan,clone(pending.checkpoint),future),/Outside/)
  const current={step:pending.requests[0].step,kind:'resolve',value:5}
  let state=stepExplicitState(plan,clone(pending.checkpoint),current).state
  let caught=false, cleanup
  for(let i=0;i<50;i++){
    if(state.frame.reaction?.settled.kind==='reject'){
      assert.deepEqual(state.frame.reaction.settled,{kind:'reject',value:'future'})
      assert.deepEqual(state.tape,[5])
      assert.throws(()=>stepExplicitState(plan,clone(state),future),/Outside/)
      caught=true
    }
    const next=stepExplicitState(plan,clone(state))
    if(next.kind==='pause'){cleanup=next;break}
    state=next.state
  }
  assert(caught)
  assert.equal(cleanup?.label,'cleanup')
  assert.deepEqual(cleanup.state.tape,[5,15])
  requests[0].resolve(5)
  for(let i=0;i<15&&requests.length<5;i++) await Promise.resolve()
  requests[4].resolve(9)
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(cleanup.state),{step:cleanup.step,kind:'resolve',value:9}),
    {result:{kind:'return',value:await expected},observations:tape})
})

test('plain heap field writes survive pause and remain visible through an alias', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const {lowerValues,runValuesFunction}=await import('./portable-values.mjs')
  const source="export async function run(cell){try{const a={score:cell}, b=a; observe(a === b); b.score = b.score + await pause('delta'); return a.score;}finally{observe(cell);}}"
  const options={functionPort:true,settledAwait:true}
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>7
  const native=async(cell)=>{
    try{const a={score:cell},b=a; observe(a===b); b.score=b.score+await pause(); return a.score}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const edge=startSteppedPauseFunction(plan,4)
  assert.equal(edge.label,'delta')
  assert.deepEqual(edge.checkpoint.heap,{bindings:[0,0],objects:[{id:0,field:'score',value:4}]})
  assert.deepEqual(edge.checkpoint.frame.operands,[4])
  const reply={kind:'resolve',value:7,step:edge.step}
  for(const mutate of [(heap)=>{heap.bindings[1]=1},(heap)=>{heap.objects[0].id=1},(heap)=>{heap.objects[0].value=99}]){
    const bad=clone(edge.checkpoint)
    mutate(bad.heap)
    assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
  }
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
  const tree=lowerValues(source.replace('export async','export').replace('}, b=a;', '}; const b=a;').replace("await pause('delta')",'7'),{functionPort:true})
  assert.deepEqual(runValuesFunction(tree,4),expected)
  for(const bad of [
    source.replace('score:cell','get score(){return cell;}'),
    source.replace('score:cell','__proto__:cell'),
    source.replace('score:cell','...cell'),
    source.replace('{score:cell}','new Proxy(cell,cell)'),
    source.replace('return a.score','return a'),
    source.replace('return a.score','return a.missing'),
  ]) assert.throws(()=>lowerPause(bad,options),/Outside/)
  assert.throws(()=>startSteppedPauseFunction(plan,{score:4}),/Outside/)
})

test('equal scalar fields do not collapse distinct heap IDs or reference aliases', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const a={score:cell}, b={score:cell,link:a}, c=b; observe(a.score === b.score); observe(a === b); observe(c===b); observe(c.link===a); c.link.score = a.score + await pause('delta'); return a.score + b.score;}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>3
  const native=async(cell)=>{
    try{const a={score:cell},b={score:cell,link:a},c=b; observe(a.score===b.score);observe(a===b);observe(c===b)
      observe(c.link===a);c.link.score=a.score+await pause();return a.score+b.score}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const edge=startSteppedPauseFunction(plan,4)
  assert.deepEqual(edge.checkpoint.heap,{bindings:[0,1,1],objects:[
    {id:0,field:'score',value:4},{id:1,field:'score',value:4,reference:{field:'link',target:0}},
  ]})
  const reply={step:edge.step,kind:'resolve',value:3}
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
  for(const target of [1,2,-1]){
    const forged=clone(edge.checkpoint)
    forged.heap.objects[1].reference.target=target
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
  }
  for(const bad of [source.replace('link:a','link:b'),source.replace('link:a','link:other'),
    source.replace('c=b','c={score:cell}'),source.replace('c.link.score =','c.link =')])
    assert.throws(()=>lowerPause(bad,options),/Outside/)
})

test('two-node heap cycle is numeric and replayable across an actual source pause', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const a={score:cell}, b={score:cell,link:a}, c=b; a.link=b; observe(a.link.link===a); observe(c.link.link===c); a.link.link.score = await pause('delta'); return a.score + c.score;}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>9
  const native=async(cell)=>{
    try{const a={score:cell},b={score:cell,link:a},c=b;a.link=b
      observe(a.link.link===a);observe(c.link.link===c);a.link.link.score=await pause();return a.score+c.score}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const edge=startSteppedPauseFunction(plan,4)
  assert.deepEqual(clone(edge.checkpoint).heap.objects.map(x=>x.reference.target),[1,0])
  const reply={kind:'resolve',value:9,step:edge.step}
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
  for(const target of [0,2]){
    const bad=clone(edge.checkpoint)
    bad.heap.objects[0].reference.target=target
    assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
  }
  for(const bad of [source.replace('a.link=b;','a.link=a;'),source.replace('a.link=b;',''),
    source.replace('return a.score + c.score','return a'),source.replace('a.link.link.score','a.link.link.link.score')])
    assert.throws(()=>lowerPause(bad,options),/Outside/)
  const badPlan=clone(plan)
  badPlan.instructions.find(([op])=>op==='heapWrite')[1]=[0,3]
  assert.throws(()=>startSteppedPauseFunction(badPlan,4),/Outside/)
})

test('computed heap target and conditional key resolve before a paused write RHS', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const a={score:cell}, b=a; b[(cell = cell + 1) < 10 ? 'score' : 'missing'] = cell + await pause('delta'); return a['score'];}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>7
  const native=async(cell)=>{
    try {const a={score:cell},b=a;b[(cell=cell+1)<10?'score':'missing']=cell+await pause();return a['score']}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const edge=startSteppedPauseFunction(plan,4)
  assert.equal(edge.label,'delta')
  assert.deepEqual(edge.checkpoint.frame.heapTarget,{id:0,key:'score'})
  assert.deepEqual(edge.checkpoint.cells,{entry:5})
  assert.deepEqual(edge.checkpoint.frame.operands,[5])
  const reply={step:edge.step,kind:'resolve',value:7}
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
  for(const forged of [{id:1,key:'score'},{id:0,key:'missing'}]){
    const bad=clone(edge.checkpoint)
    bad.frame.heapTarget=forged
    assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
  }
  assert.throws(()=>startSteppedPauseFunction(plan,10),/Outside/)
  assert.throws(()=>lowerPause(source.replace("a['score']","a['__proto__']"),options),/Outside/)
})

test('deleting an own scalar field is visible through aliases and is not present null', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const a={score:null}, b=a; observe('score' in a); observe(delete b['score']); await pause('edge'); return 'score' in a;}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>1
  const native=async(cell)=>{
    try{const a={score:null},b=a;observe('score' in a);observe(delete b['score']);await pause();return 'score' in a}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const edge=startSteppedPauseFunction(plan,4)
  assert.deepEqual(edge.checkpoint.heap.objects[0],{id:0,field:'score',present:false})
  const reply={step:edge.step,kind:'resolve',value:1}
  const falseNull=clone(edge.checkpoint)
  falseNull.heap.objects[0]={id:0,field:'score',value:null}
  assert.throws(()=>resumeSteppedPauseFunction(plan,falseNull,reply),/Outside/)
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
  const read=lowerPause(source.replace("return 'score' in a","return a.score"),options)
  assert.throws(()=>resumeSteppedPauseFunction(read,startSteppedPauseFunction(read,4).checkpoint,reply),/Outside/)
  for(const key of ['constructor','prototype','__proto__','toString'])
    assert.throws(()=>lowerPause(source.replaceAll('score',key),options),/Outside/)
})

test('assignment recreates a deleted own field only after its paused RHS succeeds', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const computed of [false,true]){
    const left=computed?"b['score']":"b.score"
    const value=computed?"await pause('rhs')":"await pause('rhs') && null"
    const source="export async function run(cell){try{const a={score:cell},b=a; delete a.score; "+left+" = "+value+
      "; observe('score' in a); observe(a.score); await pause('after'); return a.score;}catch{return 99;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const edge=startSteppedPauseFunction(plan,4)
    assert.deepEqual(edge.checkpoint.heap.objects[0],{id:0,field:'score',present:false})
    if(computed) assert.deepEqual(edge.checkpoint.frame.heapTarget,{id:0,key:'score'})
    const reply={step:edge.step,kind:'resolve',value:7}
    const forged=clone(edge.checkpoint)
    forged.heap.objects[0]={id:0,field:'score',value:null}
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
    const after=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    assert.equal(after.label,'after')
    assert.deepEqual(after.checkpoint.heap.objects[0],{id:0,field:'score',value:computed?7:null})
    const tape=[]
    const native=async(cell)=>{
      try{const a={score:cell},b=a;delete a.score
        if(computed)b['score']=await Promise.resolve(7)
        else b.score=await Promise.resolve(7)&&null
        tape.push('score' in a,a.score);return a.score
      }finally{tape.push(cell)}
    }
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(after.checkpoint),{step:after.step,kind:'resolve',value:1}),
      {result:{kind:'return',value:await native(4)},observations:tape})
    const rejected=stepExplicitState(plan,clone(edge.checkpoint),{step:edge.step,kind:'reject',value:'failure'}).state
    assert.deepEqual(rejected.heap.objects[0],{id:0,field:'score',present:false})
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{step:edge.step,kind:'reject',value:'failure'}),
      {result:{kind:'return',value:99},observations:[4]})
  }
})

test('array hole preserves fixed length and shared alias through pause', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{const a=[null,cell], b=a; observe(0 in a); observe(delete b[0]); observe(0 in a); b[0]=await pause('fill'); observe(0 in a); observe(a.length); return a[0]+a[1];}finally{observe(cell);}}"
  const options={functionPort:true,settledAwait:true}
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>7
  const native=async(cell)=>{
    try{const a=[null,cell],b=a;observe(0 in a);observe(delete b[0]);observe(0 in a)
      b[0]=await pause();observe(0 in a);observe(a.length);return a[0]+a[1]}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(3)},observations:tape}
  const edge=startSteppedPauseFunction(plan,3)
  assert.deepEqual(edge.checkpoint.heap,{bindings:[0,0],objects:[{id:0,kind:'array',length:2,
    slots:[{present:false},{present:true,value:3}]}]})
  const reply={step:edge.step,kind:'resolve',value:7}
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
  for(const mutate of [(x)=>{x.length=1},(x)=>{x.slots[0]={present:true,value:null}},(x)=>{x.id=1}]){
    const bad=clone(edge.checkpoint);mutate(bad.heap.objects[0])
    assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
  }
  for(const bad of [source.replace('[null,cell]','[,cell]'),source.replace('a[0]+a[1]','a'),
    source.replace('a[0]+a[1]','a.map(cell)'),source.replace('a[0]+a[1]','a[3]')])
    assert.throws(()=>lowerPause(bad,options),/Outside/)
})

test('array length truncation and regrowth keep aliases and do not resurrect slots', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const a=[cell,null,8], b=a; observe(b.length=1); await pause('short'); b.length=3; observe(2 in a); await pause('grown'); return a.length;}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>1
  const native=async(cell)=>{
    try{const a=[cell,null,8],b=a;observe(b.length=1);await pause();b.length=3;observe(2 in a);await pause();return a.length}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const short=startSteppedPauseFunction(plan,4)
  const before=short.checkpoint.heap.objects[0]
  assert.deepEqual(before,{id:0,kind:'array',length:1,slots:[{present:true,value:4}]})
  const grown=resumeSteppedPauseFunction(plan,clone(short.checkpoint),{step:short.step,kind:'resolve',value:1})
  assert.deepEqual(grown.checkpoint.heap.objects[0],{...before,length:3,slots:[{present:true,value:4},{present:false},{present:false}]})
  assert.deepEqual(grown.checkpoint.heap.bindings,[0,0])
  const reply={step:grown.step,kind:'resolve',value:1}
  const forged=clone(grown.checkpoint)
  forged.heap.objects[0].slots[2]={present:true,value:8}
  assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(grown.checkpoint),reply),expected)
  for(const invalid of ["'length'",'{}','[]'])
    assert.throws(()=>lowerPause(source.replace('b.length=3','b.length='+invalid),options),/Outside/)
  const forgedPlan=clone(plan)
  forgedPlan.instructions.find(([op])=>op==='heapArrayResize')[1][1]=4
  assert.throws(()=>startSteppedPauseFunction(forgedPlan,4),/Outside/)
})

test('dynamic length distinguishes RangeError from valid lengths outside the profile', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source=(rhs,guard='')=>"export async function run(cell){try{const a=[cell,null,8], b=a; b.length = "+rhs+
    "; return a.length;}"+guard+"finally{observe(await pause('cleanup'));}}"
  for(const [rhs,num] of [['-1',-1],['1.5',1.5],["await pause('length')",-1],["await pause('length')",2]]){
    const plan=clone(lowerPause(source(rhs),options))
    const a=[4,null,8]
    let expected
    try {a.length=num;expected={kind:'return',value:a.length}}
    catch(error){assert(error instanceof RangeError);expected={kind:'throw',value:null,error:error.name}}
    let edge=startSteppedPauseFunction(plan,4)
    if(rhs.startsWith('await')){
      assert.equal(edge.label,'length')
      assert.deepEqual(edge.checkpoint.heap.objects[0].slots.map(x=>x.value),[4,null,8])
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{step:edge.step,kind:'resolve',value:num})
    }
    assert.equal(edge.label,'cleanup')
    assert.deepEqual(edge.checkpoint.pending,expected)
    assert.deepEqual(edge.checkpoint.heap.objects[0].slots.map(x=>x.value),a)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{step:edge.step,kind:'resolve',value:9}),
      {result:expected,observations:[9]})
  }
  const catchable=lowerPause(source('-1','catch{return 77;}'),options)
  assert.deepEqual(startSteppedPauseFunction(catchable,4).checkpoint.pending,{kind:'return',value:77})
  const outside=lowerPause(source('4','catch{return 77;}'),options)
  assert.throws(()=>startSteppedPauseFunction(outside,4),/Outside/)
})

test('array length converts boolean and null without changing the assignment result', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [expression,value] of [['true',true],['false',false],['null',null],["await pause('rhs') === 1",true]]){
    const source="export async function run(cell){try{const a=[cell,null,8], b=a; observe(b.length = "+expression+
      "); await pause('check'); return a.length;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const nativeA=[4,null,8], tape=[]
    tape.push(nativeA.length=value)
    let edge=startSteppedPauseFunction(plan,4)
    if(edge.label==='rhs'){
      assert.equal(edge.checkpoint.heap.objects[0].length,3)
      const reply={step:edge.step,kind:'resolve',value:1}
      const forged=clone(edge.checkpoint)
      forged.heap.objects[0].length=1
      assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    }
    assert.equal(edge.label,'check')
    assert.deepEqual(edge.checkpoint.heap.bindings,[0,0])
    assert.deepEqual(edge.checkpoint.heap.objects[0].slots.map(({value})=>value),nativeA)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{step:edge.step,kind:'resolve',value:8}),
      {result:{kind:'return',value:nativeA.length},observations:[...tape,4]})
  }
})

test('versioned Boolean reply enters array length directly and replays without coercion', async () => {
  const {booleanReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{const a=[cell,null,8], b=a; cell = (b.length = await pauseBoolean('rhs')); observe(b.length); await pause('check'); return cell;}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,{functionPort:true,settledAwait:true}))
  assert.throws(()=>lowerPause(source,{functionPort:true}),/Outside/)
  assert.throws(()=>startPauseFunction(plan,4),/Outside/)
  for(const value of [false,true]){
    const edge=startSteppedPauseFunction(plan,4)
    assert.equal(edge.replyFormat,booleanReplyFormat)
    assert.equal(edge.checkpoint.heap.objects[0].length,3)
    const reply={format:booleanReplyFormat,kind:'resolve',step:edge.step,value}
    for(const invalid of [{kind:'resolve',step:edge.step,value:1},{...reply,value:1},{...reply,value:'false'},
      {...reply,format:'portable-boolean-reply/2'},{...reply,step:edge.step+1},{...reply,extra:true}]){
      assert.throws(()=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),invalid),/Outside/)
      assert.equal(edge.checkpoint.heap.objects[0].length,3)
    }
    let reads=0
    const accessor={...reply}
    Object.defineProperty(accessor,'value',{enumerable:true,get(){reads++;return value}})
    const proxy=new Proxy(reply,{ownKeys(){reads++;return Reflect.ownKeys(reply)}})
    for(const invalid of [accessor,proxy])
      assert.throws(()=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),invalid),/Outside/)
    assert.equal(reads,0)
    const stepped=stepExplicitState(plan,clone(edge.checkpoint),reply)
    assert(Object.isFrozen(stepped.state.replies[0]))
    const after=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    assert.equal(after.label,'check')
    assert.deepEqual(after.checkpoint.replies,[reply])
    const observed=[]
    const native=async(cell)=>{
      const a=[cell,null,8],b=a
      cell=(b.length=await Promise.resolve(value))
      observed.push(a.length,cell)
      return cell
    }
    const expected={result:{kind:'return',value:await native(4)},observations:observed}
    const done={kind:'resolve',step:after.step,value:8}
    assert.throws(()=>resumeSteppedPauseFunction(plan,clone(after.checkpoint),{...done,format:booleanReplyFormat,value}),/Outside/)
    for(const altered of [!value,value?1:0]){
      const forged=clone(after.checkpoint)
      forged.replies[0].value=altered
      assert.throws(()=>resumeSteppedPauseFunction(plan,forged,done),/Outside/)
    }
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(after.checkpoint),done),expected)
  }
})

test('array length canonical strings retain their assignment value and distinguish range from capacity', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source=(text)=>"export async function run(cell){try{const a=[cell,null,8], b=a; cell=(b.length="+JSON.stringify(text)+
    "); observe(a.length); return cell;}finally{observe(await pause('cleanup'));}}"
  for(const text of ['', '0','1','3','4294967296']){
    const arr=[4,null,8]
    const tape=[]
    let expected
    try{const output=(arr.length=text);tape.push(arr.length);expected={kind:'return',value:output}}
    catch(e){assert(e instanceof RangeError);expected={kind:'throw',value:null,error:e.name}}
    const plan=clone(lowerPause(source(text),options))
    const edge=startSteppedPauseFunction(plan,4)
    assert.deepEqual(edge.checkpoint.pending,expected)
    assert.deepEqual(edge.checkpoint.heap.objects[0].slots.map(({value})=>value),arr)
    const forged=clone(edge.checkpoint)
    forged.pending.value='1'
    if(text!=='1') assert.throws(()=>resumeSteppedPauseFunction(plan,forged,{step:edge.step,kind:'resolve',value:8}),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{step:edge.step,kind:'resolve',value:8}),
      {result:expected,observations:[...tape,8]})
  }
  for(const excluded of [' 1 ', '01', '0x1', '+1', '1.0', 'oops'])
    assert.throws(()=>lowerPause(source(excluded),options),/Outside/)
  for(const validButTooLarge of ['4','4294967295'])
    assert.throws(()=>startSteppedPauseFunction(lowerPause(source(validButTooLarge),options),4),/Outside/)
})

test('typed scalar owned reply distinguishes null from unsettled and preserves original RHS', async () => {
  const {scalarReplyFormat,booleanReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{const a=[cell,null,8], b=a; cell=(b.length=await pauseScalar('rhs')); observe(a.length); await pause('check'); return cell;}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,{functionPort:true,settledAwait:true}))
  for(const [type,value] of [['null',null],['string','2'],['string',''],['boolean',false]]){
    const edge=startSteppedPauseFunction(plan,4)
    assert.equal(edge.replyFormat,scalarReplyFormat)
    assert.equal(stepExplicitState(plan,clone(edge.checkpoint)).kind,'pause')
    assert.deepEqual(edge.checkpoint.replies,[])
    const reply={format:scalarReplyFormat,kind:'resolve',step:edge.step,type,value}
    let traps=0
    const accessor={...reply};Object.defineProperty(accessor,'value',{enumerable:true,get(){traps++;return value}})
    const proxy=new Proxy(reply,{ownKeys(){traps++;return Reflect.ownKeys(reply)}})
    for(const invalid of [accessor,proxy,{...reply,value:undefined},{...reply,type:'int',value:0},
      {...reply,type:'string',value:' 2 '},{...reply,type:'null',value:false},{...reply,format:booleanReplyFormat}]){
      assert.throws(()=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),invalid),/Outside/)
    }
    assert.equal(traps,0)
    const accepted=stepExplicitState(plan,clone(edge.checkpoint),reply).state.replies[0]
    assert(Object.isFrozen(accepted))
    const next=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    assert.deepEqual(next.checkpoint.replies,[reply])
    const native=[4,null,8];const rhs=await Promise.resolve(value)
    const assigned=(native.length=rhs)
    const done={kind:'resolve',step:next.step,value:1}
    const forged=clone(next.checkpoint);forged.replies[0].value=undefined
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,done),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(next.checkpoint),done),
      {result:{kind:'return',value:assigned},observations:[native.length,assigned]})
  }
})

test('nullish coalescing preserves false zero and empty string and only pauses on null', async () => {
  const {scalarReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try {cell = (await pauseScalar('left')) ?? await pause('rhs'); return cell;}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  for(const [type,value] of [['boolean',false],['string','0'],['string',''],['null',null]]){
    const nativeTape=[],labels=[]
    const pause=async(label)=>{labels.push(label);return label==='left'?value:7}
    const native=async(cell)=>{try{cell=(await pause('left'))??await pause('rhs');return cell}finally{nativeTape.push(cell)}}
    const expected={result:{kind:'return',value:await native(0)},observations:nativeTape}
    const first=startSteppedPauseFunction(plan,0)
    const typed={format:scalarReplyFormat,kind:'resolve',step:first.step,type,value}
    let next=resumeSteppedPauseFunction(plan,clone(first.checkpoint),typed)
    assert.deepEqual([first.label,...(next.kind==='pause'?[next.label]:[])],labels)
    if(value===null){
      assert.equal(next.label,'rhs')
      const bad=clone(next.checkpoint);bad.replies[0]={...typed,type:'boolean',value:false}
      assert.throws(()=>resumeSteppedPauseFunction(plan,bad,{kind:'resolve',step:next.step,value:7}),/Outside/)
      next=resumeSteppedPauseFunction(plan,clone(next.checkpoint),{kind:'resolve',step:next.step,value:7})
    }
    assert.deepEqual(next,expected)
  }
  const numeric=lowerPause('export async function run(cell){return 0 ?? await pause("no");}',options)
  assert.deepEqual(startSteppedPauseFunction(numeric,0),{result:{kind:'return',value:0},observations:[]})
  for(const expr of ['cell ?? 1 || 2','cell && 1 ?? 2','cell ?? 1 && 2','cell || 1 ?? 2'])
    assert.throws(()=>lowerPause('export async function run(cell){return '+expr+';}',options),/Outside/)
  const legal=lowerPause('export async function run(cell){return (cell || 1) ?? 2;}',options)
  assert.equal(startSteppedPauseFunction(legal,0).result.value,1)
})

test('optional own access distinguishes modeled undefined from defined null on replay', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const source="export async function run(cell){try{const a={score:null},b=a; observe(null?.score === undefined); observe(a?.missing === undefined); observe(b?.score === undefined); observe(b?.score === null); return a?.missing ?? await pause('fallback');}finally{observe(cell);}}"
  const options={functionPort:true,settledAwait:true}
  const plan=clone(lowerPause(source,options))
  const tape=[]
  const observe=v=>tape.push(v)
  const pause=async()=>9
  const native=async(cell)=>{
    try{const a={score:null},b=a;observe(null?.score===undefined);observe(a?.missing===undefined)
      observe(b?.score===undefined);observe(b?.score===null);return a?.missing??await pause()}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  let state=startExplicitState(plan,4)
  let checked=false
  for(let n=0;n<60;n++){
    if(state.frame.operands.some(v=>v?.kind==='portable-undefined')){
      const forged=clone(state)
      forged.frame.operands[forged.frame.operands.findIndex(v=>v?.kind==='portable-undefined')]=null
      assert.throws(()=>stepExplicitState(plan,forged),/Outside/)
      checked=true
    }
    const next=stepExplicitState(plan,clone(state))
    if(next.kind==='pause')break
    state=next.state
  }
  assert(checked)
  const edge=startSteppedPauseFunction(plan,4)
  assert.equal(edge.label,'fallback')
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{step:edge.step,kind:'resolve',value:9}),expected)
  for(const bad of ["a?.[await pause('dynamic')]",'a?.constructor','a?.score.deep.more'])
    assert.throws(()=>lowerPause(source.replace('a?.missing ??',bad+' ??'),options),/Outside/)
})

test('computed optional key awaits only for a present modeled receiver', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const present of [false,true]){
    const source="export async function run(cell){try{const a={score:cell},b=a; return "+
      (present?'b':'null')+"?.[(cell = cell + await pause('key')) < 10 ? 'score' : 'missing'] ?? 99;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const tape=[],labels=[]
    const pause=async label=>{labels.push(label);return 3}
    const observe=v=>tape.push(v)
    const native=async(cell)=>{
      try{const a={score:cell},b=present?a:null
        return b?.[(cell=cell+await pause('key'))<10?'score':'missing']??99}
      finally{observe(cell)}
    }
    const value=await native(4)
    let edge=startSteppedPauseFunction(plan,4)
    if(present){
      assert.deepEqual([edge.label],labels)
      assert.equal(edge.checkpoint.frame.optionalTarget,0)
      assert.deepEqual(edge.checkpoint.frame.operands,[4])
      const bad=clone(edge.checkpoint);bad.frame.optionalTarget=1
      const reply={kind:'resolve',step:edge.step,value:3}
      assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    } else {
      assert.deepEqual(labels,[])
      const initial=startExplicitState(plan,4)
      const forged=clone(initial);forged.replies=[{step:1,kind:'resolve',value:3}]
      assert.throws(()=>stepExplicitState(plan,forged),/Outside/)
      const changed=clone(plan)
      changed.instructions.find(([op])=>op==='optionalComputedStart')[2]--
      assert.throws(()=>startSteppedPauseFunction(changed,4),/Outside/)
    }
    assert.deepEqual(edge,{result:{kind:'return',value},observations:tape})
  }
})

test('nested optional chain differs from parentheses boundary and defined null field', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [expr,op] of [
    ['null?.link.score',()=>null?.link.score],
    ['(null?.link).score',()=>(null?.link).score],
    ['a?.score.deep',a=>a?.score.deep],
    ['a?.missing.deep',a=>a?.missing.deep],
    ['b?.link.score',(_,b)=>b?.link.score],
    ['(b?.link).score',(_,b)=>(b?.link).score],
  ]){
    const source="export async function run(cell){try{const a={score:null}, b={score:cell,link:a}, c=b; return "+expr+
      " ?? 7;}finally{observe(await pause('cleanup'));}}"
    const plan=clone(lowerPause(source,options))
    const a={score:null},b={score:4,link:a}
    let expected
    try{expected={kind:'return',value:op(a,b)??7}}catch(error){expected={kind:'throw',value:null,error:error.name}}
    const edge=startSteppedPauseFunction(plan,4)
    assert.equal(edge.label,'cleanup')
    assert.deepEqual(edge.checkpoint.pending,expected)
    const reply={step:edge.step,kind:'resolve',value:9}
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),{result:expected,observations:[9]})
    if(expected.kind==='throw'){
      const guarded=lowerPause(source.replace('}finally','}catch{return 88;}finally'),options)
      assert.deepEqual(startSteppedPauseFunction(guarded,4).checkpoint.pending,{kind:'return',value:88})
      const forged=clone(edge.checkpoint);delete forged.pending.error
      assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
    }
  }
})

test('paused finally loop jump can replace pending JS return or throw', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  for(const [abrupt,jump] of [['return','break'],['throw','continue']]){
    const source="export async function run(cell){try{while(cell < 2){cell = cell + 1; try{"+abrupt+
      " cell;}finally{observe(await pause('cleanup')); "+jump+";}} return cell + 10;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,{functionPort:true}))
    const tape=[],labels=[]
    const observe=v=>tape.push(v)
    const pause=async label=>{labels.push(label);return 20+labels.length}
    const native=async(cell)=>{
      try{while(cell<2){cell++
        try{if(abrupt==='return') return cell;throw cell}
        finally{observe(await pause('cleanup'));if(jump==='break')break;continue}
      }return cell+10}finally{observe(cell)}
    }
    const expected={result:{kind:'return',value:await native(0)},observations:tape}
    let a=startSteppedPauseFunction(plan,0),b=startPauseFunction(plan,0)
    for(const [i,label] of labels.entries()){
      assert.deepEqual([a.label,a.step],[label,b.step])
      assert.deepEqual(a.checkpoint.loopPending,{record:{kind:abrupt,value:i+1},target:null})
      const bad=clone(a.checkpoint);bad.loopPending.record.value=999
      const reply={kind:'resolve',step:a.step,value:21+i}
      assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
      a=resumeSteppedPauseFunction(plan,clone(a.checkpoint),reply)
      b=resumePauseFunction(plan,clone(b.checkpoint),reply)
    }
    assert.deepEqual(a,expected)
    assert.deepEqual(b,expected)
    const bad=clone(plan);bad.instructions.find(([op])=>op==='loopOverride')[1]++
    assert.throws(()=>startSteppedPauseFunction(bad,0),/Outside/)
    assert.throws(()=>startPauseFunction(bad,0),/Outside/)
  }
})

test('two escaped closures have independent captures and one aliased identity across pauses', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const make=x=>async v=>{x=x+v+await pause('delta');return x;}, a=make(cell),b=make(cell),c=a; observe(a===c); observe(a===b); observe(await a(1)); observe(await c(2)); return await b(3);}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  const tape=[],labels=[],values=[5,6,7]
  const observe=v=>tape.push(v)
  const pause=async label=>{labels.push(label);return values[labels.length-1]}
  const native=async(cell)=>{
    try{const make=x=>async v=>{x=x+v+await pause('delta');return x},a=make(cell),b=make(cell),c=a
      observe(a===c);observe(a===b);observe(await a(1));observe(await c(2));return await b(3)}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  let edge=startSteppedPauseFunction(plan,4)
  const distinct=new Set()
  for(const [i,value] of values.entries()){
    assert.equal(edge.label,labels[i])
    distinct.add(edge.step)
    const state=edge.checkpoint
    assert.deepEqual(state.closures.bindings,[0,1,0])
    assert.deepEqual(state.closures.cells.map(x=>x.value),[[4,4],[10,4],[18,4]][i])
    assert.deepEqual(state.frame.closureCall,{closure:i===2?1:0,environment:i===2?1:0,cell:i===2?1:0,base:[5,12,7][i]})
    const reply={step:edge.step,kind:'resolve',value}
    const forged=clone(state);forged.frame.closureCall.cell=1-forged.frame.closureCall.cell
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
    edge=resumeSteppedPauseFunction(plan,clone(state),reply)
  }
  assert.equal(distinct.size,3)
  assert.deepEqual(edge,expected)
  assert.deepEqual(expected,{result:{kind:'return',value:14},observations:[true,false,10,18,4]})
  for(const bad of [source.replace('return x','return v'),source.replace('c=a','c=make(cell)'),source.replace('return await b(3)','return a')])
    assert.throws(()=>lowerPause(bad,options),/Outside/)
})

test('two bounded for-let captures remain independent after the loop', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const f=[]; for(let i=0;i<2;i++){f.push(async v=>{i=i+v+await pause('delta');return i;});} observe(await f[0](1)); return await f[1](0);}finally{observe(cell);}}"
  const plan=clone(lowerPause(source,options))
  const tape=[],values=[2,3]
  const observe=v=>tape.push(v)
  let n=0
  const pause=async()=>values[n++]
  const native=async(cell)=>{
    try{const f=[];for(let i=0;i<2;i++){f.push(async v=>{i=i+v+await pause();return i})}
      observe(await f[0](1));return await f[1](0)}
    finally{observe(cell)}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const shared=async()=>{
    const f=[];let n=0
    for(var i=0;i<2;i++){f.push(async v=>{i=i+v+await Promise.resolve(values[n++]);return i})}
    return [await f[0](1),await f[1](0)]
  }
  assert.notDeepEqual(await shared(),[expected.observations[0],expected.result.value])
  let edge=startSteppedPauseFunction(plan,4)
  for(const [i,value] of values.entries()){
    assert.deepEqual(edge.checkpoint.closures.cells.map(x=>x.value),i===0?[0,1]:[3,1])
    assert.equal(edge.checkpoint.frame.closureCall.environment,i)
    const reply={step:edge.step,kind:'resolve',value}
    const bad=clone(edge.checkpoint);bad.closures.bindings[1]=0
    assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
    edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
  }
  assert.deepEqual(edge,expected)
  for(const bad of [source.replace('let i','var i'),source.replace('i<2','i<3'),source.replace('f[1](0)','f[2](0)')])
    assert.throws(()=>lowerPause(bad,options),/Outside/)
})

test('optional direct call captures callee before awaited argument or skips it on null', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const target of ['c','null','cell']){
    const prelude=target==='c'?"const make=x=>async v=>{x=x+v+await pause('body');return x;}, a=make(cell),b=make(cell),c=a;":""
    const source="export async function run(cell){try{"+prelude+"return (await "+target+
      "?.(cell=await pause('arg'))) ?? 99;}catch{observe(cell);return 77;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const labels=[],tape=[]
    const pause=async label=>{labels.push(label);return label==='arg'?2:3}
    const observe=v=>tape.push(v)
    const native=async(cell)=>{
      const make=x=>async v=>{x=x+v+await pause('body');return x},c=make(cell)
      const receiver=target==='c'?c:target==='cell'?cell:null
      try{return (await receiver?.(cell=await pause('arg')))??99}
      catch(error){assert(error instanceof TypeError);observe(cell);return 77}
      finally{observe(cell)}
    }
    const value=await native(4)
    let edge=startSteppedPauseFunction(plan,4)
    for(const label of labels){
      assert.equal(edge.label,label)
      const reply={step:edge.step,kind:'resolve',value:label==='arg'?2:3}
      if(target==='c'&&label==='arg'){
        assert.deepEqual(edge.checkpoint.frame.optionalCallee,{kind:'closure',id:0})
        const forged=clone(edge.checkpoint);forged.frame.optionalCallee.id=1
        assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
      }
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    }
    if(target==='null') assert.deepEqual(labels,[])
    if(target==='cell') assert.deepEqual(labels,['arg'])
    if(target==='c') assert.deepEqual(labels,['arg','body'])
    assert.deepEqual(edge,{result:{kind:'return',value},observations:tape})
  }
})

test('own member call retains this across a paused argument unlike extraction', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const extracted of [false,true]){
    const source="export async function run(cell){try{const a={score:cell,run:async function(v){return this.score+v;}},b=a,c=a.run; return await "+
      (extracted?'c':'b.run')+"(a.score=await pause('arg'));}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const tape=[]
    const observe=v=>tape.push(v)
    const pause=async()=>7
    const native=async(cell)=>{
      try {const a={score:cell,run:async function(v){return this.score+v}},b=a,c=a.run
        return extracted?await c(a.score=await pause()):await b.run(a.score=await pause())}
      finally{observe(cell)}
    }
    const expected=await native(4).then(value=>({kind:'return',value}),error=>({kind:'throw',value:null,error:error.name}))
    const edge=startSteppedPauseFunction(plan,4)
    assert.deepEqual(edge.checkpoint.frame.methodTarget,{id:0,receiver:extracted?null:0})
    assert.equal(edge.checkpoint.heap.objects[0].value,4)
    const reply={step:edge.step,kind:'resolve',value:7}
    const bad=clone(edge.checkpoint);bad.frame.methodTarget.receiver=extracted?0:null
    assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),{result:expected,observations:tape})
    if(extracted){
      const guarded=lowerPause(source.replace('}finally','}catch{return 77;}finally'),options)
      const first=startSteppedPauseFunction(guarded,4)
      assert.deepEqual(resumeSteppedPauseFunction(guarded,first.checkpoint,{...reply,step:first.step}),
        {result:{kind:'return',value:77},observations:[4]})
    }
  }
})

test('scoped lexical TDZ and const errors remain distinct across paused evaluation', async () => {
  const {scalarReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [block,caseName] of [
    ["await pause('before'); observe(cell); let cell=7;",'tdz'],
    ["const cell=7; cell=await pause('rhs');",'const'],
    ["let cell=await pauseScalar('init'); observe(cell);",'let'],
  ]){
    const source="export async function run(cell){try{{"+block+"}return cell;}catch{observe(cell);return 99;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const tape=[],labels=[]
    const pause=async label=>{labels.push(label);return label==='init'?null:8}
    const observe=v=>tape.push(v)
    const native=async(cell)=>{
      try{
        if(caseName==='tdz'){await pause('before');observe(cell);let cell=7}
        if(caseName==='let'){let cell=await pause('init');observe(cell)}
        return cell
      }catch(error){
        assert.equal(error.name,caseName==='tdz'?'ReferenceError':'TypeError')
        observe(cell);return 99
      }finally{observe(cell)}
    }
    let result
    if(caseName==='const'){
      const {execFileSync}=await import('node:child_process')
      const {fileURLToPath}=await import('node:url')
      const control=JSON.parse(execFileSync('node',[fileURLToPath(new URL('./portable-native-const-control.mjs',import.meta.url))],
        {encoding:'utf8',timeout:2000,maxBuffer:2048}))
      tape.push(...control.tape)
      labels.push(...control.labels)
      result=control.value
    } else result=await native(4)
    const expected={result:{kind:'return',value:result},observations:tape}
    const edge=startSteppedPauseFunction(plan,4)
    assert.deepEqual(labels,[edge.label])
    assert.deepEqual(edge.checkpoint.frame.lexical,caseName==='const'?{kind:'const',initialized:true,value:7}:{kind:'let',initialized:false})
    const reply=caseName==='let'?{format:scalarReplyFormat,kind:'resolve',step:edge.step,type:'null',value:null}:
      {kind:'resolve',step:edge.step,value:8}
    const forged=clone(edge.checkpoint);forged.frame.lexical={kind:'let',initialized:true,value:null}
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
  }
})

test('bounded object destructuring reads in order and defaults only on missing own values', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const mutate of [false,true]){
    const source="export async function run(cell){try{const a={score:null},b=a; ({missing:cell="+
      (mutate?"(b.score=await pause('missing'))":"await pause('missing')")+
      ",score:cell=await pause('must-skip')}=a); return cell;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const labels=[],tape=[]
    const pause=async label=>{labels.push(label);return 9}
    const observe=v=>tape.push(v)
    const native=async(cell)=>{
      try{const a={score:null},b=a
        if(mutate)({missing:cell=(b.score=await pause('missing')),score:cell=await pause('must-skip')}=a)
        else ({missing:cell=await pause('missing'),score:cell=await pause('must-skip')}=a)
        return cell
      }finally{observe(cell)}
    }
    const expected={result:{kind:'return',value:await native(4)},observations:tape}
    assert.deepEqual(labels,['missing'])
    const edge=startSteppedPauseFunction(plan,4)
    assert.equal(edge.label,'missing')
    assert.deepEqual(edge.checkpoint.cells,{entry:4})
    const reply={step:edge.step,kind:'resolve',value:9}
    const bad=clone(edge.checkpoint);bad.heap.objects[0].value=5
    assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),expected)
    for(const excluded of [source.replace('missing:cell','...cell, missing:cell'),source.replace('score:cell','["score"]:cell'),
      source.replace('score:cell','constructor:cell')])
      assert.throws(()=>lowerPause(excluded,options),/Outside/)
  }
})

test('object rest copies after paused defaults and preserves only shallow reference identity', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const excludeScore of [false,true]){
    const source="export async function run(cell){try{const a={score:cell},b={score:cell,link:a},c=b; let r; ({missing:cell=(b.score=await pause('default')),"+
      (excludeScore?"score:cell=await pause('skip'),":"")+"...r}=b); observe('score' in r); observe(r.link===a); b.score=99; await pause('after'); return "+
      (excludeScore?"cell":"r.score")+";}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const tape=[],labels=[]
    const observe=v=>tape.push(v)
    const pause=async label=>{labels.push(label);return label==='default'?7:8}
    const native=async(cell)=>{
      try{const a={score:cell},b={score:cell,link:a};let r
        if(excludeScore)({missing:cell=(b.score=await pause('default')),score:cell=await pause('skip'),...r}=b)
        else ({missing:cell=(b.score=await pause('default')),...r}=b)
        observe('score' in r);observe(r.link===a);b.score=99;await pause('after')
        return excludeScore?cell:r.score
      }finally{observe(cell)}
    }
    const expected={result:{kind:'return',value:await native(4)},observations:tape}
    const first=startSteppedPauseFunction(plan,4)
    assert.equal(first.label,labels[0])
    assert.equal(first.checkpoint.heap.rest,undefined)
    const after=resumeSteppedPauseFunction(plan,clone(first.checkpoint),{step:first.step,kind:'resolve',value:7})
    assert.equal(after.label,labels[1])
    assert.deepEqual(after.checkpoint.heap.rest.properties,excludeScore?[{key:'link',reference:0}]:
      [{key:'score',value:7},{key:'link',reference:0}])
    const reply={step:after.step,kind:'resolve',value:8}
    const forged=clone(after.checkpoint)
    forged.heap.rest.properties.at(-1).reference=1
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(after.checkpoint),reply),expected)
  }
})

test('array destructuring advances elisions and reads later slots after paused defaults', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const mode of ['hole','elision','null']){
    const pattern=mode==='hole'?"[cell=(b[1]=await pause('first')),cell=await pause('skip')]":
      mode==='elision'?"[,cell=await pause('second')]":"[cell=await pause('skip')]"
    const remove=mode==='hole'?'delete a[0];':mode==='elision'?'delete a[1];':''
    const source='export async function run(cell){try{const a=[null,cell],b=a;'+remove+
      '('+pattern+'=b);return cell;}finally{observe(cell);}}'
    const plan=clone(lowerPause(source,options))
    const labels=[],tape=[]
    const pause=async label=>{labels.push(label);return 8}
    const observe=v=>tape.push(v)
    const native=async(cell)=>{
      try{const a=[null,cell],b=a
        if(mode==='hole'){delete a[0];([cell=(b[1]=await pause('first')),cell=await pause('skip')]=b)}
        else if(mode==='elision'){delete a[1];([,cell=await pause('second')]=b)}
        else ([cell=await pause('skip')]=b)
        return cell
      }finally{observe(cell)}
    }
    const expected={result:{kind:'return',value:await native(4)},observations:tape}
    let edge=startSteppedPauseFunction(plan,4)
    if(labels.length){
      assert.equal(edge.label,labels[0])
      assert.deepEqual(edge.checkpoint.frame.arrayIterator,{id:0,index:mode==='hole'?1:2,done:false})
      const reply={step:edge.step,kind:'resolve',value:8}
      const bad=clone(edge.checkpoint);bad.frame.arrayIterator.index=0
      assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    }
    assert.deepEqual(edge,expected)
  }
  const rest="export async function run(cell){try{const a=[cell],b=a; ([...cell]=a);return cell;}finally{observe(cell);}}"
  assert.throws(()=>lowerPause(rest,options),/Outside/)
})

test('array rest drains live slots and turns source holes into own undefined values', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  const source="export async function run(cell){try{const a=[null,cell,8],b=a; let r; delete b[0]; delete b[2]; ([cell=(b[1]=await pause('fill')),...r]=a); observe(1 in r); return r[0];}finally{observe(await pause('cleanup'));}}"
  const plan=clone(lowerPause(source,options))
  const tape=[],labels=[]
  const observe=v=>tape.push(v)
  const pause=async label=>{labels.push(label);return label==='fill'?7:9}
  const native=async(cell)=>{
    try{const a=[null,cell,8],b=a;let r;delete b[0];delete b[2]
      ;([cell=(b[1]=await pause('fill')),...r]=a)
      observe(1 in r);return r[0]
    }finally{observe(await pause('cleanup'))}
  }
  const expected={result:{kind:'return',value:await native(4)},observations:tape}
  const first=startSteppedPauseFunction(plan,4)
  assert.equal(first.label,labels[0])
  assert.equal(first.checkpoint.frame.arrayIterator.index,1)
  assert.equal(first.checkpoint.heap.arrayRest,undefined)
  const after=resumeSteppedPauseFunction(plan,clone(first.checkpoint),{step:first.step,kind:'resolve',value:7})
  assert.equal(after.label,labels[1])
  assert.deepEqual(after.checkpoint.heap.arrayRest.entries,[7,{kind:'portable-undefined'}])
  const reply={step:after.step,kind:'resolve',value:9}
  const forged=clone(after.checkpoint);forged.heap.arrayRest.entries[1]=null
  assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
  assert.deepEqual(resumeSteppedPauseFunction(plan,clone(after.checkpoint),reply),expected)
  const hasUndefined=lowerPause(source.replace('return r[0]','return r[1] === undefined'),options)
  const a=startSteppedPauseFunction(hasUndefined,4)
  const b=resumeSteppedPauseFunction(hasUndefined,a.checkpoint,{step:a.step,kind:'resolve',value:7})
  assert.deepEqual(b.checkpoint.pending,{kind:'return',value:true})
})

test('authored custom iterator closes early, preserves abrupt initializer, and skips close when exhausted', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [limit,closeThrows,reject] of [[1,false,false],[1,true,false],[1,true,true],[0,true,false]]){
    const source="export async function run(cell){try{let i=0; const iter={ [Symbol.iterator](){return this;}, next(){return i++ < "+
      limit+" ? {done:false,value:undefined} : {done:true};}, return(){observe(42);"+
      (closeThrows?'throw 7;':'return {};')+"}}; ([cell=await pause('default')]=iter); return cell;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const tape=[]
    const observe=v=>tape.push(v)
    const pause=async()=>{if(reject)throw 'initializer';return 8}
    const native=async(cell)=>{
      try{let i=0;const iter={ [Symbol.iterator](){return this}, next(){return i++<limit?{done:false,value:undefined}:{done:true}},
        return(){observe(42);if(closeThrows)throw 7;return {}}}
        ;([cell=await pause()]=iter);return cell
      }finally{observe(cell)}
    }
    const expected=await native(4).then(value=>({kind:'return',value}),value=>({kind:'throw',value}))
    const edge=startSteppedPauseFunction(plan,4)
    assert.equal(edge.label,'default')
    assert.equal(edge.checkpoint.frame.customIterator.done,limit===0)
    const reply={step:edge.step,kind:reject?'reject':'resolve',value:reject?'initializer':8}
    const forged=clone(edge.checkpoint);forged.frame.customIterator.done=!forged.frame.customIterator.done
    assert.throws(()=>resumeSteppedPauseFunction(plan,forged,reply),/Outside/)
    assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply),{result:expected,observations:tape})
    assert.throws(()=>lowerPause(source.replace('return this','returnthis'),options),/Outside/)
    assert.throws(()=>lowerPause(source.replace('observe(42)','pause(42)'),options),/Outside/)
  }
})

test('bounded for-of closes on break and throw but not continue to exhaustion', async () => {
  const {startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
  const options={functionPort:true,settledAwait:true}
  for(const [jump,closeThrows] of [['break',false],['break',true],['continue',true],['throw',true]]){
    const source="export async function run(cell){try{let i=0; const iter={ [Symbol.iterator](){return this;}, next(){return i++ < 2 ? {done:false,value:3} : {done:true};}, return(){observe(42);"+
      (closeThrows?'throw 7;':'return {};')+"}}; for(const v of iter){observe(v);cell=await pause('body');"+jump+
      (jump==='throw'?' cell;':';')+"}return cell;}finally{observe(cell);}}"
    const plan=clone(lowerPause(source,options))
    const tape=[],labels=[]
    const observe=v=>tape.push(v)
    const pause=async label=>{labels.push(label);return 8}
    const native=async(cell)=>{
      try{let i=0;const iter={ [Symbol.iterator](){return this}, next(){return i++<2?{done:false,value:3}:{done:true}},
        return(){observe(42);if(closeThrows)throw 7;return {}}}
        for(const v of iter){observe(v);cell=await pause('body');if(jump==='break')break;if(jump==='throw')throw cell;continue}
        return cell
      }finally{observe(cell)}
    }
    const expected=await native(4).then(value=>({kind:'return',value}),value=>({kind:'throw',value}))
    let edge=startSteppedPauseFunction(plan,4)
    let previous
    for(const [i,label] of labels.entries()){
      assert.equal(edge.label,label)
      assert.deepEqual([edge.checkpoint.frame.customIterator.index,edge.checkpoint.frame.customIterator.done,
        edge.checkpoint.frame.customIterator.closed],[i+1,false,false])
      const reply={step:edge.step,kind:'resolve',value:8}
      if(previous!==undefined)assert.throws(()=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{...reply,step:previous}),/Outside/)
      previous=edge.step
      const bad=clone(edge.checkpoint);bad.frame.customIterator.closed=true
      assert.throws(()=>resumeSteppedPauseFunction(plan,bad,reply),/Outside/)
      edge=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),reply)
    }
    assert.deepEqual(edge,{result:expected,observations:tape})
  }
})

test('one versioned typed scalar reply serves both operands of common nullish execution',async()=>{
 const {valueReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
 const opts={functionPort:true,settledAwait:true}
 const source="export async function run(cell){try{cell=(await pauseValue('left')) ?? ((await pauseValue('right')) ?? 7);return cell;}finally{observe(cell);}}"
 const plan=clone(lowerPause(source,opts))
 const undefinedTag={kind:'undefined'}
 const operands=[['boolean',false],['boolean',true],['string',''],['string','hello 🌍'],['null',null],['undefined',undefinedTag]]
 for(const left of operands)for(const right of operands){
  const visits=[],observations=[]
  const used=([type,value])=>type==='undefined'?undefined:value
  const pause=async id=>{visits.push(id);return used(id==='left'?left:right)}
  const native=async()=>{let cell=0;try{cell=(await pause('left'))??((await pause('right'))??7);return cell}finally{observations.push(cell)}}
  const expected={result:{kind:'return',value:await native()},observations}
  const reply=(edge,[type,value])=>{
   assert.equal(edge.replyFormat,'portable-scalar-reply/2');assert.equal(edge.replyFormat,valueReplyFormat)
   return {format:valueReplyFormat,kind:'resolve',step:edge.step,type,value}
  }
  const first=startSteppedPauseFunction(plan,0)
  const labels=[first.label]
  let end=resumeSteppedPauseFunction(plan,clone(first.checkpoint),reply(first,left))
  if(end.kind==='pause'){
   labels.push(end.label)
   end=resumeSteppedPauseFunction(plan,clone(end.checkpoint),reply(end,right))
  }
  assert.deepEqual(labels,visits)
  assert.deepEqual(end,expected)
 }
 const first=startSteppedPauseFunction(plan,0)
 const resume=value=>resumeSteppedPauseFunction(plan,clone(first.checkpoint),
   {format:valueReplyFormat,kind:'resolve',step:first.step,type:'undefined',value})
 assert.throws(()=>resume(undefined),/Outside/)
 assert.throws(()=>resume(null),/Outside/)
 assert.throws(()=>resume({kind:'undefined',extra:true}),/Outside/)
 let getterRan=false
 assert.throws(()=>resume({get kind(){getterRan=true;return 'undefined'}}),/Outside/)
 assert.equal(getterRan,false)
 const eq=clone(lowerPause("export async function run(cell){return (await pauseValue('inspect'))===undefined;}",opts))
 const edge=startSteppedPauseFunction(eq,0)
 const reply={format:valueReplyFormat,kind:'resolve',step:edge.step,type:'undefined',value:undefinedTag}
 assert.equal(resumeSteppedPauseFunction(eq,clone(edge.checkpoint),reply).result.value,true)
 assert.equal(resumeSteppedPauseFunction(eq,clone(edge.checkpoint),{...reply,type:'null',value:null}).result.value,false)
})

test('typed Boolean branches return the original operand and request RHS only on the selected path',async()=>{
 const {valueReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
 const opts={functionPort:true,settledAwait:true}
 const cases=[['boolean',false],['boolean',true],['number',0],['number',-7],['string',''],['string','0'],['null',null]]
 for(const op of ['||','&&']){
  const plan=clone(lowerPause("export async function run(cell){try{cell=(await pauseValue('lhs')) "+op+
    " (await pauseValue('rhs'));return cell;}finally{observe(cell);}}",opts))
  for(const left of cases)for(const right of cases){
   const labels=[],observations=[]
   const nativePause=async label=>{labels.push(label);return (label==='lhs'?left:right)[1]}
   const native=async cell=>{try{
    cell=op==='||'?(await nativePause('lhs'))||(await nativePause('rhs')):
      (await nativePause('lhs'))&&(await nativePause('rhs'))
    return cell
   }finally{observations.push(cell)}}
   const expected={result:{kind:'return',value:await native(0)},observations}
   const visits=[]
   const deliver=(edge,[type,value])=>{
     assert.equal(edge.replyFormat,valueReplyFormat)
     visits.push(edge.label)
     return resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{format:valueReplyFormat,kind:'resolve',step:edge.step,type,value})
   }
   const first=startSteppedPauseFunction(plan,0)
   let result=deliver(first,left)
   if(result.kind==='pause')result=deliver(result,right)
   assert.deepEqual(visits,labels)
   assert.deepEqual(result,expected)
  }
  const first=startSteppedPauseFunction(plan,0)
  for(const value of [-0,NaN,Infinity,1.1,'0'])
   assert.throws(()=>resumeSteppedPauseFunction(plan,clone(first.checkpoint),
     {format:valueReplyFormat,kind:'resolve',step:first.step,type:'number',value}),/Outside/)
 }
})

test('exact scalar reply v3 retains special Numbers and evaluates native branch truthiness',async()=>{
 const {exactValueReplyFormat,valueReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
 const format='portable-scalar-reply/3'
 assert.equal(exactValueReplyFormat,format)
 const tag=value=>({kind:'number-special',value})
 const rows=[
  ['number-special',tag('negative-zero'),-0],['number-special',tag('nan'),NaN],
  ['number-special',tag('positive-infinity'),Infinity],['number-special',tag('negative-infinity'),-Infinity],
  ['number',0,0],['boolean',false,false],['null',null,null],['string','zero','zero'],
 ]
 const encode=v=>Object.is(v,-0)?tag('negative-zero'):Number.isNaN(v)?tag('nan'):
   v===Infinity?tag('positive-infinity'):v===-Infinity?tag('negative-infinity'):v
 const opts={functionPort:true,settledAwait:true}
 for(const op of ['||','&&','??']){
  const plan=clone(lowerPause("export async function run(cell){try{cell=(await pauseExactValue('left')) "+op+
    " (await pauseExactValue('right')); observe(cell);await pause('tail'); return cell;}finally{observe(cell);}}",opts))
  for(const left of rows)for(const right of rows){
   const nativeLabels=[]
   const nativePause=async label=>{nativeLabels.push(label);return (label==='left'?left:right)[2]}
   const result=op==='||'?(await nativePause('left'))||(await nativePause('right')):
     op==='&&'?(await nativePause('left'))&&(await nativePause('right')):(await nativePause('left'))??(await nativePause('right'))
   const observed=[]
   const deliver=(edge,[type,value])=>{
    assert.equal(edge.replyFormat,format)
    observed.push(edge.label)
    return resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{format,kind:'resolve',step:edge.step,type,value})
   }
   let edge=deliver(startSteppedPauseFunction(plan,0),left)
   if(edge.label==='right')edge=deliver(edge,right)
   assert.equal(edge.label,'tail')
   assert.deepEqual(observed,nativeLabels)
   assert.deepEqual(edge.checkpoint.tape,[encode(result)])
   const done=resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{kind:'resolve',step:edge.step,value:0})
   assert.deepEqual(done,{result:{kind:'return',value:encode(result)},observations:[encode(result),encode(result)]})
  }
 }
 const plan=clone(lowerPause("export async function run(cell){return await pauseExactValue('x');}",opts))
 const edge=startSteppedPauseFunction(plan,0)
 const deliver=(type,value)=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{format,kind:'resolve',step:edge.step,type,value})
 for(const value of ['nan',NaN,{kind:'number-special',value:'NaN'},{...tag('nan'),extra:true}])
   assert.throws(()=>deliver('number-special',value),/Outside/)
 for(const value of [NaN,-0,Infinity,-Infinity])assert.throws(()=>deliver('number',value),/Outside/)
 let read=false
 assert.throws(()=>deliver('number-special',{kind:'number-special',get value(){read=true;return 'nan'}}),/Outside/)
 assert.equal(read,false)
 const v2=clone(lowerPause("export async function run(cell){return await pauseValue('x');}",opts))
 const old=startSteppedPauseFunction(v2,0)
 assert.throws(()=>resumeSteppedPauseFunction(v2,old.checkpoint,{format:valueReplyFormat,kind:'resolve',step:old.step,type:'number-special',value:tag('nan')}),/Outside/)
})

test('interned Number tag identity is not ECMAScript strict numeric equality',async()=>{
 const {exactValueReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
 const plan=clone(lowerPause("export async function run(cell){return (await pauseExactValue('a')) === (await pauseExactValue('b'));}",
   {functionPort:true,settledAwait:true}))
 const send=(edge,type,value)=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),
   {format:exactValueReplyFormat,kind:'resolve',step:edge.step,type,value})
 const tag=value=>({kind:'number-special',value})
 for(const [first,secondType,second,expected] of [['nan','number-special',tag('nan'),false],['negative-zero','number',0,true]]){
  const edge=send(startSteppedPauseFunction(plan,0),'number-special',tag(first))
  assert.equal(send(edge,secondType,second).result.value,expected)
 }
})

test('typed BigInt scalar retains exact decimal operand without Number coercion',async()=>{
 const {bigIntValueReplyFormat,exactValueReplyFormat,startSteppedPauseFunction,resumeSteppedPauseFunction}=await import('./portable-step-state.mjs')
 const format='portable-scalar-reply/4'
 assert.equal(bigIntValueReplyFormat,format)
 const opts={functionPort:true,settledAwait:true}
 const tag=value=>({kind:'bigint',value})
 const rows=[['bigint',tag('0'),0n],['bigint',tag('9007199254740993'),9007199254740993n],
   ['bigint',tag('-9007199254740993'),-9007199254740993n],['number',0,0],['boolean',false,false],['null',null,null]]
 const encode=value=>typeof value==='bigint'?tag(String(value)):value
 const deliver=(plan,edge,type,value)=>resumeSteppedPauseFunction(plan,clone(edge.checkpoint),
  {format,kind:'resolve',step:edge.step,type,value})
 for(const op of ['&&','||','??','===']){
  const plan=clone(lowerPause("export async function run(cell){try{cell=(await pauseBigIntValue('a')) "+op+
    " (await pauseBigIntValue('b'));await pause('tail');return cell;}finally{observe(cell);}}",opts))
  for(const left of rows)for(const right of rows){
   const labels=[]
   const pause=async name=>{labels.push(name);return (name==='a'?left:right)[2]}
   const expected=op==='&&'?(await pause('a'))&&(await pause('b')):op==='||'?(await pause('a'))||(await pause('b')):
     op==='??'?(await pause('a'))??(await pause('b')):(await pause('a'))===(await pause('b'))
   const seen=[]
   const send=(edge,[type,value])=>{assert.equal(edge.replyFormat,format);seen.push(edge.label);return deliver(plan,edge,type,value)}
   let edge=send(startSteppedPauseFunction(plan,0),left)
   if(edge.label==='b')edge=send(edge,right)
   assert.deepEqual(labels,seen)
   assert.equal(edge.label,'tail')
   assert.deepEqual(resumeSteppedPauseFunction(plan,clone(edge.checkpoint),{kind:'resolve',step:edge.step,value:0}),
     {result:{kind:'return',value:encode(expected)},observations:[encode(expected)]})
  }
 }
 const one=clone(lowerPause("export async function run(cell){return await pauseBigIntValue('a');}",opts))
 const start=startSteppedPauseFunction(one,0)
 const special={kind:'number-special',value:'negative-zero'}
 assert.deepEqual(deliver(one,start,'number-special',special).result.value,special)
 let touched=false
 assert.throws(()=>deliver(one,start,'bigint',{kind:'bigint',get value(){touched=true;return '1'}}),/Outside/)
 assert.equal(touched,false)
 for(const bad of [0n,0,'0',tag('-0'),tag('+1'),tag('01'),tag('1e9'),tag('1'.repeat(49)),{...tag('1'),extra:true}])
   assert.throws(()=>deliver(one,start,'bigint',bad),/Outside/)
 const old=clone(lowerPause("export async function run(cell){return await pauseExactValue('a');}",opts))
 const older=startSteppedPauseFunction(old,0)
 assert.throws(()=>resumeSteppedPauseFunction(old,older.checkpoint,
  {format:exactValueReplyFormat,kind:'resolve',step:older.step,type:'bigint',value:tag('0')}),/Outside/)
 const arithmetic=clone(lowerPause("export async function run(cell){return (await pauseBigIntValue('a'))+1;}",opts))
 assert.throws(()=>deliver(arithmetic,startSteppedPauseFunction(arithmetic,0),'bigint',tag('1')),/Outside/)
})
