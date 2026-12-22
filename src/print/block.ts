/**
 * Keyword-delimited constructs shared by equations and statements
 * Handles: if / elseif / when / elsewhen / for / while and the sections
 * (`equation`, `algorithm`) that hold them
 *
 * Equations and statements have the same structure and differ only in the
 * type of their body (equation_list vs statement_list), so both go through
 * the printers below.
 *
 * The `then`, `else` and `loop` keywords are printed through `print()`: a
 * comment written after one of them is attached to the keyword node (see
 * comments.ts) and comes out with it. The keyword is wrapped in `indent` so
 * that a comment standing alone in an empty body is indented like a body.
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { printDanglingComments } from "./comments.js";
import {
  group,
  hardline,
  indent,
  join,
  line,
  printTrailingDescription,
  type PrintFn,
} from "./utils.js";

const isBodyList = (node: ASTNode): boolean =>
  node.type === "equation_list" || node.type === "statement_list";

const isClauseList = (node: ASTNode): boolean =>
  node.type.endsWith("_clause_list");

function printKeyword(path: AstPath<ASTNode>, print: PrintFn, i: number): Doc {
  return indent(path.call(print, "children", i));
}

function printBody(path: AstPath<ASTNode>, print: PrintFn, i: number): Doc {
  return indent([hardline, path.call(print, "children", i)]);
}

/**
 * Print the `end` line of a block, with the description that may follow it
 * (MLS 3.7 section A.2.6 Equations: some-equation and statement end with a
 * description)
 */
function printEnd(path: AstPath<ASTNode>, print: PrintFn, end: string): Doc {
  return [hardline, group([end, ...printTrailingDescription(path, print), ";"])];
}

/**
 * Print function_application_equation and function_application_statement
 * nodes: `function-call description` (MLS 3.7 section A.2.6 Equations)
 */
export function printFunctionCall(path: AstPath<ASTNode>, print: PrintFn): Doc {
  const node = path.node;
  const parts: Doc[] = [];
  for (let i = 0; i < node.children.length; i++) {
    const type = node.children[i].type;
    if (type === "component_reference" || type === "function_call_args") {
      parts.push(path.call(print, "children", i));
    }
  }
  return group([...parts, ...printTrailingDescription(path, print), ";"]);
}

/**
 * Print equation_list and statement_list nodes
 */
export function printBodyList(path: AstPath<ASTNode>, print: PrintFn): Doc {
  return join(hardline, path.map(print, "children"));
}

/**
 * Print equation_section and algorithm_section nodes
 */
export function printSection(
  path: AstPath<ASTNode>,
  print: PrintFn,
  keyword: "equation" | "algorithm",
): Doc {
  const node = path.node;
  const content: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    if (isBodyList(node.children[i])) {
      content.push(path.call(print, "children", i));
    }
  }
  // Comments of a section that has no equation or statement to carry them
  const dangling = printDanglingComments(path);
  if (dangling.length > 0) {
    content.push(dangling);
  }

  const isInitial = node.children.some((c) => c.type === "initial");
  const parts: Doc[] = [isInitial ? `initial ${keyword}` : keyword];
  if (content.length > 0) {
    parts.push(indent([hardline, join(hardline, content)]));
  }
  return parts;
}

/**
 * Print if_equation and if_statement nodes
 */
export function printIfBlock(path: AstPath<ASTNode>, print: PrintFn): Doc {
  const node = path.node;
  const parts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "expression") {
      parts.push(group(["if ", path.call(print, "children", i), line]));
    } else if (child.type === "then") {
      parts.push(printKeyword(path, print, i));
    } else if (child.type === "else") {
      parts.push(hardline, printKeyword(path, print, i));
    } else if (isBodyList(child)) {
      parts.push(printBody(path, print, i));
    } else if (isClauseList(child)) {
      parts.push(hardline, path.call(print, "children", i));
    }
  }

  parts.push(printEnd(path, print, "end if"));
  return parts;
}

/**
 * Print else_if_equation_clause and else_if_statement_clause nodes
 */
export function printElseIfBlockClause(
  path: AstPath<ASTNode>,
  print: PrintFn,
): Doc {
  const node = path.node;
  const parts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "expression") {
      parts.push(group(["elseif ", path.call(print, "children", i), line]));
    } else if (child.type === "then") {
      parts.push(printKeyword(path, print, i));
    } else if (isBodyList(child)) {
      parts.push(printBody(path, print, i));
    }
  }
  return parts;
}

/**
 * Print when_equation, when_statement and their elsewhen clauses
 */
function printWhenClause(
  path: AstPath<ASTNode>,
  print: PrintFn,
  keyword: "when" | "elsewhen",
): Doc[] {
  const node = path.node;
  const parts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "expression") {
      parts.push(keyword, " ", path.call(print, "children", i));
    } else if (child.type === "then") {
      parts.push(" ", printKeyword(path, print, i));
    } else if (isBodyList(child)) {
      parts.push(printBody(path, print, i));
    } else if (isClauseList(child)) {
      parts.push(hardline, path.call(print, "children", i));
    }
  }
  return parts;
}

export function printWhenBlock(path: AstPath<ASTNode>, print: PrintFn): Doc {
  return [
    ...printWhenClause(path, print, "when"),
    printEnd(path, print, "end when"),
  ];
}

export function printElseWhenBlockClause(
  path: AstPath<ASTNode>,
  print: PrintFn,
): Doc {
  return printWhenClause(path, print, "elsewhen");
}

/**
 * Print for_equation, for_statement and while_statement nodes
 */
export function printLoopBlock(
  path: AstPath<ASTNode>,
  print: PrintFn,
  keyword: "for" | "while",
): Doc {
  const node = path.node;
  const parts: Doc[] = [keyword, " "];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "for_indices" || child.type === "expression") {
      parts.push(path.call(print, "children", i));
    } else if (child.type === "loop") {
      parts.push(" ", printKeyword(path, print, i));
    } else if (isBodyList(child)) {
      parts.push(printBody(path, print, i));
    }
  }

  parts.push(printEnd(path, print, `end ${keyword}`));
  return parts;
}

/**
 * Print the clause lists (else_if_*_clause_list, else_when_*_clause_list)
 */
export function printClauseList(path: AstPath<ASTNode>, print: PrintFn): Doc {
  return join(hardline, path.map(print, "children"));
}
