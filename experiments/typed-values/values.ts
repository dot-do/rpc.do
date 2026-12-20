import { RPC, type Transport } from '../../src/index.ts'

// Only a published snapshot is reachable. A miss has no upstream fallback.
export type Directory = {
  snapshot: { registrar(host: string): string | null }
}

// A boxed string keeps native methods, indexing, coercion and JSON serialization.
// Promise assimilation deliberately unwraps it to an ordinary string.
class TextValue extends String implements PromiseLike<string> {
  get value() { return this.valueOf() }

  then: PromiseLike<string>['then'] = (resolve, reject) =>
    Promise.resolve(this.value).then(resolve, reject)
}

function domainOf(email: string) {
  // Narrow demo grammar. Keep the original address, normalize only the host.
  const parts = /^[^@\s]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(email)
  const host = parts?.[1]?.toLowerCase()
  if (!host || host.length > 253 || host.split('.').some(label =>
    label.length > 63 || label.startsWith('-') || label.endsWith('-')
  )) throw new TypeError('Expected a simple email with a DNS hostname')
  return host
}

// One instance per authorized request and pinned snapshot. Never cache globally.
export function contacts(transport: Transport) {
  const rpc = RPC<Directory>(transport)
  const results = new Map<string, Promise<string | null>>()

  function lookup(host: string) {
    const hit = results.get(host)
    if (hit) return hit
    const request = rpc.snapshot.registrar(host).catch(error => {
      results.delete(host)
      throw error
    })
    results.set(host, request)
    return request
  }

  return function customer(row: { email: string }) {
    const host = domainOf(row.email)
    // Merely inspecting or selecting this leaf must never start a call.
    const registrar = Object.freeze<PromiseLike<string | null>>({
      then(resolve, reject) { return lookup(host).then(resolve, reject) },
    })
    const domain = Object.freeze(Object.assign(new TextValue(host), { registrar }))
    const email = Object.freeze(Object.assign(new TextValue(row.email), { domain }))
    return { ...row, email }
  }
}
