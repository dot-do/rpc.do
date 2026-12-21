import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { lowerReferenceIntrinsicBody } from './static-esm-graph.mjs'
import { createSccTransitionStepper } from './reference-scc.mjs'
import { transitionIntrinsicPromiseJob } from './promise-reaction.mjs'

test('independently lowered intrinsic chains share the existing FIFO with nested adoption enqueue', () => {
  const files = new URL('./lexical-callable-fixtures/intrinsic-interleave/', import.meta.url)
  const source = name => readFileSync(new URL(name + '.mjs', files), 'utf8')
  const left = lowerReferenceIntrinsicBody(source('left'), { adoption: true })
  const right = lowerReferenceIntrinsicBody(source('right'))
  const records = [
    { id: 'entry', requests: ['left', 'right'], body: lowerReferenceIntrinsicBody('observe(99)') },
    { id: 'left', requests: [], body: left },
    { id: 'right', requests: [], body: right },
  ]
  const machine = createSccTransitionStepper('entry', records, undefined, true)
  const first = machine.step()
  assert.equal(first.job.kind, 'start')
  assert.throws(() => machine.step({ owner: 'left', occurrence: 1, fulfilled: true }), /Fixture reply is not currently admissible/)
  const jobs = []
  for (let r; (r = machine.step());) jobs.push(r.job)
  assert.deepEqual(jobs.map(j => [j.url, j.kind, j.stage ?? null, j.scalar ?? null]), [
    ['left', 'then', 1, 2], ['right', 'then', 1, 4],
    ['left', 'then', 2, 3], ['right', 'then', 2, 8],
    ['left', 'adopt', 2, 5], ['right', 'resume', null, 13],
    ['left', 'forward', 2, 5], ['right', 'settle', null, null],
    ['left', 'then', 3, 5], ['left', 'resume', null, 8], ['left', 'settle', null, null],
  ])
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(result.trace.map(([, value]) => value), native)
  assert.deepEqual(native, [1, 2, 22, 11, 99])
  assert.throws(() => lowerReferenceIntrinsicBody(source('left').replace('x + 1', 'x + notbound'), { adoption: true }),
    /scalar parameter/)
  assert.throws(() => lowerReferenceIntrinsicBody('const Promise = fake; await Promise.resolve(1).then(x => x + 1)'),
    /Unsupported reference intrinsic statement/)
  assert.throws(() => transitionIntrinsicPromiseJob({ kind: 'adopt', fulfilled: true, scalar: 4, handlers: [null, null] }),
    /Unexpected handlers/)
})
