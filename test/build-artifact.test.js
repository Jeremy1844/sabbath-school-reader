"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const repositoryRoot = path.resolve(__dirname, "..");
const buildScript = path.join(repositoryRoot, "scripts", "build-reader.js");
const deployWorkflow = path.join(
  repositoryRoot,
  ".github",
  "workflows",
  "deploy.yml",
);
const sourceSha = "0123456789abcdef0123456789abcdef01234567";

function build(outputDirectory, sha = sourceSha) {
  return buildFromRoot(repositoryRoot, outputDirectory, sha);
}

function buildFromRoot(root, outputDirectory, sha = sourceSha) {
  return spawnSync(
    process.execPath,
    [
      path.join(root, "scripts", "build-reader.js"),
      "--source-sha",
      sha,
      "--output",
      outputDirectory,
    ],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function writeSyntheticRuntime(root, eol, fontBytes) {
  const textFiles = new Map([
    ["index.html", "<!doctype html>\n<title>Reader fixture</title>\n"],
    ["css/fixture.css", "body {\n  color: #123456;\n}\n"],
    ["js/fixture.js", '"use strict";\nwindow.fixture = true;\n'],
  ]);

  fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
  fs.copyFileSync(buildScript, path.join(root, "scripts", "build-reader.js"));
  for (const [relativePath, contents] of textFiles) {
    const destination = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, contents.replaceAll("\n", eol), "utf8");
  }
  const fontPath = path.join(root, "fonts", "fixture.ttf");
  fs.mkdirSync(path.dirname(fontPath), { recursive: true });
  fs.writeFileSync(fontPath, fontBytes);
}

function runtimeFiles() {
  const files = ["index.html"];

  function visit(relativeDirectory) {
    for (const entry of fs
      .readdirSync(path.join(repositoryRoot, relativeDirectory), {
        withFileTypes: true,
      })
      .sort((left, right) => left.name.localeCompare(right.name))) {
      const relativePath = path.posix.join(relativeDirectory, entry.name);
      if (entry.isDirectory()) {
        visit(relativePath);
      } else if (entry.isFile()) {
        files.push(relativePath);
      } else {
        throw new Error(`Unsupported runtime entry: ${relativePath}`);
      }
    }
  }

  for (const directory of ["css", "fonts", "js"]) {
    visit(directory);
  }
  return files.sort();
}

function centralDirectoryEntries(zip) {
  const endSignature = 0x06054b50;
  let endOffset = -1;
  for (let offset = zip.length - 22; offset >= 0; offset -= 1) {
    if (zip.readUInt32LE(offset) === endSignature) {
      endOffset = offset;
      break;
    }
  }
  assert.notEqual(endOffset, -1, "ZIP end-of-central-directory record");

  const entryCount = zip.readUInt16LE(endOffset + 10);
  let offset = zip.readUInt32LE(endOffset + 16);
  const entries = [];

  for (let index = 0; index < entryCount; index += 1) {
    assert.equal(zip.readUInt32LE(offset), 0x02014b50);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    entries.push({
      name: zip
        .subarray(offset + 46, offset + 46 + nameLength)
        .toString("utf8"),
      dosTime: zip.readUInt16LE(offset + 12),
      dosDate: zip.readUInt16LE(offset + 14),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

test("builds a byte-for-byte deterministic, narrowly scoped reader ZIP", (t) => {
  const temporaryRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), "reader-artifact-"),
  );
  t.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  const first = path.join(temporaryRoot, "first");
  const second = path.join(temporaryRoot, "second");

  const firstResult = build(first);
  const secondResult = build(second);
  assert.equal(firstResult.status, 0, firstResult.stderr);
  assert.equal(secondResult.status, 0, secondResult.stderr);

  const firstZip = fs.readFileSync(
    path.join(first, "sabbath-school-reader-latest.zip"),
  );
  const secondZip = fs.readFileSync(
    path.join(second, "sabbath-school-reader-latest.zip"),
  );
  assert.equal(sha256(firstZip), sha256(secondZip));

  const entries = centralDirectoryEntries(firstZip);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    [...runtimeFiles(), "reader-manifest.json"].sort(),
  );
  for (const entry of entries) {
    assert.equal(entry.dosTime, 0, `${entry.name} has a stable midnight time`);
    assert.equal(entry.dosDate, 33, `${entry.name} has a 1980-01-01 date`);
  }
});

test("builds identical artifacts from equivalent LF and CRLF checkouts", (t) => {
  const temporaryRoot = fs.mkdtempSync(
    path.join(repositoryRoot, ".reader-eol-"),
  );
  t.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  const fontBytes = Buffer.from([0x00, 0x0a, 0x0d, 0x1a, 0x80, 0xff]);
  const lfRoot = path.join(temporaryRoot, "lf");
  const crlfRoot = path.join(temporaryRoot, "crlf");
  writeSyntheticRuntime(lfRoot, "\n", fontBytes);
  writeSyntheticRuntime(crlfRoot, "\r\n", fontBytes);

  const variants = [lfRoot, crlfRoot].map((root) => {
    const output = path.join(root, "dist");
    const result = buildFromRoot(root, output);
    assert.equal(result.status, 0, result.stderr);
    const zip = fs.readFileSync(
      path.join(output, "sabbath-school-reader-latest.zip"),
    );
    const manifestBytes = fs.readFileSync(
      path.join(output, "reader-manifest.json"),
    );
    const checksum = fs.readFileSync(
      path.join(output, "sabbath-school-reader-latest.zip.sha256"),
    );
    const manifest = JSON.parse(manifestBytes.toString("utf8"));
    const font = manifest.files.find(
      (entry) => entry.path === "fonts/fixture.ttf",
    );
    assert.deepEqual(font, {
      path: "fonts/fixture.ttf",
      bytes: fontBytes.length,
      sha256: sha256(fontBytes),
    });
    return {
      zip: sha256(zip),
      manifest: sha256(manifestBytes),
      checksum: checksum.toString("utf8"),
    };
  });

  assert.deepEqual(variants[0], variants[1]);
});

test("emits a source-bound manifest and matching external checksum", (t) => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "reader-manifest-"));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));

  const result = build(output);
  assert.equal(result.status, 0, result.stderr);
  const zip = fs.readFileSync(
    path.join(output, "sabbath-school-reader-latest.zip"),
  );
  const manifest = JSON.parse(
    fs.readFileSync(path.join(output, "reader-manifest.json"), "utf8"),
  );
  const checksum = fs
    .readFileSync(
      path.join(output, "sabbath-school-reader-latest.zip.sha256"),
      "utf8",
    )
    .trim();

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.sourceSha, sourceSha);
  assert.deepEqual(
    manifest.files.map((entry) => entry.path),
    runtimeFiles(),
  );
  for (const entry of manifest.files) {
    const sourceBytes = fs.readFileSync(path.join(repositoryRoot, entry.path));
    const bytes = /\.(?:css|html|js)$/.test(entry.path)
      ? Buffer.from(
          sourceBytes
            .toString("utf8")
            .replaceAll("\r\n", "\n")
            .replaceAll("\r", "\n"),
          "utf8",
        )
      : sourceBytes;
    assert.equal(entry.bytes, bytes.length);
    assert.equal(entry.sha256, sha256(bytes));
  }
  assert.equal(checksum, `${sha256(zip)}  sabbath-school-reader-latest.zip`);
});

