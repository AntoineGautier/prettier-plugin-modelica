/**
 * Tree-sitter parser wrapper for Modelica
 * Uses web-tree-sitter (WASM) bindings for parsing, so the grammar ships as a
 * portable .wasm file bundled in this package instead of a native addon that
 * would need per-platform prebuilds.
 */

import { Parser, Language, Node as TSNode, Tree } from "web-tree-sitter";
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

/**
 * Fields whose token is punctuation but carries meaning, so it has to be in
 * the AST for the printer to write it back:
 *
 * - "global": the leading `.` of a global-scope name (MLS 3.7 section 5.3.3).
 * - "unspecified": the `:` of `enumeration(:)` (MLS 3.7 section 4.9.5.4
 *   Unspecified Enumeration).
 * - "wildcard": the `*` of an unqualified import `import A.B.*;` (MLS 3.7
 *   section 13.2 Importing Definitions from a Package).
 */
const INCLUDED_FIELD_TOKENS = new Set(["global", "unspecified", "wildcard"]);

/**
 * Node types whose anonymous tokens are all kept in the AST, because the
 * named children alone do not tell what was written (MLS 3.7 appendix A):
 *
 * - class_prefixes consists of keywords only (section A.2.2 Class Definition,
 *   class-prefixes).
 * - In output_expression_list, every expression is optional: the commas give
 *   the position of the omitted ones, as in `(, a, , b)` (section A.2.7
 *   Expressions, output-expression-list).
 */
const NODES_WITH_ALL_TOKENS = new Set([
  "class_prefixes",
  "output_expression_list",
]);

/** Comment node types. Both are tree-sitter "extras": they can appear anywhere. */
const COMMENT_TYPES = new Set(["comment", "BLOCK_COMMENT"]);

export function isCommentNode(node: { type: string }): boolean {
  return COMMENT_TYPES.has(node.type);
}

/** What convertNode collects while it walks the tree, in source order */
interface Collected {
  comments: ASTNode[];
  /** ERROR and MISSING nodes, including tokens that are not in the AST */
  errorNodes: TSNode[];
  /**
   * The `:=` tokens of modifications.
   *
   * MLS 3.7 section A.2.5 Modification only allows `=` in a modification:
   *   modification : class-modification [ "=" modification-expression ]
   *                | "=" modification-expression
   * The tree-sitter grammar still accepts the `":=" modification-expression`
   * alternative of earlier versions of the specification, so the rule is
   * checked here.
   */
  assignmentsInModifications: TSNode[];
}

/**
 * Convert a tree-sitter Node to our ASTNode interface
 *
 * The AST does not reference the tree-sitter tree, which is freed once the
 * conversion is done (see parse): whatever the printers need has to be
 * copied here.
 *
 * Includes named children plus specific operator/keyword tokens needed by the printer.
 * Excludes punctuation like '.', ';', '[', ']', '(', ')' etc., except the
 * tokens of INCLUDED_FIELD_TOKENS and NODES_WITH_ALL_TOKENS, which carry
 * semantics.
 *
 * Comments are not kept as children: they are collected, in source order,
 * into `comments` and handed to Prettier through the root node, which
 * attaches each of them to a node and prints it (see print/comments.ts).
 */
function convertNode(
  node: TSNode,
  collected: Collected,
  fieldName?: string,
): ASTNode {
  const type = node.type;
  const isMissing = node.isMissing;
  const children: ASTNode[] = [];
  if (node.isError || isMissing) {
    collected.errorNodes.push(node);
  }

  // Include named children and specific anonymous tokens (operators, keywords)
  let previousSiblingType: string | undefined;
  let previousNamedChild: ASTNode | undefined;
  const pendingComments: ASTNode[] = [];
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child) {
      if (isCommentNode(child)) {
        const comment = convertNode(child, collected);
        comment.syntaxParentType = type;
        comment.syntaxPreviousSiblingType = previousSiblingType;
        if (previousNamedChild) {
          comment.syntaxPreviousNode = previousNamedChild;
          (previousNamedChild.commentsAfter ??= []).push(comment);
        }
        collected.comments.push(comment);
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
        NODES_WITH_ALL_TOKENS.has(type) ||
        (childFieldName !== undefined &&
          INCLUDED_FIELD_TOKENS.has(childFieldName))
      ) {
        const convertedChild = convertNode(child, collected, childFieldName);
        children.push(convertedChild);
        if (child.isNamed) {
          previousNamedChild = convertedChild;
        }
      } else if (child.isMissing) {
        // e.g. a MISSING ";" or ")"
        collected.errorNodes.push(child);
      } else if (type === "modification" && child.type === ":=") {
        collected.assignmentsInModifications.push(child);
      }
    }
  }

  const text = node.text;
  const converted: ASTNode = {
    type,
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
    isError: type === "ERROR",
    isMissing,
    isNamed: node.isNamed,
    fieldName,
  };
  if (isCommentNode(node)) {
    converted.value = text;
  }
  return converted;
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

/** Convert a syntax tree to a result that does not reference it */
function convertTree(tree: Tree): ParseResult {
  const collected: Collected = {
    comments: [],
    errorNodes: [],
    assignmentsInModifications: [],
  };
  const rootNode = convertNode(tree.rootNode, collected);
  const { comments, errorNodes, assignmentsInModifications } = collected;
  rootNode.comments = comments;

  // The first error in source order, from either list
  const errors: SyntaxErrorInfo[] = [];
  if (errorNodes.length > 0) {
    errors.push(describeErrorNode(errorNodes[0]));
  }
  if (assignmentsInModifications.length > 0) {
    const { startIndex, startPosition } = assignmentsInModifications[0];
    errors.push({
      message: 'Syntax error near ":=", a modification uses "="',
      line: startPosition.row + 1,
      column: startPosition.column + 1,
      startIndex,
    });
  }
  errors.sort((a, b) => a.startIndex - b.startIndex);

  return {
    rootNode,
    hasErrors: errors.length > 0,
    errorCount:
      errorNodes.filter((node) => node.isError).length +
      assignmentsInModifications.length,
    missingCount: errorNodes.filter((node) => node.isMissing).length,
    firstError: errors[0],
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

  // The tree lives in WASM memory, out of reach of the garbage collector
  try {
    if (debug) {
      console.log("[DEBUG] Tree root type:", tree.rootNode.type);
      console.log("[DEBUG] Tree has errors:", tree.rootNode.hasError);
      console.log(
        "[DEBUG] S-expression:",
        tree.rootNode.toString().substring(0, 500),
      );
    }
    return convertTree(tree);
  } finally {
    tree.delete();
  }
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
    const isAvailable = tree?.rootNode.type === "stored_definitions";
    tree?.delete();
    return isAvailable;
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
