import assert from 'node:assert/strict'
import test from 'node:test'
import { compile, compileProgram, runPlan } from '../plan.mjs'
import { program } from './program.mjs'

test('the typed source yields stable pins, step locations and effects without dispatch', () => {
  const bytes = program()
  assert.equal(program('follow-up@1'), bytes)
  assert.throws(() => program('follow-up@3'), /revision/)
  const plan = JSON.parse(bytes)
  assert.equal(plan.rev, 'follow-up@1')
  assert.equal(plan.reader, 'follow-up/1')
  assert.equal(plan.format, 'program/1')
  assert.match(plan.compiler, /typescript/)
  assert.equal(plan.schema.input.note, 'string')
  assert.equal(plan.dependencies['ai.reconnectRequest'], 'ai.reconnectRequest@1')
  assert.equal(plan.durable, true)
  assert.deepEqual(plan.effects, ['ai.reconnectRequest', 'tasks.findOrCreate'])
  assert.deepEqual(
    plan.steps.find((s) => s.kind === 'wait'),
    {
      op: 'until',
      label: 'until#1',
      kind: 'wait',
      line: 6,
      column: 9,
    }
  )
})

test('a managed wait, judgment or effect triggers durability even in a deferred arm', () => {
  const inspect = (tail) =>
    compileProgram(`async ($: Context) => {
    const r = await $.request()
    if (r.id === 'O7') return 'skip'
    return ${tail}
  }`)
  assert.equal(inspect('$.opportunities.current(r.id)').durable, false)
  assert.equal(inspect('$.until(r.day)').durable, true)
  assert.equal(inspect('$.ai.reconnectRequest(r.note)').durable, true)
  assert.equal(inspect('$.tasks.findOrCreate(r.id)').durable, true)
})

test('the pinned revisions disagree on uncertainty and neither reaches a wait or task', async () => {
  for (const [rev, expected] of [
    ['follow-up@1', 'review'],
    ['follow-up@2', 'manual'],
  ]) {
    const plan = JSON.parse(program(rev))
    const calls = []
    const result = await runPlan(
      plan.code,
      {
        send([call]) {
          calls.push(call)
          return [{ ok: true, value: call.op === 'request' ? { note: 'maybe' } : { decision: 'uncertain' } }]
        },
      },
      { steps: 50 }
    )
    assert.deepEqual(result, { ok: true, value: expected })
    assert.deepEqual(calls, [
      { op: 'request', args: [], label: 'request#1', occurrence: 1 },
      { op: 'ai.reconnectRequest', args: ['maybe'], label: 'ai.reconnectRequest#1', occurrence: 1 },
    ])
  }
})

test('short-circuiting gates an awaited call without discarding its capability requirement', async () => {
  const plan = compileProgram(`async () => {
    const r = await $.request()
    if (r.open && await $.tasks.findOrCreate(r.id)) return 'created'
    return 'skipped'
  }`)
  assert.deepEqual(plan.effects, ['tasks.findOrCreate'])
  for (const open of [false, true]) {
    const seen = []
    const result = await runPlan(
      plan.code,
      {
        send([{ op }]) {
          seen.push(op)
          return [{ ok: true, value: op === 'request' ? { id: 'O7', open } : 'T7' }]
        },
      },
      { steps: 30 }
    )
    assert.equal(result.value, open ? 'created' : 'skipped')
    assert.deepEqual(seen, open ? ['request', 'tasks.findOrCreate'] : ['request'])
  }
})

test('loops distinguish static sites from dynamic occurrences and stop at the work limit', async () => {
  const code = JSON.parse(
    JSON.stringify(
      compile(`async ($: Context) => {
    let r = await $.request()
    while (r.state === 'pending') {
      r = await $.request()
    }
    return r.state
  }`)
    )
  )
  const seen = []
  let pending = 2
  const host = {
    send([{ label, occurrence }]) {
      seen.push([label, occurrence])
      return [{ ok: true, value: { state: pending-- > 0 ? 'pending' : 'done' } }]
    },
  }
  const result = await runPlan(code, host, { steps: 50 })
  assert.equal(result.value, 'done')
  assert.deepEqual(seen, [
    ['request#1', 1],
    ['request#2', 1],
    ['request#2', 2],
  ])
  pending = Infinity
  let ticks = 0
  await assert.rejects(runPlan(code, host, { steps: 25, onStep: () => ticks++ }), /step budget/)
  assert.equal(ticks, 25)
  const count = seen.length
  await assert.rejects(
    runPlan(code, host, {
      steps: 50,
      onStep() {
        throw Error('restored limit')
      },
    }),
    /restored limit/
  )
  assert.equal(seen.length, count)
})

test('a skipped arm does not renumber the next call and unsupported code stops before any dispatch', async () => {
  const code = compile(`async () => {
    const r = await $.request()
    if (r.id === 'O8') return $.tasks.findOrCreate(r.id)
    return $.tasks.findOrCreate(r.id)
  }`)
  const labels = []
  const host = {
    send([{ label }]) {
      labels.push(label)
      return [{ ok: true, value: { id: 'O7' } }]
    },
  }
  await runPlan(code, host, { steps: 50 })
  assert.deepEqual(labels, ['request#1', 'tasks.findOrCreate#2'])
  labels.length = 0
  code[1][2][0] = 'unsupported'
  await assert.rejects(runPlan(code, host, { steps: 50 }), /Unknown expression/)
  assert.deepEqual(labels, [])
  for (const body of [
    'const r = $.request(); return r.id',
    'const r = await $.request(); r = await $.request(); return r.id',
    'const $ = await $.request(); return $.request()',
    "const r = await $.request(); if (r.id === 'O7') return 'ok'; return $.send()",
    'return $.request?.()',
    'return secret.value',
    'return $.request(); return $.send()',
  ])
    assert.throws(() => compile(`async () => { ${body} }`))
})
