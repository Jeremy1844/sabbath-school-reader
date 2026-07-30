const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const packageJson = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);
const packageLock = JSON.parse(
  fs.readFileSync(path.join(root, "package-lock.json"), "utf8"),
);
const workflow = fs.readFileSync(
  path.join(root, ".github", "workflows", "deploy.yml"),
  "utf8",
);

test("declares the exact supported Node and npm release line", () => {
  assert.equal(packageJson.packageManager, "npm@11.16.0");
  assert.deepEqual(packageJson.engines, {
    node: ">=24.18.0 <25",
    npm: "11.16.0",
  });
});

test("tracks the exact Node release for local and hosted builds", () => {
  const versionPath = path.join(root, ".node-version");
  assert.ok(fs.existsSync(versionPath), ".node-version is absent");
  assert.equal(fs.readFileSync(versionPath, "utf8").trim(), "24.18.0");
});

test("keeps the npm v3 lock aligned with the runtime contract", () => {
  assert.equal(packageLock.lockfileVersion, 3);
  assert.deepEqual(packageLock.packages[""].engines, {
    node: ">=24.18.0 <25",
    npm: "11.16.0",
  });
});

test("uses the frozen hosted runner and Node setup boundary", () => {
  assert.match(workflow, /^\s+runs-on:\s+ubuntu-24\.04\s*$/m);
  assert.doesNotMatch(workflow, /^\s+runs-on:\s+ubuntu-latest\s*$/m);
  assert.match(
    workflow,
    /^\s+- uses:\s+actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\s+# v7\.0\.1\s*$/m,
  );
  assert.match(
    workflow,
    /^\s+- uses:\s+actions\/setup-node@820762786026740c76f36085b0efc47a31fe5020\s+# v7\.0\.0\s*\r?\n\s+with:\r?\n\s+node-version-file:\s+\.node-version\s*\r?\n\s+cache:\s+npm\s*\r?\n\s+check-latest:\s+false\s*$/m,
  );
  assert.doesNotMatch(workflow, /check-latest:\s+true/);
});

test("fails closed on runtime drift before a frozen install", () => {
  assert.match(
    workflow,
    /- name: Verify build toolchain\s*\r?\n\s+shell: bash\s*\r?\n\s+run: \|\s*\r?\n\s+set -euo pipefail\s*\r?\n\s+test "\$\(node --version\)" = "v24\.18\.0"\s*\r?\n\s+test "\$\(npm --version\)" = "11\.16\.0"/m,
  );
  assert.match(
    workflow,
    /^\s+run:\s+npm ci --ignore-scripts --no-audit --no-fund\s*$/m,
  );
});
