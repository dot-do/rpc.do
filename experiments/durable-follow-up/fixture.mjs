import { Database } from 'bun:sqlite'
import { compile } from './plan.mjs'
export { runPlan } from './plan.mjs'

// Known fixture only. Neither a general compiler service nor a validator for untrusted plans.
const source = `(async () => {
  const r = await $.request()
  const answer = await $.ai.reconnectRequest(r.note)
  if (answer.decision === 'declined') return 'closed'
  if (answer.decision !== 'dated') return 'review'
  await $.until(answer.day)
  const o = await $.opportunities.current(r.id)
  if (o.closed || !o.contactAllowed) return 'suppressed'
  return $.tasks.findOrCreate(r.id)
})`
export const artifact = JSON.stringify({
  rev: 'follow-up@1',
  reader: 'local/1',
  format: 'fixture/1',
  code: compile(source),
})
export const input = {
  id: 'O7',
  revision: 1,
  note: "We're frozen through 2027. Please pick this up on 17 January 2028.",
}
export const start = Date.parse('2026-12-19T09:00Z')
export const day = 86400000
export const due = Date.parse('2028-01-17T09:00Z')
export const key = 'R4'
export const scope = 'North/buyer-request/'
export const openStore = (file) => {
  const db = new Database(file)
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS actions (
      k TEXT PRIMARY KEY, id TEXT UNIQUE, artifact TEXT, input TEXT,
      state TEXT, budget INTEGER, due INTEGER, wake INTEGER
    );
    CREATE TABLE IF NOT EXISTS steps (k TEXT, op TEXT, args TEXT, result TEXT, PRIMARY KEY(k,op));
    CREATE TABLE IF NOT EXISTS alarms (k TEXT, at INTEGER, PRIMARY KEY(k,at));
    CREATE TABLE IF NOT EXISTS provider (k TEXT, model TEXT);
    CREATE TABLE IF NOT EXISTS tasks (k TEXT PRIMARY KEY, receipt TEXT);
    CREATE TABLE IF NOT EXISTS reads (k TEXT, at INTEGER);
    CREATE TABLE IF NOT EXISTS eligibility (id TEXT PRIMARY KEY, active INTEGER, allowed INTEGER);
  `)
  return db
}
