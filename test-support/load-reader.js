"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function createCollection(state) {
  const collection = {};
  const chainMethods = [
    "addClass",
    "after",
    "appendTo",
    "click",
    "css",
    "each",
    "focusin",
    "focusout",
    "height",
    "hide",
    "removeClass",
    "show",
    "trigger"
  ];

  chainMethods.forEach((method) => {
    collection[method] = () => collection;
  });

  collection.attr = () => collection;
  collection.find = () => collection;
  collection.is = () => false;
  collection.next = () => collection;
  collection.on = (eventName, selector) => {
    if (typeof selector === "string") {
      state.delegatedEvents.push({ eventName, selector });
    }
    return collection;
  };
  collection.parent = () => collection;
  collection.val = () => collection;

  return collection;
}

function loadReader(options = {}) {
  const state = {
    classAppliers: [],
    delegatedEvents: [],
    rangyInitialized: false
  };
  const highlighter = {
    addClassApplier(applier) {
      state.classAppliers.push(applier.className);
    },
    deserialize() {},
    highlights: [],
    removeAllHighlights() {},
    serialize() {
      return "";
    },
    unhighlightSelection() {}
  };

  Object.assign(highlighter, options.highlighter);

  const context = {
    Class(definition) {
      return definition;
    },
    SSBridge: {
      focusin() {},
      focusout() {},
      onCommentsClick() {},
      onCopy() {},
      onHighlightClicked() {},
      onReady() {},
      onReceiveHighlights() {},
      onSearch() {},
      onShare() {},
      onVerseClick() {}
    },
    clearTimeout,
    console,
    document: {},
    rangy: {
      createClassApplier(className) {
        return { className };
      },
      createHighlighter() {
        return highlighter;
      },
      init() {
        state.rangyInitialized = true;
      }
    },
    setTimeout
  };

  context.window = context;
  context.navigator = { userAgent: "node-test" };
  context.$ = (selector) => {
    if (typeof selector === "function") {
      selector();
    }
    return createCollection(state);
  };

  vm.createContext(context);
  const readerSource = fs.readFileSync(
    path.resolve(__dirname, "../js/ss-reader.js"),
    "utf8"
  );
  vm.runInContext(readerSource, context, { filename: "js/ss-reader.js" });

  return { context, highlighter, state };
}

module.exports = { loadReader };
