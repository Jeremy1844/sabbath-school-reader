const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const workflowPath = path.join(
  __dirname,
  "..",
  ".github",
  "workflows",
  "deploy.yml",
);
const workflow = fs.readFileSync(workflowPath, "utf8");

const approvedActions = new Map([
  ["actions/checkout", "3d3c42e5aac5ba805825da76410c181273ba90b1"],
  ["actions/setup-node", "820762786026740c76f36085b0efc47a31fe5020"],
]);

function actionReferences(source) {
  return [...source.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)(?:\s+#.*)?$/gm)].map(
    (match) => match[1],
  );
}

test("pins every external action to its verified full commit", () => {
  const references = actionReferences(workflow);
  assert.ok(references.length > 0, "workflow must contain an action reference");

  for (const reference of references) {
    const match = /^([^@]+)@([0-9a-f]{40})$/.exec(reference);
    assert.ok(match, `${reference} is not pinned to a full commit SHA`);

    const [, action, sha] = match;
    assert.equal(
      sha,
      approvedActions.get(action),
      `${action} is not pinned to its independently verified commit`,
    );
  }
});

test("declares the exact least-privilege GitHub token permissions", () => {
  assert.match(
    workflow,
    /^permissions:\s*\r?\n  contents: read\s*\r?\n\r?\njobs:/m,
    "workflow must declare only top-level contents: read",
  );
  assert.doesNotMatch(workflow, /^\s+[a-z-]+:\s*(?:write|write-all)\s*$/m);
  assert.equal(
    (workflow.match(/^permissions:\s*$/gm) || []).length,
    1,
    "permissions must be declared once at workflow scope",
  );
});

test("does not persist checkout credentials", () => {
  assert.match(
    workflow,
    /^\s+- uses: actions\/checkout@[0-9a-f]{40}(?:\s+#.*)?\r?\n\s+with:\r?\n\s+persist-credentials: false\s*$/m,
  );
});

test("contains no local, container, or mutable action references", () => {
  for (const reference of actionReferences(workflow)) {
    assert.doesNotMatch(
      reference,
      /^\.\//,
      "local actions are outside this slice",
    );
    assert.doesNotMatch(
      reference,
      /^docker:/,
      "container actions are outside this slice",
    );
    assert.doesNotMatch(reference, /@(master|main|v?\d+(?:\.\d+)*)$/i);
  }
});
