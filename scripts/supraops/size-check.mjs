// QA size gate (#8109): exact coded failure, never masked. Requires the
// canonical build output; missing dist is a named failure, not a pass.
import { execSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const assets = join(ROOT, "dist", "assets");
if (
  !existsSync(assets) ||
  !readdirSync(assets).some((f) => f.endsWith(".js"))
) {
  console.error(
    "QA_SIZE_DIST_MISSING dist/assets/*.js not found — run `npm run build` first (canonical preflight builds before this gate).",
  );
  process.exit(1);
}
execSync("npx size-limit --config config/size-limit.json", {
  cwd: ROOT,
  stdio: "inherit",
});
