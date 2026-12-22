/**
 * Comment handling for the Modelica printer
 *
 * Comments are not part of the tree the printers walk. The parser collects
 * them on the root node and Prettier attaches each one to a node as a
 * leading, trailing or dangling comment (canAttachComment, handleComments).
 * The router then prints them around that node's doc (printWithComments).
 *
 * Trailing `//` comments are emitted through `lineSuffix`: whatever the
 * enclosing printer adds after the node (a comma, a closing parenthesis, a
 * semicolon) is written before the comment and can never end up inside it.
 *
 * Prettier fails the whole format if a comment was attached but not printed,
 * which turns a dropped comment into an error instead of silent data loss.
 * The rule that keeps this from happening: a node may only receive comments
 * if every printer reaches it through `print()`.
 */

import type { AstPath, Doc } from "prettier";
import { util } from "prettier";
import { isCommentNode, type ASTNode } from "../parser.js";
import {
  builders,
  formatBlockComment,
  group,
  hardline,
  indent,
  indentIfBreak,
  join,
} from "./utils.js";

const { breakParent, lineSuffix, lineSuffixBoundary } = builders;

/**
 * Line break that does not break the enclosing groups by itself (which
 * `hardline` does, even from inside a `lineSuffix`)
 */
const hardlineWithoutBreak: Doc = { type: "line", hard: true };
const { addDanglingComment, addTrailingComment, hasNewline } = util;

/**
 * Named node types that printers do not always reach through `print()`:
 *
 * - IDENT is written from `node.text` by its parent.
 * - STRING may be printed by the embedded HTML formatter instead.
 * - The expression wrappers and binary_expression are skipped when an
 *   operator chain is flattened; parenthesized_expression is skipped by
 *   multiple-output assignments.
 * - The argument containers are skipped by parents that lay out the
 *   individual arguments themselves.
 *
 * Comments around them attach to the nearest node inside or next to them.
 */
const NOT_ATTACHABLE = new Set([
  "IDENT",
  "STRING",
  "expression",
  "simple_expression",
  "primary_expression",
  "binary_expression",
  "parenthesized_expression",
  "argument_list",
  "function_arguments",
  "named_arguments",
  "expression_list",
]);

export function canAttachComment(node: ASTNode): boolean {
  return (
    node.isNamed === true &&
    !isCommentNode(node) &&
    !NOT_ATTACHABLE.has(node.type)
  );
}

export function isBlockComment(node: ASTNode): boolean {
  return node.type === "BLOCK_COMMENT";
}

/**
 * Print the text of a comment (Prettier adds the surrounding line breaks)
 */
export function printComment(commentPath: AstPath<ASTNode>): Doc {
  const comment = commentPath.node;
  const text = comment.text ?? "";
  return isBlockComment(comment) ? formatBlockComment(text) : text.trimEnd();
}

// ===========================================
// Attachment
// ===========================================

/** Comment as Prettier hands it to the handlers below */
type CommentContext = ASTNode & {
  enclosingNode?: ASTNode;
  precedingNode?: ASTNode;
  followingNode?: ASTNode;
};

/**
 * Constructs made of keyword-delimited bodies. Their `then`/`else`/`loop`
 * keywords are kept as nodes and printed through `print()`, so a comment can
 * be anchored to the keyword it follows.
 */
const BLOCK_CONSTRUCTS = new Set([
  "if_equation",
  "if_statement",
  "else_if_equation_clause",
  "else_if_statement_clause",
  "when_equation",
  "when_statement",
  "else_when_equation_clause",
  "else_when_statement_clause",
  "for_equation",
  "for_statement",
  "while_statement",
]);

const BODY_KEYWORDS = new Set(["then", "else", "loop"]);

const BODY_LISTS = new Set(["equation_list", "statement_list"]);

/** Class specifiers whose children are sections of elements or equations */
const CLASS_BODIES = new Set([
  "long_class_specifier",
  "extends_class_specifier",
]);

const SECTIONS = new Set(["equation_section", "algorithm_section"]);

/**
 * Children of `node` directly before and after the comment. Both are
 * undefined when the comment lies inside one of the children (which happens
 * with children that cannot carry comments, such as a condition).
 */
