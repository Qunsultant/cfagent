/**
 * SupraFlo vocabulary seed data entry — `@supra/flo/vocabulary-seed`.
 *
 * The externalized vocabulary seed JSON (defaults, exchange/asset
 * axes, conflations, provider×dataset matrix) behind one leaf
 * module: the SupraReg catalogue derivation and the SupraFlo
 * vocabulary reader both consume this entry, never the JSON path
 * inside the capability. Leaf by construction (data only), so
 * neither consumer's graph cycles through the other.
 */
import raw from "./vocabulary.json";

export default raw;
