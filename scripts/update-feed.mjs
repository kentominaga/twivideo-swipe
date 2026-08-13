import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createFeed, extractRanking, isPathAllowed, PERIODS, validateFeed } from "./feed-lib.mjs";

const BASE_URL = process.env.TWIVIDEO_BASE_URL || "https://twivideo.net/";
const USER_AGENT = "twivideo-swipe/1.0 (+https://github.com/kentominaga/twivideo-swipe)";
const MINIMUM_SAFE_COUNT = 10;
const REQUEST_DELAY_MS = Number(process.env.REQUEST_DELAY_MS || 1500);

function log(level, message, details = {}) {
  const suffix = Object.keys(details).length ? ` ${JSON.stringify(details)}` : "";
  console.log(`[${new Date().toISOString()}] ${level}: ${message}${suffix}`);
}

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

async function fetchText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html,text/plain;q=0.9,*/*;q=0.1" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function readExisting(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error(`Could not read ${path}: ${error.message}`);
  }
}

function sameItems(left, right) {
  return JSON.stringify(left ?? []) === JSON.stringify(right ?? []);
}

async function main() {
  log("INFO", "Starting low-frequency ranking refresh", { baseUrl: BASE_URL });

  const robotsUrl = new URL("/robots.txt", BASE_URL);
  let robots;
  try {
    robots = await fetchText(robotsUrl);
  } catch (error) {
    log("WARN", "Could not refresh robots.txt; preserving all existing snapshots", {
      url: robotsUrl.href,
      reason: error.message,
    });
    return;
  }
  if (!isPathAllowed(robots, "/", USER_AGENT)) {
    throw new Error("robots.txt does not permit fetching the ranking page");
  }

  const prohibited = ["/api/", "/templates/view_lists.php"].filter(
    (path) => !isPathAllowed(robots, path, USER_AGENT),
  );
  log("INFO", "robots.txt checked; prohibited endpoints will not be requested", { prohibited });

  let changed = 0;
  let preserved = 0;

  for (const [index, period] of PERIODS.entries()) {
    if (index > 0) await delay(REQUEST_DELAY_MS);
    const sourceUrl = new URL(period.query, BASE_URL);
    log("INFO", `Fetching allowed ranking document for ${period.key}`, { url: sourceUrl.href });
    const outputPath = resolve(period.output);
    const existing = await readExisting(outputPath);
    let html;
    try {
      html = await fetchText(sourceUrl);
    } catch (error) {
      if (!existing || !validateFeed(existing)) {
        throw new Error(`${period.key}: source request failed and no valid snapshot exists: ${error.message}`);
      }
      preserved += 1;
      log("WARN", `${period.key}: source request failed; preserving the last valid snapshot`, {
        url: sourceUrl.href,
        reason: error.message,
      });
      continue;
    }
    const items = extractRanking(html, BASE_URL);

    if (items.length < MINIMUM_SAFE_COUNT) {
      if (!existing || !validateFeed(existing)) {
        throw new Error(
          `${period.key}: only ${items.length} entries were present in allowed HTML and no valid snapshot exists`,
        );
      }
      preserved += 1;
      log("WARN", `${period.key}: preserving the last valid snapshot`, {
        found: items.length,
        reason: "The live list is loaded from a robots-disallowed dynamic endpoint",
      });
      continue;
    }

    const nextFeed = createFeed(period, items);
    nextFeed.sourceUrl = sourceUrl.href;
    if (existing && sameItems(existing.items, nextFeed.items)) {
      log("INFO", `${period.key}: ranking is unchanged`);
      continue;
    }

    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(nextFeed, null, 2)}\n`, "utf8");
    changed += 1;
    log("INFO", `${period.key}: wrote ${items.length} entries`, { output: period.output });
  }

  log("INFO", "Ranking refresh finished", { changed, preserved });
}

main().catch((error) => {
  log("ERROR", "Ranking refresh failed", {
    name: error.name,
    message: error.message,
    stack: error.stack?.split("\n").slice(0, 5),
  });
  process.exitCode = 1;
});
