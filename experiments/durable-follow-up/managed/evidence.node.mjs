import assert from 'node:assert/strict'
import test from 'node:test'
import { replay } from './evidence.mjs'
import { program } from './program.mjs'

const id = 'A7'
const key = 'R4'
const rev = 'follow-up@1'
const input = {
  id: 'O7',
  revision: 1,
  note: "We're frozen through 2027. Please pick this up on 17 January 2028.",
}
const model = 'model@1'
const attempt = 'North/A7/ai.reconnectRequest#1/1'
const decision = { attempt, model, cost: 1, confidence: 0.93, evidence: input.note }
const judgment = { ...decision, decision: 'dated', day: '2028-01-17' }
const judgedAt = Date.parse('2026-12-19T09:00:00Z')
const due = Date.parse('2028-01-17T09:00:00Z')
const hop = Date.parse('2027-12-19T09:00:00Z')
const timer = (at) => ({ key, at, wake: 'North/A7/until#1/1/' + at })
const wakes = [hop, due].map((at) => ({ ...timer(at), accepted: at }))
const base = { id, key, rev, artifact: program(), input, model, attempt, judgedAt, wakes: [] }
const waiting = { ...base, judgment, due, state: 'waiting', wait: timer(hop) }
const observation = { id: 'O7', revision: 2, closed: false, contactAllowed: true, owner: 'Jo' }
const dated = { ...base, judgment, due, wakes, observation }
const action = {
  ...dated,
  state: 'task',
  receipt: 'reconnect/O7/R4',
  effect: 'North/A7/tasks.findOrCreate#1/1',
}
const task = { id: action.receipt, action: id, opportunity: 'O7', assignee: 'Jo', evidence: input.note }

test('replay verifies the original outcome without changing either record', () => {
  const before = structuredClone([action, task])
  assert.deepEqual(replay(action, task), { state: 'task', id, rev })
  assert.deepEqual(replay(action, task, { reader: false }), { state: 'missing-reader', id, rev })
  assert.deepEqual([action, task], before)
})

test('missing evidence is inconclusive, including missing closing observation and receipt', () => {
  for (const field of ['input', 'judgment', 'judgedAt', 'wakes', 'receipt', 'observation', 'effect'])
    assert.equal(replay({ ...action, [field]: undefined }, task).state, 'inconclusive')
  assert.equal(replay(action).state, 'inconclusive')
  assert.equal(replay({ ...dated, state: 'suppressed', observation: null }).state, 'inconclusive')
  assert.equal(replay({ ...action, wakes: wakes.slice(0, 1) }, task).state, 'inconclusive')
})

test('substituted judgment, Program, observation and task evidence contradict the record', () => {
  for (const patch of [
    { artifact: program('follow-up@2') },
    { model: 'model@2' },
    { attempt: 'North/A8/ai.reconnectRequest#1/1' },
    { judgment: { ...judgment, cost: 2 } },
    { judgment: { ...judgment, evidence: 'other note' } },
    { due: due + 1 },
    { observation: { ...observation, closed: true } },
    { receipt: 'other' },
  ])
    assert.equal(replay({ ...action, ...patch }, task).state, 'contradiction')
  for (const field of Object.keys(task))
    assert.equal(replay(action, { ...task, [field]: 'other' }).state, 'contradiction')
})

test('a closed opportunity or opt-out explains suppression and excludes a task', () => {
  for (const patch of [{ closed: true }, { contactAllowed: false }]) {
    const suppressed = { ...dated, state: 'suppressed', observation: { ...observation, ...patch } }
    assert.equal(replay(suppressed).state, 'suppressed')
    assert.equal(replay(suppressed, task).state, 'contradiction')
  }
  assert.equal(replay({ ...dated, state: 'suppressed' }).state, 'contradiction')
})

test('a waiting Action requires the next obligation, and one late delivery can reach the deadline', () => {
  assert.equal(replay(waiting).state, 'waiting')
  assert.equal(replay({ ...waiting, wait: undefined }).state, 'inconclusive')
  assert.equal(replay({ ...waiting, wakes: [wakes[0]], wait: timer(due) }).state, 'waiting')
  assert.equal(replay({ ...action, wakes: [{ ...timer(hop), accepted: due }] }, task).state, 'task')
  for (const invalid of [
    [...wakes, wakes[1]],
    [{ ...wakes[0], key: 'R5' }],
    [{ ...wakes[0], accepted: hop - 1 }],
  ])
    assert.equal(replay({ ...action, wakes: invalid }, task).state, 'contradiction')
})

test('the first timer is measured from the original judgment and shortened at the deadline', () => {
  assert.equal(replay({ ...waiting, wait: timer(due) }).state, 'contradiction')
  assert.equal(replay({ ...waiting, judgedAt: hop, wait: timer(due) }).state, 'waiting')
  assert.equal(replay({ ...action, judgedAt: judgedAt + 1 }, task).state, 'contradiction')
  assert.equal(replay({ ...action, judgedAt: hop, wakes: [wakes[1]] }, task).state, 'task')
})

test('a request already due at judgment requires no timer and cannot accept a wake', () => {
  const immediate = { ...action, judgedAt: due, wakes: [] }
  assert.equal(replay(immediate, task).state, 'task')
  assert.equal(replay({ ...immediate, judgedAt: due + 1 }, task).state, 'task')
  assert.equal(replay({ ...immediate, judgedAt: due - 1 }, task).state, 'inconclusive')
  assert.equal(replay({ ...immediate, wakes: [wakes[1]] }, task).state, 'contradiction')
  assert.equal(replay({ ...waiting, judgedAt: due }).state, 'contradiction')
})

test('no date means no wait or task, with the uncertainty branch pinned to its revision', () => {
  for (const [revision, answer, state] of [
    [rev, 'declined', 'closed'],
    [rev, 'uncertain', 'review'],
    ['follow-up@2', 'uncertain', 'manual'],
  ]) {
    const note = answer === 'declined' ? answer : 'maybe next budget cycle'
    const record = {
      ...base,
      state,
      rev: revision,
      artifact: program(revision),
      input: { ...input, note },
      judgment: { ...decision, decision: answer, evidence: note },
    }
    assert.equal(replay(record).state, state)
    assert.equal(replay({ ...record, judgedAt: undefined }).state, 'inconclusive')
    assert.equal(replay({ ...record, due }).state, 'contradiction')
    assert.equal(replay(record, task).state, 'contradiction')
  }
})
