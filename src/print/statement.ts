/**
 * Statement handlers for Modelica printer
 * Handles: assignment_statement, break_statement, return_statement, multiple_output_function_application_statement
 * (the constructs shared with equations are in block.ts)
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  callField,
  fieldNode,
  group,
  indent,
  line,
  printField,
  printTrailingDescription,
  type PrintFn,
} from "./utils.js";

/**
 * Print assignment_statement node
 */
export function printAssignmentStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group([
    printField(path, print, "targetExpression"),
    " := ",
    printField(path, print, "sourceExpression"),
    printTrailingDescription(path, print),
  ]);
}

/**
 * Print break_statement node
 */
export function printBreakStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group(["break", printTrailingDescription(path, print)]);
}

/**
 * Print return_statement node
 */
export function printReturnStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group(["return", printTrailingDescription(path, print)]);
}

/**
 * Print multiple_output_function_application_statement node
 */
export function printMultipleOutputFunctionApplicationStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    // The outputs are indented so that they break to a deeper level when they
    // exceed the print width
    callField(path, "targetExpression", (targetPath) =>
      fieldNode(targetPath.node, "expressions")
        ? group([
            "(",
            indent(printField(targetPath, print, "expressions")),
            ")",
          ])
        : print(targetPath),
    ),
    // Breaks when the function name would exceed the print width
    group([
      " :=",
      indent([line, printField(path, print, "functionReference")]),
    ]),
    printField(path, print, "arguments"),
    group(printTrailingDescription(path, print)),
  ];
}
