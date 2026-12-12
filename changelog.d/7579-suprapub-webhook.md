### SupraPub foundation + webhook consolidation (#7579 slice 2)

Created the SupraPub foundation (`core/`, `ports/`, `doors/`), moved the
delivery contract, suppressor, claim layer, and webhook endpoint config
into `core/`, put Slack and webhook behind the one transport port, moved
webhook transports and edge doors into `adapters/`/`doors/` (old homes
deleted), and wired the delivery door catalogue through the existing V2
API (`GET /api/v2/pub/door`) and MCP (`pub_door_catalogue`) pattern with
one Zod schema. No behaviour change; deploy held, no live proof claimed.
