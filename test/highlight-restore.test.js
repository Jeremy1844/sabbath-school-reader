"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { loadReader } = require("../test-support/load-reader");

test("keeps the last-known-good highlights when a restore payload is malformed", () => {
  const knownGoodHighlights = [{ id: 17, color: "yellow" }];
  let currentHighlights = knownGoodHighlights.slice();
  const stagedHighlighter = {
    addClassApplier() {},
    deserialize() {
      throw new Error("malformed serialized highlight payload");
    },
    highlights: []
  };

  const { context } = loadReader({
    createHighlighter(creationIndex, currentHighlighter) {
      return creationIndex === 0 ? currentHighlighter : stagedHighlighter;
    },
    highlighter: {
      removeAllHighlights() {
        currentHighlights = [];
      }
    }
  });

  context.ssReader.setHighlights("not-a-valid-rangy-payload");

  assert.deepEqual(currentHighlights, knownGoodHighlights);
});

test("validates a replacement before removing the current highlights", () => {
  const events = [];
  const stagedHighlight = {
    applied: true,
    classApplier: { className: "highlight_yellow" },
    apply() {
      events.push("apply replacement");
    },
    unapply() {}
  };
  const stagedHighlighter = {
    addClassApplier() {},
    deserialize() {
      events.push("validate replacement");
      this.highlights = [stagedHighlight];
    },
    highlights: []
  };

  const { context, highlighter } = loadReader({
    createHighlighter(creationIndex, currentHighlighter) {
      return creationIndex === 0 ? currentHighlighter : stagedHighlighter;
    },
    highlighter: {
      removeAllHighlights() {
        events.push("remove current");
      },
      serialize() {
        return "type:textContent";
      }
    }
  });

  assert.equal(context.ssReader.setHighlights("type:textContent|0$4$1$highlight_yellow$"), true);
  assert.deepEqual(events, [
    "validate replacement",
    "remove current",
    "apply replacement"
  ]);
  assert.equal(highlighter.highlights[0], stagedHighlight);
});
