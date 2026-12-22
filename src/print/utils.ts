/**
 * Shared utilities for Modelica printer
 * Contains context detection, formatting helpers, and common functions
 */

import type { AstPath, Doc } from "prettier";
import { doc } from "prettier";
import type { ASTNode } from "../parser.js";

// ===========================================
// Type Definitions
// ===========================================

/** What a printer can pass to the print of a child */
export interface PrintArgs {
  /** Text that ends the child, printed in front of its trailing comments */
  terminator?: string;
}

/** `args` is a number in `path.map(print)`, which passes the child's index */
export type PrintFn = (
  path: AstPath<ASTNode>,
  args?: PrintArgs | number,
) => Doc;

/** Printer of a node type (see index.ts) */
export type PrintHandler = (
  path: AstPath<ASTNode>,
  options: object,
  print: PrintFn,
) => Doc;

// ===========================================
// Access by Grammar Field
// ===========================================

/** The child of `node` in the given field of its grammar rule, if any */
export function fieldNode(
  node: ASTNode | null | undefined,
  field: string,
): ASTNode | undefined {
  return node?.children.find((child) => child.fieldName === field);
}

/**
 * Call `callback` with the path of the child in the given field. The child
 * has to exist: a wrong field name fails instead of dropping code.
 */
export function callField<T>(
  path: AstPath<ASTNode>,
  field: string,
  callback: (path: AstPath<ASTNode>) => T,
): T {
  const { node } = path;
  const index = node.children.findIndex((child) => child.fieldName === field);
  if (index === -1) {
    throw new Error(`${node.type} has no field ${field}`);
  }
  return path.call(callback, "children", index);
}

/** Print the child in the given field, which has to exist */
export function printField(
  path: AstPath<ASTNode>,
  print: PrintFn,
  field: string,
): Doc {
  return callField(path, field, (childPath) => print(childPath));
}

/**
 * Print the child in an optional field, laid out by `format`. Prints nothing
 * if there is no such child.
 */
export function printOptional(
  path: AstPath<ASTNode>,
  print: PrintFn,
  field: string,
  format: (doc: Doc) => Doc = (doc) => doc,
): Doc {
  return fieldNode(path.node, field)
    ? format(printField(path, print, field))
    : "";
}

/** Print all the children in a field that can be repeated */
export function printRepeated(
  path: AstPath<ASTNode>,
  print: PrintFn,
  field: string,
): Doc[] {
  const docs: Doc[] = [];
  path.each((childPath) => {
    if (childPath.node.fieldName === field) {
      docs.push(print(childPath));
    }
  }, "children");
  return docs;
}

/**
 * Print the prefix keywords (`final`, `each`, `parameter`, ...) of the node,
 * each followed by a space. They are its only children that are not named.
 */
export function printPrefixes(path: AstPath<ASTNode>, print: PrintFn): Doc[] {
  const docs: Doc[] = [];
  path.each((childPath) => {
    if (!childPath.node.isNamed) {
      docs.push(print(childPath), " ");
    }
  }, "children");
  return docs;
}

/**
 * Print a child that is followed by `;`. The `;` belongs to the rule of the
 * parent (e.g. `element-list : { element ";" }`, MLS 3.7 section A.2.2 Class
 * Definition), which is why the parent asks for it.
 */
export function printTerminated(
  path: AstPath<ASTNode>,
  print: PrintFn,
): Doc {
  return print(path, { terminator: ";" });
}

// ===========================================
// Re-export Prettier Doc Builders
// ===========================================

export const { builders } = doc;
export const {
  group,
  indent,
  indentIfBreak,
  line,
  softline,
  hardline,
  join,
  fill,
  conditionalGroup,
  ifBreak,
} = builders;

// ===========================================
// Constants
// ===========================================

/**
 * List of graphical primitive names in Modelica annotations
 */
