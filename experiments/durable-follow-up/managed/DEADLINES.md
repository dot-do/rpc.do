# When should a quiet owner wake?

Use one durable alarm for the next time a private inbox needs work. A [394-day local comparison](deadlines.node.mjs) skipped all 392 idle checks. Sixteen Actions shared one paid judgment, two delivery windows and one batch of sixteen tasks. The owner and registry still wrote the same number of SQL rows. Alarm storage adds a small, separate write cost.

## Where the deadline lives

The operator can select `{ delivery: 'pipeline', ownerWake: true, deadlines: true }` in the [fixture](fixture.mjs). The existing indexed sweep remains the default.

1. The [owner](owner-store.mjs) atomically records each wait with the Action and the full pending index. The authenticated executor uses that committed snapshot to move an earlier deadline forward before replying. It ignores older replies by journal sequence. An ambiguous write triggers reconciliation.
2. The [scheduler](deadline.mjs) keeps the next timestamp in the existing [ai-workflows timer DO](workflow-entry.mjs). Its alarm signals the executor. Pipeline I/O, model calls and task decisions remain outside that timer handler. The owner keeps its separate v4 journal alarm.
3. A due signal reserves the existing [private R2 marker](pipeline.mjs) and sends one time hint. The timer checks for output one virtual minute later. A missing or corrupt file or a rejected send leaves a fallback at five minutes from reservation. New arrivals join the open window. Only the owner can authorize an effect.
4. The owner checks current time, authority, eligibility and allowance. After a bounded group, the executor reserves another window if more work is due. Otherwise it reads the pending index once to find the next deadline or clear the checkpoint.

Startup always checks durable state before accepting submissions. With an unchanged future deadline, a cold start cost one R2 GET, one owner gateway read and one timer sync without rewriting the pointer. Killing the worker after the wait commit and before registration added one checkpoint put and one alarm setting on recovery. A crash after a task commit left the unacknowledged file available for a harmless retry. For rollback, stop the deadline worker and reopen the same inbox with `deadlines: false`. The indexed reader drains existing windows. Turning the option back on discards a stale timer. Neither switch migrates owner rows.

## Five paired trials

Use the [same setup and input revisions](README.md#reproduce) as the [owner comparison](OWNER-WAKE.md). Run from `experiments/durable-follow-up/managed` on Node 22.23.3.

```sh
DEADLINE_TRIALS=5 node --import tsx --test --test-name-pattern='compare 394' deadlines.node.mjs
node --import tsx --test deadlines.node.mjs
```

One Cap’n Web request submitted 16 keys. Both paths checked each virtual day through day 394 plus the two file windows one minute after the day 365 and 394 wakes. Each run included boot, admission, delivery, cancellation and three real journal alarms. The benchmark waited for each journal burst to finish and checked the delivered head against the committed head after metering. It compared every final Action and the independent provider ledger. Pair order alternated.

| Local measurement | Indexed sweep | Deadline |
| --- | ---: | ---: |
| Idle gateway calls | 392 | 0 |
| All runtime gateway calls | 402 | 10 |
| Owner invocations including journal alarms | 405 | 13 |
| Registry invocations | 825 | 41 |
| Timer sync calls and alarm callbacks | 0 | 6 + 4 |
| Total object invocations excluding test controls | 1,230 | 64 |
| Virtual clock control calls to timer | 0 | 8 |
| Private pipeline R2 GETs | 399 | 5 |
| Private pipeline R2 PUTs / lists / deletes | 4 / 2 / 4 | 4 / 2 / 4 |
| Owner and registry SQL rows read | 4,540 | 620 |
| Owner and registry SQL rows written | 363 | 363 |
| Timer checkpoint gets / puts | 0 / 0 | 21 / 5 |
| Timer alarm settings | 0 | 4 |
| Median owner handler time, ms | 181 | 90 |
| Median registry handler time, ms | 30 | 2 |
| Median timer sync and callback time, ms | 0 | 6 |

Counts were stable across five pairs. Gateway calls and internal invocations cover different boundaries. Timer gets count adapter data reads, excluding alarm metadata and virtual clock controls. Timer settings exclude the harness moving each registered alarm forward. Pipeline R2 counts include simulated file production. The [meter](meter.mjs) unions overlapping owner and registry spans per object. Timer duration sums sync and callback intervals in workerd. Timestamps are coarse. The medians are independent and measure local handler time. They cannot establish hosted billable duration or price.

## Limits

This experiment runs one supervised writer and sweeper for one private owner. The supervisor restarts a failed worker. One failed signal handler gets a retry from persisted state. The virtual driver also detects an absent alarm when its deadline arrives and rearms it. A hosted service needs independent supervision for silent timer loss, repeated failures and the gap between accepting a signal and completing the sweep. Multiple concurrent writers need a durable, ordered handoff from every writer or a fenced owner. A long-lived process cannot discover an unrelated writer's earlier wait by itself.

Actual Cap’n Web, workerd alarms, persistent local SQLite, local R2 and process termination run in the checks. Time, model costs and Pipeline output are simulated. Sparse delivery still rewrites the complete pending index. Compare bounded partitions and frequent cold restarts before choosing this mode for high-volume owners.
