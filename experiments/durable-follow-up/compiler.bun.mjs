import { test, expect } from 'bun:test'
import { compile, runPlan } from './plan.mjs'

test('unsupported operations in either branch fail during compilation', () => {
  expect(() =>
    compile(`(async () => {
    const item = await $.request()
    if (item.id === 'O7') return 'held'
    return $.sendEmail(item.id)
  })`)
  ).toThrow('Unknown or repeated step')
})

test('the plan retains both alternatives across a JSON round trip and calls only the selected one', async () => {
  const source = `(async () => {
    const item = await $.request()
    if (item.id === 'O7') return $.opportunities.current(item.id)
    return $.ai.reconnectRequest(item.note)
  })`
  const code = JSON.parse(JSON.stringify(compile(source)))
  for (const [id, expected] of [
    ['O7', 'opportunities.current'],
    ['O8', 'ai.reconnectRequest'],
  ]) {
    const seen = []
    const host = {
      send: async ([call]) => {
        seen.push(call.op)
        return [{ ok: true, value: call.op === 'request' ? { id, note: 'review' } : call.args[0] }]
      },
    }
    const result = await runPlan(code, host, { steps: 30 })
    expect(seen).toEqual(['request', expected])
    expect(result.value).toBe(id === 'O7' ? id : 'review')
  }
})

test('an exhausted instruction budget prevents the first dispatch', async () => {
  const code = compile('(async () => { return $.request() })')
  let called = false
  await expect(
    runPlan(
      code,
      {
        send: () => {
          called = true
        },
      },
      { steps: 0 }
    )
  ).rejects.toThrow('step budget')
  expect(called).toBe(false)
})
