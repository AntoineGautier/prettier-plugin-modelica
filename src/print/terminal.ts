/**
 * Terminal node handlers for Modelica printer
 * Handles: IDENT, UNSIGNED_INTEGER, UNSIGNED_REAL, STRING
 * (comments are printed by Prettier, see comments.ts)
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { formatString } from "./multiline-string.js";
import type { PrintFn } from "./utils.js";

/**
 * Print IDENT node
 */
export function printIdent(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return node.text ?? "";
}

/**
 * Print UNSIGNED_INTEGER node
 */
export function printUnsignedInteger(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return node.text ?? "";
}

/**
 * Print UNSIGNED_REAL node
 */
export function printUnsignedReal(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return node.text ?? "";
}

/**
 * Print STRING node
 * Strings are printed as is, except HTML documentation (MLS 3.7 section
 * 18.5.1), which embedHTML (printer.ts) formats instead.
 */
export function printString(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return formatString(node.text ?? "");
}
