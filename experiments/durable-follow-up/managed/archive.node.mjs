import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { due, fixture, hop, input } from './fixture.mjs'

// Model a late, rebundled, out-of-order delivery in the local v4 archive.
// No network stream or consumer lease is emulated. Only fixture bytes move.
async function redeliver(dir) {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.ndjson'))
  const lines = (await Promise.all(names.map((n) => readFile(join(dir, n), 'utf8'))))
    .flatMap((file) => file.trimEnd().split('\n'))
    .sort((a, b) => Number(JSON.parse(b).seq) - Number(JSON.parse(a).seq))
  assert.equal(lines.filter((line) => JSON.parse(line).type === 'Task').length, 1)
  const body = lines.concat(lines).join('\n') + '\n'
  const name = createHash('sha256').update(body).digest('hex') + '.ndjson'
  await writeFile(join(dir, name), body, { flag: 'wx', mode: 0o600 })
}

test('a lagging v4 archive can replay duplicate deliveries without repeating a business effect', async (t) => {
  const f = await fixture(t, { audit: true })
  const archive = f.audit()
  await archive.sync()
  const worker = await f.boot({ executor: 'workflow' })
  await worker.submit('R4', input)
  await worker.advance(hop)
  await worker.advance(due)
  await worker.stop()
  const rows = await f.history()
  assert.equal(rows.filter((r) => r.type === 'Task').length, 1)
  assert.deepEqual(await archive.tasks(), [])
  const task = await f.get('Task', 'reconnect/O7/R4')
  // Wait for the actual owner delivery alarm. The subscriber has not run.
  const limit = Date.now() + 12000
  let status = await archive.status()
  while (status.delivered.seq !== status.committed.seq && Date.now() < limit) {
    await delay(100)
    status = await archive.status()
  }
  assert.deepEqual(status.delivered, status.committed)
  assert.notDeepEqual(status.audited, status.committed)
  await f.restart(redeliver)
  const next = f.audit()
  assert.deepEqual(await next.tasks(), [])
  for (let pass = 0; pass < 2; pass++) {
    const pin = await next.sync()
    assert.deepEqual(pin.heads, [status.committed])
    assert.deepEqual(await next.tasks(), [task])
  }
  const drained = await next.status()
  assert.deepEqual(drained.audited, status.committed)
  assert.equal(drained.pending, 0)
  assert.deepEqual(await f.history(), rows)
  assert.equal(f.charges().length, 1)
})
