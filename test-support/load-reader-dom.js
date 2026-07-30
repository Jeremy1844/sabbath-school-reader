"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");

const repositoryRoot = path.resolve(__dirname, "..");
const readerScripts = [
  "js/jsface.min.js",
  "js/jquery-3.1.1.min.js",
  "js/rangy-core.js",
  "js/rangy-highlighter.js",
  "js/rangy-classapplier.js",
  "js/rangy-serializer.js",
  "js/ss-reader.js"
];

async function loadReaderDom() {
  const diagnostics = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => {
    diagnostics.push(String(error && error.stack || error));
  });
  virtualConsole.on("error", (...values) => {
    diagnostics.push(values.map(String).join(" "));
  });

  const dom = new JSDOM(
    "<!doctype html><html><body><div id=\"target\">Alpha beta gamma delta epsilon.</div></body></html>",
    {
      pretendToBeVisual: true,
      runScripts: "outside-only",
      url: "https://synthetic.invalid/reader",
      virtualConsole
    }
  );

  dom.window.SSBridge = {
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
  };

  for (const relativePath of readerScripts) {
    const source = fs.readFileSync(path.join(repositoryRoot, relativePath), "utf8");
    dom.window.eval(`${source}\n//# sourceURL=${relativePath}`);
  }

  dom.window.document.dispatchEvent(
    new dom.window.Event("DOMContentLoaded", { bubbles: true })
  );

  const startedAt = Date.now();
  while (!dom.window.ssReader || !dom.window.ssReader.highlighter) {
    if (Date.now() - startedAt > 5000) {
      dom.window.close();
      throw new Error("Reader failed to initialize in the synthetic DOM");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }

  return { diagnostics, dom, window: dom.window };
}

module.exports = { loadReaderDom };
