/**
 * Formats every .mo file in test/data in-place, in a single Node process
 * (avoids paying Node/tsx startup cost once per file).
 *
 * Then checks that every .mo file in test/invalid, which has a syntax error,
 * fails to format with the error given on its first line
 * (`// Expected error: <message>`) and is left untouched.
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { formatFile } from "../src/format-file.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDir = path.join(__dirname, "data");
const invalidDir = path.join(__dirname, "invalid");

function listModelicaFiles(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mo"))
    .sort();
}

let hadFailure = false;

for (const filename of listModelicaFiles(testDir)) {
  console.log(`Formatting: ${filename}`);

  const result = await formatFile({
    sourceFile: path.join(testDir, filename),
    writeOutput: true,
    check: true,
    verbose: true,
  });

  if (!result.ok) {
    hadFailure = true;
  }
}

console.log("");
console.log("Checking that files with syntax errors are rejected...");

for (const filename of listModelicaFiles(invalidDir)) {
  const sourceFile = path.join(invalidDir, filename);
  const source = fs.readFileSync(sourceFile, "utf8");
  const expected = /^\/\/ Expected error: (.+)/.exec(source)?.[1];
  if (!expected) {
    console.error(`✗ ${filename}: no "// Expected error: ..." first line`);
    hadFailure = true;
    continue;
  }

  // formatFile reports the error through console.error: capture it
  const errors: string[] = [];
  const consoleError = console.error;
  console.error = (...args: unknown[]) => errors.push(args.join(" "));
  let result;
  try {
    result = await formatFile({
      sourceFile,
      writeOutput: true,
      check: true,
      verbose: false,
    });
  } finally {
    console.error = consoleError;
  }

  const actual = errors.join("\n").split("\n")[0].replace(/^Error: /, "");
  const untouched = fs.readFileSync(sourceFile, "utf8") === source;
  if (!result.ok && actual === expected && untouched) {
    console.log(`✓ ${filename}: ${actual}`);
  } else {
    console.error(`✗ ${filename}`);
    console.error(`  Expected error: ${expected}`);
    console.error(`  Actual error:   ${result.ok ? "(none)" : actual}`);
    if (!untouched) {
      console.error("  The file was modified");
      fs.writeFileSync(sourceFile, source, "utf8");
    }
    hadFailure = true;
  }
}

process.exit(hadFailure ? 1 : 0);
