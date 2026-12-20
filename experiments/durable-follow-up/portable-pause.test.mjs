import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lowerPause, startPause, resumePause } from './portable-pause.mjs'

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
