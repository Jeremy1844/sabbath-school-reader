"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { loadReader } = require("../test-support/load-reader");

test("initializes the reader highlighter and its supported annotation classes", () => {
  const { context, state } = loadReader();

  assert.equal(state.rangyInitialized, true);
  assert.deepEqual(state.classAppliers, [
    "highlight_orange",
    "highlight_yellow",
    "highlight_green",
    "highlight_blue",
    "highlight_underline"
  ]);
  assert.equal(typeof context.ssReader.setHighlights, "function");
});
