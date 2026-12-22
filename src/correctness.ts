/**
 * Correctness check: formatting must not change the code or the comments
 */

import { isBlockComment } from "./print/comments.js";
import { isDocumentationHTML } from "./print/utils.js";
import { parse, type ASTNode } from "./parser.js";

/** A piece of a text to compare, and where it starts in that text */
interface Lexeme {
  text: string;
  startIndex: number;
}

/**
 * Text of a comment without its layout, i.e. what formatBlockComment and
 * printComment may change: the indentation, one leading `*` and the trailing
 * white-space of each line, and the blank lines
 */
function commentContent(comment: ASTNode): string {
  const text = comment.text ?? "";
  if (!isBlockComment(comment)) {
    return text.trimEnd();
  }
  const lines = text
    .slice(2, -2)
    .split("\n")
    .map((line) => line.replace(/^\s*\*?/, "").trim())
    .filter((line) => line !== "");
  return `/* ${lines.join("\n")} */`;
}

/** Start of every string that is HTML documentation */
function findDocumentationHTML(root: ASTNode): Set<number> {
  const found = new Set<number>();
  const visit = (node: ASTNode, ancestors: ASTNode[]): void => {
    if (isDocumentationHTML({ node, ancestors })) {
      found.add(node.startIndex);
    }
    // Nearest ancestor first, as in Prettier's AstPath
    const path = node.children.length > 0 ? [node, ...ancestors] : [];
    node.children.forEach((child) => visit(child, path));
  };
  visit(root, []);
  return found;
}

/**
 * Split a text into its code tokens and its comments
 *
 * They are kept apart because comments "are not lexical units in the language
 * and therefore are treated as white-space" (MLS 3.7 section 2.2 Comments):
 * the printer may move a comment past a token, but not the tokens themselves.
 */
async function analyze(text: string) {
  const { rootNode, tokens, firstError } = await parse(text);
  const htmlStarts = findDocumentationHTML(rootNode);
  return {
    text,
    firstError,
    tokens: tokens.map(({ startIndex, endIndex }): Lexeme => ({
      // Prettier's HTML formatter rewrites the documentation: only its
      // presence is checked
      text: htmlStarts.has(startIndex)
        ? "<HTML documentation>"
        : text.slice(startIndex, endIndex),
      startIndex,
    })),
    comments: (rootNode.comments ?? []).map((comment): Lexeme => ({
      text: commentContent(comment),
      startIndex: comment.startIndex,
    })),
  };
}

/** Lexemes of `a` that are not in `b`, regardless of their order */
function missingFrom(b: Lexeme[], a: Lexeme[]): Lexeme[] {
  const counts = new Map<string, number>();
  for (const { text } of b) {
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return a.filter(({ text }) => {
    const count = counts.get(text) ?? 0;
    counts.set(text, count - 1);
    return count <= 0;
  });
}

/** Describe the code from a token on, with its location */
function describe(text: string, lexeme: Lexeme | undefined): string {
  if (!lexeme) {
    return "(end of file)";
  }
  const { startIndex } = lexeme;
  const before = text.slice(0, startIndex).split("\n");
  const excerpt = JSON.stringify(text.slice(startIndex, startIndex + 40));
  return `${excerpt} (${before.length}:${before[before.length - 1].length + 1})`;
}

/** What Prettier does to the text before it is parsed */
const normalize = (text: string): string =>
  text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

/**
 * Compare a source with its formatted output: both must have the same
 * sequence of code tokens and the same comments, wherever these are.
 *
 * The contents of HTML documentation (MLS 3.7 section 18.5.1 Class Description
 * and Revision History) are not compared.
 *
 * @returns A description of the first difference, or undefined if there is none
 */
export async function findDifference(
  source: string,
  formatted: string,
): Promise<string | undefined> {
  const original = await analyze(normalize(source));
  const output = await analyze(normalize(formatted));

  if (output.firstError) {
    const { message, line, column } = output.firstError;
    return `The formatted code does not parse: ${message} (${line}:${column})`;
  }

  const length = Math.max(original.tokens.length, output.tokens.length);
  for (let i = 0; i < length; i++) {
    if (original.tokens[i]?.text !== output.tokens[i]?.text) {
      return [
        "The code differs.",
        `  Original:  ${describe(original.text, original.tokens[i])}`,
        `  Formatted: ${describe(output.text, output.tokens[i])}`,
      ].join("\n");
    }
  }

  const [lost] = missingFrom(output.comments, original.comments);
  const [added] = missingFrom(original.comments, output.comments);
  if (lost || added) {
    return [
      "The comments differ.",
      ...(lost ? [`  Original:  ${describe(original.text, lost)}`] : []),
      ...(added ? [`  Formatted: ${describe(output.text, added)}`] : []),
    ].join("\n");
  }
  return undefined;
}
