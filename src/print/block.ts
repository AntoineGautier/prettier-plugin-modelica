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
  fieldNode,
  group,
  hardline,
  indent,
  join,
  line,
  printField,
  printOptional,
  printTerminated,
  printTrailingDescription,
  type PrintFn,
} from "./utils.js";

/**
 * Print the `then`, `else` or `loop` of the node, if any. These keywords have
 * no field in the grammar.
 */
function printKeyword(
  path: AstPath<ASTNode>,
  print: PrintFn,
  keyword: "then" | "else" | "loop",
): Doc {
  const index = path.node.children.findIndex(
    (child) => !child.isNamed && child.type === keyword,
  );
  return index === -1 ? "" : indent(path.call(print, "children", index));
}

/** Print the body in the given field, which is absent if the body is empty */
function printBody(path: AstPath<ASTNode>, print: PrintFn, field: string): Doc {
  return printOptional(path, print, field, (doc) => indent([hardline, doc]));
}

/** Field of the only body of a node: `equations` or `statements` */
const bodyField = (node: ASTNode): "equations" | "statements" =>
  fieldNode(node, "equations") ? "equations" : "statements";

/**
 * Print the `end` line of a block, with the description that may follow it
 * (MLS 3.7 section A.2.6 Equations: some-equation and statement end with a
 * description)
 */
function printEnd(path: AstPath<ASTNode>, print: PrintFn, end: string): Doc {
  return [hardline, group([end, printTrailingDescription(path, print)])];
}

/**
 * Print function_application_equation and function_application_statement
 * nodes: `function-call description` (MLS 3.7 section A.2.6 Equations)
 */
export function printFunctionCall(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group([
    printField(path, print, "functionReference"),
    printField(path, print, "arguments"),
    printTrailingDescription(path, print),
  ]);
}

/**
 * Print equation_list and statement_list nodes: `{ some-equation ";" }` and
 * `{ statement ";" }` (MLS 3.7 section A.2.6 Equations)
 */
export function printBodyList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(
    hardline,
    path.map((childPath) => printTerminated(childPath, print), "children"),
  );
}

/**
 * Print equation_section and algorithm_section nodes
 */
export function printSection(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const { node } = path;
  const content: Doc[] = [];

  const body = bodyField(node);
  if (fieldNode(node, body)) {
    content.push(printField(path, print, body));
  }
  // Comments of a section that has no equation or statement to carry them
  const dangling = printDanglingComments(path);
  if (dangling.length > 0) {
    content.push(dangling);
  }

  return [
    printOptional(path, print, "initial", (doc) => [doc, " "]),
    node.type === "equation_section" ? "equation" : "algorithm",
    content.length > 0
      ? indent([hardline, join(hardline, content)])
      : "",
  ];
}

/**
 * Print the condition of an `if` or `elseif` up to its `then`
 */
function printIfHeader(
  path: AstPath<ASTNode>,
  print: PrintFn,
  keyword: "if" | "elseif",
): Doc {
  return [
    group([keyword, " ", printField(path, print, "condition"), line]),
    printKeyword(path, print, "then"),
  ];
}

/**
 * Print if_equation and if_statement nodes
 */
export function printIfBlock(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const [thenBody, elseBody] =
    path.node.type === "if_equation"
      ? ["thenEquations", "elseEquations"]
      : ["thenStatements", "elseStatements"];
  const elseKeyword = printKeyword(path, print, "else");
  return [
    printIfHeader(path, print, "if"),
    printBody(path, print, thenBody),
    printOptional(path, print, "elseIfClauses", (doc) => [hardline, doc]),
    elseKeyword ? [hardline, elseKeyword] : "",
    printBody(path, print, elseBody),
    printEnd(path, print, "end if"),
  ];
}

/**
 * Print else_if_equation_clause and else_if_statement_clause nodes
 */
export function printElseIfBlockClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printIfHeader(path, print, "elseif"),
    printBody(path, print, bodyField(path.node)),
  ];
}

/**
 * Print the condition and the body of a `when` or `elsewhen`
 */
function printWhenClause(
  path: AstPath<ASTNode>,
  print: PrintFn,
  keyword: "when" | "elsewhen",
): Doc {
  return [
    keyword,
    " ",
    printField(path, print, "condition"),
    " ",
    printKeyword(path, print, "then"),
    printBody(path, print, bodyField(path.node)),
  ];
}

/**
 * Print when_equation and when_statement nodes
 */
export function printWhenBlock(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printWhenClause(path, print, "when"),
    printOptional(path, print, "elseWhenClauses", (doc) => [hardline, doc]),
    printEnd(path, print, "end when"),
  ];
}

/**
 * Print else_when_equation_clause and else_when_statement_clause nodes
 */
export function printElseWhenBlockClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printWhenClause(path, print, "elsewhen");
}

/**
 * Print for_equation, for_statement and while_statement nodes
 */
export function printLoopBlock(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const [keyword, header] =
    path.node.type === "while_statement"
      ? ["while", "condition"]
      : ["for", "indices"];
  return [
    keyword,
    " ",
    printField(path, print, header),
    " ",
    printKeyword(path, print, "loop"),
    printBody(path, print, bodyField(path.node)),
    printEnd(path, print, `end ${keyword}`),
  ];
}

/**
 * Print the clause lists (else_if_*_clause_list, else_when_*_clause_list)
 */
export function printClauseList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(hardline, path.map(print, "children"));
}
