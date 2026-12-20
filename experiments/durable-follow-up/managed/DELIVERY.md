# Which Actions should wait for a batch?

Use the owner for decisions. Use an alarm when timing matters. For a large background job, let one notification cover all work due in an owner through a given instant. Delivering that notification twice must be safe. The owner can recover if it never arrives.

## Two ways to ask for work

The [target](worker.mjs) authenticates a Cap’n Web batch before exposing these methods. The endpoint represents one principal in one private namespace.

```js
const request = { artifact, input }
const shared = await rpc.findOrCreate(request)
const deliberate = await rpc.run(request, 'R4')
```

- **Background review.** The fixture operator chooses `delivery: 'pipeline'` and enables reuse for `review@1`. The current grant must also allow reuse. The owner derives an exact identity from the principal, Verb, Program digest, model and normalized buyer request including its revision. The first caller gets `created` and later callers get `found`. This is an explicit policy for immutable inputs. Revision changes create new work. There is no permission to combine other Functions, callers or tenants.
- **Independent invocation.** The caller records R4 before sending. Identical retries recover that Action even after defaults change. R5 requests another judgment. With batch delivery, only the later waits of an explicit invocation are batched. The initial judgment still runs on submission.
- **Replay.** Use the original key, including the returned F key for a shared review. Replay reads historical evidence and checks current read access. It never consumes a wait, looks up a provider receipt or runs a Program.

The [background tests](background.node.mjs) send 32 concurrent requests with one immutable input. They produce one queued Action, zero immediate model calls, then one bill and one Task. Shared creation persists an obligation before any payment. At dispatch, the owner reserves the unit and replaces the start with a receipt lookup. A replacement can confirm the original bill even after the model default changes. A missing or conflicting bill leaves the attempt unresolved without a new paid call. Fresh checks include execution authority, reuse permission, remaining steps, deadline and task allowance.

## Direct delivery

