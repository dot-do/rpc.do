import assert from 'node:assert/strict'
import test from 'node:test'
import { findComputation } from './find-computation.mjs'

const id = 'a'.repeat(64)
const reservation = { id, state: 'reserved', payer: 'A7' }

test('one point read per resolution, only an authoritative miss reserves work', async () => {
  let row = null
  const calls = []
  const tx = {
    async get(type, key) {
      calls.push(['get', type, key])
      return row
    },
    put(type, key, value) {
      calls.push(['put', type, key])
      row = value
    },
  }
  assert.deepEqual(await findComputation(tx, id, () => reservation), { created: true, record: reservation })
  assert.deepEqual(await findComputation(tx, id, assert.fail), { created: false, record: reservation })
  assert.deepEqual(calls, [
    ['get', 'Computation', id],
    ['put', 'Computation', id],
    ['get', 'Computation', id],
  ])
})

test('an inconclusive lookup or mismatched record never authorizes creation', async () => {
  const tx = {
    get: async () => {
      throw Error('denied')
    },
    put: assert.fail,
  }
  await assert.rejects(findComputation(tx, id, assert.fail), /denied/)
  for (const row of [undefined, {}, { ...reservation, id: 'b'.repeat(64) }]) {
    tx.get = async () => row
    await assert.rejects(findComputation(tx, id, assert.fail), /Invalid computation record/)
  }
  tx.get = async () => null
  await assert.rejects(
    findComputation(tx, id, () => ({})),
    /Invalid computation record/
  )
  await assert.rejects(
    findComputation(tx, id, () => {
      throw Error('no budget')
    }),
    /no budget/
  )
  await assert.rejects(findComputation(tx, id.toUpperCase(), assert.fail), /Invalid computation id/)
})
