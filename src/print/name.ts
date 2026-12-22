/**
 * Name and reference handlers for Modelica printer
 * Handles: name, component_reference
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  printField,
  printOptional,
  withContext,
  type PrintContext,
  type PrintFn,
} from "./utils.js";

/**
 * Print name node: `IDENT { "." IDENT }`, nested to the left
 */
export function printName(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printOptional(path, print, "qualifier", (doc) => [doc, "."]),
    printField(path, print, "identifier"),
  ];
}

/**
 * Print component_reference node. The `.` in the field "global" is the
 * prefix of a global name (MLS 3.7 section 5.3.3 Global Name Lookup).
 */
export function printComponentReference(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const printStart = withContext(print, context);
  return [
    printOptional(path, printStart, "qualifier", (doc) => [doc, "."]),
    printOptional(path, print, "global"),
    printField(path, print, "identifier"),
    printOptional(path, printStart, "subscripts"),
  ];
}
