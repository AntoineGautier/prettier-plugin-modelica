/**
 * Core formatting logic shared by the CLI and the test runner.
 */

import * as fs from "fs";
import * as path from "path";
import { format, resolveConfig } from "prettier";
import { findDifference } from "./correctness.js";
import plugin from "./index.js";

export interface FormatFileOptions {
  sourceFile: string;
  writeOutput: boolean;
  outputFile?: string;
  check: boolean;
  verbose: boolean;
}

export interface FormatFileResult {
  // false when a hard correctness failure occurred (equivalent to the CLI exiting 1)
  ok: boolean;
  formatted?: string;
}

// Formats a single file, optionally checking correctness and writing the result.
// Mirrors the CLI's single-file behavior, but returns a result instead of calling process.exit.
export async function formatFile(
  opts: FormatFileOptions,
): Promise<FormatFileResult> {
  const { sourceFile, writeOutput, outputFile, check, verbose } = opts;

  if (!fs.existsSync(sourceFile)) {
    console.error(`Error: File not found: ${sourceFile}`);
    return { ok: false };
  }

  if (!sourceFile.endsWith(".mo") && verbose) {
    console.warn(`Warning: File does not have .mo extension: ${sourceFile}`);
  }

  const sourceCode = fs.readFileSync(sourceFile, "utf8");

  if (verbose) {
    console.log("Input:", path.relative(process.cwd(), sourceFile));
    console.log(
      "Size:",
      sourceCode.length,
      "bytes,",
      sourceCode.split("\n").length,
      "lines",
    );
  }

  try {
    // Same configuration as Prettier's own CLI (.prettierrc, .editorconfig)
    const config = await resolveConfig(sourceFile, { editorconfig: true });
    const formatted = await format(sourceCode, {
      ...config,
      parser: "modelica",
      plugins: [plugin],
    });

    const isUnchanged = formatted === sourceCode;

    // If check is requested, verify correctness first
    if (check) {
      const difference = await findDifference(sourceCode, formatted);
      if (difference) {
        console.error("✗ Correctness check failed!");
        console.error(difference);
        return { ok: false, formatted };
      }

      // If only checking (no write/output), stop here
      if (!writeOutput && !outputFile) {
        if (verbose) {
          console.log("✓ Correctness check passed");
        }
        return { ok: true, formatted };
      }
      // Otherwise continue to write
    }

    // Write mode - write to file
    if (writeOutput || outputFile) {
      const targetFile = outputFile ? path.resolve(outputFile) : sourceFile;
      fs.writeFileSync(targetFile, formatted, "utf8");
      if (verbose) {
        console.log("Output:", path.relative(process.cwd(), targetFile));
        console.log(
          "Size:",
          formatted.length,
          "bytes,",
          formatted.split("\n").length,
          "lines",
        );
        console.log(isUnchanged ? "✓ No changes" : "✓ Formatted");
        if (check) {
          console.log("✓ Correctness verified");
        }
      }
      return { ok: true, formatted };
    }

    if (verbose) {
      console.log("");
      console.log("--- Formatted Output ---");
      console.log("");
    }
    process.stdout.write(formatted);
    return { ok: true, formatted };
  } catch (error) {
    console.error(
      "Error:",
      error instanceof Error ? error.message : String(error),
    );
    if (verbose && error instanceof Error && error.stack) {
      console.error("");
      console.error(error.stack);
    }
    return { ok: false };
  }
}
