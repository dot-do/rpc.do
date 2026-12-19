import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { artifact, day, input, key, openStore, runPlan, scope } from './fixture.mjs'

const [file, config] = process.argv.slice(2)
const {
  action,
  now,
  initialBudget = 1,
  open = false,
  grant = true,
  policy = true,
  model = 'm1',
  decision = 'dated',
  crash = false,
  reader = true,
  replacement = false,
} = JSON.parse(config)
const db = openStore(file)
const exec = (sql, ...args) => db.query(sql).run(...args)
const read = (sql, ...args) => db.query(sql).get(...args)
const get = (k) => read('SELECT * FROM actions WHERE k=?', k)
const update = (k, state) => exec('UPDATE actions SET state=? WHERE k=?', state, k)
const ref = (k) => {
  const { id, state, wake } = get(k)
  return { id, state, wake }
}
const transaction = (fn) => db.transaction(fn).immediate()
const pause = Symbol('waiting')
const json = JSON.stringify
let batches = 0
const incomplete = Symbol('missing evidence')
const defaultArtifact = replacement ? artifact.replace('follow-up@1', 'follow-up@2') : artifact
// Fixture owner receives changes before a wake or recovery. Historical replay never updates it.
if (action === 'wake' || action === 'recover') {
  exec('INSERT OR REPLACE INTO eligibility VALUES(?,?,?)', input.id, Number(open), Number(policy))
}
const eligibility = (id) => read('SELECT * FROM eligibility WHERE id=?', id)

// One authenticated scope, one invocation and one occurrence of each step per fixture.
// No credentials, external calls, service clocks, or untrusted program code.
class Endpoint extends RpcTarget {
  capabilities() {
    return ['fixture/1']
  }

  async run(plan, requestKey, request) {
    if (!grant) return { state: 'denied' }
    if (requestKey !== key) return { state: 'unsupported' }
    const k = scope + requestKey
    const start = transaction(() => {
      const prev = get(k)
      if (prev)
        return prev.input === json(request) && (plan === null || prev.artifact === plan)
          ? ref(k)
          : { state: 'conflict' }
      plan ??= defaultArtifact
      if (plan !== artifact && plan !== defaultArtifact) return { state: 'unsupported' }
      if (json(request) !== json(input)) return { state: 'invalid' }
      exec(
        'INSERT INTO actions VALUES(?,?,?,?,?,?,NULL,NULL)',
        k,
        'A7',
        plan,
        json(request),
        'running',
        initialBudget
      )
      return null
    })
    return start || this.#execute(k, false)
  }

  async wake(requestKey, scheduled) {
    if (!grant) return { state: 'denied' }
    const k = scope + requestKey
    if (!reader) return { state: 'missing-reader' }
    const start = transaction(() => {
      const a = get(k)
      if (!a || a.state !== 'waiting' || scheduled !== a.wake || now < scheduled) return false
      exec('INSERT INTO alarms VALUES(?,?)', k, scheduled)
      exec('UPDATE actions SET state=?,wake=NULL WHERE k=?', 'running', k)
      return true
    })
    return start ? this.#execute(k, false) : ref(k)
  }

  async recover(requestKey) {
    if (!grant) return { state: 'denied' }
    const k = scope + requestKey
    if (!reader) return { state: 'missing-reader' }
    // Only called after the previous worker has exited.
    return get(k).state === 'running' ? this.#execute(k, false) : ref(k)
  }

  async replay(requestKey) {
    if (!grant) return { state: 'denied' }
    if (!reader) return { state: 'missing-reader' }
    return this.#execute(scope + requestKey, true)
  }

