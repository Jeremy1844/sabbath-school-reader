"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { loadReader } = require("../test-support/load-reader");

function createFakeTimers() {
  let nextId = 1;
  const callbacks = new Map();
  const pending = new Map();

  return {
    callback(id) {
      return callbacks.get(id);
    },
    clearTimeout(id) {
      pending.delete(id);
    },
    pendingCount() {
      return pending.size;
    },
    runAll() {
      while (pending.size > 0) {
        const callbacks = Array.from(pending.values());
        pending.clear();
        callbacks.forEach((callback) => callback());
      }
    },
    setTimeout(callback) {
      const id = nextId++;
      callbacks.set(id, callback);
      pending.set(id, callback);
      return id;
    }
  };
}

function createCommentJQuery(textareas) {
  const codeElements = [{}, {}];

  function wrap(element) {
    if (element && element.__jqueryWrapper) {
      return element;
    }

    const wrapper = {
      __jqueryWrapper: true,
      addClass() {
        return wrapper;
      },
      after() {
        return wrapper;
      },
      appendTo() {
        return wrapper;
      },
      attr(name, value) {
        if (value !== undefined) {
          element[name] = value;
          return wrapper;
        }
        return element[name];
      },
      click() {
        return wrapper;
      },
      css() {
        return wrapper;
      },
      each() {
        return wrapper;
      },
      find() {
        return wrap({});
      },
      focusin(handler) {
        element.focusinHandler = handler;
        return wrapper;
      },
      focusout(handler) {
        element.focusoutHandler = handler;
        return wrapper;
      },
      height() {
        return wrapper;
      },
      hide() {
        return wrapper;
      },
      is() {
        return false;
      },
      next() {
        return wrap({});
      },
      on(events, selectorOrHandler, handler) {
        const eventHandler = handler || selectorOrHandler;
        if (events.indexOf("input") !== -1) {
          element.inputHandler = eventHandler;
        }
        element.handlers = element.handlers || {};
        events.split(" ").forEach((eventName) => {
          element.handlers[eventName] = eventHandler;
        });
        return wrapper;
      },
      parent() {
        return wrap({});
      },
      removeClass() {
        return wrapper;
      },
      show() {
        return wrapper;
      },
      trigger() {
        return wrapper;
      },
      val() {
        return element.value;
      }
    };

    return wrapper;
  }

  return function jquery(selector) {
    if (typeof selector === "function") {
      selector();
      return wrap({});
    }

    if (selector === "code") {
      return {
        each(callback) {
          codeElements.forEach((element, index) => {
            callback.call(element, index);
          });
        }
      };
    }

    if (typeof selector === "string" && selector.indexOf("<textarea") === 0) {
      const textarea = { scrollHeight: 24, value: "" };
      textareas.push(textarea);
      return wrap(textarea);
    }

    if (typeof selector === "string" && selector.indexOf("<") === 0) {
      return wrap({});
    }

    if (typeof selector === "object") {
      return wrap(selector);
    }

    return wrap({});
  };
}

test("alternating edits retain one pending save per answer field", () => {
  const textareas = [];
  const saves = [];
  const timers = createFakeTimers();

  loadReader({
    bridge: {
      onCommentsClick(value, elementId) {
        saves.push({ elementId, value });
      }
    },
    clearTimeout: timers.clearTimeout,
    createJQuery() {
      return createCommentJQuery(textareas);
    },
    setTimeout: timers.setTimeout
  });

  textareas[0].value = "first answer";
  textareas[0].inputHandler.call(textareas[0], {}, false);
  textareas[1].value = "second answer";
  textareas[1].inputHandler.call(textareas[1], {}, false);

  timers.runAll();

  assert.deepEqual(
    saves.map((save) => save.elementId).sort(),
    ["input-0", "input-1"]
  );
});

