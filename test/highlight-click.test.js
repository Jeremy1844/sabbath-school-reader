"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { loadReader } = require("../test-support/load-reader");

function selectorTargets(selector, tagName, className) {
  return selector.split(",").some((part) => {
    const target = part.trim();
    return target === `.${className}` || target === `${tagName}.${className}`;
  });
}

test("delegates highlight clicks for both span and anchor wrappers", () => {
  const { state } = loadReader();
  const registration = state.delegatedEvents.find(
    (event) =>
      event.eventName === "click" &&
      event.selector.indexOf("highlight_blue") !== -1
  );

  assert.ok(registration, "highlight click handler was not registered");

  [
    "highlight_blue",
    "highlight_orange",
    "highlight_yellow",
    "highlight_green",
    "highlight_underline"
  ].forEach((className) => {
    assert.equal(
      selectorTargets(registration.selector, "span", className),
      true,
      `${className} span is not clickable`
    );
    assert.equal(
      selectorTargets(registration.selector, "a", className),
      true,
      `${className} anchor is not clickable`
    );
  });
});
