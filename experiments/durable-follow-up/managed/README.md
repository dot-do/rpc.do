# Recover a follow-up after the worker dies

[Program proposal](../../../docs/DURABLE_PROGRAMS.md) · [Typed source](program.mjs) · [Acceptance test](follow-up.node.mjs) · [Design and next checks](DESIGN.md) · [Execution costs and batch delivery](DELIVERY.md)

North submits buyer request R4 three times. On 19 December 2026 the provider accepts one judgment for 17 January 2028. The first RPC worker receives SIGKILL after the owner commits the wait and before the scheduler registers any timer. The test also shuts down workerd and reopens its persisted directory.

A replacement connects to the same namespace with fresh process state. It gets no Action ID, key, scheduled time or plan from the harness at boot. It reads the pending index, schedules day 365, then schedules the final 29 days. Both workers armed for day 394 attempt to deliver the same wake. Only one commits. In the eligible case Jo, the current assignee, gets one review task. The Program has no message-sending capability.

The same compiled bytes also run on a second interpreter with a SQLite Durable Object alarm. Neither path binds Cloudflare Workflows. An operator can choose delayed, batched execution for a private owner. The [background example](background.node.mjs) queues one exact review for 32 authorized callers. The [pipeline test](pipeline.node.mjs) delays independent Actions, redelivers a partial batch after process death and exercises a missing file.