function neighbours(
  node: ASTNode,
  comment: ASTNode,
): { previous?: ASTNode; next?: ASTNode } {
  let previous: ASTNode | undefined;
  for (const child of node.children) {
    if (child.endIndex <= comment.startIndex) {
      previous = child;
    } else if (child.startIndex >= comment.endIndex) {
      return { previous, next: child };
    } else {
      return {};
    }
  }
  return { previous };
}

const isBodyKeyword = (node: ASTNode | undefined): node is ASTNode =>
  node !== undefined && !node.isNamed && BODY_KEYWORDS.has(node.type);

/**
 * Comment following the keyword that opens a body:
 *
 *   if cond then // comment          for i in 1:n loop // comment
 *
 * The default would attach it to the condition, i.e. print it in front of
 * the keyword. Anchor it to the keyword instead. The same goes for a comment
 * alone in an otherwise empty body, which has no statement to lead, and for
 * a comment written between the condition and its keyword.
 */
function handleBodyKeywordComment(comment: CommentContext): boolean {
  const { enclosingNode } = comment;
  if (!enclosingNode || !BLOCK_CONSTRUCTS.has(enclosingNode.type)) {
    return false;
  }
  const { previous, next } = neighbours(enclosingNode, comment);
  if (isBodyKeyword(next) && next.type !== "else") {
    // `if cond // comment` + `then`: keep header and keyword together
    addTrailingComment(next, comment);
    return true;
  }
  if (!isBodyKeyword(previous)) {
    return false;
  }
  if (comment.placement === "ownLine" && next && BODY_LISTS.has(next.type)) {
    // Leads the first equation or statement of the body
    return false;
  }
  addTrailingComment(previous, comment);
  return true;
}

/**
 * Node that carries the comments written at the end of a body: the body list
 * itself or, for an empty body, the keyword that opens it. `node` is a body
 * list, a clause or a list of clauses (the last clause is the one that ends
 * right before the comment).
 */
function endOfBodyAnchor(node: ASTNode): ASTNode | undefined {
  if (BODY_LISTS.has(node.type)) {
    return node;
  }
  const last = node.children[node.children.length - 1];
  if (!last) {
    return undefined;
  }
  if (node.type.endsWith("_clause_list")) {
    return endOfBodyAnchor(last);
  }
  if (BLOCK_CONSTRUCTS.has(node.type)) {
    return BODY_LISTS.has(last.type) || BODY_KEYWORDS.has(last.type)
      ? last
      : undefined;
  }
  return undefined;
}

/**
 * Comment on its own line after the last equation or statement of a body:
 *
 *     x = 1;
 *     // comment
 *   else
 *
 * It stays at the end of the body it was written in (which may be the body
 * of the last `elseif`/`elsewhen` clause) instead of moving into the clause
 * that follows.
 */
function handleEndOfBodyComment(comment: CommentContext): boolean {
  const { enclosingNode, precedingNode } = comment;
  if (
    !enclosingNode ||
    !precedingNode ||
    !BLOCK_CONSTRUCTS.has(enclosingNode.type)
  ) {
    return false;
  }
  const { previous } = neighbours(enclosingNode, comment);
  if (previous !== precedingNode) {
    return false;
  }
  const anchor = endOfBodyAnchor(precedingNode);
  if (!anchor) {
    return false;
  }
  addTrailingComment(anchor, comment);
  return true;
}

/**
 * Comment on its own line inside an operator chain, before an operator:
 *
 *   a
 *   // comment
 *     and b
 *
 * It follows the operand above it. The default would make it lead the next
 * operand, i.e. print it between the operator and that operand.
 */
function handleOperatorChainComment(comment: CommentContext): boolean {
  const { precedingNode } = comment;
  if (
    !precedingNode ||
    comment.syntaxParentType !== "binary_expression" ||
    (comment.syntaxPreviousSiblingType !== "simple_expression" &&
      comment.syntaxPreviousSiblingType !== "primary_expression")
  ) {
    return false;
  }
  addTrailingComment(precedingNode, comment);
  return true;
}

/**
 * Comment after the last equation or statement of a section:
 *
 *     x = 1; // comment
 *     // comment
 *   algorithm
 *
 * The syntax tree places it behind the section. It belongs to the content
 * of the section: attached there it is indented like that content, stays in
 * front of the next section keyword, and keeps its order relative to the
 * other comments of the section.
 */
