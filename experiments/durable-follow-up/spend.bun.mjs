import { test, expect } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Each fixture has one owner, one Action A7 and single-unit attempts.
// Provider receipts live in a separate store to simulate independent commits.
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'follow-up-spend-'))
  const provider = new Database(join(root, 'provider.sqlite'))
  provider.exec('CREATE TABLE charges (attempt TEXT, model TEXT, result TEXT)')
  const receipts = () => provider.query('SELECT * FROM charges').all()
  const owner = () => {
    const db = new Database(join(root, 'owner.sqlite'))
    db.exec(`CREATE TABLE IF NOT EXISTS budget (id TEXT PRIMARY KEY, units INTEGER);
      INSERT OR IGNORE INTO budget VALUES('A7',1);
      CREATE TABLE IF NOT EXISTS steps (attempt TEXT PRIMARY KEY, model TEXT, result TEXT)`)
    const remaining = () => db.query('SELECT units FROM budget').get().units
    const billing = (attempt) => db.query('SELECT * FROM steps WHERE attempt=?').get(attempt)
    const save = (attempt, result) => {
      db.query('UPDATE steps SET result=? WHERE attempt=? AND result IS NULL').run(result, attempt)
      return { state: 'recorded', result }
    }
    const submit = ({
      attempt = 'A7/judge/1',
      model = 'model-1',
      authorized = true,
      loseReply = false,
    } = {}) => {
      if (!authorized) return { state: 'denied' }
      const claim = db
        .transaction(() => {
          const prior = billing(attempt)
          if (prior) {
            if (prior.model !== model) return { state: 'conflict' }
            return prior.result === null
              ? { state: 'unconfirmed' }
              : { state: 'recorded', result: prior.result }
          }
          const changed = db.query("UPDATE budget SET units=units-1 WHERE id='A7' AND units>0").run()
          if (!changed.changes) return { state: 'exhausted' }
          db.query('INSERT INTO steps VALUES(?,?,NULL)').run(attempt, model)
          return null
        })
        .immediate()
      if (claim) return claim

      // Independent synthetic provider, deliberately no deduplication.
      provider.query('INSERT INTO charges VALUES(?,?,?)').run(attempt, model, 'dated')
      if (loseReply) return { state: 'disconnected' }
      return save(attempt, 'dated')
    }
    const reconcile = (attempt, canReadReceipt) => {
      const prior = billing(attempt)
      if (!prior || !canReadReceipt) return { state: 'held' }
      const matches = receipts().filter((row) => row.attempt === attempt && row.model === prior.model)
      if (matches.length !== 1) return { state: 'held' }
      return save(attempt, matches[0].result)
    }
    return { submit, remaining, reconcile, close: () => db.close() }
  }
  return { owner, receipts, close: () => provider.close() }
}

test('lost provider reply keeps the reservation across restart, including a paid fallback', () => {
  const f = fixture()
  const first = f.owner()
  expect(first.submit({ loseReply: true }).state).toBe('disconnected')
  expect(first.remaining()).toBe(0)
  first.close()
  const next = f.owner()
  expect(next.remaining()).toBe(0)
  expect(next.submit().state).toBe('unconfirmed')
  expect(next.submit({ authorized: false }).state).toBe('denied')
  expect(next.submit({ model: 'model-2' }).state).toBe('conflict')
  expect(next.submit({ attempt: 'A7/fallback/1', model: 'model-2' }).state).toBe('exhausted')
  expect(next.reconcile('A7/judge/1', false).state).toBe('held')
  expect(next.remaining()).toBe(0)
  expect(f.receipts()).toHaveLength(1)
  expect(next.reconcile('A7/judge/1', true)).toEqual({ state: 'recorded', result: 'dated' })
  expect(next.submit().result).toBe('dated')
  expect(f.receipts()).toHaveLength(1)
  next.close()
  f.close()
})

test('sibling billable steps draw from the same owner balance across two connections', () => {
  const f = fixture()
  const primary = f.owner(),
    fallback = f.owner()
  expect(primary.submit().state).toBe('recorded')
  expect(fallback.submit({ attempt: 'A7/fallback/1' }).state).toBe('exhausted')
  expect(fallback.submit().state).toBe('recorded')
  expect(f.receipts()).toHaveLength(1)
  primary.close()
  fallback.close()
  f.close()
})
