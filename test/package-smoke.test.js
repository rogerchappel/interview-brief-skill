import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const script = join(root, "scripts/package-smoke.js");
const required = [
  "bin/interview-brief.js", "src/brief.js", "src/parser.js",
  "fixtures/sample-interview.md", "fixtures/sample-interview.json", "SKILL.md",
  "README.md", "LICENSE", "SECURITY.md", "CHANGELOG.md", "CONTRIBUTING.md"
];

function runWithPackResult(result) {
  const directory = mkdtempSync(join(tmpdir(), "package-smoke-test-"));
  const npm = join(directory, "npm");
  const payload = typeof result === "string" ? result : JSON.stringify(result);
  writeFileSync(npm, `#!/bin/sh\nprintf '%s' '${payload.replaceAll("'", "'\\''")}'\n`);
  chmodSync(npm, 0o755);
  return { directory, npm };
}

function run(result) {
  const fixture = runWithPackResult(result);
  try {
    const child = spawnSync(process.execPath, [script], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, PATH: `${fixture.directory}:${process.env.PATH}` }
    });
    return child;
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
}

const pack = (files) => [{ filename: "interview-brief-skill-0.1.0.tgz", files: files.map((path) => ({ path })) }];

test("package smoke accepts a valid manifest", () => {
  const result = run(pack(required));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /package smoke ok/);
});

test("package smoke reports missing required files", () => {
  const result = run(pack(required.filter((path) => path !== "README.md")));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Package smoke failed; missing: README\.md/);
});

test("package smoke reports malformed JSON", () => {
  const result = run("not json");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Package smoke failed; could not parse npm pack output:/);
});

test("package smoke reports an empty pack list", () => {
  const result = run([]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Package smoke failed; npm pack output did not contain a valid package entry/);
});
