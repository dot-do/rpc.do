import assert from 'node:assert/strict'
import test from 'node:test'
import { runPlan } from '../plan.mjs'
import { program } from './program.mjs'
import { runWorkflowPlan } from './workflow-reader.mjs'

async function trace(run, plan, answer, opportunity, steps) {
  const calls = []
  let ticks = 0
  const host = {
    async send([call]) {
      calls.push({ ...call, ticks })
      const value = {
        request: { id: 'O7', note: 'buyer request' },
        'ai.reconnectRequest': answer,
        until: 123,
        'opportunities.current': opportunity,
        'tasks.findOrCreate': 'task',
      }[call.op]
      return [{ ok: true, value }]
    },
  }
  try {
    const result = await run(plan, host, { steps, onStep: () => ticks++ })
    return { calls, ticks, result }
  } catch (error) {
    return { calls, ticks, error: error.message }
  }
}

test('Workflow stack reader matches both pinned Programs at every budget boundary', async () => {
  const closed = {
    closed: true,
    get contactAllowed() {
      throw Error('closed must short circuit')
    },
  }
  const baseline = (plan, ...args) => runPlan(plan.code, ...args)
  for (const rev of ['follow-up@1', 'follow-up@2']) {
    const plan = JSON.parse(program(rev))
    for (const [decision, opportunity, expected] of [
      ['declined', null, 'closed'],
      ['uncertain', null, rev === 'follow-up@1' ? 'review' : 'manual'],
      ['dated', closed, 'suppressed'],
      ['dated', { closed: false, contactAllowed: false }, 'suppressed'],
      ['dated', { closed: false, contactAllowed: true }, 'task'],
    ]) {
      const answer = { decision, day: '2028-01-17' }
      const full = await trace(baseline, plan, answer, opportunity, 100)
      assert.equal(full.result.value, expected)
      for (let limit = 0; limit <= full.ticks; limit++) {
        const args = [plan, answer, opportunity, limit]
        assert.deepEqual(await trace(runWorkflowPlan, ...args), await trace(baseline, ...args))
      }
    }
  }
})

test('unsupported instructions and changed manifests fail before any dispatch, even on skipped paths', async () => {
  for (const mutate of [
    (p) => {
      p.reader = 'other'
    },
    (p) => {
      p.effects.pop()
    },
    (p) => {
      p.code.at(-1)[1][0] = 'unknown'
    },
    (p) => {
      p.code.at(-1)[1][1] = 'sendEmail'
    },
    (p) => {
      p.steps.at(-1).label = 'other'
    },
    (p) => {
      p.dependencies['tasks.findOrCreate'] = 'tasks.findOrCreate@2'
    },
    (p) => {
      p.code.splice(-1, 0, ['while', ['text', 'true'], []])
    },
  ]) {
    const plan = JSON.parse(program())
    mutate(plan)
    const result = await trace(runWorkflowPlan, plan, { decision: 'declined' }, null, 100)
    assert.match(result.error, /Unsupported workflow/)
    assert.deepEqual(result.calls, [])
    assert.equal(result.ticks, 0)
  }
})
