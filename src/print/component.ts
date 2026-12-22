/**
 * Component handlers for Modelica printer
 * Handles: component_clause, component_list, component_declaration
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  group,
  indent,
  line,
  join,
  formatTrailingDescription,
  isInsideChoicesAnnotation,
  printField,
  printOptional,
  printPrefixes,
  type PrintFn,
} from "./utils.js";

/**
 * Print component_clause node:
 * `type-prefix type-specifier [ array-subscripts ] component-list` (MLS 3.7
 * section A.2.4 Component Clause)
 */
export function printComponentClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printPrefixes(path, print),
    printField(path, print, "typeSpecifier"),
    printOptional(path, print, "subscripts"),
    " ",
    printField(path, print, "componentDeclarations"),
  ];
}

/**
 * Print component_list node
 */
export function printComponentList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join([",", line], path.map(print, "children"));
}

/**
 * Print component_declaration node:
 * `declaration [ condition-attribute ] description` (MLS 3.7 section A.2.4
 * Component Clause)
 */
export function printComponentDeclaration(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const inChoices = isInsideChoicesAnnotation(path);
  return group([
    printField(path, print, "declaration"),
    printOptional(path, print, "condition", (doc) =>
      indent([line, "if ", doc]),
    ),
    printOptional(path, print, "descriptionString", (doc) =>
      formatTrailingDescription(doc, inChoices),
    ),
    printOptional(path, print, "annotationClause", (doc) =>
      formatTrailingDescription(doc, false, true),
    ),
  ]);
}
