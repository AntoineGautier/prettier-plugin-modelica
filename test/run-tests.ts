/**
 * Checks that every .mo file in test/input, which is not formatted, formats to
 * the file of the same name in test/data, and that the correctness check accepts
 * the result. Checks that it rejects outputs that differ from their source.
 *
 * Then formats every .mo file in test/data in-place, in a single Node process
 * (avoids paying Node/tsx startup cost once per file). run-tests.sh checks that
 * this changes nothing: together with the check above, it proves that
 * formatting is idempotent, format(format(input)) === format(input).
 *
 * Also checks that every .mo file in test/invalid, which has a syntax error,
 * fails to format with the error given on its first line
 * (`// Expected error: <message>`) and is left untouched.
 *
 * Finally checks that every syntax tree parsed along the way was freed.
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { format } from "prettier";
import { Parser, Tree } from "web-tree-sitter";
import { findDifference } from "../src/correctness.js";
import { formatFile } from "../src/format-file.js";
import plugin from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDir = path.join(__dirname, "data");
const inputDir = path.join(__dirname, "input");
const invalidDir = path.join(__dirname, "invalid");

function listModelicaFiles(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mo"))
    .sort();
}

let hadFailure = false;

// Trees live in WASM memory and leak unless they are deleted
let liveTrees = 0;
const { parse } = Parser.prototype;
Parser.prototype.parse = function (...args) {
  liveTrees++;
  return parse.apply(this, args);
};
const { delete: deleteTree } = Tree.prototype;
Tree.prototype.delete = function () {
  liveTrees--;
  deleteTree.call(this);
};

console.log("Checking that unformatted files are formatted as expected...");

// Before test/data is formatted in-place, which would hide a wrong file
for (const filename of listModelicaFiles(inputDir)) {
  const source = fs.readFileSync(path.join(inputDir, filename), "utf8");
  const formatted = await format(source, {
    parser: "modelica",
    plugins: [plugin],
  });
  const expected = fs
    .readFileSync(path.join(testDir, filename), "utf8")
    // Git may check out the files with CRLF on Windows
    .replace(/\r\n/g, "\n");

  const difference = await findDifference(source, formatted);
  if (difference) {
    hadFailure = true;
    console.error(`✗ ${filename}: rejected by the correctness check`);
    console.error(difference);
  }

  if (formatted === expected) {
    console.log(`✓ ${filename}`);
    continue;
  }
  hadFailure = true;
  console.error(`✗ ${filename}`);
  const actualLines = formatted.split("\n");
  const expectedLines = expected.split("\n");
  let i = 0;
  while (actualLines[i] === expectedLines[i]) i++;
  console.error(`  First difference at line ${i + 1} of the output`);
  console.error(`  Expected: ${expectedLines[i] ?? "(end of file)"}`);
  console.error(`  Actual:   ${actualLines[i] ?? "(end of file)"}`);
}

console.log("");
console.log("Checking that outputs that differ from their source are rejected...");

const inModel = (code: string) => `model M\n${code}\nend M;\n`;
const wrongOutputs = [
  {
    name: "code that does not parse",
    source: "Boolean y = a // b\n== c;",
    output: "Boolean y = a // b == c;",
    expected: "The formatted code does not parse",
  },
  {
    name: "code moved into a comment",
    source: 'Real x // a\n"b"\n;',
    output: 'Real x // a "b"\n;',
    expected: "The code differs",
  },
  {
    name: "changed string that is not HTML documentation",
    source: 'String s = "<html>a  b</html>";',
    output: 'String s = "<html>a b</html>";',
    expected: "The code differs",
  },
  {
    name: "dropped comment",
    source: "Real x; /* a */",
    output: "Real x;",
    expected: "The comments differ",
  },
];
for (const { name, source, output, expected } of wrongOutputs) {
  const difference = await findDifference(inModel(source), inModel(output));
  if (difference?.startsWith(expected)) {
    console.log(`✓ ${name}`);
  } else {
    hadFailure = true;
    console.error(`✗ ${name}: ${difference ?? "accepted"}`);
  }
}

console.log("");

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

if (liveTrees !== 0) {
  console.error(`✗ ${liveTrees} syntax trees were not freed`);
  hadFailure = true;
}

process.exit(hadFailure ? 1 : 0);
