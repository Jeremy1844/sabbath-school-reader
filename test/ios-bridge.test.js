"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { loadReader } = require("../test-support/load-reader");

test("legacy share values round-trip reserved characters and Unicode", () => {
  const { context } = loadReader({ userAgent: "iphone" });
  const text = "Faith & hope #100% + path/to/pace — păcii 日本語 💥";

  context.SSBridge.onShare(text);

  const request = new URL(context.location);
  assert.equal(request.protocol, "sabbath-school:");
  assert.equal(request.hostname, "ss");
  assert.deepEqual(
    [...request.searchParams.entries()],
    [["bridgeVersion", "1"], ["share", text]]
  );
  assert.match(context.location, /share=[^&#]*%26[^&#]*%23[^&#]*%25/);
  assert.match(context.location, /%2B[^&#]*%2F/);
});

test("comment text and element ID remain distinct encoded query fields", () => {
  const { context } = loadReader({ userAgent: "ipad" });
  const encodedComment = "8J+SpT8/P35+fg==";
  const elementId = "input&part#100%+path/日本語";

  context.SSBridge.onCommentsClick(encodedComment, elementId);

  const request = new URL(context.location);
  assert.deepEqual(
    [...request.searchParams.entries()],
    [
      ["bridgeVersion", "1"],
      ["comment", encodedComment],
      ["elementId", elementId]
    ]
  );
  assert.equal(request.hash, "");
  assert.match(context.location, /comment=8J%2BSpT8%2FP35%2Bfg%3D%3D/);
  assert.match(context.location, /elementId=input%26part%23100%25%2Bpath%2F/);
});

test("does not select an uncontracted WK message handler by name alone", () => {
  const messages = [];
  const { context } = loadReader({ userAgent: "macintosh" });
  context.webkit = {
    messageHandlers: {
      SSBridge: {
        postMessage(message) {
          messages.push(message);
        }
      }
    }
  };

  context.SSBridge.onCopy("copy & # % + / păcii");

  const request = new URL(context.location);
  assert.deepEqual(messages, []);
  assert.deepEqual(
    [...request.searchParams.entries()],
    [["bridgeVersion", "1"], ["copy", "copy & # % + / păcii"]]
  );
});
