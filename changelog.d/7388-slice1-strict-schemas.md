### API

- **Strict per-field Zod schemas on the saga, auth & public, and messaging & social bridged routes (#7388, slice 1):** the seven generic `GenericDomain*` usages in these three route files are replaced by strict per-field `z.object({...})` request and response schemas derived from the handlers, so the generated OpenAPI spec now names every field Scalar shows; the generic schemas are marked `@deprecated` in place (deleted at the end of Phase A). No behavior change: the spec diff is schema additions only (343 → 313 free-form operations), all behavior suites stay green.
