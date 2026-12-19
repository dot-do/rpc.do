# Will a buyer request survive a 394-day wait?

**Start with the [managed integration](managed/README.md)** for authenticated RPC, dotdo v4 storage, competing schedulers and a process kill before registration. The original Bun experiment below remains a smaller regression suite.

This offline experiment exercises the proposed [durable Program](../../docs/DURABLE_PROGRAMS.md#how-a-run-survives-a-year) through the existing RPC client. Three submissions in one batch should recover Action A7. If opportunity O7 is still eligible when the wait expires, the owner should record one review task. Otherwise the owner should suppress it.

## Run locally

Use Bun 1.3.4 with the repository dependencies installed. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm install --dir core --frozen-lockfile
cd experiments/durable-follow-up
bun --no-install test ./compiler.bun.mjs ./follow-up.bun.mjs ./spend.bun.mjs
```

The 13 tests use synthetic requests and a virtual clock. They need no credentials or external services. The fetch handler routes each HTTP batch directly to a local Cap’n Web target. The database files live in temporary directories.

## What the checks cover

- [Compiler](compiler.bun.mjs) · The [small compiler and reader](plan.mjs) use the repository’s TypeScript parser for the expressions in [this fixture](fixture.mjs). Every call is awaited. Both branches survive JSON serialization. Only the selected branch runs. An unknown call in either branch fails compilation.
- [Recovery](follow-up.bun.mjs) · Each driver command starts a fresh [worker process](worker.mjs). SQLite retains the selected plan, step results, remaining budget, deadlines and receipts. Tests drop a reply, change the default revision, deliver duplicate wakes at days 365 and 394, and interrupt work on both sides of the task write. A fresh eligibility check inside the write transaction catches closure after the earlier read. Removing evidence makes replay inconclusive.
- [Spending](spend.bun.mjs) · A separate experiment stores the simulated provider charge and the owner’s reservation in different SQLite databases. Losing the provider reply leaves no money for a paid fallback. Recovery reconciles the existing receipt.

## Limits

The standalone Bun experiment uses a narrow compiler so it can run independently of the original experiment. The reader accepts one trusted fixture with one occurrence of each operation. The two Program revisions differ only by label. The tests use a single owner, simulated grants, a deterministic judgment and manually delivered wakes. The instruction counter bounds one interpreter pass. The charge reconciliation check runs separately from the RPC target.

The experiment adds no client API or automatic recovery to existing applications. The [managed test](managed/follow-up.node.mjs) exercises the missing timer registration and independent billing checks separately.
