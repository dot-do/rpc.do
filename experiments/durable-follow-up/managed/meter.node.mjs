import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { meter } from './meter.mjs'

test('overlaps count once per object and restart counters survive split workerd output', () => {
  const m = meter()
  function boot() {
    const out = new PassThrough()
    const err = new PassThrough()
    m.handleRuntimeStdio(out, err)
    return (kind, method, start, end, ok = true) => {
      const stream = ok ? out : err
      stream.write('DO_MET')
      const row = {
        kind,
        method,
        start,
        end,
        ok,
        statements: 4,
        errors: ok ? 0 : 1,
        rowsRead: 5,
        rowsWritten: 1,
      }
      stream.write('ER ' + JSON.stringify(row) + '\n')
    }
  }
  const first = boot()
  first('owner', 'constructor', 1, 2)
  first('owner', 'get', 3, 8)
  const before = m.snapshot()
  const second = boot()
  second('owner', 'constructor', 10, 11)
  second('registry', 'verify', 13, 14)
  second('owner', 'alarm', 14, 17, false)
  second('owner', 'wake', 11, 16)
  const step = m.snapshot(before)
  assert.deepEqual(step.owner, {
    calls: 2,
    methods: { wake: 1, alarm: 1 },
    failures: 1,
    coldStarts: 1,
    handlerMs: 7,
    statements: 12,
    errors: 1,
    rowsRead: 15,
    rowsWritten: 3,
  })
  assert.equal(step.registry.calls, 1)
  assert.equal(step.registry.handlerMs, 1)
  assert.equal(m.snapshot().owner.coldStarts, 2)
  assert.equal(m.snapshot().owner.handlerMs, 13)
  assert.equal(m.spans(before).length, 4)
  assert.equal(m.spans(step).length, 0)
})

test('an incomplete tagged record invalidates the run', () => {
  const m = meter()
  const out = new PassThrough()
  m.handleRuntimeStdio(out, new PassThrough())
  out.write('DO_METER {"kind":"owner"}\n')
  assert.throws(() => m.snapshot(), /Invalid DO meter trace/)
})