function handleEndOfSectionComment(comment: CommentContext): boolean {
  const { enclosingNode, precedingNode } = comment;
  if (
    !enclosingNode ||
    !precedingNode ||
    !CLASS_BODIES.has(enclosingNode.type)
  ) {
    return false;
  }
  if (SECTIONS.has(precedingNode.type)) {
    const list = precedingNode.children.find((c) => BODY_LISTS.has(c.type));
    if (list) {
      addTrailingComment(list, comment);
    } else {
      addDanglingComment(precedingNode, comment, undefined as never);
    }
    return true;
  }
  if (precedingNode.type.endsWith("element_list")) {
    addTrailingComment(precedingNode, comment);
    return true;
  }
  return false;
}

const OPENERS = new Set(["(", "{", "["]);
const CLOSERS = new Set([")", "}", "]"]);

/**
 * Comment on its own line between the last item of a bracketed list and the
 * closing bracket (typically an item that was commented out):
 *
 *   f(
 *     a,
 *     // b
 *     )
 *
 * It stays inside the brackets, which puts the closing bracket on a line of
 * its own.
 */
function handleBeforeCloserComment(comment: CommentContext): boolean {
  const { precedingNode } = comment;
  if (
    !precedingNode ||
    !CLOSERS.has(comment.syntaxNextSiblingType ?? "") ||
    OPENERS.has(comment.syntaxPreviousSiblingType ?? "")
  ) {
    return false;
  }
  comment.beforeCloser = true;
  addTrailingComment(precedingNode, comment);
  return true;
}

/**
 * Syntax nodes whose children are printed one per line, or whose printer
 * breaks the line in front of a child that is led by a comment. A comment
 * on its own line between two such children keeps its line.
 */
const LINE_CONTEXTS = new Set([
  "stored_definitions",
  "stored_definition",
  ...CLASS_BODIES,
  "element_list",
  "public_element_list",
  "protected_element_list",
  ...SECTIONS,
  ...BODY_LISTS,
  ...BLOCK_CONSTRUCTS,
  "else_if_equation_clause_list",
  "else_if_statement_clause_list",
  "else_when_equation_clause_list",
  "else_when_statement_clause_list",
  "component_list",
  "class_modification",
  "argument_list",
  "function_call_args",
  "function_arguments",
  "named_arguments",
  "array_constructor",
  "array_arguments",
  "array_concatenation",
  "enumeration_class_specifier",
  "enum_list",
]);

/**
 * Comment anywhere else, i.e. in the middle of a construct that is laid out
 * as running text (an expression, a dotted name, a declaration):
 *
 *   y = a +
 *     // comment
 *     b;
 *
 * There is no line of its own to give it: the printer decides where such a
 * construct breaks. It is printed at the end of the line that holds the code
 * in front of it, like a comment written there.
 */
function handleRunningTextComment(comment: CommentContext): boolean {
  if (LINE_CONTEXTS.has(comment.syntaxParentType ?? "")) {
    return false;
  }
  comment.sameLine = true;
  if (comment.precedingNode) {
    addTrailingComment(comment.precedingNode, comment);
    return true;
  }
  // Leads the following node (or dangles): Prettier's default
  return false;
}

function handleOwnLineComment(comment: CommentContext): boolean {
  return (
    handleBodyKeywordComment(comment) ||
    handleEndOfBodyComment(comment) ||
    handleEndOfSectionComment(comment) ||
    handleOperatorChainComment(comment) ||
    handleBeforeCloserComment(comment) ||
    handleRunningTextComment(comment)
  );
}

function handleEndOfLineComment(comment: CommentContext): boolean {
  return (
    handleBodyKeywordComment(comment) ||
    handleEndOfSectionComment(comment) ||
    handleRunningTextComment(comment)
  );
}

export const handleComments = {
  ownLine: handleOwnLineComment,
  endOfLine: handleEndOfLineComment,
};

// ===========================================
// Layout helpers
// ===========================================

/**
 * True if a `//` comment is attached after the node: whatever follows the
 * node (after the separator) has to start on a new line.
 */
export function hasTrailingLineComment(node: ASTNode | undefined): boolean {
  // The comment sits on the last node that can carry one: `node` itself or
  // a node at its end (inside a wrapper, the last argument of a call, ...).
  for (let n = node; n; n = n.children[n.children.length - 1]) {
    if (n.comments?.some((c) => c.trailing && !isBlockComment(c))) {
      return true;
    }
  }
  return false;
}

