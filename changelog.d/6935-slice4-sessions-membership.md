### Admin tenant queues read memberships + sessions from D1 (#6935 slice 4)

The admin tenant-queues handler no longer reads memberships or sessions from the SessionStore DO: memberships come from `D1MembershipStore.listAll()`, sessions from the D1 session listing, aliases from the D1 alias store, and the caller check from `wiredMembershipStore` — all pre-existing D1 ports; no new migration, no route changes, no MCP function.

Scope change, stated plainly: S4 as filed also carried D3 (/clear) and the deletion of the flag-gated DO session path. Neither is ready and neither is in this slice. D3's filed replacement would have deleted the login session, which /clear never does — /clear clears the conversation (transcript in the Orchestrator DO's storage, messages in the DO SQLite) while the user stays signed in, and neither store has a D1 home. The /clear forward stays as a named exception in the unidirectional gate test. The DO session composition stays until the S15 D1 homes exist.

Also adds SupraWay SW-17 (the replacement way, name draft): move a deterministic call to its one registered home, delete the old path, pin the move with the gate test; a site that cannot move is named as a gate exception, never silently.
