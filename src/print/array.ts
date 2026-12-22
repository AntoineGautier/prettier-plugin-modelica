/**
 * Array handlers for Modelica printer
 * Handles: array_constructor, array_arguments, array_concatenation, array_comprehension, array_subscripts, subscript
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { hasLeadingOwnLineComment, hasTrailingLineComment } from "./comments.js";
import {
  group,
  indent,
  line,
  softline,
  hardline,
  join,
  indentIfBreak,
  currentSkewGroup,
  isInsideAnnotation,
  isCoordinateArray,
  isGraphicsArray,
  isGraphicalPrimitive,
  printAtPosition,
  printChildren,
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
): Doc {
  const node = path.getValue();
  const args = path.map(print, "children");
  const inAnnotation = isInsideAnnotation(path);

  if (startsBelowOpener(node.children[0])) {
    return ["{", indent([hardline, args]), "}"];
  }

  if (inAnnotation) {
    // Check if this is a coordinate/numerical array - keep compact
    if (isCoordinateArray(node)) {
      return ["{", join(",", args), "}"];
    }

    // Check if this is a graphics array
    if (isGraphicsArray(path)) {
      if (args.length === 0) return "{}";
      if (args.length === 1) return ["{", args[0], "}"];
      return [
        "{",
        args[0],
        ",",
        indent([hardline, join([",", hardline], args.slice(1))]),
        "}",
      ];
    }

    // Check if array contains graphical primitives
    const hasGraphicalPrimitives = node.children.some((child) => {
      if (child.type === "function_application")
        return isGraphicalPrimitive(child);
      if (child.type.includes("expression")) {
        const funcApp = child.children?.find(
          (c) => c.type === "function_application",
        );
        if (funcApp) return isGraphicalPrimitive(funcApp);
      }
      return false;
    });

    if (hasGraphicalPrimitives) {
      if (args.length === 0) return "{}";
      if (args.length === 1) return ["{", args[0], "}"];
      return [
        "{",
        args[0],
        ",",
        indent([hardline, join([",", hardline], args.slice(1))]),
        "}",
      ];
    }

    // Default for other arrays in annotations
    if (args.length === 0) return "{}";
    return group(["{", join([",", line], args), "}"]);
  }

  // Non-annotation arrays
  if (args.length === 0) return "{}";
  return group(["{", args[0], "}"]);
}

/**
 * Print array_arguments node
 */
export function printArrayArguments(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const inAnnotation = isInsideAnnotation(path);

  if (inAnnotation) {
    const args = path.map(print, "children");
    // A comment leading an element ends its line: one element per line
    if (node.children.some((child) => hasLeadingOwnLineComment(child))) {
      return join([",", hardline], args);
    }
    if (isCoordinateArray(node)) {
      return join(",", args);
    }

    if (isGraphicsArray(path)) {
      return join([",", hardline], args);
    }

    const hasGraphicalPrimitives = node.children.some((child) => {
      if (child.type === "function_application")
        return isGraphicalPrimitive(child);
      if (child.type.includes("expression")) {
        const funcApp = child.children?.find(
          (c) => c.type === "function_application",
        );
        if (funcApp) return isGraphicalPrimitive(funcApp);
      }
      return false;
    });

    if (hasGraphicalPrimitives) {
      return join([",", hardline], args);
    }

    return join(",", args);
  }

  // Non-annotation: first element hugs opener, subsequent elements break with continuation indent
  if (node.children.length === 0) return "";
  if (node.children.length === 1) return path.call(print, "children", 0);

  const first = path.call(print, "children", 0);
  const continuationParts: Doc[] = [];
  for (let i = 1; i < node.children.length; i++) {
    const idx = i;
    continuationParts.push(
      ",",
      group([
        // A `//` comment after the previous element ends the line
        hasTrailingLineComment(node.children[idx - 1]) ? hardline : line,
        printAtPosition("mid-line", () => path.call(print, "children", idx)),
      ]),
    );
  }
  // Below the opener, the elements are already indented relative to it
  return [
    first,
    startsBelowOpener(node) ? continuationParts : indent(continuationParts),
  ];
}

/**
 * Print array_concatenation node
 */
export function printArrayConcatenation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const rows = path.map(print, "children");
  const inAnnotation = isInsideAnnotation(path);

  if (inAnnotation) {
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
 * The body follows the `{`, so it prints in "mid-line" position: its
 * continuation lines indent relative to the line the `{` starts on. When the
 * comprehension opens the first line of a broken binding value, that line
 * sits two columns right of the indentation state (see
 * formatFluidAssignmentRhs) and the body's continuation lines would land
 * flush with the `{`; indentIfBreak adds the missing level exactly when the
 * ` =` group broke.
 */
export function printArrayComprehension(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const skewGroupId = currentSkewGroup();
  const content: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    const idx = i;
    if (child.type === "for") {
      // Skip - we add "for" manually with for_indices
    } else if (child.type === "for_indices") {
      content.push(" for ", path.call(print, "children", idx));
    } else {
      content.push(
        printAtPosition("mid-line", () => path.call(print, "children", idx)),
      );
    }
  }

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
): Doc {
  return ["[", join(", ", path.map(print, "children")), "]"];
}

/**
 * Print subscript node
 */
export function printSubscript(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  if (node.text === ":") {
    return ":";
  }
  return printChildren(path, print);
}
