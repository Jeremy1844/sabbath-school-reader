"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { ZipArchive } = require("archiver");

const repositoryRoot = path.resolve(__dirname, "..");
const runtimeRoots = ["index.html", "css", "fonts", "js"];
const artifactName = "sabbath-school-reader-latest.zip";
const manifestName = "reader-manifest.json";
const checksumName = `${artifactName}.sha256`;
const stableDate = new Date(Date.UTC(1980, 0, 1, 0, 0, 0));
const canonicalTextExtensions = new Set([".css", ".html", ".js"]);

function parseArguments(argv) {
  const options = { output: path.join(repositoryRoot, "dist") };

  for (let index = 0; index < argv.length; index += 2) {
    const option = argv[index];
    const value = argv[index + 1];
    if (!value || !["--source-sha", "--output"].includes(option)) {
      throw new Error(
        "Usage: node scripts/build-reader.js --source-sha <40-hex-sha> [--output <directory>]",
      );
    }
    if (option === "--source-sha") {
      options.sourceSha = value;
    } else {
      options.output = path.resolve(repositoryRoot, value);
    }
  }

  if (!/^[0-9a-f]{40}$/i.test(options.sourceSha || "")) {
    throw new Error(
      "--source-sha must be a full 40-character hexadecimal commit SHA",
    );
  }
  options.sourceSha = options.sourceSha.toLowerCase();
  return options;
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function canonicalRuntimeBytes(relativePath, bytes) {
  if (!canonicalTextExtensions.has(path.posix.extname(relativePath))) {
    return bytes;
  }

  const firstCarriageReturn = bytes.indexOf(0x0d);
  if (firstCarriageReturn === -1) {
    return bytes;
  }

  const canonical = Buffer.allocUnsafe(bytes.length);
  bytes.copy(canonical, 0, 0, firstCarriageReturn);
  let outputIndex = firstCarriageReturn;
  for (
    let inputIndex = firstCarriageReturn;
    inputIndex < bytes.length;
    inputIndex += 1
  ) {
    if (bytes[inputIndex] === 0x0d) {
      canonical[outputIndex] = 0x0a;
      outputIndex += 1;
      if (bytes[inputIndex + 1] === 0x0a) {
        inputIndex += 1;
      }
    } else {
      canonical[outputIndex] = bytes[inputIndex];
      outputIndex += 1;
    }
  }
  return canonical.subarray(0, outputIndex);
}

function collectRuntimeFiles() {
  const files = [];

  function visit(relativePath) {
    const absolutePath = path.join(repositoryRoot, relativePath);
    const stat = fs.lstatSync(absolutePath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Runtime symlinks are not supported: ${relativePath}`);
    }
    if (stat.isDirectory()) {
      for (const entry of fs
        .readdirSync(absolutePath)
        .sort((left, right) => left.localeCompare(right))) {
        visit(path.posix.join(relativePath, entry));
      }
      return;
    }
    if (!stat.isFile()) {
      throw new Error(`Unsupported runtime entry: ${relativePath}`);
    }

    const normalizedPath = relativePath.replaceAll("\\", "/");
    if (
      normalizedPath.startsWith("/") ||
      normalizedPath.split("/").includes("..")
    ) {
      throw new Error(`Unsafe runtime path: ${normalizedPath}`);
    }
    const bytes = canonicalRuntimeBytes(
      normalizedPath,
      fs.readFileSync(absolutePath),
    );
    files.push({
      path: normalizedPath,
      bytes,
      size: bytes.length,
      sha256: sha256(bytes),
    });
  }

  for (const runtimeRoot of runtimeRoots) {
    visit(runtimeRoot);
  }
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

function manifestBytes(sourceSha, files) {
  const manifest = {
    schemaVersion: 1,
    sourceSha,
    generator: {
      name: "@adventech/sabbath-school-reader",
      artifactFormat: 1,
    },
    files: files.map((file) => ({
      path: file.path,
      bytes: file.size,
      sha256: file.sha256,
    })),
  };
  return Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

async function writeZip(outputPath, files, manifest) {
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outputPath, {
      flags: "wx",
      mode: 0o600,
    });
    const archive = new ZipArchive({
      forceLocalTime: false,
      forceZip64: false,
      zlib: { level: 9 },
    });

    output.once("close", resolve);
    output.once("error", reject);
    archive.once("error", reject);
    archive.pipe(output);

    for (const file of files) {
      archive.append(file.bytes, {
        name: file.path,
        date: stableDate,
        mode: 0o100644,
      });
    }
    archive.append(manifest, {
      name: manifestName,
      date: stableDate,
      mode: 0o100644,
    });
    archive.finalize().catch(reject);
  });
}

function replaceFile(source, destination) {
  fs.rmSync(destination, { force: true });
  fs.renameSync(source, destination);
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const files = collectRuntimeFiles();
  const manifest = manifestBytes(options.sourceSha, files);
  fs.mkdirSync(options.output, { recursive: true });

  const temporaryPrefix = `.reader-build-${process.pid}`;
  const temporaryZip = path.join(options.output, `${temporaryPrefix}.zip`);
  const temporaryManifest = path.join(
    options.output,
    `${temporaryPrefix}.manifest.json`,
  );
  const temporaryChecksum = path.join(
    options.output,
    `${temporaryPrefix}.sha256`,
  );
  const artifactPath = path.join(options.output, artifactName);
  const manifestPath = path.join(options.output, manifestName);
  const checksumPath = path.join(options.output, checksumName);

  for (const temporaryPath of [
    temporaryZip,
    temporaryManifest,
    temporaryChecksum,
  ]) {
    fs.rmSync(temporaryPath, { force: true });
  }

  try {
    await writeZip(temporaryZip, files, manifest);
    const artifactHash = sha256(fs.readFileSync(temporaryZip));
    fs.writeFileSync(temporaryManifest, manifest, {
      encoding: null,
      flag: "wx",
      mode: 0o600,
    });
    fs.writeFileSync(temporaryChecksum, `${artifactHash}  ${artifactName}\n`, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });

    replaceFile(temporaryZip, artifactPath);
    replaceFile(temporaryManifest, manifestPath);
    replaceFile(temporaryChecksum, checksumPath);
    process.stdout.write(
      `${JSON.stringify({
        artifact: artifactName,
        sha256: artifactHash,
        sourceSha: options.sourceSha,
        files: files.length,
      })}\n`,
    );
  } catch (error) {
    for (const temporaryPath of [
      temporaryZip,
      temporaryManifest,
      temporaryChecksum,
    ]) {
      fs.rmSync(temporaryPath, { force: true });
    }
    throw error;
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
