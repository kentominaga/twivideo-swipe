const ATTRIBUTE_PATTERN = (name) => new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, "i");

export const PERIODS = Object.freeze([
  { key: "today", label: "今日", query: "?ranking", output: "data/feed-today.json" },
  { key: "3days", label: "3日間", query: "?ranking&sort=3days", output: "data/feed-3days.json" },
  { key: "week", label: "週間", query: "?ranking&sort=week", output: "data/feed-week.json" },
]);

function attribute(html, name) {
  return html.match(ATTRIBUTE_PATTERN(name))?.[2] ?? "";
}

function decodeHtml(value) {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

export function extractRanking(html, baseUrl = "https://twivideo.net/") {
  const items = [];
  const seen = new Set();
  const anchorPattern = /<a\b[^>]*>[\s\S]*?<\/a>/gi;

  for (const match of html.matchAll(anchorPattern)) {
    const anchor = match[0];
    const classNames = attribute(anchor, "class").split(/\s+/);
    if (!classNames.includes("item_link")) continue;

    const id = attribute(anchor, "data-id");
    if (!/^\d+$/.test(id) || seen.has(id)) continue;
    seen.add(id);

    const image = anchor.match(/<img\b[^>]*>/i)?.[0] ?? "";
    const posterUrl = decodeHtml(attribute(image, "src"));
    const videoUrl = new URL(`/api/video.php?id=${id}`, baseUrl).href;
    const postUrl = new URL(`/api/link.php?id=${id}`, baseUrl).href;

    items.push({
      rank: items.length + 1,
      id,
      videoUrl,
      postUrl,
      posterUrl,
      author: "",
      text: "",
    });
  }

  return items;
}

function parseRobotsGroups(text) {
  const groups = [];
  let agents = [];
  let rules = [];

  const flush = () => {
    if (agents.length) groups.push({ agents, rules });
    agents = [];
    rules = [];
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (field === "user-agent") {
      if (rules.length) flush();
      agents.push(value.toLowerCase());
    } else if ((field === "allow" || field === "disallow") && agents.length) {
      rules.push({ type: field, path: value });
    }
  }
  flush();
  return groups;
}

export function isPathAllowed(robotsText, pathname, userAgent = "twivideo-swipe") {
  const agent = userAgent.toLowerCase();
  const groups = parseRobotsGroups(robotsText);
  const exactGroups = groups.filter((group) =>
    group.agents.some((candidate) => candidate !== "*" && agent.includes(candidate)),
  );
  const applicable = exactGroups.length
    ? exactGroups
    : groups.filter((group) => group.agents.includes("*"));

  const matches = applicable
    .flatMap((group) => group.rules)
    .filter((rule) => rule.path && pathname.startsWith(rule.path))
    .sort((a, b) => b.path.length - a.path.length || (a.type === "allow" ? -1 : 1));

  return matches.length === 0 || matches[0].type === "allow";
}

export function createFeed(period, items, updatedAt = new Date().toISOString()) {
  return {
    version: 1,
    period: period.key,
    label: period.label,
    sourceUrl: new URL(period.query, "https://twivideo.net/").href,
    updatedAt,
    items,
  };
}

export function validateFeed(feed) {
  if (!feed || feed.version !== 1 || !Array.isArray(feed.items)) return false;
  return feed.items.every(
    (item, index) =>
      item.rank === index + 1 &&
      /^\d+$/.test(String(item.id)) &&
      /^https:\/\//.test(item.videoUrl) &&
      /^https:\/\//.test(item.postUrl),
  );
}