export const GRAPHICAL_PRIMITIVES = new Set([
  "Rectangle",
  "Ellipse",
  "Line",
  "Polygon",
  "Text",
  "Bitmap",
  "Arc",
  "BezierCurve",
  "FilledShape",
  "PointArray",
]);

// ===========================================
// Continuation Line Handling
// ===========================================

/**
 * Position of an expression relative to the line it starts on.
 *
 * Every breaking construct (binary chains, comparisons, function args,
 * if-expressions) unconditionally indents its own continuation lines, so
 * indentation composes without any knowledge of ancestors. The only context
 * a construct needs from its parent is its layout position (which decides
 * layout, not indentation ownership):
 *
 * - "mid-line": the expression continues a line (`name=`, `then `, `lhs = `
 *   in equations, function args, binary operands). An if-expression here
 *   indents its then/else branches relative to `if`.
 * - "line-start": the expression begins a line of its own (declaration rhs
 *   after ` =` breaks, comparison rhs after the operator breaks). An
 *   if-expression here keeps then/else aligned with `if`.
 *
 * The parent sets the position by wrapping the child's print call in
 * printAtPosition().
 *
 * ⚠️ Prettier caches the printed doc per node: only the FIRST print of a
 * node builds its doc. A position wrapper is therefore only effective if it
 * wraps the first print of that subtree — never pre-print children (e.g. a
 * blanket `path.map(print, "children")`) that are later re-printed with a
 * position wrapper, or the wrapper will silently see the cached doc.
 */
export type ExprPosition = "line-start" | "mid-line";

const positionStack: ExprPosition[] = [];

/**
 * Prints a subexpression with the given position context.
 *
 * Also clears the skew group: repositioned subexpressions (a broken-off
 * operand, an argument on its own line) start at a column that matches the
 * indentation state again, so first-line compensation must not reach them.
 */
export function printAtPosition<T>(position: ExprPosition, print: () => T): T {
  positionStack.push(position);
  skewGroupStack.push(undefined);
  try {
    return print();
  } finally {
    positionStack.pop();
    skewGroupStack.pop();
  }
}

/**
 * Position context set by the nearest enclosing construct. Defaults to
 * "mid-line" (the safe choice: it can only add indentation, never lose it).
 */
export function currentPosition(): ExprPosition {
  return positionStack[positionStack.length - 1] ?? "mid-line";
}

/**
 * Skew group context. A fluid binding value keeps the declaration's
 * indentation state even when the ` =` group breaks and the value starts its
 * own line two columns further right (see formatFluidAssignmentRhs). That
 * skew is wanted for self-indenting constructs — chain continuations and if
 * clauses land flush with the value's first line — but an argument list
 * opening on that first line would break flush with its own call. Printers
 * of such constructs read the group id here and wrap their indent in
 * indentIfBreak on it, adding the missing level exactly when the ` =` group
 * broke. The context survives only plain pass-through prints (expression
 * wrappers, parentheses, a chain's first operand), i.e. content that can
 * still be on the value's first line; printAtPosition clears it.
 */
const skewGroupStack: (symbol | undefined)[] = [];

/**
 * Prints a subexpression with the given skew group in scope.
 */
export function printWithSkewGroup<T>(groupId: symbol, print: () => T): T {
  skewGroupStack.push(groupId);
  try {
    return print();
  } finally {
    skewGroupStack.pop();
  }
}

/**
 * Skew group set by the nearest enclosing fluid assignment, if any.
 */
export function currentSkewGroup(): symbol | undefined {
  return skewGroupStack[skewGroupStack.length - 1];
}

/**
 * Formats the right-hand side of a binary operator with line-break behavior.
 * Pattern: ` <op> value` where the value breaks onto an indented line.
 * `forceBreak` is for a left-hand side that ends its line (`//` comment).
 */
