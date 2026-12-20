# Linked module envelope: convergence checkpoint

`portable-linked-module/1` is a proposed single successor boundary between
the module linker and execution. It records canonical module order,
source-ordered direct requests, stable defining-cell IDs, local aliases,
canonical exported shapes, namespace aliases by their target module, and
slot-based operations. A runner receives no source or unresolved import
syntax. Every observation/write addresses a cell validated against the
linked shape. Namespace aliases refer to the target's exported table;
the export table survives forwarding without copying cell values.

The sole migration adapter reads the older bounded queued async namespace
profile, calls its existing link admission, and normalizes one acyclic
cross-section with at most one fixture await. No other input profile
silently falls back or coerces to the format. This adapter covers namespace
reads and membership resolved after linking, not first-class objects.
The reference envelope executor and pinned legacy executor use different
state representations. They agree with the native authored fixture for
success/rejection, live alias mutation, and source-ordered sibling
evaluation. The pinned TypeScript emitter artifact is consumed unmodified.
Prior artifacts keep their own old readers. General multi-await,
async SCC, dynamic imports, namespaces as values, and arbitrary JS
remain outside this first linked envelope migration.

The envelope validator checks shape, order, dependency reachability, and
initialization/write ownership before execution. It does not establish
that a structurally valid artifact was truly derived from a particular
source: a translation certificate or pinned compiler attestation remains
a separate boundary. Sorted module/name tables stabilize identity;
the recorded request sequence retains semantics and is not sorted.

## Optional exported scalar read

`runLinkedModuleEnvelope(envelope, { exportRead: { module, export, cell,
type } })` accepts one explicit descriptor. The module must be reachable
from entry and the named export must resolve to the exact claimed defining
cell in the linked artifact. Unexported, ambiguous, missing, foreign,
or stale binding descriptors cannot grant access. The scalar must have
the requested runtime type (`number` or `boolean`). Read runs only after
successful evaluation, and adds a distinct `output` record with the four
descriptor fields and `value`; failures produce no output. The fixture
matches native Node's final live export (8) even though its last trace
observation is different (3).

This checks provenance relative to the supplied admitted envelope. It is
not a source-translation attestation or an authorization to access a
different artifact. A caller requiring provenance across deploy revisions
must independently pin the expected envelope revision. No array or object
projection, host I/O, or stale cache read is introduced.
