# Follow an email to its registrar

A customer record stores one plain email address. The client derives a hostname locally. Only awaiting the registrar calls the snapshot through rpc.do.

```ts
const customer = read({ email: 'comet@Orbit.test' })
String(customer.email)                 // "comet@Orbit.test"
customer.email.domain.value            // "orbit.test"
await customer.email.domain.registrar  // "Mission Control Domains"
```

## Replay offline

Run from the rpc.do root with Bun 1.3.4. No dependency installation, network, credentials or standing service is needed.

```sh
bun --no-install experiments/typed-values/demo.ts
bun --no-install test experiments/typed-values/values.test.ts
```

The [demo](demo.ts) uses synthetic .test domains and an in-memory [binding](../../src/transports.ts). The [wrapper](values.ts) uses the repository's [RPC client](../../src/index.ts). All calls use the same local transport.

| What you do | Cumulative calls | What crosses the transport |
| --- | ---: | --- |
| Inspect or serialize a customer, read the domain or select the registrar | 0 | Nothing |
| Await two registrars for the same host concurrently | 1 | `snapshot.registrar("orbit.test")` |
| Read the first result again | 1 | Nothing new |
| Await a missing registrar | 2 | `snapshot.registrar("void.test")` returns `null` |

## What the experiment establishes

- Each `contacts(transport)` call owns its cache. Create one per authorized request and release. Hits, in-flight calls and misses share the exact normalized host. Failures can be retried. Subdomains stay distinct.
- Only the hostname leaves the wrapper. The demo stores no separate email document and has no paid fallback. The supplied transport must enforce access and serve only the intended snapshot. This experiment has no live authority or budget service.
- JavaScript needs an object to expose these extra properties. Native string methods, templates and JSON work, but a wrapper fails strict equality with a string. Use `customer.email.value` or `await customer.email` for a primitive, including as a Map key. Follow relationships before unwrapping. Awaiting or passing the registrar leaf to a promise combinator triggers the read.
- The parser accepts simple addresses with ASCII hostnames. It does not check mailbox validity, infer a registrable parent domain or contact DNS. Registrar data is fictional.

This experiment is isolated from the published package. Replay from the local worktree based on `8a7caac` with these experiment files present.
