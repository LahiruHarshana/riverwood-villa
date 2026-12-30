# Derived rate dependencies

A derived plan references one parent. The graph must be a DAG.

Rejected:

- self-reference
- direct or indirect cycles
- missing parents
- archived parents
- incompatible accommodation assignments
- currency mismatch
- depth greater than 3

Graph writes run in a MongoDB transaction and bump `ratePlanGraphLock` so concurrent edits cannot create a cycle through write skew.

Archiving a parent with active children is blocked and returns the affected plan names.

Pricing inheritance is separate from meal, cancellation and restriction inheritance. Child plans keep their own commercial policies.
