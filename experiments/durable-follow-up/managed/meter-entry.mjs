// Workerd experiment only. Both v4 objects already use this exact cursor
// wrapper. Charge each synchronous exec to its own handler, even if other
// requests run while that handler is waiting on another object.
import { AsyncLocalStorage } from 'node:async_hooks'
import { DurableObject } from 'cloudflare:workers'
import { MeteredSql } from 'digital-objects/durable-worker'

const current = new AsyncLocalStorage()
const previous = new WeakMap()
const exec = MeteredSql.prototype.exec
MeteredSql.prototype.exec = function (...args) {
  try {
    return exec.apply(this, args)
  } finally {
    const span = current.getStore()
    const last = previous.get(this)
    const next = this.snapshot()
    previous.set(this, next)
    if (span) {
      for (const k of ['statements', 'errors', 'rowsRead', 'rowsWritten']) {
        span[k] += next[k] - (last?.[k] ?? 0)
      }
    }
  }
}

function trace(kind, method, invoke) {
  // For example, a wake can call this.getMany() and this.mutateBatch().
  // Count that as one RPC. Keep synchronous registry methods synchronous.
  if (current.getStore()?.kind === kind) return invoke()
  const span = { kind, method, start: Date.now(), statements: 0, errors: 0, rowsRead: 0, rowsWritten: 0 }
  const finish = (ok) => console.log('DO_METER ' + JSON.stringify({ ...span, end: Date.now(), ok }))
  return current.run(span, () => {
    try {
      const result = invoke()
      if (result instanceof Promise)
        return result.then(
          (value) => {
            finish(true)
            return value
          },
          (error) => {
            finish(false)
            throw error
          }
        )
      finish(true)
      return result
    } catch (error) {
      finish(false)
      throw error
    }
  })
}

export function metered(Base, kind) {
  class Measured extends Base {
    constructor(...args) {
      trace(kind, 'constructor', () => super(...args))
    }
  }
  // Wrap inherited methods too (including DurableOwner.alarm). Skip getters
  // and the platform base class. Never inspect arguments or return values.
  for (
    let p = Base.prototype;
    p !== DurableObject.prototype && p !== Object.prototype;
    p = Object.getPrototypeOf(p)
  ) {
    for (const name of Object.getOwnPropertyNames(p)) {
      const method = Object.getOwnPropertyDescriptor(p, name).value
      if (typeof method !== 'function' || Object.hasOwn(Measured.prototype, name)) continue
      Object.defineProperty(Measured.prototype, name, {
        value(...args) {
          return trace(kind, name, () => method.apply(this, args))
        },
      })
    }
  }
  return Measured
}
