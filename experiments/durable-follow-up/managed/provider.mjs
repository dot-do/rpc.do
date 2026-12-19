import { once } from 'node:events'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

if (!process.env.PRIMITIVES) throw Error('Set PRIMITIVES to the primitives.org.ai checkout')
const registry = resolve(process.env.PRIMITIVES, 'packages/ai-functions/src/function-registry.ts')
const { createDefinedFunction } = await import(pathToFileURL(registry).href)
const dated = "We're frozen through 2027. Please pick this up on 17 January 2028."

// Independent synthetic billing. Deliberately charge every dispatch, including
// duplicate attempt keys, so the observer can catch an unsafe retry.
export async function startProvider(dir, token) {
  if (!token) throw Error('Missing provider credential')
  const db = new DatabaseSync(resolve(dir, 'provider.sqlite'))
  db.exec('CREATE TABLE IF NOT EXISTS charges (attempt TEXT, model TEXT, note TEXT, cost INTEGER)')
  const charge = db.prepare('INSERT INTO charges VALUES (?, ?, ?, ?)')
  const judge = createDefinedFunction({
    type: 'code',
    name: 'reconnectRequest',
    args: { attempt: 'string', model: 'string', note: 'string' },
    handler({ attempt, model, note }) {
      const cost = 1
      charge.run(attempt, model, note, cost)
      const result = { attempt, model, evidence: note, cost, confidence: 0.93 }
      if (note === dated) return { ...result, decision: 'dated', day: '2028-01-17' }
      return { ...result, decision: note === 'declined' ? 'declined' : 'uncertain' }
    },
  })

  const server = createServer(async (req, res) => {
    function send(status, body) {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.headers.authorization !== 'Bearer ' + token) return send(401, { error: 'denied' })
    if (req.method !== 'POST' || req.url !== '/') return send(404, { error: 'unknown route' })
    let input
    try {
      let body = ''
      for await (const chunk of req.setEncoding('utf8')) {
        body += chunk
        if (body.length > 65536) return send(413, { error: 'too large' })
      }
      input = JSON.parse(body)
      if (![input.attempt, input.model, input.note].every((v) => typeof v === 'string'))
        return send(400, { error: 'invalid input' })
    } catch {
      return send(400, { error: 'invalid input' })
    }
    try {
      const result = await judge.call(input)
      if (input.note === 'lost reply') return send(503, { error: 'unavailable' })
      send(200, result)
    } catch {
      send(500, { error: 'provider failure' })
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/',
    charges: () =>
      db
        .prepare('SELECT * FROM charges ORDER BY rowid')
        .all()
        .map((row) => ({ ...row })),
    async close() {
      await new Promise((done) => server.close(done))
      db.close()
    },
  }
}
