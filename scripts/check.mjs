import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { PERIODS, validateFeed } from "./feed-lib.mjs";

const javascriptFiles = ["app.js", "scripts/feed-lib.mjs", "scripts/update-feed.mjs", "scripts/check.mjs"];

for (const file of javascriptFiles) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${file} has a syntax error:\n${result.stderr}`);
  }
  console.log(`Syntax OK: ${file}`);
}

for (const period of PERIODS) {
  const feed = JSON.parse(await readFile(period.output, "utf8"));
  if (!validateFeed(feed)) throw new Error(`Invalid feed: ${period.output}`);
  if (feed.items.length < 50) throw new Error(`Feed is unexpectedly short: ${period.output}`);
  console.log(`Feed OK: ${period.output} (${feed.items.length} items)`);
}

const html = await readFile("index.html", "utf8");
for (const required of ["viewport-fit=cover", "video-card-template", "role=\"tablist\""]) {
  if (!html.includes(required)) throw new Error(`index.html is missing ${required}`);
}

for (const workflow of [".github/workflows/update-feed.yml", ".github/workflows/pages.yml"]) {
  const source = await readFile(workflow, "utf8");
  if (!/^name:\s+.+/m.test(source) || !/^on:/m.test(source) || !/^jobs:/m.test(source)) {
    throw new Error(`Workflow is missing required top-level keys: ${workflow}`);
  }
  if (/\t/.test(source)) throw new Error(`Workflow contains tab indentation: ${workflow}`);
  console.log(`Workflow structure OK: ${workflow}`);
}
console.log("Static checks passed.");