The [local reader](../plan.mjs) uses an ai-workflows [native timer](scheduler.mjs). The second executor lowers the same serialized tree to a [stack machine](workflow-reader.mjs). Its [scheduler](workflow.mjs) bundles the pinned [ai-workflows state-machine storage adapter](https://github.com/dot-org-ai/primitives.org.ai/blob/df81af801f333f9ef8b329f1585bbe223afb3389/packages/ai-workflows/src/state-machine/durable-object-adapter.ts). It uses a separate SQLite Durable Object because the dotdo owner already needs its alarm for journal delivery. The experiment has no Cloudflare Workflows binding or Workflow entrypoint.

The scheduler keeps only the earliest reference. An [alarm](workflow-entry.mjs) presents it even if a competing owner client has advanced the Action. It also drains other due waits and updates the pointer. Each wait is checked and committed individually. The owner journal contains every outstanding obligation. The scheduler can restart with an empty directory. The test moves a registered physical alarm forward when virtual business time reaches its deadline. Workerd invokes the alarm handler. The harness parks delays below a minute until a tick to avoid repeated early firing while virtual time is frozen.

A reported registration failure triggers one retry. Loss of the checkpoint after a successful response requires a recovery scan. Production needs a supervisor for silent failures. A worker without a reader leaves obligations intact.

## Delayed delivery

The [batch adapter](pipeline.mjs) is an operator option for the fixture namespace. Both interpreters can consume the same outstanding work. Choose this path only where delayed completion is acceptable.

1. A periodic sweep reads the owner's pending index. If work is due, it records a repair marker in private R2 and sends one notice with a version and a time bound. No buyer data, key, authority, model response or executable code enters the stream.
2. In the fixture the next sweep can see a file after one virtual minute. The consumer uses v4's bounded roll reader, compares the notice with the marker and fetches due work from the owner. The owner verifies each wake, current grant and budget. The task uses a fresh opportunity read. The file is acknowledged after the batch. If a worker dies midway, the next reader sees only unfinished work.
3. Missing or unreadable output leads to direct recovery from the owner on the first sweep at least five virtual minutes after the notice. These times are test assumptions. No hosted latency guarantee is implied. A delayed wake past the Action deadline cannot extend its budget.

Miniflare's local Pipeline binding discards sends. The test supplies a simulated `send(batch)` implementation that writes files to persistent local R2. The virtual clock supplies sweep notifications. The [fault cases](pipeline.node.mjs) include two copies of a file, a process kill, missing output and malformed JSON. The separate [archive test](archive.node.mjs) withholds publication while the Action finishes, then duplicates and reverses archived records before two strict v4 syncs. A second credential can publish the projection but cannot mutate business records.

This bounded experiment assumes one sweeper per private namespace and one in-flight window. It has no hosted Pipeline, queue, K2 subscription, cron or retention contract. A multi-owner service needs isolated routes, bounded pages, backpressure, acknowledgment after verified progress, and a durable fallback schedule independent of the sink. Preserve newer queued rows when draining or switching back to direct delivery. A reader from before this experiment cannot process queued F keys. Drain those starts and reconcile outstanding paid attempts before rolling back the reader.

### When the owner can signal readiness

The indexed path discovers work. If a trusted owner already knows when a bounded group is ready, supply `drain` to [the same adapter](pipeline.mjs) in place of `store` and `deliver`. A private binding calls `notify()` after committing work and arming an independent repair alarm. The handler accepts no caller-selected namespace, Action, budget or credentials.

- The first notification conditionally creates the private in-flight marker. Later signals coalesce until its drain begins. The stream still carries only version and time.
- On matching output, a single sweeper removes the marker immediately before calling `drain()`. It leaves a new marker created during the drain intact. On rejection it conditionally restores the old marker. A hard stop in that interval requires the owner's repair alarm. Missing or corrupt output uses the existing five-minute fallback.
- The owner selects eligible work on its own clock and enforces leases, limits and current authorization. The notice time identifies the delivery window. It grants no entitlement to execute. A healthy bounded group can use one claim and one completion request with no pending-list calls. A larger group, expired claim or lost acknowledgement may require more calls.

The [known-owner checks](known-owner.node.mjs) cover 32 concurrent notifications, restart, a rejected send, duplicate, missing and malformed files, a later signal during a drain and an ambiguous delivery. Idle sweeps read the private marker in R2 without contacting the owner. The route still requires a periodic sweeper and a repair source at the owner. Use one mode and one supervised sweeper per private inbox. Concurrent sweeps share a promise. Restart the sweeper if a drain stalls indefinitely. Quiesce and drain the old mode before switching. On cutover, reconcile outstanding items once, including future lease deadlines.

## What changed in the cost test

The [16-Action check](volume.node.mjs) submits 16 independent keys serially to one owner. All have the same two deadlines. Both versions used two physical alarm callbacks. Each checked current eligibility 16 times in total, producing 16 independent judgments and Tasks.

| Cumulative timer checkpoint puts | After admission | Day 365 | Day 394 |
| --- | ---: | ---: | ---: |
| Initial experiment, register every pending item on every scan | 136 | 168 | 184 |
| Retain one earliest pointer | 1 | 2 | 3 |

The initial scan made 1 + 2 + … + 16 puts, replaced 16 timers at the hop and removed 16 at the end. The committed test checks registration, replacement and cancellation. These are observed adapter storage puts. Both runs wrote 148 owner journal versions including setup. Alarm settings, reads, RPC calls, active duration, archive delivery and model charges are separate costs. [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) treats alarm settings as writes. This local comparison cannot establish an invoice or a throughput ceiling.

The next bottleneck is the fixture's full `Pending/index` rewrite and repeated Program bytes. Partition by owner and due range, bound each drain, retain immutable Programs by digest, and measure verified effects per unit of total cost. Track unpublished and unaudited versions. [v4 batching](https://github.com/dot-do/dotdo/blob/c6e6196c5d2a369b74b5e33e763747de9b72b0b7/packages/runtime/bench/BATCH.md) saved calls for a busy owner while leaving owner SQL writes almost unchanged. The [earlier transport comparison](https://github.com/dot-do/dotdo/blob/c6e6196c5d2a369b74b5e33e763747de9b72b0b7/poc/mutation-parquet/transport/README.md) measured mutation delivery. Compare the same Action workloads end to end before adding another transport. [K2](https://developers.cloudflare.com/k2/reference/delivery-guarantees/) is a candidate when independent consumers need bounded redelivery. [Pipelines](https://developers.cloudflare.com/basin-pipelines/) can deliver batches into R2. In both cases the retained wait and effect receipt stay at the owner.