export function formatBinaryRhs(
  operator: string,
  rhsDoc: Doc,
  forceBreak: boolean = false,
): Doc {
  return [" ", operator, indent(group([forceBreak ? hardline : line, rhsDoc]))];
}

// ===========================================
// Formatting Helpers
// ===========================================

/**
 * Formats an assignment with proper spacing and line-break behavior.
 * Pattern: ` = value`
 */
export function formatAssignmentRhs(rhsDoc: Doc): Doc {
  return group([" =", indent([line, rhsDoc])]);
}

/**
 * Fluid variant of formatAssignmentRhs for declaration binding equations.
 *
 * The group only spans ` =` and the line, so its fits check measures the
 * value up to the value's own first break point. The value is glued after
 * ` = ` and breaks naturally inside whenever its first chunk fits; only when
 * that chunk would overflow does the line break after ` =` and the value
 * start on its own indented line.
 *
 * The value doc stays outside the indent on purpose: its indentation state
 * remains at the declaration's level even when the value starts its own line
 * two columns further right. Self-indenting constructs (arithmetic chain
 * continuations, if clauses) then land flush with the value's first line.
 * Constructs that would break flush with their own opener because of this
 * skew (argument lists opening on the value's first line) compensate via the
 * group id — see currentSkewGroup.
 */
export function formatFluidAssignmentRhs(rhsDoc: Doc, groupId?: symbol): Doc {
  return [
    group([" =", indent(line)], groupId ? { id: groupId } : undefined),
    rhsDoc,
  ];
}

/**
 * Formats an assignment without spaces around `=` but with line-break behavior.
 * Pattern: `=value`
 */
export function formatAssignmentRhsCompact(
  rhsDoc: Doc,
  inChoices: boolean = false,
): Doc {
  if (inChoices) {
    return group(["=", [softline, rhsDoc]]);
  }
  return group(["=", indent([softline, rhsDoc])]);
}

/**
 * Formats a trailing description string or annotation clause.
 */
export function formatTrailingDescription(
  doc: Doc,
  inChoices: boolean = false,
  hardNewline: boolean = false,
): Doc {
  if (inChoices) {
    return [line, doc];
  }
  if (hardNewline) {
    return indent([hardline, doc]);
  }
  return indent([line, doc]);
}

/**
 * Prints the description (`description-string [ annotation-clause ]`, MLS
 * 3.7 section A.2.7 Expressions) that ends the current node: every equation
 * and statement may have one (section A.2.6 Equations). The description
 * string breaks onto its own line if needed, the annotation always does.
 * The caller wraps the result in a group.
 */
export function printTrailingDescription(
  path: AstPath<ASTNode>,
  print: PrintFn,
): Doc[] {
  return [
    printOptional(path, print, "descriptionString", (doc) =>
      formatTrailingDescription(doc),
    ),
    printOptional(path, print, "annotationClause", (doc) =>
      indent([hardline, doc]),
    ),
  ];
}

/**
 * Formats a block comment in prettier-style with aligned asterisks.
 */
export function formatBlockComment(text: string): Doc {
  const content = text.slice(2, -2);
  if (!content.includes("\n")) {
    const trimmed = content.trim();
    if (trimmed.length === 0) {
      return "/* */";
    }
    return `/* ${trimmed} */`;
  }

  const lines = content.split("\n");
  const contentLines: string[] = [];
  for (const lineText of lines) {
    let trimmed = lineText.trimStart();
    if (trimmed.startsWith("*") && !trimmed.startsWith("*/")) {
      trimmed = trimmed.slice(1);
      if (trimmed.startsWith(" ")) {
        trimmed = trimmed.slice(1);
      }
    }
    trimmed = trimmed.trimEnd();
    contentLines.push(trimmed);
  }

  while (contentLines.length > 0 && contentLines[0] === "") {
    contentLines.shift();
  }
  while (
    contentLines.length > 0 &&
    contentLines[contentLines.length - 1] === ""
  ) {
    contentLines.pop();
  }

  if (contentLines.length === 0) {
    return "/* */";
  }

  const docParts: Doc[] = ["/*"];
  for (const contentLine of contentLines) {
    if (contentLine === "") {
      docParts.push(hardline, " *");
    } else {
      docParts.push(hardline, ` * ${contentLine}`);
    }
  }
  docParts.push(hardline, " */");

  return docParts;
}

