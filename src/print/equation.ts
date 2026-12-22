/**
 * Equation handlers for Modelica printer
 * Handles: simple_equation, connect_clause, for_indices, for_index
 * (the constructs shared with statements are in block.ts)
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  callField,
  group,
  indent,
  hardline,
  join,
  printAtPosition,
  printField,
  printOptional,
  printTrailingDescription,
  type PrintFn,
} from "./utils.js";

/**
 * Print simple_equation node
 */
export function printSimpleEquation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group([
    printField(path, print, "expression1"),
    " = ",
    // The right-hand side is glued after `lhs = ` and indents its own
    // continuation lines.
    callField(path, "expression2", (rhsPath) =>
      printAtPosition("mid-line", () => print(rhsPath)),
    ),
    printTrailingDescription(path, print),
  ]);
}

/**
 * Print connect_clause node
 */
export function printConnectClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    "connect(",
    printField(path, print, "component1"),
    ", ",
    printField(path, print, "component2"),
    ")",
    printOptional(path, print, "descriptionString", (doc) => [" ", doc]),
    printOptional(path, print, "annotationClause", (doc) =>
      indent([hardline, doc]),
    ),
  ];
}

/**
 * Print for_indices node
 */
export function printForIndices(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(", ", path.map(print, "children"));
}

/**
 * Print for_index node
 */
export function printForIndex(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printField(path, print, "identifier"),
    printOptional(path, print, "expression", (doc) => [" in ", doc]),
  ];
}