  async #execute(k, replay) {
    const a = get(k)
    const { code, rev } = JSON.parse(a.artifact)
    const dispatch = ({ op, args }) => {
      const prior = read('SELECT * FROM steps WHERE k=? AND op=?', k, op)
      if (prior) {
        assert.equal(prior.args, json(args))
        const recorded = JSON.parse(prior.result)
        if (replay && op === 'tasks.findOrCreate' && recorded === 'T7') {
          const task = read('SELECT receipt FROM tasks WHERE k=?', k)
          if (task?.receipt !== recorded) throw incomplete
        }
        return recorded
      }
      if (replay) throw incomplete
      let value
      if (op === 'request') value = JSON.parse(a.input)
      else if (op === 'ai.reconnectRequest') {
        const claim = exec('UPDATE actions SET budget=budget-1 WHERE k=? AND budget>0', k)
        if (!claim.changes) {
          update(k, 'exhausted')
          return pause
        }
        // Simulated charges and results live in the same local transaction.
        exec('INSERT INTO provider VALUES(?,?)', k, model)
        value = { decision, model, evidence: 'R4@1', cost: 1, confidence: 0.93 }
        if (decision === 'dated') value.day = '2028-01-17'
      } else if (op === 'until') {
        const due = Date.parse(args[0] + 'T09:00:00Z')
        if (now < due) {
          const next = Math.min(now + 365 * day, due)
          exec('UPDATE actions SET state=?,due=?,wake=? WHERE k=?', 'waiting', due, next, k)
          return pause
        }
        value = now
      } else if (op === 'opportunities.current') {
        assert.ok(grant)
        exec('INSERT INTO reads VALUES(?,?)', k, now)
        const row = eligibility(args[0])
        value = { closed: !row.active, contactAllowed: Boolean(row.allowed) }
      } else if (op === 'tasks.findOrCreate') {
        // The local owner commits one effect and receipt together. Recovery can read that receipt.
        assert.ok(grant)
        const latest = eligibility(args[0])
        if (!latest.active || !latest.allowed) value = 'suppressed'
        else {
          exec('INSERT OR IGNORE INTO tasks VALUES(?,?)', k, 'T7')
          value = read('SELECT receipt FROM tasks WHERE k=?', k).receipt
        }
      } else throw Error('unhandled operation ' + op)
      exec('INSERT INTO steps VALUES(?,?,?,?)', k, op, json(args), json(value))
      return value
    }
    try {
      const result = await runPlan(
        code,
        {
          send: async (calls) =>
            calls.map((call) => {
              const value = replay ? dispatch(call) : transaction(() => dispatch(call))
              if (value === pause) throw pause
              if (crash === 'read' && call.op === 'opportunities.current') process.exit(75)
              if (crash === true && call.op === 'tasks.findOrCreate') process.exit(75)
              return { ok: true, value }
            }),
        },
        { steps: 300 }
      )
      if (!result.ok) throw Error(json(result))
      if (replay) return { rev, state: a.state === result.value ? result.value : 'contradiction' }
      update(k, result.value)
    } catch (error) {
      if (error === incomplete) return { rev, state: 'inconclusive' }
      if (error !== pause) throw error
    }
    return ref(k)
  }
}
const server = new Endpoint()
globalThis.fetch = async (url, init) => {
  batches++
  const response = await newHttpBatchRpcResponse(new Request(url, init), server)
  if (crash === 'reply') process.exit(75)
  return response
}
const rpc = RPC(http('https://fixture.invalid/rpc'))
const run = () => rpc.run(artifact, key, input)
let result
switch (action) {
  case 'submit':
    assert.deepEqual(await rpc.capabilities(), ['fixture/1'])
    batches = 0
    result = await Promise.all([run(), run(), run()])
    assert.equal(batches, 1)
    break
  case 'retry':
    result = await run()
    break
  case 'default':
    result = await rpc.run(null, key, input)
    break
  case 'repin':
    result = await rpc.run(defaultArtifact, key, input)
    break
  case 'wake': {
    const at = JSON.parse(config).scheduled ?? now
    result = await Promise.all([rpc.wake(key, at), rpc.wake(key, at)])
    assert.equal(batches, 1)
    break
  }
  case 'recover':
    result = await rpc.recover(key)
    break
  case 'replay':
    result = await rpc.replay(key)
    break
  case 'changed':
    result = await rpc.run(artifact, key, { ...input, revision: 2 })
    break
  case 'unsupported':
    result = await rpc.run(artifact + '?', key, input)
    break
  default:
    throw Error(action)
}
db.close()
console.log(json(result))