test("fails closed without a full source commit SHA", (t) => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "reader-invalid-"));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));

  const missing = spawnSync(
    process.execPath,
    [buildScript, "--output", output],
    { cwd: repositoryRoot, encoding: "utf8" },
  );
  const abbreviated = build(output, "0123456");

  assert.notEqual(missing.status, 0);
  assert.notEqual(abbreviated.status, 0);
  assert.equal(
    fs.existsSync(path.join(output, "sabbath-school-reader-latest.zip")),
    false,
  );
});

test("exposes the deterministic builder through the package contract", () => {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(repositoryRoot, "package.json"), "utf8"),
  );
  assert.equal(packageJson.scripts.build, "node scripts/build-reader.js");
  assert.equal(packageJson.engines.node, ">=24.18.0 <25");
  assert.equal(packageJson.engines.npm, "11.16.0");
  assert.equal(packageJson.packageManager, "npm@11.16.0");
});

test("deploys only the tested, source-bound artifact and verifies its checksum", () => {
  const workflow = fs.readFileSync(deployWorkflow, "utf8");

  assert.match(workflow, /npm ci --ignore-scripts/);
  assert.match(workflow, /npm test/);
  assert.match(
    workflow,
    /npm run build -- --source-sha "\$GITHUB_SHA" --output dist/,
  );
  assert.match(
    workflow,
    /sha256sum --check dist\/sabbath-school-reader-latest\.zip\.sha256/,
  );
  assert.match(workflow, /aws --version/);
  assert.doesNotMatch(workflow, /\bzip\s+-9\b/);
  assert.doesNotMatch(workflow, /awscli-bundle/);
  assert.doesNotMatch(workflow, /\bcurl\b/);

  for (const output of [
    "sabbath-school-reader-latest.zip",
    "sabbath-school-reader-latest.zip.sha256",
    "reader-manifest.json",
  ]) {
    assert.match(
      workflow,
      new RegExp(`aws s3 cp dist/${output.replaceAll(".", "\\.")}`),
    );
  }
});
