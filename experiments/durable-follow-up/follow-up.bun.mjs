import { test, expect } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { start, due, day, openStore } from './fixture.mjs'

const hop = start + 365 * day
const processFor = (file, config) =>
  Bun.spawnSync({
    cmd: [process.execPath, '--no-install', 'worker.mjs', file, JSON.stringify(config)],
    cwd: import.meta.dir,
    stdout: 'pipe',
    stderr: 'pipe',
  })
function fixture() {
  const file = join(mkdtempSync(join(tmpdir(), 'follow-up-')), 'fixture.sqlite')
  const db = openStore(file)
  const run = (action, now = start, extra = {}) => {
    const p = processFor(file, { action, now, model: now > start ? 'replacement' : 'original', ...extra })
    if (extra.crash) {
      expect(p.exitCode).toEqual(75)
      return
    }
    if (p.exitCode) throw Error(p.stderr.toString())
    return JSON.parse(p.stdout.toString())
  }
  const all = (table) => db.query('SELECT * FROM ' + table).all()
  const snapshot = () => ['actions', 'provider', 'tasks', 'steps', 'alarms', 'reads'].map(all)
  return { db, run, all, snapshot }
}

test('three submissions in one batch, fresh process per driver command, split wake, duplicate wakes, fresh suppression and offline replay', () => {
  const { run, all, snapshot, db } = fixture()
  expect((due - start) / day).toEqual(394)
  expect(run('submit').map((x) => x.id)).toEqual(['A7', 'A7', 'A7'])
  expect(all('actions')).toHaveLength(1)
  expect(all('actions')[0]).toMatchObject({ state: 'waiting', budget: 0, due, wake: hop })
  expect(run('retry').id).toEqual('A7')
  expect(run('changed').state).toEqual('conflict')
  run('wake', hop - 1, { scheduled: hop })
  expect(all('alarms')).toHaveLength(0)
  run('wake', hop)
  expect(all('actions')[0].wake).toEqual(due)
  run('wake', due, { scheduled: hop })
  expect(all('reads')).toHaveLength(0)
  expect(run('wake', due, { reader: false })[0].state).toEqual('missing-reader')
  expect(run('wake', due, { grant: false })[0].state).toEqual('denied')
  expect(all('reads')).toHaveLength(0)
  run('wake', due)
  expect(all('actions')[0].state).toEqual('suppressed')
  expect(all('alarms').map((a) => a.at)).toEqual([hop, due])
  expect(all('reads').map((x) => x.at)).toEqual([due])
  expect(all('tasks')).toHaveLength(0)
  expect(all('provider').map((x) => x.model)).toEqual(['original'])
  const before = snapshot()
  expect(run('replay', due + day, { open: true })).toEqual({ rev: 'follow-up@1', state: 'suppressed' })
  expect(snapshot()).toEqual(before)
  expect(run('replay', due + day, { reader: false }).state).toEqual('missing-reader')
  expect(run('replay', due + day, { grant: false }).state).toEqual('denied')
  db.exec("DELETE FROM steps WHERE op='opportunities.current'")
  const missing = snapshot()
  expect(run('replay', due + day, { open: true }).state).toEqual('inconclusive')
  expect(snapshot()).toEqual(missing)
  db.close()
})

test('worker exits after writing the task, next process recovers one receipt without another judgment', () => {
  const { run, all, db } = fixture()
  run('submit')
  run('wake', hop)
  run('wake', due, { open: true, crash: true })
  expect(all('actions')[0].state).toEqual('running')
  expect(all('tasks')).toHaveLength(1)
  expect(run('recover', due + 1, { open: true }).state).toEqual('T7')
  run('wake', due, { open: true })
  expect(run('retry', due + 2).state).toEqual('T7')
  expect(run('replay', due + 3).state).toEqual('T7')
  for (const table of ['reads', 'actions', 'provider', 'tasks']) expect(all(table)).toHaveLength(1)
  db.exec('DELETE FROM tasks')
  expect(run('replay', due + 4).state).toEqual('inconclusive')
  expect(all('tasks')).toHaveLength(0)
  db.close()
})

test('an open opportunity with contact permission withdrawn still suppresses', () => {
  const { run, all, db } = fixture()
  run('submit')
  run('wake', hop)
  run('wake', due, { open: true, policy: false })
  expect(all('actions')[0].state).toEqual('suppressed')
  expect(all('tasks')).toHaveLength(0)
  db.close()
})

test('unsupported plan, missing grant and a zero budget cannot reach the provider even after restart', () => {
  const { run, all, db } = fixture()
  expect(run('unsupported').state).toEqual('unsupported')
  expect(run('retry', start, { grant: false }).state).toEqual('denied')
  expect(all('actions')).toHaveLength(0)
  run('submit', start, { initialBudget: 0 })
  expect(run('recover', hop).state).toEqual('exhausted')
  expect(run('retry', due, { initialBudget: 9 }).state).toEqual('exhausted')
  expect(all('actions')[0].budget).toEqual(0)
  expect(all('provider')).toHaveLength(0)
  expect(all('tasks')).toHaveLength(0)
  db.close()
})

for (const [decision, outcome] of [
  ['uncertain', 'review'],
  ['declined', 'closed'],
]) {
  test(decision + ' selects only its own branch', () => {
    const { run, all, db } = fixture()
    run('submit', start, { decision })
    expect(all('actions')[0].state).toEqual(outcome)
    expect(all('actions')[0].wake).toBeNull()
    expect(all('provider')).toHaveLength(1)
    expect(all('steps').map((s) => s.op)).toEqual(['request', 'ai.reconnectRequest'])
    expect(all('tasks')).toHaveLength(0)
    db.close()
  })
}

test('a lost response and a changed Program default preserve the admitted revision', () => {
  const { run, all, db } = fixture()
  run('default', start, { crash: 'reply' })
  expect(all('actions')[0].state).toEqual('waiting')
  const retried = run('default', start + day, { replacement: true })
  expect(retried.id).toEqual('A7')
  expect(run('repin', start + day, { replacement: true }).state).toEqual('conflict')
  expect(JSON.parse(all('actions')[0].artifact).rev).toEqual('follow-up@1')
  expect(all('provider')).toHaveLength(1)
  const fresh = fixture()
  fresh.run('default', start + day, { replacement: true })
  expect(JSON.parse(fresh.all('actions')[0].artifact).rev).toEqual('follow-up@2')
  fresh.db.close()
  db.close()
})

test('owner rechecks eligibility at commit after a worker exits between read and effect', () => {
  const { run, all, db } = fixture()
  run('submit')
  run('wake', hop)
  run('wake', due, { open: true, crash: 'read' })
  expect(all('tasks')).toHaveLength(0)
  expect(run('recover', due + 1, { open: false, grant: false }).state).toEqual('denied')
  expect(run('recover', due + 2, { open: false }).state).toEqual('suppressed')
  expect(run('replay', due + 3, { open: true }).state).toEqual('suppressed')
  expect(all('provider')).toHaveLength(1)
  expect(all('tasks')).toHaveLength(0)
  db.close()
})
