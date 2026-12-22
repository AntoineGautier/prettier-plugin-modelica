/**
 * Tree-sitter parser wrapper for Modelica
 * Uses web-tree-sitter (WASM) bindings for parsing, so the grammar ships as a
 * portable .wasm file bundled in this package instead of a native addon that
 * would need per-platform prebuilds.
 */

import { Parser, Language, Node as TSNode, Tree } from "web-tree-sitter";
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
  /** Field of the parent's grammar rule that this node belongs to */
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

/** Offsets of a token into the source text */
export interface TokenRange {
  startIndex: number;
  endIndex: number;
}

/**
 * Parse result
 */
export interface ParseResult {
  rootNode: ASTNode;
  /**
   * Every code token in source order, including the ones that are not in the
   * AST. Comments are not tokens (MLS 3.7 section 2.2 Comments).
   */
  tokens: TokenRange[];
  hasErrors: boolean;
  errorCount: number;
  missingCount: number;
  /** The first syntax error in source order, if any */
  firstError?: SyntaxErrorInfo;
}

/**
 * Keywords that are kept in the AST although the grammar does not give them a
 * field: they anchor the comments written next to them (see
 * print/comments.ts).
 */
const ANCHOR_KEYWORDS = new Set(["then", "else", "loop", "end"]);

/** Comment node types. Both are tree-sitter "extras": they can appear anywhere. */
const COMMENT_TYPES = new Set(["comment", "BLOCK_COMMENT"]);

export function isCommentNode(node: { type: string }): boolean {
  return COMMENT_TYPES.has(node.type);
}

/** What convertNode collects while it walks the tree, in source order */
interface Collected {
  comments: ASTNode[];
  /** See ParseResult */
  tokens: TokenRange[];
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
 * Includes the named children and the tokens that carry semantics, which are
 * the ones the grammar gives a field: operators, prefix keywords, the leading
 * `.` of a global name (MLS 3.7 section 5.3.3 Global Name Lookup), the `:` of
 * `enumeration(:)` (section 4.9.5.4 Unspecified Enumeration), the `*` of an
 * unqualified import (section 13.2 Importing Definitions from a Package), the
 * commas of an output expression list, where every expression is optional
 * (section A.2.7 Expressions), etc. The other tokens (punctuation, keywords
 * that are implied by the node type) are written by the printers.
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
      if (child.childCount === 0 && child.endIndex > child.startIndex) {
        const { startIndex, endIndex } = child;
        collected.tokens.push({ startIndex, endIndex });
      }
      for (const comment of pendingComments) {
        comment.syntaxNextSiblingType = child.type;
      }
      pendingComments.length = 0;
      const childFieldName = node.fieldNameForChild(i) || undefined;
      if (
        child.isNamed ||
        childFieldName !== undefined ||
        ANCHOR_KEYWORDS.has(child.type)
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
    tokens: [],
    errorNodes: [],
    assignmentsInModifications: [],
  };
  const rootNode = convertNode(tree.rootNode, collected);
  const { comments, tokens, errorNodes, assignmentsInModifications } =
    collected;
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
    tokens,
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
