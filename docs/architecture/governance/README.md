# Governance

Governance controls: it controls the architecture lifecycle across
foundations, domains, and solutions — who may decide what, what
evidence a decision needs, how conformance is checked, and how
exceptions expire. Governance sits outside foundations because it
controls foundations too.

## What belongs here

- Decision rights and approval rules for architecture, conformance
  checking, exception handling, lifecycle gates, governance evidence.

## What does not belong here

- The decisions themselves (ADR records decisions), enforceable rules
  (standards enforce), dated evidence (surveys), domain/solution
  structure.

## Relations

Foundations constrain; governance controls whether the constraint was
honored. Standards enforce the rules governance adopts. ADR records
the decisions governance required. Surveys provide dated evidence
governance reviews.

## Value

Value: architecture decisions are made once, by the right owner, with
evidence, and stay conformant. Consumer: every lane proposing or
reviewing architecture change. Failure without it: decisions scatter,
exceptions never expire, conformance is opinion.
