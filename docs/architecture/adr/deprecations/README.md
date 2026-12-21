# Deprecation ADRs

Owner direction 2026-12-20: anything built that is unnecessary or
useless gets a deprecation ADR here, so the fleet knows what we are
retiring, why, and what replaces it. Every lane identifies
deprecations daily as part of its job and records them here; a
deprecation found in chat, a PR, or a survey is not recorded until it
is an entry in this folder.

The transition ledger (`docs/architecture/transition/deprecations.md`)
is the transition log (files, consumers at deprecation, deletion
condition). This folder is the decision record. Cross-link both;
duplicate neither wholesale.

## What belongs here

- A mechanism, surface, registry, context, guard, or code path ruled
  unnecessary, harmful, or superseded — including things never built
  because the ruling forbids building them.
- The decision, not the migration plan: migration slices live in
  issues; this entry names the successor and the proof required.

## Required fields

Every entry carries, in order: Status, Date, Deciders, Issue, Class,
then Context, Decision, Why, Successor, Zero-caller proof, Archive
path, Consequences. `tests/adr_structure_pin_8051.test.ts` enforces the
fields. Archive is always a rename under repo-root `archive/` with
mirrored paths — never delete. Deletion needs zero consumers, an
owner decision, and a gate amendment.

## Index

See `../README.md` (deprecations section).
