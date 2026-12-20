# Static ESM linking wave

This local experiment extends static graph coverage independently of the
closed two-module function/setter fixture. It models in-memory, synchronous
named-import graphs with explicitly initialized let/const cells, aliases,
deterministic dependency order, cycles, and TDZ observations. Each module
initializes once per invocation. Link-time admission validates every module
and instruction before interpretation. Effects are only trace observations.

Run from the RPC repository with its existing TypeScript and Cap'n Web
dependencies: `bun test experiments/durable-follow-up/static-esm-graph.test.mjs`.
The test compares two fixed expected traces against the exact hand-authored
fixture files in an isolated native Node subprocess and the interpreted
versioned artifact across an in-process Cap'n Web batch. No dynamic or remote
source is run by the subprocess. Two-second timeout, bounded output and
32 MiB old-space limit apply to each native comparison.

Known boundaries: no default/star exports, forwarding, namespace imports,
import attributes, general expressions or JS early errors, var/functions/
classes, dynamic import, continuations, jobs, async loading or top-level
await. Writes to imported names and const cells are outside this profile.
The cyclic evaluator has fixture conformance only; it does not establish
general ECMA-262 linkage and evaluation parity. Neither host behavior nor
compiler preservation is formally proved.

## Opt-in bounded async DAG wave

`portable-esm-one-await-dag/1` allows a single top-level `await pause(1)`
(fulfillment) or `await pause(0)` (rejection) across an acyclic graph.
`pause` is a modeled fixture operation, not a global authority or general
Promise. A pending sibling does not block an independent sibling from
starting; dependents wait for completion and are suppressed on rejection.
All instructions and graph ancestry are checked before interpretation.
The underlying synchronous profile still rejects awaits and supports its
existing cycle/TDZ fixtures.

`bun test experiments/durable-follow-up/async-esm-graph.test.mjs` compares
fulfillment and rejection trace cases to hand-authored native Node fixtures
and to the same plan over Cap'n Web. It does not establish general ECMA-262
asynchronous ordering, dynamic import, Promise resolution, job queue timing,
multiple awaits, or cyclic async module behavior. The interpreter uses one
bounded local deterministic job, never fetches a module or runs source.

## Queued fixture awaits

`portable-esm-queued-await-dag/1` permits up to eight fixture awaits in an
acyclic artifact. FIFO continuation jobs can keep sibling modules suspended
at the same time and allow serial awaits in one module. A fulfilled job
unblocks parents; ready ancestors use the deterministic module evaluation
order. A rejected dependency suppresses its dependents, not unrelated
already-started jobs. The Node reference drains settled fixture work once
after observing the entry module's completion or rejection. As before, real
Promise assimilation, top-level await cycles, actual asynchronous host I/O,
and general scheduling parity are not supported or proved.

`bun test experiments/durable-follow-up/queued-esm-graph.test.mjs`
compares both ordered traces through the portable endpoint against the fixed
inert native Node fixtures, and rejects forged over-budget artifacts before
runtime observation. The one-await format and semantics remain distinct.