The [shared judgment example](sharing.node.mjs) gives 16 independent Actions a single paid attempt. A second run kills the paying worker and recovers all 16 from one receipt. See [identity, recovery and request counts](DELIVERY.md#sharing-one-judgment-across-actions).

## Reproduce

Use disposable checkouts, Node 22.23.3 and local loopback. The test creates temporary directories and random local credentials. It needs no cloud account or paid model. Start in this branch at the rpc.do root.

| Input | Tested revision | Setup |
| --- | --- | --- |
| rpc.do | Based on [6f70b15](https://github.com/dot-do/rpc.do/commit/6f70b1553f4ada0fb844e409feb1114b17c51bb6) with Cap’n Web 0.12.0 and TypeScript 5.9.3 | Use the locked dependencies. This run used pnpm 11.25.0 at root and 9.15.1 inside core and the primitives workspace. |
| dotdo v4 | [db142e9e](https://github.com/dot-do/dotdo/tree/db142e9e7f49c90be5f10747419e2f077c89617e/packages/runtime) | Use the [scoped install](https://github.com/dot-do/dotdo/blob/db142e9e7f49c90be5f10747419e2f077c89617e/packages/runtime/RUNBOOK.md#local-install-and-verification) including its own primitives submodule at [133c2317](https://github.com/dot-org-ai/primitives.org.ai/commit/133c2317677e9c5d4662e16a84a08b7846eb3b42). |
| Open primitives | [df81af80](https://github.com/dot-org-ai/primitives.org.ai/tree/df81af801f333f9ef8b329f1585bbe223afb3389) | Prepare a separate checkout with the [workspace setup](https://github.com/dot-org-ai/primitives.org.ai/blob/df81af801f333f9ef8b329f1585bbe223afb3389/verification/README.md#run-locally). The test imports ai-functions, ai-workflows and digital-specs here. |
| Exact matching | [933195ac](https://github.com/dot-org-ai/primitives.org.ai/tree/933195ac521bdba584354b5078ffa5d2639d5dc0) | The [bridge](find-computation.mjs) reads two pinned TypeScript files from the separate primitives checkout with Git and bundles them in memory on first use. Use Git with `--no-lazy-fetch`. Fetch `apis-directory/cascade` in that checkout if the object is missing. |

```sh
export DOTDO_RUNTIME=/absolute/path/to/dotdo/packages/runtime
export PRIMITIVES=/absolute/path/to/primitives.org.ai
pnpm install --frozen-lockfile --ignore-scripts
(cd core && pnpm install --frozen-lockfile --ignore-scripts)
pnpm exec tsup
cd experiments/durable-follow-up/managed
node --import tsx --test --test-concurrency=1 *.node.mjs
```

For just the crash and recovery demonstration, run this from the same directory.

```sh
node --import tsx --test --test-name-pattern='SIGKILL' follow-up.node.mjs
```

The test prints a `digital-specs` comparison of the journal and the provider’s separate bill. Expect one A7, one unit on model@1, wakes at days 365 and 394, one task for Jo, `follow-up@1` and `verification: pass`. The observer supplies the expected values. The result is unattested.

To run just the executor handoff, background dispatch and cost checks, use

```sh
node --import tsx --test --test-concurrency=1 parity.node.mjs background.node.mjs pipeline.node.mjs known-owner.node.mjs volume.node.mjs
```

For the shared judgment and its recovery checks, use the same RPC checkout and run this once with the runtime above and once with [6acc37ba](https://github.com/dot-do/dotdo/tree/6acc37baf5e1c133eaf6b6db8f1c57b0833ed63f/packages/runtime) and its original primitives submodule for the single-read comparison.

```sh
node --import tsx --test --test-concurrency=1 find-computation.node.mjs sharing*.node.mjs
```

## What the checks establish

| Mechanism | Evidence | Boundary |
| --- | --- | --- |
| [Compilation](program.node.mjs) | Six checks cover typed syntax, branches, short-circuiting, labels, loop occurrences, limits and durability detection. | Only two approved follow-up artifacts can execute at this endpoint. No general-purpose sandbox or TypeScript type checker. |
| [Integration](follow-up.node.mjs) | Seventeen checks run the binding and exercise admission, worker loss, authorization, costs, defaults, scheduling, suppression, replay and stale reads. | Loopback Cap’n Web and Miniflare with persisted SQLite. One tenant, one RPC principal, one strict owner and a local test grant. |
| [Scheduler](scheduler.node.mjs) | Three checks exercise native timer delivery, startup discovery, overdue waits and a stuck obligation. | Virtual business time. The ai-workflows local timer is real. No hosted Workflow or multi-year retention trial. |
| [Replay](evidence.node.mjs) | Eight data-only checks cover evidence loss, substitutions, missed deadlines and outcome consistency. | The reader knows this contract. A missing reader blocks replay. An absent observation is inconclusive. |
| [Second reader](workflow-reader.node.mjs) and [handoff matrix](parity.node.mjs) | Both readers agree on labels, evidence, branch selection and step exhaustion. Sixteen handoffs cover both directions, same-executor recovery and four outcomes. | Two approved Programs. Both readers use the same owner, policy checks, guarded effects and replay code. |
| [Alarms](workflow.node.mjs), [repair](reconcile.node.mjs) and [billing](receipts.node.mjs) | Reopen timers, reject stale wakes, retry a known failed registration and recover an original receipt after billing. | The local provider supports lookup. An ambiguous bill never permits a second charge. |
| [Volume](volume.node.mjs) and [background review](background.node.mjs) | Equal deadlines share an alarm. Exact, authorized requests can share an Action. An intentional repeat remains separate. | One small namespace. No aggregate provider quota or load-test claim. |
| [Sharing](sharing.node.mjs), [policy](sharing-policy.node.mjs) and [recovery](sharing-recovery.node.mjs) | One payment across independent Actions. Includes competing workers, late confirmation, large evidence, budget exhaustion and conflicting receipts. | Exact matches in one owner with explicit reuse permission and delayed delivery. |
| [Batches](pipeline.node.mjs), [owner signals](known-owner.node.mjs) and [archive](archive.node.mjs) | Late, duplicate, missing and corrupt output, partial acknowledgment and an independently lagging view. | Real local R2 and v4 publication. Pipeline send, file timing and periodic notifications are simulated. |

The task, receipt, wake consumption, remaining allowance and Action outcome share one guarded owner batch. Closure or an opt-out suppresses. An incomplete policy holds. Revoked access stops before the protected read. A competing closure after the read forces the owner to reject the stale batch and reconsider the decision. The provider runs a deterministic `ai-functions` Code handler and bills each dispatch to independent SQLite. The amount and model are synthetic. A lost reply leaves the reservation outstanding until a compatible executor can confirm the original receipt.

The original [Bun checks](../README.md) still run separately. This experiment changes no exported client API, deployed service, package or existing consumer.
