/**
 * Array handlers for Modelica printer
 * Handles: array_constructor, array_arguments, array_concatenation, array_comprehension, array_subscripts, subscript
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { hasLeadingOwnLineComment, hasTrailingLineComment } from "./comments.js";
import {
  fieldNode,
  group,
  indent,
  line,
  softline,
  hardline,
  join,
  indentIfBreak,
  isInsideAnnotation,
  isCoordinateArray,
  isGraphicsArray,
  printField,
  withContext,
  type PrintContext,
  type PrintFn,
} from "./utils.js";

/**
 * True if the elements (array_arguments node) start on the line below the
 * opening brace instead of next to it:
 *
 * - A comment leading the first element ends its line, so the element
 *   cannot stay next to the brace.
 * - A comment between the last element and the closing brace is indented
 *   like the elements.
 */
function startsBelowOpener(elements: ASTNode | undefined): boolean {
  return (
    hasLeadingOwnLineComment(elements) ||
    elements?.comments?.some((c) => c.beforeCloser) === true
  );
}

/**
 * Print array_constructor node
 */
export function printArrayConstructor(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const args = printField(path, withContext(print, context), "arguments");
  return startsBelowOpener(fieldNode(path.node, "arguments"))
    ? ["{", indent([hardline, args]), "}"]
    : group(["{", args, "}"]);
}

/**
 * Print array_arguments node
 */
export function printArrayArguments(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const { node } = path;

  if (isInsideAnnotation(path)) {
    // One element per line for the graphical primitives, and if a comment
    // leading an element ends its line
    const onePerLine =
      node.children.some((child) => hasLeadingOwnLineComment(child)) ||
      (isGraphicsArray(path) && !isCoordinateArray(node));
    return join(
      onePerLine ? [",", hardline] : ",",
      path.map(withContext(print, context), "children"),
    );
  }

  // First element hugs opener, subsequent elements break with continuation
  // indent
  const parts: Doc[] = [];
  path.each((childPath, i) => {
    if (i === 0) {
      parts.push(print(childPath, context));
      return;
    }
    parts.push(
      ",",
      group([
        // A `//` comment after the previous element ends the line
        hasTrailingLineComment(node.children[i - 1]) ? hardline : line,
        print(childPath),
      ]),
    );
  }, "children");
  // Below the opener, the elements are already indented relative to it
  const [first, ...continuation] = parts;
  return [
    first,
    startsBelowOpener(node) ? continuation : indent(continuation),
  ];
}

/**
 * Print array_concatenation node
 */
export function printArrayConcatenation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const rows = path.map(withContext(print, context), "children");

  if (isInsideAnnotation(path)) {
    return group(["[", join("; ", rows), "]"]);
  }

  return group([
    "[",
    indent([softline, join([";", line], rows)]),
    softline,
    "]",
  ]);
}

/**
 * Print array_comprehension node
 *
 * The body follows the `{`, so it prints in the default "mid-line" position:
 * its continuation lines indent relative to the line the `{` starts on. When
 * the comprehension opens the first line of a broken binding value, that line
 * sits two columns right of the indentation state (see
 * formatFluidAssignmentRhs) and the body's continuation lines would land
 * flush with the `{`; indentIfBreak adds the missing level exactly when the
 * ` =` group broke.
 */
export function printArrayComprehension(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const { skewGroupId } = context;
  const content: Doc[] = [
    printField(path, print, "expression"),
    " for ",
    printField(path, withContext(print, context), "indices"),
  ];

  return [
    "{",
    skewGroupId ? indentIfBreak(content, { groupId: skewGroupId }) : content,
    "}",
  ];
}

/**
 * Print array_subscripts node
 */
export function printArraySubscripts(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  return [
    "[",
    join(", ", path.map(withContext(print, context), "children")),
    "]",
  ];
}

/**
 * Print subscript node: `":" | expression` (MLS 3.7 section A.2.7
 * Expressions)
 */
export function printSubscript(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  return fieldNode(path.node, "expression")
    ? printField(path, withContext(print, context), "expression")
    : ":";
}
