"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { loadReaderDom } = require("../test-support/load-reader-dom");

function initializeKnownGood(window) {
  const target = window.document.getElementById("target");
  const range = window.rangy.createRange(window.document);
  range.setStart(target.firstChild, 0);
  range.setEnd(target.firstChild, 5);
  window.ssReader.highlighter.highlightRanges(
    "highlight_yellow",
    [range],
    { containerElement: target }
  );
}

function captureState(window) {
  const target = window.document.getElementById("target");
  const wrappers = Array.from(
    target.querySelectorAll(
      ".highlight_orange, .highlight_yellow, .highlight_green, .highlight_blue, .highlight_underline"
    ),
    (element) => ({
      className: element.className,
      outerHTML: element.outerHTML,
      tag: element.tagName.toLowerCase(),
      text: element.textContent
    })
  );
  const records = Array.from(
    window.ssReader.highlighter.highlights,
    (highlight) => ({
      className: highlight.classApplier.className,
      containerElementId: highlight.containerElementId,
      end: highlight.characterRange.end,
      id: highlight.id,
      start: highlight.characterRange.start
    })
  );

  return {
    innerHTML: target.innerHTML,
    outerHTML: target.outerHTML,
    records,
    serialization: window.ssReader.getHighlights(),
    wrappers
  };
}

test("rejects an out-of-bounds restore before replacing the last-known-good state", async (t) => {
  const { diagnostics, dom, window } = await loadReaderDom();
  t.after(() => dom.window.close());
  initializeKnownGood(window);
  const before = captureState(window);

  const restored = window.ssReader.setHighlights(
    "type:textContent|600$900$714$highlight_green$target"
  );

  assert.equal(restored, false);
  assert.deepEqual(captureState(window), before);
  assert.deepEqual(diagnostics, []);
});

test("removes a partial DOM wrapper when live apply throws after mutation", async (t) => {
  const { diagnostics, dom, window } = await loadReaderDom();
  t.after(() => dom.window.close());
  initializeKnownGood(window);
  const before = captureState(window);
  const applier = window.ssReader.appliers.orange;
  const originalApplyToRange = applier.applyToRange;
  applier.applyToRange = function (range) {
    originalApplyToRange.call(applier, range);
    throw new Error("synthetic post-mutation apply failure");
  };

  let restored;
  try {
    restored = window.ssReader.setHighlights(
      "type:textContent|6$10$900$highlight_orange$target"
    );
  } finally {
    applier.applyToRange = originalApplyToRange;
  }

  assert.equal(restored, false);
  assert.deepEqual(captureState(window), before);
  assert.deepEqual(diagnostics, []);
});

test("still replaces a valid snapshot in the real Rangy DOM stack", async (t) => {
  const { diagnostics, dom, window } = await loadReaderDom();
  t.after(() => dom.window.close());
  initializeKnownGood(window);

  const restored = window.ssReader.setHighlights(
    "type:textContent|6$10$901$highlight_green$target"
  );
  const after = captureState(window);

  assert.equal(restored, true);
  assert.equal(after.serialization, "type:textContent|6$10$901$highlight_green$target");
  assert.deepEqual(after.records, [{
    className: "highlight_green",
    containerElementId: "target",
    end: 10,
    id: 901,
    start: 6
  }]);
  assert.deepEqual(after.wrappers, [{
    className: "highlight_green",
    outerHTML: "<span class=\"highlight_green\">beta</span>",
    tag: "span",
    text: "beta"
  }]);
  assert.deepEqual(diagnostics, []);
});
