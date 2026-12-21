# Closed-bundle dynamic wait cycle

The negotiated experiment admits a synchronous static DAG with exactly one
literal, entry-local awaited dynamic import. The known target is outside the
entry's static lineage, and its static requests reach back to the entry.
There are no fixture replies, other awaits, ambient module resolution, or
other sources of execution. Cross-module edges are checked at admission.

A cycle is reported only after the admitted machine is quiescent and the live
continuation and waiting module records witness the entire return path.
`BlockedModuleCycle` is a host inspection result with an explicit wait graph,
not an ECMAScript rejection or successful completion. Inspection/replay does
not resume the machine, settle a promise, or authorize a host action.

The Node comparison observes real target-graph progress before inspecting
pending status. It also imports a separate control module successfully after
the checkpoint. The native harness does not infer blockage from elapsed time
or interpret a process exit code as Promise semantics.
