import { RPC, http } from 'rpc.do'

// rpc.do forwards its HTTP argument to Cap'n Web 0.12.0. A Request carries
// the bearer header separately from the portable plan and its input.
export function client(url, credential) {
  return RPC(
    http(
      new Request(url, {
        headers: { authorization: 'Bearer ' + credential },
        redirect: 'error',
      })
    )
  )
}

// The managed binding inspects compiler output before invoking any Function.
// The operator selects this endpoint. Unsupported plans never fall back to JS.
export async function bind(rpc, artifact, save) {
  const plan = JSON.parse(artifact)
  const target = await rpc.capabilities()
  if (
    plan.durable !== true ||
    target.run !== plan.format ||
    target.reader !== plan.reader ||
    !Number.isSafeInteger(target.maxWaitDays) ||
    target.maxWaitDays < 394
  )
    throw Error('Unsupported durable Program')
  return async (key, input, computation) => {
    if (computation !== undefined && (!target.computation || target.computation !== computation?.policy))
      throw Error('Unsupported computation policy')
    const request = { artifact, input, ...(computation !== undefined && { computation }) }
    await save(key, request)
    return rpc.run(request, key)
  }
}