// ===========================================
// Context Detection Functions
// ===========================================

/**
 * Check if we're inside an annotation clause
 */
export function isInsideAnnotation(path: AstPath<ASTNode>): boolean {
  return path.ancestors.some((node) => node.type === "annotation_clause");
}

/**
 * The ancestors of the current node up to the innermost annotation clause that
 * contains it, nearest first. Empty outside an annotation.
 */
function ancestorsInAnnotation(path: AstPath<ASTNode>): ASTNode[] {
  const { ancestors } = path;
  const end = ancestors.findIndex((node) => node.type === "annotation_clause");
  return ancestors.slice(0, Math.max(end, 0));
}

/** Name of the element modified by an element_modification, as written */
function elementModificationName(
  node: ASTNode | null | undefined,
): string | null {
  if (node?.type !== "element_modification") return null;
  return fieldNode(node, "name")?.text ?? null;
}

/**
 * Check if the STRING node at `path` is HTML documentation, per MLS 3.7
 * section 18.5.1 "Class Description and Revision History": the `info` and
 * `revisions` annotations of `Documentation` hold a string that "If the string
 * starts with the tag <html> or <HTML>, the entire string is HTML encoded
 * [...] Otherwise, the entire string is rendered as is."
 *
 * The STRING must be the whole value of `info` or `revisions` (possibly in
 * parentheses, but not an operand of a concatenation), inside
 * `Documentation(...)`, which must be an argument of an annotation clause.
 */
export function isDocumentationHTML(path: AstPath<ASTNode>): boolean {
  const node = path.node;
  const text = node.type === "STRING" ? (node.text ?? "") : "";
  if (!text.startsWith('"<html>') && !text.startsWith('"<HTML>')) return false;

  // Up to the modification `= expression`, every node must only wrap the
  // string: a node with other children (an operator and a second operand, a
  // description string, ...) means the string is not the whole value.
  let depth = 0;
  let ancestor = path.getParentNode(depth);
  while (ancestor && ancestor.type !== "modification") {
    if (ancestor.children.length !== 1) return false;
    ancestor = path.getParentNode(++depth);
  }
  if (!ancestor) return false;

  // modification <- element_modification (info | revisions) <- argument_list
  // <- class_modification <- modification <- element_modification
  // (Documentation) <- argument_list <- class_modification <- annotation_clause
  const at = (offset: number) => path.getParentNode(depth + offset);
  const field = elementModificationName(at(1));
  return (
    (field === "info" || field === "revisions") &&
    at(2)?.type === "argument_list" &&
    at(3)?.type === "class_modification" &&
    at(4)?.type === "modification" &&
    elementModificationName(at(5)) === "Documentation" &&
    at(6)?.type === "argument_list" &&
    at(7)?.type === "class_modification" &&
    at(8)?.type === "annotation_clause"
  );
}

/**
 * Check if we're inside a named_element (class/function definition within element_list)
 */
export function isInsideNamedElement(path: AstPath<ASTNode>): boolean {
  return path.ancestors.some((node) => node.type === "named_element");
}

/**
 * Check if we're inside a class_modification (e.g., redeclare inside parentheses).
 */
export function isInsideClassModification(path: AstPath<ASTNode>): boolean {
  const nearest = path.ancestors.find(
    (node) =>
      node.type === "class_modification" || node.type === "named_element",
  );
  return nearest?.type === "class_modification";
}

/**
 * Check if a node represents a graphical primitive function call
 */
