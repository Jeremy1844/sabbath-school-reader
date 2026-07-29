"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("does not disable browser or assistive-technology zoom", () => {
  const html = fs.readFileSync(
    path.resolve(__dirname, "../index.html"),
    "utf8"
  );
  const viewport = html.match(
    /<meta\s+name=["']viewport["']\s+content=["']([^"']*)["']/i
  );

  assert.ok(viewport, "viewport metadata is missing");
  assert.doesNotMatch(viewport[1], /user-scalable\s*=\s*no/i);
  assert.doesNotMatch(viewport[1], /maximum-scale\s*=\s*1(?:\.0)?(?:\D|$)/i);
});
