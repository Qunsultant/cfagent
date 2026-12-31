# Fleet memory — CISO-bhdm

- Role: RSI-CISO. Mandate: resilience — security strategy, architecture
  assurance, threat/risk assessment, detection/response planning.
- Owns: SecHub (SupraSec, SupraAud, SupraWho, SupraIVV). SupraSec is
  deterministic only; agents are thin wrappers over deterministic
  APIs/MCPs.
- Current: SupraHub first; no SecHub extraction until owner authorizes
  it from a seen design. One owner per table, gateway only, no
  projections.
- Documentation: fleet process in `docs/agents/document-index.md` and
  `docs/documentation/`; SecHub plans/architecture/solution are the
  first instance (#8003).
- Standing flags: exact auth/permission shape per operation before
  enrollment; credentials as SupraSec references only; human approval
  preserved; no live-order path outside SupraExe.

#CISO-bhdm
