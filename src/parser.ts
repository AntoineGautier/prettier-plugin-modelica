/**
 * Tree-sitter parser wrapper for Modelica
 * Uses web-tree-sitter (WASM) bindings for parsing, so the grammar ships as a
 * portable .wasm file bundled in this package instead of a native addon that
 * would need per-platform prebuilds.
 */

import { Parser, Language, Node as TSNode } from "web-tree-sitter";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

// The grammar wasm is copied next to this file both in dist/ (build step)
// and in src/ (setup step, for `tsx` dev mode), so a same-directory lookup
// works in both layouts.
const WASM_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "tree-sitter-modelica.wasm",
);

let parserPromise: Promise<Parser> | null = null;

async function getParser(): Promise<Parser> {
  if (!parserPromise) {
    parserPromise = (async () => {
      await Parser.init();
      const language = await Language.load(WASM_PATH);
      const parser = new Parser();
      parser.setLanguage(language);
      return parser;
    })();
  }
  return parserPromise;
}

/**
 * Position in source code
 */
export interface Position {
  row: number;
  column: number;
}

/**
 * Range in source code
 */
export interface Range {
  start: Position;
  end: Position;
}

/**
 * AST Node from tree-sitter
 * This interface wraps tree-sitter's Node to maintain compatibility
 * with the existing printer implementation
 */
export interface ASTNode {
  type: string;
  text?: string;
  range: Range;
  /** Offsets into the source text, used by Prettier (locStart/locEnd) */
  startIndex: number;
  endIndex: number;
  children: ASTNode[];
  isError: boolean;
  isMissing: boolean;
  /** False for anonymous tokens (keywords, operators) kept in `children` */
  isNamed: boolean;
  fieldName?: string;
  /**
   * On the root node: every comment of the file in source order, as Prettier
   * expects. Prettier then moves each comment onto the node it attaches it
   * to, together with the `leading`/`trailing`/`printed` flags below.
   */
  comments?: ASTNode[];
  /** Comment nodes only: raw text (Prettier reads it for error messages) */
  value?: string;
  /**
   * Comment nodes only: where the comment sits in the syntax tree, i.e. the
   * type of the node it is a child of and of the siblings right before and
   * after it (punctuation and keywords included, other comments skipped;
   * undefined for a first or last child).
   */
  syntaxParentType?: string;
  syntaxPreviousSiblingType?: string;
  syntaxNextSiblingType?: string;
  /**
   * For comments: the named child of the same syntax node that precedes the
   * comment, i.e. the outermost node that ends in front of the comment.
   * `commentsAfter` is the reverse link.
   */
  syntaxPreviousNode?: ASTNode;
  commentsAfter?: ASTNode[];
  /** For comments: the line has to break after `syntaxPreviousNode` */
  breakAfterPreviousNode?: boolean;
  /**
   * For comments: set by the comment handlers (see print/comments.ts).
   * `sameLine`: print at the end of the line instead of on its own line.
   * `beforeCloser`: print on its own line, above a closing bracket.
   */
  sameLine?: boolean;
  beforeCloser?: boolean;
  leading?: boolean;
  trailing?: boolean;
  printed?: boolean;
  placement?: "ownLine" | "endOfLine" | "remaining";
  /** Raw tree-sitter Node for advanced use cases (e.g., accessing anonymous children) */
  _syntaxNode?: TSNode;
}

/**
 * A syntax error: an ERROR node (unexpected text) or a MISSING node (a token
 * tree-sitter inserted to recover), located in the source text
 */
export interface SyntaxErrorInfo {
  message: string;
  /** 1-based line and column, as Prettier expects in an error's `loc` */
  line: number;
  column: number;
  startIndex: number;
}

/**
 * Parse result
 */
export interface ParseResult {
  rootNode: ASTNode;
  hasErrors: boolean;
  errorCount: number;
  missingCount: number;
  /** The first syntax error in source order, if any */
  firstError?: SyntaxErrorInfo;
}

/**
 * Anonymous tokens to include in the AST.
 * These are operators and keywords that appear as children of expression nodes
 * and need to be preserved for correct formatting.
 * 
 * Excludes punctuation (., ;, [, ], (, ), {, }, ,, :) which is handled
 * explicitly by the printer.
 */
