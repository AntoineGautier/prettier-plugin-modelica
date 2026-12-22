/**
 * Terminal node handlers for Modelica printer
 * Handles: STRING and the nodes that consist of a single token
 * (comments are printed by Prettier, see comments.ts)
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { formatString } from "./multiline-string.js";

/**
 * Print a node that consists of a single token
 */
export function printToken(path: AstPath<ASTNode>): Doc {
  return path.node.text ?? "";
}

/**
 * Print STRING node
 * Strings are printed as is, except HTML documentation (MLS 3.7 section
 * 18.5.1), which embedHTML (printer.ts) formats instead.
 */
export function printString(path: AstPath<ASTNode>): Doc {
  return formatString(path.node.text ?? "");
}
