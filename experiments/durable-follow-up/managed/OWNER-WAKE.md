# Where should a waiting Action resume?

Keep the placement opt-in. In this local comparison, a busy owner finishes 16 distinct follow-ups with 15 object invocations and one atomic task batch. The outer executor needs 119 object invocations for the same work. The owner's measured handler time is similar, and both paths write the same number of SQLite rows. Reducing idle activity matters for long waits.

## Placement

The RPC target admits approved Programs, checks grants and records reservations. It dispatches providers outside the owner. Each authenticated request groups up to 16 reservations and waits for their responses or timeouts outside the DO before grouping confirmations. Without this last step, independent provider responses raced the same owner head. Two exploratory runs took 122 and 142 gateway requests for admission alone. The final [test](owner-cost.node.mjs) checks five requests in each of the three cases below. Each unique judgment still has its own reservation and bill.

At delivery the implementation uses one of two paths.

- The **executor** reads the owner through v4, interprets a group of waits and submits a conditional batch.
- The **owner** loads the same [decision code](execution.mjs), [interpreter](workflow-reader.mjs) and [guarded transaction](owner-store.mjs) in a [local bundle](owner-bundle.mjs). The gateway sends a virtual time cutoff to the private [wake method](wake-owner.mjs). The owner selects the oldest contiguous group of up to 16 due waits. Starts and receipt lookups retain their place in the queue and go to the outer executor.

The owner rereads the index and checks current grants and remaining budgets. The interpreter requests evidence and current opportunity records as it reaches each authorized read. Within one microtask, the owner batches these requests under one read grant. The decisions have distinct task keys. Checkpoints update the pending index in order. All commands use the same initial head guard and new tasks require absence. A stale head forces a new decision. Oversized groups shrink before submission of any write. A lost write response never permits splitting or resending a paid attempt.

The standard [v4 gateway](https://github.com/dot-do/dotdo/blob/d441f1076808bc9b9b25cef8b210187ba571d100/packages/runtime/src/worker.ts) rejects wakes. Only a trusted bundle selects `withOwnerWake()`. It requires write authority, enabled batching and one strict owner. The follow-up subclass checks the exact scope and executor. Caller code, business IDs and effect commands are excluded from the wake request. The fixture uses a private executor credential and a virtual clock. Hosted execution needs an authoritative clock and narrowly scoped wake authority. A successful call returns the observed committed head internally, including on an empty retry. The gateway can repair a missing registry observation after losing a previous response. The executor receives only a count and a flag indicating more work.

## Five paired trials per workload

Run the [setup](README.md#reproduce) on Node 22.23.3. From `experiments/durable-follow-up/managed` run

```sh
OWNER_TRIALS=5 node --import tsx --test owner-cost.node.mjs
node --import tsx --test --test-concurrency=1 owner-wake.node.mjs graph-sharing.node.mjs meter.node.mjs
```

Each pair reverses execution order relative to the previous pair. Both placements receive the same compiled Program and current records. The test verifies complete final Action equality, one receipt per task and the independent bill. One Cap’n Web batch submits the workload. A separate idle sweep precedes shutdown. The harness restarts workerd with persistent SQLite, boots a new worker at day 394, and advances virtual time by one minute for the file. The measurements below start before that worker boots and end before the observer reads history.

| Workload | Placement | Gateway requests | Owner calls | Registry calls | SQL executions | Rows read | Rows written |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| One Action | Executor | 8 | 9 | 20 | 114 | 132 | 16 |
| One Action | Owner | 2 | 3 | 12 | 87 | 107 | 16 |
| 16 Actions, one judgment | Executor | 8 | 9 | 20 | 236 | 252 | 136 |
| 16 Actions, one judgment | Owner | 2 | 3 | 12 | 209 | 227 | 136 |
| 16 Actions, 16 judgments | Executor | 38 | 39 | 80 | 507 | 644 | 136 |
| 16 Actions, 16 judgments | Owner | 2 | 3 | 12 | 240 | 379 | 136 |

The local counts above were stable across five trials. Gateway requests and object invocations measure different boundaries. The owner path uses a discovery request and one wake. Owner calls include one real journal delivery alarm in every measured trial. The registry verifies the route and committed prefix on each protected read group and write. One idle sweep in either indexed mode still used one gateway request, one owner call and two registry calls. The harness does not simulate 394 days of idle sweeps.

| Workload | Placement | Cold worker to completion, ms | Delivery window, ms | Owner handlers, ms | Owner alarm, ms | Registry handlers, ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| One Action | Executor | 575.65 | 48.52 | 23 | 20 | 1 |
| One Action | Owner | 570.39 | 41.20 | 23 | 18 | 0 |
| 16 Actions, one judgment | Executor | 554.75 | 56.41 | 33 | 24 | 3 |
| 16 Actions, one judgment | Owner | 544.34 | 44.96 | 34 | 23 | 0 |
| 16 Actions, 16 judgments | Executor | 580.12 | 86.66 | 36 | 25 | 3 |
| 16 Actions, 16 judgments | Owner | 540.89 | 46.49 | 37 | 24 | 1 |

These are separate medians. The host uses a monotonic clock. Cold elapsed time includes starting the replacement Node worker and its scheduler. Delivery window time starts after boot, immediately before the clock advance. The additional `gatewayHeadersMs` diagnostic times fetches through response headers. The [local meter](meter-entry.mjs) records real handler entries and differences in v4's cursor counters, including constructor work. Each SQL execution is one `MeteredSql.exec` call. Nested local methods contribute SQL to the enclosing handler. The [collector](meter.mjs) unions overlapping intervals separately for the single owner and registry. Alarm time is included in owner time. Workerd timestamps are coarse and can remain unchanged within a turn. Zero means no measurable elapsed interval. Local sampling includes instrumentation overhead and cannot establish hosted billable duration or cost.

## Consumers and recovery

The [graph check](graph-sharing.node.mjs) binds a lazy DBPromise leaf to an approved Program. Reading sibling fields shares the parent. A reorder preserves the original request. Two independent traversals consume one paid judgment. Opening a leaf twice recovers one Action and an unused leaf never executes. After a restart both Actions observe a later opt-out. The relationship binding is explicit in this fixture.

The [Dataset check](https://github.com/dot-do/datasets.do/blob/d2147aa42dfc806b80aa38109a157460f66fd6c3/publisher/hosting/dataset/notify.test.mjs) uses its existing private owner signal and the same delayed delivery adapter. Four imports survive a dropped notification and cold restart, then share a retained shard read within one publisher request. Each keeps its source, proof, receipt and explicit operator activation. The test observes nine R2 GETs and four PUTs for staging. The Dataset owner retains its own import protocol and does not run the follow-up interpreter.

No stored rows or Program versions need migration. For rollback, stop dispatching the optional wake and resume the same pending rows through the existing outer executor. The [fault suite](owner-wake.node.mjs) covers that handoff, concurrent wakes, a lost reply, changed grants and limits, mixed queues, large records, receipt recovery and dropped files. Virtual time, file production, model billing and Dataset retention are simulated. Actual transport, workerd, SQLite, local R2 and process termination run in the tests.

Next measure a durable earliest-deadline signal for sparse owners. It must survive the gap between saving the wait and scheduling its wake, avoid an indexed sweep per idle owner, and coexist with the existing journal alarm. Keep external work and approval for publication outside the follow-up owner.