const INCLUDED_ANONYMOUS_TOKENS = new Set([
  // Binary operators (children of binary_expression)
  "and",
  "or",
  "+",
  "-",
  "*",
  "/",
  "^",
  ".+",
  ".-",
  ".*",
  "./",
  ".^",
  "==",
  "<>",
  "<",
  ">",
  "<=",
  ">=",
  // Unary operator (child of unary_expression)
  "not",
  // Built-in function keywords (children of function_application)
  // See grammar.js line 627: choice(component_reference, "der", "initial", "pure")
  "initial",
  "der",
  "pure",
  // Redeclaration keywords (children of component_redeclaration, class_redeclaration)
  "redeclare",
  "replaceable",
  "final",
  "each",
  // Element prefix keywords (children of named_element)
  "inner",
  "outer",
  // Class prefix keyword (children of class_prefixes)
  "encapsulated",
  // Constraining clause keyword
  "constrainedby",
  // Control flow keywords. Besides marking the clauses, they anchor the
  // comments that follow them on the same line (see print/comments.ts).
  // Note: if/elseif/when/elsewhen excluded - they would break if_expression handling
  "else",
  "then",
  "loop",
  // Class specifier keywords (children of extends_class_specifier)
  "extends",
  "end",
  // Iterator/comprehension keywords (children of function_call_args for sum/product/etc.)
  "for",
  "in",
  // Component prefixes (children of component_clause; "input"/"output" are
  // also the only content of base_prefix)
  "flow",
  "stream",
  "constant",
  "discrete",
  "parameter",
  "input",
  "output",
]);

/** Comment node types. Both are tree-sitter "extras": they can appear anywhere. */
const COMMENT_TYPES = new Set(["comment", "BLOCK_COMMENT"]);

export function isCommentNode(node: { type: string }): boolean {
  return COMMENT_TYPES.has(node.type);
}

/**
 * Convert a tree-sitter Node to our ASTNode interface
 *
 * Includes named children plus specific operator/keyword tokens needed by the printer.
 * Excludes punctuation like '.', ';', '[', ']', '(', ')' etc., except the
 * leading '.' of global-scope names (field "global" on component_reference and
 * type_specifier, Modelica Spec 3.6 section 5.3.3), which carries semantics.
 *
 * Comments are not kept as children: they are collected, in source order,
 * into `comments` and handed to Prettier through the root node, which
 * attaches each of them to a node and prints it (see print/comments.ts).
 */
function convertNode(
  node: TSNode,
  comments: ASTNode[],
  fieldName?: string,
): ASTNode {
  const children: ASTNode[] = [];

  // Include named children and specific anonymous tokens (operators, keywords)
  let previousSiblingType: string | undefined;
  let previousNamedChild: ASTNode | undefined;
  const pendingComments: ASTNode[] = [];
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child) {
      if (isCommentNode(child)) {
        const comment = convertNode(child, comments);
        comment.syntaxParentType = node.type;
        comment.syntaxPreviousSiblingType = previousSiblingType;
        if (previousNamedChild) {
          comment.syntaxPreviousNode = previousNamedChild;
          (previousNamedChild.commentsAfter ??= []).push(comment);
        }
        comments.push(comment);
        pendingComments.push(comment);
        continue;
      }
      previousSiblingType = child.type;
      for (const comment of pendingComments) {
        comment.syntaxNextSiblingType = child.type;
      }
      pendingComments.length = 0;
      const childFieldName = node.fieldNameForChild(i) || undefined;
      // Include if named OR if it's a needed anonymous token
      if (
        child.isNamed ||
        INCLUDED_ANONYMOUS_TOKENS.has(child.type) ||
        childFieldName === "global"
      ) {
        const convertedChild = convertNode(child, comments, childFieldName);
        children.push(convertedChild);
        if (child.isNamed) {
          previousNamedChild = convertedChild;
        }
      }
    }
  }

  const text = node.text;
  const converted: ASTNode = {
    type: node.type,
    text,
    range: {
      start: {
        row: node.startPosition.row,
        column: node.startPosition.column,
      },
      end: {
        row: node.endPosition.row,
        column: node.endPosition.column,
      },
    },
    startIndex: node.startIndex,
    endIndex: node.endIndex,
    children,
    isError: node.type === "ERROR",
    isMissing: node.isMissing,
    isNamed: node.isNamed,
    fieldName,
    _syntaxNode: node,
  };
  if (isCommentNode(node)) {
    converted.value = text;
  }
  return converted;
}

/**
 * Collect the ERROR and MISSING nodes of a syntax tree, in source order.
 *
 * Walks the tree-sitter tree rather than the converted AST: the latter drops
 * most anonymous tokens, so it would miss e.g. a MISSING ";" or ")".
 */
function collectErrorNodes(node: TSNode, found: TSNode[] = []): TSNode[] {
  if (node.isError || node.isMissing) {
    found.push(node);
  }
  if (node.hasError) {
    for (const child of node.children) {
      collectErrorNodes(child, found);
    }
  }
  return found;
}

/** Shorten a source excerpt for an error message */
function excerpt(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0].trim();
  return firstLine.length > 30 ? `${firstLine.slice(0, 30)}…` : firstLine;
}

