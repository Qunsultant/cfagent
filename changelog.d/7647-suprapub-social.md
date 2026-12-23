### SupraPub social channel consolidation (#7579 slice 4, #7647)

Moved the social posting delivery into the SupraPub home:
per-platform publishers (X, Threads, Facebook, Instagram,
LinkedIn), live fetch transport, social config/draft, Slack
approval-card delivery, and token health now live in
`src/supra/suprapub/{core,ports,adapters,doors}/` behind the one
transport port (`createSocialTransport`, channel `social`) and
the `@supra/pub` barrel; the `src/agents/social/` homes are
deleted and zero old-path imports are pinned by test. Added the
`pub_social_channel` door (REST `GET /api/v2/pub/social` + MCP,
one Zod schema, short capability slug standard, booleans only).
Draft/approval/brief stores and goal/pipeline orchestration
remain agent-resident until slice 5. No behaviour change;
deploy held, no live proof claimed.
Door mechanism fixed in the same slice: every SupraPub operation is
one operations-registry entry whose strict Zod schemas generate the
REST route + OpenAPI and the MCP registration; the catalogue is
derived, with no hand-registered `pub_*` tools.
Docker fix (owner-direct): `wrangler.tekhub.jsonc` added to the
`.dockerignore` whitelist and Dockerfile runtime COPY (tekhub
ENOENT crash-loop), pinned by compose-config packaging test.
Migration runner batch path now converges on already-applied
effects (0008 backtick `ADD` duplicate-column wedge / startup
health 503), pinned by batch retry test.
