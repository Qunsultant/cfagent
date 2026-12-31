/**
 * #8737 — one generated-output drift compare for every gen:check
 * generator (CTO #8116 generation, #8705 drift gate).
 *
 * Generated sources are emitted LF. A Windows checkout with
 * core.autocrlf=true writes CRLF working-tree files, and Docker
 * COPY copies that tree, so a byte compare reads line endings alone
 * as drift and the image build fails on a clean tree. Normalize
 * CRLF/CR to LF on both sides: content drift still fails closed,
 * line-ending-only differences do not.
 */
export function normalizeGeneratedEol(text) {
  return text.replace(/\r\n?/g, "\n");
}

export function generatedOutputMatches(current, source) {
  return (
    current !== null &&
    current !== undefined &&
    normalizeGeneratedEol(current) === normalizeGeneratedEol(source)
  );
}
