// JSON.stringify probes a callable path for toJSON. A dynamic RPC proxy would
// otherwise treat that probe as a remote invocation. Limit this behavior to
// selected paths so existing, unwrapped RPC clients keep their original API.
function selectedPath<T>(path: T): T {
  if (typeof path !== 'function') return path
  return new Proxy(path, {
    get(target, key, receiver) {
      if (key === 'toJSON') return undefined
      return selectedPath(Reflect.get(target, key, receiver))
    },
  })
}

/**
 * Expose only selected, typed RPC paths. The client retains its transport
 * and method call results, including pipelined promises.
 * The host supplies a trusted list. Looking up a path on an RPC proxy cannot
 * prove that it exists or that the server will authorize a call.
 */
export function rpcContext<Client extends object, const Key extends keyof Client & string>(
  client: Client,
  names: readonly Key[],
) {
  const seen = new Set<string>()
  for (const name of names) {
    if (
      typeof name !== 'string' ||
      !name ||
      name.trim() !== name ||
      name.includes('.') ||
      name in Function.prototype ||
      ['prototype', 'then', 'catch', 'finally', 'toJSON'].includes(name) ||
      seen.has(name)
    ) {
      throw new TypeError(`Invalid or duplicate RPC binding: ${String(name)}`)
    }
    seen.add(name)
  }
  const members = Object.fromEntries(names.map(name => [name, selectedPath(client[name])])) as Pick<Client, Key>
  return { id: 'rpc.do', members: Object.freeze(members) } as const
}
