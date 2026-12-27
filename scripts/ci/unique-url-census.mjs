#!/usr/bin/env node
import { readFileSync } from "node:fs";
const src = readFileSync("src/client/deepLinks.generated.ts", "utf8");
const nav = [...src.matchAll(/^  "([^"]+)": "(\?[^"]*nav=[^"]*)",$/gm)].map((m) => [m[1], m[2]]);
const actions = [...src.matchAll(/^  "([^"]+)": "(\?[^"]*action=[^"]*)",$/gm)].map((m) => [
  m[1],
  m[2],
]);
const all = [...nav, ...actions];
const urls = all.map(([, u]) => u);
const dup = [...new Set(urls.filter((u, i) => urls.indexOf(u) !== i))];
const aliasLine = src.match(/GENERATED_NAV_ALIASES = (\[.*\]) as const;/);
const aliases = aliasLine ? JSON.parse(aliasLine[1]) : [];
console.log(
  `UNIQUE_URL_CENSUS nav=${nav.length} actions=${actions.length} total=${all.length} unique=${new Set(urls).size} duplicateCanonical=${dup.length} aliasGroupsNamed=${aliases.length}`,
);
if (dup.length || nav.length === 0 || actions.length === 0) {
  console.error(`UNIQUE_URL_FAIL duplicates=${dup.join(",")}`);
  process.exit(1);
}
console.log("UNIQUE_URL_PASS duplicates=0 aliases=named");
