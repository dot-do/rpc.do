# Portable pause/resume seam

This is a distinct profile, not a claim that the Values interpreter can
persist heap, lexical cells, module state, or pending completions. A narrow
AST compiler accepts one async entrypoint with a return expression containing
bounded integers, binary addition/subtraction and explicit await pause(label)
fixtures. It lowers left-before-right into a validated versioned stack plan.
No parser/compilation action dispatches I/O; the runner yields the requested
step and label and accepts one supplied typed result at that exact occurrence.
A rejection completes abruptly without issuing the next pause.

A JSON checkpoint records the exact serialized plan and prior replies. On
resume, bounded deterministic replay reconstructs PC and stack before accepting
a new reply. Compilation and replay make no native Promise calls, execute no
author-provided source, and dispatch no external effects. The plan pin is an
exact equality check, not identity authentication. A real owner must authenticate
and persist replies and consume each step once; possession of a checkpoint
does not confer authority, and copying it does not provide deduplication.
Resource/validation failure remains out-of-language.

The first proof seam is an induction on expression nodes (accepted bounded
numeric cases): emitted instructions produce the same value or abrupt
completion and the same ordered sequence of pause labels and step replies as
left-to-right source evaluation. Separately show that forward stepping and
deterministic replay from the same authorized history reconstruct equivalent
state at each pause. The test uses one authored native counterpart only.

To extend to Values, use explicit call/try/finally/loop frames, an identity-
preserving heap/cell snapshot or reconstructable journal, and pending
completion kinds with exact scope and source labels. Then address jobs and
microtask ordering as a separate versioned semantics. This fixture does not
support native Promise resolution, general async finally, concurrent tasks, durable
storage/ownership, deduplication, or a Cap'n Web transport change.

Run with Bun after installing the repo's existing dependencies:

```sh
bun test experiments/durable-follow-up/{portable-values,portable-pause}.test.mjs
```

## Pending completion across a cleanup pause

Version 2 accepts one protected block ending with return/throw and a straight-
line finally block containing zero or more supported expressions and an
optional final return/throw (an entirely empty finally is not yet admitted).
The body and cleanup have disjoint instruction offsets. During replay the
closed machine recomputes the body's pending completion from the prior
validated replies before resuming a paused cleanup. A normal cleanup preserves
that completion; an explicit return, throw, or rejected pause in cleanup
replaces it. Out-of-language bounds/validation failures abort before any
further cleanup. Checkpoints include both plan segments in the exact pin;
missing or shifted prior replies cannot advance to a cleanup step.

Native authored traces cover normal cleanup after return or throw, overriding
return and rejection, and cleanup ordering. The fixture has no general
try stack, catch, loops, local environments, or async scheduling semantics.
