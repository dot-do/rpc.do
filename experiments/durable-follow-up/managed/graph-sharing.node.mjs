import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { due, fixture, input } from './fixture.mjs'

const { DBPromise } = await import(
  pathToFileURL(resolve(process.env.PRIMITIVES, 'packages/ai-database/src/ai-promise-db.ts')).href
)

test('lazy graph paths pin a buyer request and share its judgment across independent Actions', async (t) => {
  const computation = { policy: 'reconnect@1', variant: 'control' }
  const f = await fixture(t, {
    delivery: 'pipeline',
    ownerWake: true,
    defaults: { computation: computation.policy, freshness: 'edition-1' },
    grant: { allowReuse: true },
  })
  const worker = await f.boot()
  const other = { ...input, id: 'O8' }
  await f.change('Portfolio', 'P1', { opportunities: [input, other] })

  // A fixture relationship binds a lazy DBPromise leaf to the approved Program.
  // Separate traversals share no local resolver or invocation key.
  let reads = 0
  const submissions = []
  const portfolio = (key) =>
    new DBPromise({
      async executor() {
        reads++
        const { opportunities } = await f.get('Portfolio', 'P1')
        return {
          opportunities: opportunities.map((pin) => ({
            id: pin.id,
            revision: pin.revision,
            followUp: new DBPromise({
              async executor() {
                submissions.push(key)
                return worker.submit(key, pin, computation)
              },
            }),
          })),
        }
      },
    })

  const left = portfolio('R1')
  const { id, revision, followUp } = left.opportunities[0]
  const unused = left.opportunities[1].followUp
  const right = portfolio('R2').opportunities[0]
  assert.deepEqual(followUp.path, ['opportunities', '0', 'followUp'])
  assert.equal(reads, 0)
  assert.deepEqual(await Promise.all([id, revision, right.id, right.revision]), ['O7', 1, 'O7', 1])
  assert.equal(reads, 2)
  assert.deepEqual(submissions, [])
  assert.deepEqual(f.charges(), [])

  await f.change('Portfolio', 'P1', { opportunities: [other, { ...input, revision: 2 }] })
  const [a, b, again] = await Promise.all([followUp, right.followUp, followUp])
  assert.equal(unused.isResolved, false)
  assert.equal(reads, 2)
  assert.deepEqual(submissions.sort(), ['R1', 'R2'])
  assert.deepEqual(again, a)
  assert.notEqual(a.id, b.id)
  for (const key of submissions) assert.deepEqual(f.pending(key).input, input)
  assert.equal(f.charges().length, 1)

  // Current eligibility is read at the effect boundary after a cold restart.
  await worker.stop()
  await f.restart()
  const replacement = await f.boot({ fault: 'duplicate-roll' })
  await replacement.advance(due)
  await f.change('Opportunity', input.id, { revision: 2, contactAllowed: false })
  const delivered = await replacement.advance(due + 60_000)
  assert.equal(delivered.ownerWakes, 1)
  assert.equal(delivered.accepted, 2)
  const history = await f.history()
  assert.equal(
    history.some((row) => row.type === 'Task'),
    false
  )
  for (const [key, ref] of [
    ['R1', a],
    ['R2', b],
  ]) {
    const saved = await f.action(key)
    assert.deepEqual(saved.input, input)
    assert.equal(saved.observation.revision, 2)
    assert.equal(saved.wakes.length, 1)
    assert.deepEqual(await replacement.rpc.replay(key), {
      id: ref.id,
      state: 'suppressed',
      rev: 'follow-up@1',
    })
  }
  assert.deepEqual(await f.history(), history)
  assert.equal(f.charges().length, 1)
})
