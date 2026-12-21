# Canonical namespace graph

The opted-in namespace graph version negotiates one static-DAG envelope,
not separate wire formats for asynchronous observation and Unicode keys.
Its linked operands, defining cells, and scheduler are the existing canonical
ones. The receiver derives the key-observation and suspension requirements;
it never accepts asserted readiness or a claimed publication edge from the
sender.

The common slice allows zero, one, or two fixture-controlled awaits. Each
async owner must demonstrate a post-resume write to a mutable cell used by
a downstream namespace route. In a two-owner graph, the receiver derives
whether both owners are initially eligible or a transitive static dependency
delays one. Rejection does not admit a blocked dependent. A separately scoped, occurrence-checked
fixture reply delivers one owner at a time, after internal work quiesces;
only then does that owner get a resume job. A failing entry does not cancel
an already-started independent owner. Other sources can remain synchronous and
share the same namespace export table. Source spellings are compared by
their exact well-formed UTF-16 names, not normalization. Export readers
see only verified scalar cells after entry completion. Cycles, more than two awaits, arbitrary promises,
and ambient host effects remain outside this common namespace version;
the stricter older readers still negotiate separately.
