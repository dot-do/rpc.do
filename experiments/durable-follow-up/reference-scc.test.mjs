import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { referenceScc, createSccTransitionStepper } from './reference-scc.mjs'

const rec = (id, requests, ...body) => ({ id, requests, body })
const obs = (value) => ['observe', value]
function sample(width, chord, success) {
  const selected = chord ? width - 1 : 0
  const watcher = width > 2 ? 'm2' : 'm1'
  return [
    rec('entry', ['m0', 'watcher', 'sibling'], obs(chord ? 0 : 8)),
    ...Array.from({ length: width }, (_, i) => rec('m' + i,
      [...(chord && i === 2 ? ['m0'] : []), 'm' + ((i + 1) % width)],
      obs(i), ...(i === selected ? [['await', success], obs(8)] : []))),
    rec('watcher', [watcher], obs(width > 2 ? 2 : 1)),
    rec('sibling', [], obs(9)),
  ]
}
const nativePath = fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url))
function native(fixture) {
  return JSON.parse(execFileSync('node', ['--max-old-space-size=32', nativePath, fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
}
function observed({ status, trace }) { return { status, observed: trace.map(([, x]) => x) } }

test('reference DFS/lowlink and async parent transitions match native chord controls', () => {
  for (const success of [true, false]) {
    const result = referenceScc('entry', sample(4, true, success))
    assert.deepEqual(observed(result), native(success ? 'chord-ok' : 'chord-reject'))
    assert.deepEqual(result.transitions.filter(([tag]) => tag === 'parent'), [
      ['parent', 'm3', 'm2'], ['parent', 'm2', 'm1'], ['parent', 'm1', 'm0'],
      ['parent', 'm0', 'entry'], ['parent', 'm0', 'watcher'], ['parent', 'watcher', 'entry'],
    ])
    assert.deepEqual(result.records.filter(({ id }) => /^m\d/.test(id)).map(({ root }) => root),
      ['m0', 'm0', 'm0', 'm0'])
    assert.deepEqual(result.transitions.filter(([tag]) => tag === 'release').map(([, id]) => id),
      success ? ['m2', 'm1', 'm0', 'watcher', 'entry'] : [])
  }
})

test('reference compares against native ring fixtures and bounded pair ordering', () => {
  assert.deepEqual(observed(referenceScc('entry', sample(4, false, true))), native('four'))
  assert.deepEqual(observed(referenceScc('entry', sample(5, false, false))), native('five'))
  assert.deepEqual(observed(referenceScc('entry', sample(2, false, true))),
    { status: 'ok', observed: [1, 0, 9, 8, 1, 8] })
  const source = sample(4, true, true)
  source.find(({ id }) => id === 'watcher').body.push(['native', 1])
  assert.throws(() => referenceScc('entry', source), /Invalid reference operation/)
})

test('addressed replies cannot reuse an earlier occurrence or consume a hidden continuation', () => {
  const machine = createSccTransitionStepper('parent', [
    rec('parent', ['child'], obs(0)),
    rec('child', [], obs(1), ['await', true], obs(2), ['await', true], obs(3)),
  ], undefined, true, true)
  machine.step()
  const reply = (owner, occurrence) => ({ owner, occurrence, fulfilled: true })
  assert.equal(machine.step(reply('child', 1)).job.occurrence, 1)
  const pending = machine.snapshot()
  assert.deepEqual(pending.queue.map(({ url, occurrence }) => [url, occurrence]), [['child', 2]])
  assert.throws(() => machine.step(reply('child', 1)), /occurrence mismatch/)
  assert.throws(() => machine.step(reply('parent', 2)), /inactive await owner/)
  assert.deepEqual(machine.snapshot(), pending)
  assert.equal(machine.step(reply('child', 2)).job.occurrence, 2)
  assert.equal(machine.step().job.kind, 'settle')
  assert.deepEqual(machine.result().trace, [['child', 1], ['child', 2], ['child', 3], ['parent', 0]])
})

test('pending host deliveries refuse busy, stale, duplicate, and inactive handles without advancing', () => {
  const machine = createSccTransitionStepper('parent', [
    rec('parent', ['child'], obs(0)),
    rec('child', [], ['promise-pending-race-await'], obs(1)),
  ], undefined, true)
  const reply = { owner: 'child', occurrence: 1, inputIndex: 1, fulfilled: true, value: 7 }
  const rejectsWithoutTransition = (input, error) => {
    const before = machine.snapshot()
    assert.throws(() => machine.deliverPendingInput(input), error)
    assert.deepEqual(machine.snapshot(), before)
  }
  rejectsWithoutTransition(reply, /inactive or busy/)
  machine.step()
  rejectsWithoutTransition({ ...reply, owner: 'parent' }, /inactive or busy/)
  rejectsWithoutTransition({ ...reply, occurrence: 2 }, /occurrence mismatch/)
  machine.deliverPendingInput(reply)
  rejectsWithoutTransition({ ...reply, inputIndex: 0 }, /inactive or busy/)
  while (machine.step()) {}
  rejectsWithoutTransition(reply, /duplicate pending input/)
  assert.throws(() => machine.result(), /pending inputs/)
  machine.deliverPendingInput({ ...reply, inputIndex: 0 })
  assert.equal(machine.step().job.kind, 'pending-input-reaction')
  assert.deepEqual(machine.result().trace, [['child', 1], ['parent', 0]])
})