/**
 * True if a comment is attached in front of the node and ends its line: the
 * node cannot share a line with what precedes it (an opening parenthesis,
 * for instance) without leaving the comment dangling behind it.
 */
export function hasLeadingOwnLineComment(node: ASTNode | undefined): boolean {
  for (let n = node; n; n = n.children[0]) {
    if (
      n.comments?.some(
        (c) =>
          c.leading &&
          !c.sameLine &&
          (!isBlockComment(c) || c.placement === "ownLine"),
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * True if a block comment is attached in front of the node, next to the code
 * that precedes it, and a line break follows it in the source: the node may
 * be printed on the next line (see printWithComments).
 */
export function hasLeadingEndOfLineComment(node: ASTNode | undefined): boolean {
  for (let n = node; n; n = n.children[0]) {
    if (
      n.comments?.some(
        (c) =>
          c.leading &&
          !c.sameLine &&
          isBlockComment(c) &&
          c.placement === "endOfLine",
      )
    ) {
      return true;
    }
  }
  return false;
}

// ===========================================
// Printing
// ===========================================

/** True for a list element that is followed by a blank line (see element.ts) */
function endsWithClassDefinition(node: ASTNode): boolean {
  const element = node.type.endsWith("element_list")
    ? node.children[node.children.length - 1]
    : node;
  return (
    element?.type === "named_element" &&
    element.children.some((c) => c.type === "class_definition")
  );
}

/**
 * Print the leading and trailing comments of the current node around `doc`.
 *
 * This mirrors Prettier's own comment printing, with two differences:
 *
 * - Blank lines around comments follow the rules of this formatter (none,
 *   except after a class definition) instead of being copied from the source.
 * - Every `//` comment is preceded by a `lineSuffixBoundary`. Printers that
 *   keep several items on one line no matter what (`join(", ")`) would
 *   otherwise let two trailing comments reach the same line, the second one
 *   disappearing into the first.
 * - A trailing comment that ends its line breaks the groups around the
 *   outermost node it follows, not the ones inside it (see
 *   breakAfterCommentedNode).
 */
export function printWithComments(
  path: AstPath<ASTNode>,
  doc: Doc,
  originalText: string,
): Doc {
  const node = path.node;
  if (!node.comments?.some((c) => c.leading || c.trailing)) {
    return doc;
  }

  const leading: Doc[] = [];
  const trailing: Doc[] = [];
  let previousTrailingEndsLine = false;
  let closerOnOwnLine = false;
  let ownLineSeen = false;

  path.each((commentPath) => {
    const comment = commentPath.node;
    if (comment.printed || !(comment.leading || comment.trailing)) {
      return;
    }
    comment.printed = true;
    const printed = printComment(commentPath);
    const isBlock = isBlockComment(comment);
    const startsLine =
      !comment.sameLine &&
      hasNewline(originalText, comment.startIndex, { backwards: true });

    if (comment.leading) {
      if (comment.sameLine) {
        // In running text: the code goes on, the comment ends the line
        leading.push(
          isBlock
            ? [printed, " "]
            : [lineSuffixBoundary, lineSuffix([" ", printed]), breakParent],
        );
      } else if (!isBlock) {
        leading.push(lineSuffixBoundary, printed, hardline);
      } else if (hasNewline(originalText, comment.endIndex)) {
        leading.push(printed, startsLine ? hardline : builders.line);
      } else {
        leading.push(printed, " ");
      }
      return;
    }

    if (comment.beforeCloser) {
      // Comment on its own line, and so is the bracket that follows
      trailing.push(hardline, printed);
      closerOnOwnLine = true;
      return;
    }
    if (isBlock && !startsLine && !previousTrailingEndsLine) {
      trailing.push(" ", printed);
      return;
    }
    if (startsLine || previousTrailingEndsLine) {
      // Comment on its own line below the node
      // A blank line separates a class definition from what follows it,
      // i.e. from the first of these comments
      const blankLine =
        startsLine && !ownLineSeen && endsWithClassDefinition(node);
      ownLineSeen = true;
      trailing.push(
        lineSuffix([
          hardlineWithoutBreak,
          blankLine ? hardlineWithoutBreak : "",
          printed,
        ]),
      );
    } else {
      trailing.push(lineSuffixBoundary, lineSuffix([" ", printed]));
    }
    previousTrailingEndsLine = true;
    // The code that follows starts a new line
    const outermost = comment.syntaxPreviousNode;
    if (outermost && outermost !== node && endsWith(outermost, node)) {
      comment.breakAfterPreviousNode = true;
    } else {
      trailing.push(breakParent);
    }
  }, "comments");

  if (closerOnOwnLine) {
    trailing.push(hardline);
  }
  return [leading, doc, trailing];
}

/** True if `inner` is `node` or sits at its end (down the last children) */
function endsWith(node: ASTNode, inner: ASTNode): boolean {
  for (
    let n: ASTNode | undefined = node;
    n;
    n = n.children[n.children.length - 1]
  ) {
    if (n === inner) {
      return true;
    }
  }
  return false;
}

/**
 * Break the line after a node that is followed by a comment ending the line.
 *
 * Such a comment is attached to the innermost node in front of it: in
 * `f(a + b, // comment` that is `b`, because the wrappers around `a + b`
 * cannot carry comments. Breaking the enclosing groups from there would
 * also break the group of `a + b` itself. The break is issued here instead,
 * behind the outermost node that ends in front of the comment (the
 * argument), so that only the groups around it break (the argument list).
 */
export function breakAfterCommentedNode(node: ASTNode, doc: Doc): Doc {
  return node.commentsAfter?.some((c) => c.breakAfterPreviousNode)
    ? [doc, breakParent]
    : doc;
}

// ===========================================
// Dangling comments
// ===========================================

/**
 * Print the comments attached to the current node that are neither leading
 * nor trailing (the node has no child they could attach to), one per line.
 * Returns an empty array if there are none.
 */
export function printDanglingComments(path: AstPath<ASTNode>): Doc[] {
  const parts: Doc[] = [];
  const node = path.node;
  if (!node.comments) {
    return parts;
  }
  path.each((commentPath) => {
    const comment = commentPath.node;
    if (comment.leading || comment.trailing || comment.printed) {
      return;
    }
    comment.printed = true;
    if (parts.length > 0) {
      parts.push(hardline);
    }
    parts.push(printComment(commentPath));
    if (!isBlockComment(comment)) {
      parts.push(breakParent);
    }
  }, "comments");
  return parts;
}

/**
 * Fallback for nodes whose printer has no place for dangling comments: put
 * them after the node, where a `//` comment cannot swallow any code.
 */
export function appendDanglingComments(
  path: AstPath<ASTNode>,
  doc: Doc,
): Doc {
  const node = path.node;
  if (
    !node.comments?.some((c) => !c.leading && !c.trailing && !c.printed)
  ) {
    return doc;
  }
  const parts: Doc[] = [doc];
  path.each((commentPath) => {
    const comment = commentPath.node;
    if (comment.leading || comment.trailing || comment.printed) {
      return;
    }
    comment.printed = true;
    const printed = printComment(commentPath);
    parts.push(
      isBlockComment(comment)
        ? [" ", printed]
        : [lineSuffix([" ", printed]), breakParent],
    );
  }, "comments");
  return parts;
}

/**
 * List layout with every item on its own line below the opener. Used instead
 * of the layouts that keep the first item next to the opener when a comment
 * leads that item.
 */
export function printListBelowOpener(
  open: string,
  items: Doc[],
  close: string,
): Doc {
  return [open, indent([hardline, join([",", hardline], items)]), close];
}

/**
 * List layout with a comment next to the opener. If the line breaks after the
 * comment, every item is on its own line, indented relative to the opener:
 *
 *   annotation(/* comment *\/
 *     Placement(...),
 *     Dialog(...))
 */
export function printListBelowComment(
  open: string,
  items: Doc[],
  close: string,
): Doc {
  const groupId = Symbol("below-comment");
  return group(
    [
      open,
      indentIfBreak([join([",", hardline], items), close], { groupId }),
    ],
    { id: groupId },
  );
}

/**
 * List layout with the first item next to the opener and the others on their
 * own lines. A single item stays between the brackets.
 */
export function printListNextToOpener(
  open: string,
  items: Doc[],
  close: string,
): Doc {
  const [first, ...others] = items;
  if (others.length === 0) {
    return [open, first, close];
  }
  return [
    open,
    first,
    ",",
    indent([hardline, join([",", hardline], others), close]),
  ];
}
