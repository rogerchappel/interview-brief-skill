import { execFileSync } from "node:child_process";

const fail = (message) => {
  console.error(`Package smoke failed; ${message}`);
  process.exit(1);
};

let output;
try {
  output = execFileSync("npm", ["pack", "--dry-run", "--json"], {
    encoding: "utf8"
  });
} catch (error) {
  const detail = error.stderr?.toString().trim() || error.message;
  fail(`npm pack failed: ${detail}`);
}

let packs;
try {
  packs = JSON.parse(output);
} catch (error) {
  fail(`could not parse npm pack output: ${error.message}`);
}

const pack = Array.isArray(packs) ? packs[0] : null;
if (!pack || typeof pack.filename !== "string" || !Array.isArray(pack.files)) {
  fail("npm pack output did not contain a valid package entry");
}

const files = new Set(pack.files.map((file) => file?.path).filter((path) => typeof path === "string"));
const required = [
  "bin/interview-brief.js",
  "src/brief.js",
  "src/parser.js",
  "fixtures/sample-interview.md",
  "fixtures/sample-interview.json",
  "SKILL.md",
  "README.md",
  "LICENSE",
  "SECURITY.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md"
];
const missing = required.filter((file) => !files.has(file));

if (missing.length > 0) {
  fail(`missing: ${missing.join(", ")}`);
}

const requiredFixtures = [
  "fixtures/sample-interview.md",
  "fixtures/sample-interview.json"
];
const missingFixtures = requiredFixtures.filter((file) => !files.has(file));

if (missingFixtures.length > 0) {
  fail(`missing required fixtures: ${missingFixtures.join(", ")}`);
}

console.log(`package smoke ok: ${pack.filename} includes ${pack.files.length} files, including required fixtures`);
