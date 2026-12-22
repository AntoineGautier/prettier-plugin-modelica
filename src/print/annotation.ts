/**
 * Annotation handlers for Modelica printer
 * Handles: description_string, annotation_clause, external_clause, external_function
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { hasTrailingLineComment } from "./comments.js";
import {
  callField,
  fieldNode,
  group,
  hardline,
  indent,
  join,
  line,
  softline,
  printField,
  printOptional,
  type PrintFn,
} from "./utils.js";

/**
 * Print description_string node: `STRING { "+" STRING }` (MLS 3.7 section
 * A.2.7 Expressions)
 */
export function printDescriptionString(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group(indent(join([" +", line], path.map(print, "children"))));
}

/**
 * Print annotation_clause node
 */
export function printAnnotationClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return ["annotation", printField(path, print, "classModification")];
}

/**
 * Print external_clause node (MLS 3.7 section A.2.2 Class Definition,
 * composition)
 */
export function printExternalClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  // A `//` comment after the language ends the line
  const language = fieldNode(path.node, "languageSpecification");
  const breakAfterLanguage = hasTrailingLineComment(language);
  return [
    "external",
    printOptional(path, print, "languageSpecification", (doc) => [" ", doc]),
    printOptional(path, print, "externalFunction", (doc) =>
      breakAfterLanguage ? indent([hardline, doc]) : [" ", doc],
    ),
    printOptional(path, print, "annotationClause", (doc) =>
      indent([hardline, doc]),
    ),
    ";",
  ];
}

/**
 * Print external_function node (MLS 3.7 section A.2.2 Class Definition):
 *   external-function-call :
 *     [ component-reference "=" ] IDENT "(" [ expression-list ] ")"
 */
export function printExternalFunction(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const args = fieldNode(path.node, "expressions")
    ? callField(path, "expressions", (listPath) =>
        listPath.map(print, "children"),
      )
    : [];
  return [
    printOptional(path, print, "componentReference", (doc) => [doc, " = "]),
    printField(path, print, "identifier"),
    args.length > 1
      ? group(["(", indent([softline, join([",", line], args), ")"])])
      : group(["(", args, ")"]),
  ];
}
