import { identity, matches } from './computation.mjs'
// This local experiment uses the unpublished findOrCreate adapter without
// replacing the workspace's primitives pin. Bundle only its two Git blobs,
// once per worker on first use. No RPC input selects source or dependencies.
const revision = '933195ac521bdba584354b5078ffa5d2639d5dc0'
let adapter

async function loadAdapter() {
  const cwd = process.env.PRIMITIVES
  if (!cwd) throw Error('Set PRIMITIVES to a checkout containing apis-directory/cascade')
  const { execFileSync } = await import('node:child_process')
  const { build, transform } = await import('esbuild')
  const source = (pkg) => {
    const blob = revision + ':packages/' + pkg + '/src/find-or-create.ts'
    const args = ['--no-lazy-fetch', '--no-replace-objects', 'show', blob]
    return execFileSync('git', args, { cwd, encoding: 'utf8' })
  }
  const url = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
  const gate = await transform(source('ai-functions'), { loader: 'ts' })
  const { outputFiles } = await build({
    stdin: { contents: source('ai-database'), loader: 'ts' },
    alias: { 'ai-functions/find-or-create': url(gate.code) },
    format: 'esm',
    bundle: true,
    write: false,
  })
  return import(url(outputFiles[0].contents))
}

// The owner head guard serializes competing reservations. The factory may run
// again on contention and must only construct data. Dispatch follows commit.
export async function findComputation(tx, id, create) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid computation id')
  const { findOrCreate } = await (adapter ??= loadAdapter())
  const noun = 'Computation'
  const row = await tx.get(noun, id)
  const thing = (record) => ({ $type: noun, $id: id, record })
  const result = await findOrCreate(
    { noun, key: id, text: id, mode: 'symmetric-collapse', data: { id } },
    {
      // Only a confirmed absence permits a mint. Similarity has no meaning
      // for an invocation digest, and the exact lookup already loaded the row.
      ports: {
        exact: async () => (row === null ? null : { id, score: 1, exact: true }),
        lexical: async () => [],
        vector: async () => [],
        thresholds: () => null,
      },
      backend: { get: async () => thing(row), create: async () => thing(create()) },
    }
  )
  const created = result.decision === 'minted' && result.mechanism === 'greenfield'
  const linked = result.decision === 'linked' && result.mechanism === 'exact'
  if (row === null ? !created : !linked) throw Error('Unresolved computation')
  const record = result.thing?.record
  if (!record || Object.getPrototypeOf(record) !== Object.prototype || record.id !== id)
    throw Error('Invalid computation record')
  if (created) tx.put(noun, id, record)
  return { created, record }
}

export async function join(tx, a, step, now, reserve) {
  const c = a.computation
  c.id = identity(a)
  const { created, record } = await findComputation(tx, c.id, () => {
    reserve()
    return { id: c.id, state: 'reserved', payer: a.id, attempt: step, checkAt: now + 60_000 }
  })
  c.payer = record.payer
  c.units = created ? 1 : 0
  a.attempt = step
  if (!matches(a, record)) throw Error('Conflicting computation')
  if (record.state === 'confirmed') {
    a.judgedAt = now
    a.judgment = record.judgment
    return a.judgment
  }
  // Each Action owns a durable continuation. Only the minting Action may
  // dispatch. A concurrent join needn't poll a provider that's still busy.
  a.wait = { key: a.key, wake: 'North/' + a.id + '/receipt', at: record.checkAt }
}