test("blur flushes the latest field value once and cancels its timer", () => {
  const textareas = [];
  const saves = [];
  const timers = createFakeTimers();

  loadReader({
    bridge: {
      onCommentsClick(value, elementId) {
        saves.push({ elementId, value });
      }
    },
    clearTimeout: timers.clearTimeout,
    createJQuery() {
      return createCommentJQuery(textareas);
    },
    setTimeout: timers.setTimeout
  });

  textareas[0].value = "draft";
  textareas[0].inputHandler.call(textareas[0], {}, false);
  textareas[0].value = "latest";
  textareas[0].inputHandler.call(textareas[0], {}, false);
  textareas[0].focusoutHandler.call(textareas[0]);

  assert.equal(timers.pendingCount(), 0);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].elementId, "input-0");

  timers.runAll();
  assert.equal(saves.length, 1);
});

test("a cleared stale timer cannot flush a newer value early", () => {
  const textareas = [];
  const saves = [];
  const timers = createFakeTimers();
  const { context } = loadReader({
    bridge: {
      onCommentsClick(value, elementId) {
        saves.push({ elementId, value });
      }
    },
    clearTimeout: timers.clearTimeout,
    createJQuery() {
      return createCommentJQuery(textareas);
    },
    setTimeout: timers.setTimeout
  });

  textareas[0].value = "first";
  textareas[0].inputHandler.call(textareas[0], {}, false);
  const firstTimer = context.ssReader.commentSaveStates["input-0"].timeout;
  const staleCallback = timers.callback(firstTimer);

  textareas[0].value = "latest";
  textareas[0].inputHandler.call(textareas[0], {}, false);
  staleCallback();

  assert.equal(saves.length, 0);
  assert.equal(timers.pendingCount(), 1);

  timers.runAll();
  assert.deepEqual(saves, [
    {
      elementId: "input-0",
      value: context.ssReader.base64encode("latest")
    }
  ]);
});

test("a bridge failure retains its field while other pending fields flush", () => {
  const textareas = [];
  const saves = [];
  const timers = createFakeTimers();
  let failFirstField = true;
  const { context } = loadReader({
    bridge: {
      onCommentsClick(value, elementId) {
        if (elementId === "input-0" && failFirstField) {
          failFirstField = false;
          throw new Error("bridge unavailable");
        }
        saves.push({ elementId, value });
      }
    },
    clearTimeout: timers.clearTimeout,
    createJQuery() {
      return createCommentJQuery(textareas);
    },
    setTimeout: timers.setTimeout
  });

  textareas[0].value = "first answer";
  textareas[0].inputHandler.call(textareas[0], {}, false);
  textareas[1].value = "second answer";
  textareas[1].inputHandler.call(textareas[1], {}, false);

  assert.throws(
    () => context.ssReader.flushAllCommentSaves(),
    /bridge unavailable/
  );
  assert.equal(timers.pendingCount(), 0);
  assert.deepEqual(
    saves.map((save) => save.elementId),
    ["input-1"]
  );
  assert.ok(context.ssReader.commentSaveStates["input-0"]);
  assert.equal(context.ssReader.commentSaveStates["input-1"], undefined);

  assert.equal(context.ssReader.flushCommentSave("input-0"), true);
  assert.deepEqual(
    saves.map((save) => save.elementId),
    ["input-1", "input-0"]
  );

  timers.runAll();
  assert.equal(saves.length, 2);
});

test("pagehide flushes every pending field without later duplicates", () => {
  const textareas = [];
  const saves = [];
  const timers = createFakeTimers();
  const { context } = loadReader({
    bridge: {
      onCommentsClick(value, elementId) {
        saves.push({ elementId, value });
      }
    },
    clearTimeout: timers.clearTimeout,
    createJQuery() {
      return createCommentJQuery(textareas);
    },
    setTimeout: timers.setTimeout
  });

  textareas[0].value = "first answer";
  textareas[0].inputHandler.call(textareas[0], {}, false);
  textareas[1].value = "second answer";
  textareas[1].inputHandler.call(textareas[1], {}, false);

  context.handlers.pagehide();

  assert.equal(timers.pendingCount(), 0);
  assert.deepEqual(
    saves.map((save) => save.elementId).sort(),
    ["input-0", "input-1"]
  );

  timers.runAll();
  assert.equal(saves.length, 2);
});