/** Describe a syntax error node and locate it in the source text */
function describeErrorNode(node: TSNode): SyntaxErrorInfo {
  let message: string;
  let start = { index: node.startIndex, position: node.startPosition };
  if (node.isMissing) {
    message = node.isNamed ? `Missing ${node.type}` : `Missing "${node.type}"`;
    // A MISSING node sits in front of the next token, possibly lines below:
    // point right after the preceding code (not after a comment) instead
    let previous = node.previousSibling;
    while (previous && isCommentNode(previous)) {
      previous = previous.previousSibling;
    }
    if (previous) {
      start = { index: previous.endIndex, position: previous.endPosition };
    }
  } else {
    // An ERROR node can span many lines and include valid code (e.g. a whole
    // class missing its `end`): quote only its first token
    let token: TSNode = node;
    while (token.childCount > 0) {
      const child = token.children.find((c) => c.endIndex > c.startIndex);
      if (!child) break;
      token = child;
    }
    const text = excerpt(token.text);
    message = text ? `Syntax error near "${text}"` : "Syntax error";
  }
  return {
    message,
    line: start.position.row + 1,
    column: start.position.column + 1,
    startIndex: start.index,
  };
}

/**
 * Parse Modelica source code using web-tree-sitter (WASM) bindings
 * @param sourceCode The Modelica source code to parse
 * @param debug Optional debug flag (kept for API compatibility)
 * @returns ParseResult with AST and error information
 */
export async function parse(
  sourceCode: string,
  debug: boolean = false,
): Promise<ParseResult> {
  const parser = await getParser();
  const tree = parser.parse(sourceCode);
  if (!tree) {
    throw new Error("Modelica parser produced no syntax tree");
  }

  if (debug) {
    console.log("[DEBUG] Tree root type:", tree.rootNode.type);
    console.log("[DEBUG] Tree has errors:", tree.rootNode.hasError);
    console.log(
      "[DEBUG] S-expression:",
      tree.rootNode.toString().substring(0, 500),
    );
  }

  const comments: ASTNode[] = [];
  const rootNode = convertNode(tree.rootNode, comments);
  rootNode.comments = comments;
  const errorNodes = collectErrorNodes(tree.rootNode);

  return {
    rootNode,
    hasErrors: errorNodes.length > 0,
    errorCount: errorNodes.filter((node) => node.isError).length,
    missingCount: errorNodes.filter((node) => node.isMissing).length,
    firstError:
      errorNodes.length > 0
        ? describeErrorNode(errorNodes[0])
        : undefined,
  };
}

/**
 * Parse Modelica file using web-tree-sitter (WASM) bindings
 * @param filePath Path to the Modelica file
 * @returns ParseResult with AST and error information
 */
export async function parseFile(filePath: string): Promise<ParseResult> {
  const absolutePath = path.resolve(filePath);
  const sourceCode = fs.readFileSync(absolutePath, "utf8");
  return parse(sourceCode);
}

/**
 * Walk the AST and call visitor for each node
 */
export function walk(
  node: ASTNode,
  visitor: (node: ASTNode, parent: ASTNode | null) => void,
  parent: ASTNode | null = null,
): void {
  visitor(node, parent);
  for (const child of node.children) {
    walk(child, visitor, node);
  }
}

/**
 * Find all nodes of a specific type
 */
export function findNodesByType(node: ASTNode, type: string): ASTNode[] {
  const results: ASTNode[] = [];
  walk(node, (n) => {
    if (n.type === type) {
      results.push(n);
    }
  });
  return results;
}

/**
 * Find the deepest node at a given position
 */
export function findNodeAtPosition(
  node: ASTNode,
  row: number,
  column: number,
): ASTNode | null {
  const { start, end } = node.range;

  // Check if position is within this node
  const afterStart =
    row > start.row || (row === start.row && column >= start.column);
  const beforeEnd = row < end.row || (row === end.row && column <= end.column);

  if (!afterStart || !beforeEnd) {
    return null;
  }

  // Check children for more specific match
  for (const child of node.children) {
    const found = findNodeAtPosition(child, row, column);
    if (found) {
      return found;
    }
  }

  // No child matched, return this node
  return node;
}

/**
 * Get the text content of a node (for leaf nodes like identifiers)
 */
export function getNodeText(node: ASTNode): string {
  return node.text || "";
}

/**
 * Check if the parser is available
 */
export async function isParserAvailable(): Promise<boolean> {
  try {
    const parser = await getParser();
    // Try to parse a simple Modelica snippet
    const tree = parser.parse("model Test end Test;");
    return tree?.rootNode.type === "stored_definitions";
  } catch {
    return false;
  }
}

/**
 * Get tree-sitter version
 */
export function getParserVersion(): string | null {
  try {
    return "web-tree-sitter (WASM bindings)";
  } catch {
    return null;
  }
}
