import { describe, expect, it } from 'vitest'
import { RPC } from '../src/index'
import { rpcContext } from '../src/context'

describe('explicit RPC context bindings', () => {
  it('keeps the selected method proxies and original arguments without invoking them at registration', async () => {
    const calls: Array<[string, unknown[]]> = []
    const client = RPC<{
      Order: { get: (id: string) => string }
      draft: (strings: TemplateStringsArray, ...values: unknown[]) => string
      hidden: () => void
    }>({
      async call(path: string, args: unknown[]) {
        calls.push([path, args])
        return 'done'
      },
    })
    const { members } = rpcContext(client, ['Order', 'draft'])
    expect(Object.keys(members)).toEqual(['Order', 'draft'])
    expect('hidden' in members).toBe(false)
    expect(JSON.stringify(members)).toBe('{}')
    expect(JSON.stringify({ get: members.Order.get })).toBe('{}')
    await Promise.resolve()
    expect(calls).toEqual([])
    const order = { id: 'O4' }
    expect(await members.Order.get(order.id)).toBe('done')
    await members.draft`about ${order}`
    expect(calls).toEqual([['Order.get', ['O4']], ['draft', [['about ', ''], order]]])
    expect(calls[1]?.[1][1]).toBe(order)
  })

  it('rejects ambiguous names before selecting any property', () => {
    const client = new Proxy({} as Record<string, unknown>, {
      get: () => { throw Error('unexpected read') },
    })
    for (const keys of [['then'], ['toJSON'], ['bad.path'], ['constructor'], ['run', 'run']]) {
      expect(() => rpcContext(client, keys)).toThrow('Invalid or duplicate RPC binding')
    }
  })
})
