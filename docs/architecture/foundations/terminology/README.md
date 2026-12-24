# Terminology

Canonical glossary: one term, one meaning; capability/domain/type names; banned synonyms and vendor terms mapped to neutral terms.

## What belongs here

- Terminology definitions and records owned by this foundation concept.

## What does not belong here

- Domain architecture, solution documents, vendor specifics
  (`docs/architecture/technical/`), or dated evidence (survey).

## Value

Value: Everyone means the same thing by the same word; neutral terms in architecture/solution documents. Consumer: Every author and reviewer. Failure without it: Synonyms drift, vendor terms become architecture, search fails.

## Canonical terms (seed)

| Term | Meaning | Banned synonyms / vendor terms → neutral |
|---|---|---|
| domain | Structural view of the whole system | area, pillar |
| solution | Capability architecture conforming to enterprise/domain | design (legacy folder name) |
| foundation | Input constraining design before it exists | — |
| platform database | Managed relational store behind adapter | D1 |
| object storage | Managed blob store behind adapter | R2 |
| stateful actor | Single-threaded stateful component behind adapter | Durable Object |
| runtime | Serverless execution environment behind adapter | Workers |
| deployment tooling | CLI/config that deploys the runtime | Wrangler |
| vendor home | `technical/`, the only place vendor names live | — |

Vendor names belong only in `docs/architecture/technical/` and in
code/config. Architecture and solution documents use neutral terms.
