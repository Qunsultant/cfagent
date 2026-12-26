# SupraSoc solution

SupraSoc is the BizHub capability owning referrals, growth surfaces,
external-ad monetization, the revenue summary, and BizCopilot tenant,
account, and channel administration.

## Direct doors (#7793 BIZ/TENANT slice, 2026-12-25)

One operations array (`src/supra/suprasoc/doors/operations.ts`) with
uniform definition fields over the core service
(`src/supra/suprasoc/core/bizService.ts`) generates `api_soc_*` REST
routes and `mcp_soc_*` MCP tools registered directly from this home.
Permission scopes (write/admin) are preserved exactly; the generator
scope vocabulary maps admin to write. No command registry, no
SupraFlo, and no commands layer sit between an MCP client and the
tool. The BizCopilot account/channel doors (#7466) keep their names
and registration; this slice's registration exports are
`registerSupraSocBizMcpTools` to avoid collision.
