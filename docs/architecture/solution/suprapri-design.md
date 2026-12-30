# SupraPri design

**Hub:** GRCHub · **Owner:** CLO · **Kind:** business

Privacy rights and obligations: consent, DSAR, export, erasure, retention, opt-out/GPC. COBIT MEA03 external compliance. SupraSec enforces access/security; SupraPri owns the subject-rights workflow and privacy record.

Structure: `src/supra/suprapri/` with `core/` (domain logic),
`ports/` (contracts), `adapters/` (provider/transport adapters),
one barrel `index.ts`, identity and definition in `core/`.
Cross-capability access only through generated API/MCP definitions
behind the one SupraVia gateway. Patterns: Facade (barrel),
Adapter (provider seams), Strategy/State where the domain requires.
