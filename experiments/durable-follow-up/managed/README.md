# Recover a follow-up after the worker dies

[Program proposal](../../../docs/DURABLE_PROGRAMS.md) · [Typed source](program.mjs) · [Acceptance test](follow-up.node.mjs) · [Design and next checks](DESIGN.md)

North submits buyer request R4 three times. On 19 December 2026 the provider accepts one judgment for 17 January 2028. The first RPC worker receives SIGKILL after the owner commits the wait and before the scheduler registers any timer. The test also shuts down workerd and reopens its persisted directory.

A replacement connects to the same namespace with fresh process state. It gets no Action ID, key, scheduled time or plan from the harness at boot. It reads the pending index, schedules day 365, then schedules the final 29 days. Both workers armed for day 394 attempt to deliver the same wake. Only one commits. In the eligible case Jo, the current assignee, gets one review task. The Program has no message-sending capability.

## Reproduce

Use disposable checkouts, Node 22.23.3 and local loopback. The test creates temporary directories and random local credentials. It needs no cloud account or paid model. Start in this branch at the rpc.do root.

| Input | Tested revision | Setup |
| --- | --- | --- |
| rpc.do | Based on [c187f61](https://github.com/dot-do/rpc.do/commit/c187f613bf2607048782e76178cb8f106fb4b576) with Cap’n Web 0.12.0 and TypeScript 5.9.3 | Use the locked root and core dependencies with pnpm 10.18.2. |
| dotdo v4 | [6acc37b](https://github.com/dot-do/dotdo/tree/6acc37baf5e1c133eaf6b6db8f1c57b0833ed63f/packages/runtime), identical tree to [c6e6196](https://github.com/dot-do/dotdo/commit/c6e6196c5d2a369b74b5e33e763747de9b72b0b7) | Use its [scoped install](https://github.com/dot-do/dotdo/blob/6acc37baf5e1c133eaf6b6db8f1c57b0833ed63f/packages/runtime/RUNBOOK.md#local-install-and-verification) including its own primitives submodule at `bedde68571fb4aa73903ba512a3b931f74dc4b9a`. |
| Open primitives | [df81af80](https://github.com/dot-org-ai/primitives.org.ai/tree/df81af801f333f9ef8b329f1585bbe223afb3389) | Prepare a separate checkout with the [workspace setup](https://github.com/dot-org-ai/primitives.org.ai/blob/df81af801f333f9ef8b329f1585bbe223afb3389/verification/README.md#run-locally). The test imports ai-functions, ai-workflows and digital-specs here. |

```sh
export DOTDO_RUNTIME=/absolute/path/to/dotdo/packages/runtime
export PRIMITIVES=/absolute/path/to/primitives.org.ai
pnpm install --frozen-lockfile --ignore-scripts
pnpm install --dir core --frozen-lockfile --ignore-scripts
pnpm exec tsup
cd experiments/durable-follow-up/managed
node --import tsx --test --test-concurrency=1 *.node.mjs
```

For just the crash and recovery demonstration, run this from the same directory.

```sh
node --import tsx --test --test-name-pattern='SIGKILL' follow-up.node.mjs
```

The test prints a `digital-specs` comparison of the journal and the provider’s separate bill. Expect one A7, one unit on model@1, wakes at days 365 and 394, one task for Jo, `follow-up@1` and `verification: pass`. The observer supplies the expected values. The result is unattested.

## What the 34 checks establish

| Mechanism | Evidence | Boundary |
| --- | --- | --- |
| [Compilation](program.node.mjs) | Six checks cover typed syntax, branches, short-circuiting, labels, loop occurrences, limits and durability detection. | Only two approved follow-up artifacts can execute at this endpoint. No general-purpose sandbox or TypeScript type checker. |
| [Integration](follow-up.node.mjs) | Seventeen checks run the binding and exercise admission, worker loss, authorization, costs, defaults, scheduling, suppression, replay and stale reads. | Loopback Cap’n Web and Miniflare with persisted SQLite. One tenant, one principal, one strict owner and a local test grant. |
| [Scheduler](scheduler.node.mjs) | Three checks exercise native timer delivery, startup discovery, overdue waits and a stuck obligation. | Virtual business time. The ai-workflows local timer is real. No hosted Workflow or multi-year retention trial. |
| [Replay](evidence.node.mjs) | Eight data-only checks cover evidence loss, substitutions, missed deadlines and outcome consistency. | The reader knows this contract. A missing reader blocks replay. An absent observation is inconclusive. |

The task, receipt, wake consumption, remaining allowance and Action outcome share one guarded owner batch. Closure or an opt-out suppresses. An incomplete policy holds. Revoked access stops before the protected read. A competing closure after the read forces the owner to reject the stale batch and reconsider the decision. The provider runs a deterministic `ai-functions` Code handler and bills each dispatch to independent SQLite. The amount and model are synthetic. A lost reply leaves the reservation outstanding.

The original [Bun checks](../README.md) still run separately. This experiment changes no exported client API, deployed service, package or existing consumer.
