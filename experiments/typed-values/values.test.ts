import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspect } from 'node:util'
import { binding } from '../../src/index.ts'
import { contacts } from './values.ts'

const row = { email: 'Comet+2@Orbit.test' }

test('the original field round-trips and unwraps as a genuine string', async () => {
  const customer = contacts({ call: async () => assert.fail('unexpected RPC') })(row)
  const { email } = customer
  assert.notStrictEqual(email, row.email)
  assert.equal(String(email), row.email)
  assert.equal(`${email}`, row.email)
  assert.equal(email.value, row.email)
  assert.equal(await email, row.email)
  assert.equal(email.slice(0, 5), 'Comet')
  assert.equal(JSON.stringify(customer), JSON.stringify(row))
  assert.equal(email.domain.value, 'orbit.test')
  assert.equal(await email.domain, 'orbit.test')
  assert.equal(typeof row.email, 'string')
  assert.equal('domain' in String.prototype, false)
})

test('inspection is inert, concurrent and repeated reads share only the host', async () => {
  const calls: unknown[] = []
  const read = contacts({
    async call(method, args) {
      calls.push({ method, args })
      return 'Mission Control'
    },
  })
  const customer = read(row)
  const leaf = customer.email.domain.registrar
  inspect(customer, { depth: null })
  inspect(leaf)
  JSON.stringify(leaf)
  String(leaf)
  await Promise.resolve()
  assert.deepEqual(calls, [])
  const other = read({ email: 'nova@orbit.test' })
  assert.deepEqual(await Promise.all([leaf, other.email.domain.registrar]), ['Mission Control', 'Mission Control'])
  assert.equal(await customer.email.domain.registrar, 'Mission Control')
  assert.deepEqual(calls, [{ method: 'snapshot.registrar', args: ['orbit.test'] }])
})

test('separate scopes do not share results, and a miss never buys a lookup', async () => {
  let reads = 0
  let paid = 0
  const read = contacts(binding({
    snapshot: { registrar() { reads++; return null } },
    paid: { registrar() { paid++; return 'Private' } },
  }))
  const another = contacts(binding({ snapshot: { registrar: () => 'New edition' } }))
  assert.equal(await read(row).email.domain.registrar, null)
  assert.equal(await read(row).email.domain.registrar, null)
  assert.equal(await another(row).email.domain.registrar, 'New edition')
  assert.equal(await read({ email: 'comet@labs.orbit.test' }).email.domain.registrar, null)
  assert.equal(reads, 2)
  assert.equal(paid, 0)
})

test('a failed lookup is retryable and distinct from a miss', async () => {
  let calls = 0
  const read = contacts(binding({ snapshot: { registrar() {
    if (++calls === 1) throw new Error('Snapshot unavailable')
    return 'Back online'
  } } }))
  const leaf = read(row).email.domain.registrar
  await assert.rejects(async () => await leaf, /Snapshot unavailable/)
  assert.equal(await leaf, 'Back online')
  assert.equal(calls, 2)
})

test('reject malformed addresses locally', () => {
  const read = contacts({ call: async () => assert.fail('unexpected RPC') })
  for (const email of ['no-domain', 'a@@orbit.test', 'a@-bad.test', 'a@orbit.test:443', 'a@orbit.test/path']) {
    assert.throws(() => read({ email }), TypeError)
  }
})
