/**
 * Generated mirrored contract (#8621): cases generated from the
 * generated-form seam contract (#7800) — AJV validates, HTML5
 * required must not block optional nested schedule fields.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  join(process.cwd(), "src/supra/supraexp/seam/generatedForm.tsx"),
  "utf8",
);

describe("generated form seam contract (#7800/#8621)", () => {
  it.each(["GeneratedSchemaForm", "noHtml5Validate", "showErrorList={false}"])(
    "seam carries %s",
    (token) => {
      expect(source).toContain(token);
    },
  );
});
