/**
 * Modification handlers for Modelica printer
 * Handles: modification, class_modification, argument_list, element_modification, class_redeclaration, component_redeclaration
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  hasLeadingEndOfLineComment,
  hasLeadingOwnLineComment,
  printListBelowComment,
  printListBelowOpener,
  printListNextToOpener,
} from "./comments.js";
import {
  callField,
  fieldNode,
  group,
  indent,
  line,
  softline,
  hardline,
  join,
  conditionalGroup,
  formatFluidAssignmentRhs,
  printAtPosition,
  printField,
  printOptional,
  printPrefixes,
  printWithSkewGroup,
  isInsideAnnotation,
  isChoicesLevel,
  isInsideChoicesAnnotation,
  type PrintFn,
} from "./utils.js";

/**
 * Print the `= expression` part of a modification
 */
function printModificationValue(path: AstPath<ASTNode>, print: PrintFn): Doc {
  const printValue = () => printField(path, print, "expression");
  if (path.getParentNode()?.type !== "declaration") {
    return ["=", printAtPosition("mid-line", printValue)];
  }
  // Fluid: the value stays glued after ` = ` and breaks naturally inside;
  // ` = ` only breaks when the value's first chunk would overflow the line.
  // The skew group lets first-line argument lists compensate for the value's
  // skewed indentation state (see formatFluidAssignmentRhs).
  const skewGroupId = Symbol("fluid-assign");
  return formatFluidAssignmentRhs(
    printAtPosition("mid-line", () =>
      printWithSkewGroup(skewGroupId, printValue),
    ),
    skewGroupId,
  );
}

/**
 * Print modification node
 */
export function printModification(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printOptional(path, print, "classModification"),
    fieldNode(path.node, "expression")
      ? printModificationValue(path, print)
      : "",
  ];
}

/**
 * Print class_modification node
 */
export function printClassModification(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const argumentList = fieldNode(path.node, "arguments");
  if (!argumentList) {
    return "()";
  }

  if (!isInsideAnnotation(path)) {
    return group([
      "(",
      indent([softline, printField(path, print, "arguments"), ")"]),
    ]);
  }

  const args = callField(path, "arguments", (listPath) =>
    listPath.map(print, "children"),
  );

  // The other annotation layouts keep the first argument next to the opening
  // parenthesis, which a comment leading that argument rules out.
  if (
    hasLeadingOwnLineComment(argumentList.children[0]) ||
    isChoicesLevel(path)
  ) {
    return printListBelowOpener("(", args, ")");
  }

  const parent = path.getParentNode();
  if (parent?.type === "annotation_clause") {
    if (hasLeadingEndOfLineComment(argumentList.children[0])) {
      return printListBelowComment("(", args, ")");
    }
    return args.length > 1
      ? printListNextToOpener("(", args, ")")
      : group(["(", args, ")"]);
  }

  if (isInsideChoicesAnnotation(path)) {
    const list = join([",", line], args);
    // A component declaration's modifier (e.g. `coiHeaPre(...)` inside a
    // choice redeclare) breaks after the open paren like any class
    // modification; the enclosing choice already provides the indent.
    return parent?.type === "modification" &&
      path.getParentNode(1)?.type === "declaration"
      ? group(["(", softline, list, ")"])
      : group(["(", indent(list), ")"]);
  }

  return conditionalGroup([
    printListNextToOpener("(", args, ")"),
    ["(", indent([softline, join([",", hardline], args), ")"])],
  ]);
}

/**
 * Print argument_list node. In an annotation, printClassModification lays
 * out the individual arguments instead.
 */
export function printArgumentList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join([",", line], path.map(print, "children"));
}

/**
 * Print element_modification node:
 * `[ each ] [ final ] name [ modification ] description-string` (MLS 3.7
 * section A.2.5 Modification)
 */
export function printElementModification(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const inAnnotation = isInsideAnnotation(path);
  const parts: Doc[] = [
    printPrefixes(path, print),
    printField(path, print, "name"),
    printOptional(path, print, "modification"),
    printOptional(path, print, "descriptionString", (doc) =>
      inAnnotation ? indent([line, doc]) : [" ", doc],
    ),
  ];
  return inAnnotation ? group(parts) : parts;
}

/**
 * Print a redeclaration: prefixes, definition and constraining clause (MLS
 * 3.7 section A.2.5 Modification, element-redeclaration and
 * element-replaceable)
 */
function printRedeclaration(
  path: AstPath<ASTNode>,
  print: PrintFn,
  definition: "classDefinition" | "componentClause",
): Doc {
  return group([
    printPrefixes(path, print),
    printField(path, print, definition),
    printOptional(path, print, "constrainingClause", (doc) =>
      indent([line, doc]),
    ),
  ]);
}

/**
 * Print class_redeclaration node
 */
export function printClassRedeclaration(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printRedeclaration(path, print, "classDefinition");
}

/**
 * Print component_redeclaration node
 */
export function printComponentRedeclaration(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printRedeclaration(path, print, "componentClause");
}
