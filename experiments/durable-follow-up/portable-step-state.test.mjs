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