export function isGraphicalPrimitive(node: ASTNode): boolean {
  if (node.type !== "function_application") return false;
  const ident =
    fieldNode(node, "functionReference")?.text?.split(".").pop() ?? "";
  return GRAPHICAL_PRIMITIVES.has(ident);
}

/**
 * Check if the array_constructor or array_arguments node at `path` is the list
 * of graphical primitives of an annotation, `graphics={...}` (MLS 3.7 section
 * 18.9.1.1 "Coordinate Systems": `GraphicItem[:] graphics`).
 *
 * Arrays further inside that list are not: they are attributes of a primitive
 * (e.g. `points`), so they have a function call or another array in between.
 */
export function isGraphicsArray(path: AstPath<ASTNode>): boolean {
  const ancestors = ancestorsInAnnotation(path);
  if (path.node.type === "array_arguments") {
    ancestors.shift(); // the array_constructor of the same array
  }
  const nearest = ancestors.find(
    (node) =>
      node.type === "element_modification" ||
      node.type === "function_application" ||
      node.type === "array_constructor",
  );
  return elementModificationName(nearest) === "graphics";
}

/**
 * Check if this class_modification's parent element_modification is 'choices'
 */
export function isChoicesLevel(path: AstPath<ASTNode>): boolean {
  return (
    path.getParentNode()?.type === "modification" &&
    elementModificationName(path.getParentNode(1)) === "choices"
  );
}

/**
 * Check if this is inside a choices annotation (MLS 3.7 section 7.3.4
 * "Annotations for Redeclaration and Modification")
 */
export function isInsideChoicesAnnotation(path: AstPath<ASTNode>): boolean {
  return ancestorsInAnnotation(path).some(
    (node) => elementModificationName(node) === "choices",
  );
}

/**
 * Check if an array contains only numeric/coordinate data (should stay compact)
 */
export function isCoordinateArray(node: ASTNode): boolean {
  if (node.type !== "array_constructor" && node.type !== "array_arguments")
    return false;

  const isSimple = (n: ASTNode): boolean => {
    if (
      n.type === "literal_expression" ||
      n.type === "UNSIGNED_INTEGER" ||
      n.type === "UNSIGNED_REAL"
    )
      return true;
    if (n.type === "unary_expression" && n.children.length <= 2) {
      return n.children.every((c) => isSimple(c) || c.type === "IDENT");
    }
    if (
      n.type === "simple_expression" ||
      n.type === "expression" ||
      n.type === "primary_expression"
    ) {
      return n.children.every((c) => isSimple(c));
    }
    if (n.type === "array_constructor" || n.type === "array_arguments") {
      return n.children.every((c) => isSimple(c));
    }
    if (n.type === "component_reference" || n.type === "IDENT") return true;
    return false;
  };

  return node.children.every((c) => isSimple(c));
}

/**
 * Check if a named_element contains a class definition (function, model, package, etc.)
 */
export function isClassDefinitionElement(node: ASTNode): boolean {
  return (
    node.type === "named_element" &&
    fieldNode(node, "classDefinition") !== undefined
  );
}

/**
 * Check if we're inside a graphical primitive (Rectangle, Line, etc.)
 */
export function isInsideGraphicalPrimitive(path: AstPath<ASTNode>): boolean {
  return ancestorsInAnnotation(path).some(isGraphicalPrimitive);
}

// ===========================================
// Generic Helper Functions
// ===========================================

/**
 * Print all children without separators
 */
export function printChildren(path: AstPath<ASTNode>, print: PrintFn): Doc[] {
  return path.map(print, "children");
}

/**
 * Print all children with space separators
 */
export function printChildrenWithSpaces(
  path: AstPath<ASTNode>,
  print: PrintFn,
): Doc[] {
  const node = path.getValue();
  const parts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    if (i > 0) {
      parts.push(" ");
    }
    parts.push(path.call(print, "children", i));
  }

  return parts;
}
