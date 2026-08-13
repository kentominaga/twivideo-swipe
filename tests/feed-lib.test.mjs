import test from "node:test";
import assert from "node:assert/strict";
import { createFeed, extractRanking, isPathAllowed, PERIODS, validateFeed } from "../scripts/feed-lib.mjs";

test("extractRanking reads IDs and posters without following links", () => {
  const html = `
    <a data-id="123" class="item_clk item_link" href="/api/video.php?id=123">
      <img alt="" src="https://pbs.twimg.com/a.jpg?x=1&amp;y=2">
    </a>
    <a class="item_link" href="/api/video.php?id=456" data-id="456">
      <img src='https://pbs.twimg.com/b.jpg'>
    </a>
    <a class="item_link" data-id="123"><img src="duplicate.jpg"></a>`;

  const items = extractRanking(html);
  assert.equal(items.length, 2);
  assert.deepEqual(items.map(({ rank, id }) => ({ rank, id })), [
    { rank: 1, id: "123" },
    { rank: 2, id: "456" },
  ]);
  assert.equal(items[0].posterUrl, "https://pbs.twimg.com/a.jpg?x=1&y=2");
  assert.equal(items[0].videoUrl, "https://twivideo.net/api/video.php?id=123");
  assert.equal(items[0].postUrl, "https://twivideo.net/api/link.php?id=123");
});

test("robots rules allow ranking pages while blocking API and dynamic list paths", () => {
  const robots = `
    User-agent: *
    Disallow: /api/
    Disallow: /templates/view_lists.php
    Allow: /api/public/`;

  assert.equal(isPathAllowed(robots, "/", "twivideo-swipe"), true);
  assert.equal(isPathAllowed(robots, "/api/video.php", "twivideo-swipe"), false);
  assert.equal(isPathAllowed(robots, "/api/public/feed.json", "twivideo-swipe"), true);
  assert.equal(isPathAllowed(robots, "/templates/view_lists.php", "twivideo-swipe"), false);
});

test("feed schema validates rank order and URLs", () => {
  const items = extractRanking('<a class="item_link" data-id="123"><img src="p.jpg"></a>');
  const feed = createFeed(PERIODS[0], items, "2026-08-13T00:00:00.000Z");
  assert.equal(validateFeed(feed), true);
  feed.items[0].rank = 9;
  assert.equal(validateFeed(feed), false);
});
