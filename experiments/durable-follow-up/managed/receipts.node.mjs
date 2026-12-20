import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { startProvider } from './provider.mjs'

test('receipt lookup preserves legacy bills and requires one matching charge per attempt', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'follow-up-receipts-'))
  const db = new DatabaseSync(join(dir, 'provider.sqlite'))
  let provider
  t.after(async () => {
    await provider?.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const legacy = { attempt: 'A6', model: 'model@1', note: 'declined' }
  db.exec('CREATE TABLE charges (attempt TEXT, model TEXT, note TEXT, cost INTEGER)')
  db.prepare('INSERT INTO charges VALUES (?, ?, ?, 1)').run(legacy.attempt, legacy.model, legacy.note)
  const token = randomUUID()
  provider = await startProvider(dir, token)
  async function post(path, input, credential = token) {
    const response = await fetch(new URL(path, provider.url), {
      method: 'POST',
      headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    return [response.status, await response.json()]
  }

  const input = { ...legacy, attempt: 'A7' }
  const missing = [404, { error: 'missing receipt' }]
  assert.deepEqual(await post('/receipt', legacy), missing)
  assert.deepEqual(await post('/receipt', input), missing)
  assert.deepEqual(provider.charges(), [{ ...legacy, cost: 1 }])

  const [status, judgment] = await post('/', input)
  assert.equal(status, 200)
  assert.equal(judgment.decision, 'declined')
  const billed = provider.charges()
  assert.equal(billed.length, 2)
  assert.deepEqual(await post('/receipt', input, 'invalid'), [401, { error: 'denied' }])
  assert.deepEqual(await post('/receipt', { ...input, model: 'model@2' }), missing)
  assert.deepEqual(await post('/receipt', { ...input, note: 'other' }), missing)
  assert.deepEqual(await post('/receipt', input), [200, judgment])
  assert.deepEqual(provider.charges(), billed)

  const setCost = db.prepare('UPDATE charges SET cost = ? WHERE attempt = ?')
  setCost.run(2, input.attempt)
  assert.deepEqual(await post('/receipt', input), [409, { error: 'inconsistent charge' }])
  setCost.run(1, input.attempt)
  const duplicate = { ...input, model: 'model@2', note: 'other' }
  assert.equal((await post('/', duplicate))[0], 200)
  for (const request of [input, duplicate])
    assert.deepEqual(await post('/receipt', request), [409, { error: 'ambiguous receipt' }])
  assert.equal(provider.charges().length, 3)
})
