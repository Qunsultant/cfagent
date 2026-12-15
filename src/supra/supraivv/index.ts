/**
 * SupraIVV public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supraivv/).
 *
 * SupraIVV: independent validation and verification of the
 * platform (owner directive 2026-12-15). Owning hub TBD by
 * owner — IV&V independence means it must not sit with a
 * hub whose work it validates. Registration in suprahub.md
 * (ownable count 30 -> 31) follows the owner ruling.
 * Structure created 2026-12-15; consumers import via the
 * barrel alias only, no deep imports into internals.
 */
export {};
