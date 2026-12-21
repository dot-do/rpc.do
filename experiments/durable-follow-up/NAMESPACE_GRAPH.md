# Canonical namespace graph

The opted-in namespace graph version negotiates one static-DAG envelope,
not separate wire formats for asynchronous observation and Unicode keys.
Its linked operands, defining cells, and scheduler are the existing canonical
ones. The receiver derives the key-observation and suspension requirements;
it never accepts asserted readiness or a claimed publication edge from the
sender.

This first common slice allows zero or one fixture-controlled await. An
async graph must demonstrate a post-resume write to a mutable cell used by
a downstream namespace route. Other sources can remain synchronous and
share the same namespace export table. Source spellings are compared by
their exact well-formed UTF-16 names, not normalization. Export readers
see only verified scalar cells after entry completion. Cycles, multiple
awaits, arbitrary promises and host effects remain outside this version;
the stricter older readers still negotiate separately.
