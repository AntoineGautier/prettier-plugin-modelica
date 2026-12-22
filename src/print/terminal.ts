/**
 * Terminal node handlers for Modelica printer
 * Handles: IDENT, UNSIGNED_INTEGER, UNSIGNED_REAL, STRING
 * (comments are printed by Prettier, see comments.ts)
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { isDocumentationHTML, type PrintFn } from "./utils.js";
import { formatHTMLString, DEFAULT_PRESERVED_TAGS } from "./html-formatter.js";

// HTML formatter toggle - will be set from printer.ts
let usePrettierHTMLFormatter = true;

export function setUsePrettierHTMLFormatter(useEmbed: boolean): void {
  usePrettierHTMLFormatter = useEmbed;
}

export function getUsePrettierHTMLFormatter(): boolean {
  return usePrettierHTMLFormatter;
}

/**
 * Print IDENT node
 */
export function printIdent(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return node.text ?? "";
}

/**
 * Print UNSIGNED_INTEGER node
 */
export function printUnsignedInteger(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return node.text ?? "";
}

/**
 * Print UNSIGNED_REAL node
 */
export function printUnsignedReal(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return node.text ?? "";
}

/**
 * Print STRING node
 * HTML documentation (MLS 3.7 section 18.5.1) is formatted here by the builtin
 * formatter, or by embedHTML (printer.ts) with Prettier's HTML parser.
 * Every other string is printed as is.
 */
export function printString(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  const text = node.text ?? "";

  // With the embed formatter, embedHTML has already printed the string
  if (usePrettierHTMLFormatter || !isDocumentationHTML(path)) {
    return text;
  }

  const match = text.match(/^"(.*)"$/s);
  if (!match) {
    return text;
  }
  const formatted = formatHTMLString(match[1], {
    maxWidth: 80,
    baseIndent: "",
    removeEmptyLines: true,
    preservedTags: DEFAULT_PRESERVED_TAGS,
  });
  return `"${formatted}"`;
}
