/**
 * Statement/algorithm handlers for Modelica printer
 * Handles: algorithm_section, statement_list, assignment_statement, break_statement, return_statement, while_statement, for_statement, if_statement, else_if_statement_clause_list, else_if_statement_clause, when_statement, else_when_statement_clause_list, else_when_statement_clause, function_application_statement, multiple_output_function_application_statement
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  printBodyList,
  printClauseList,
  printElseIfBlockClause,
  printElseWhenBlockClause,
  printIfBlock,
  printLoopBlock,
  printSection,
  printWhenBlock,
} from "./block.js";
import {
  group,
  indent,
  line,
  hardline,
  formatTrailingDescription,
  printChildren,
  type PrintFn,
} from "./utils.js";

/**
 * Print algorithm_section node
 */
export function printAlgorithmSection(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printSection(path, print, "algorithm");
}

/**
 * Print statement_list node
 */
export function printStatementList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printBodyList(path, print);
}

/**
 * Print assignment_statement node
 */
export function printAssignmentStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = [];
  let hasRef = false;

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "component_reference") {
      parts.push(path.call(print, "children", i));
      hasRef = true;
    } else if (
      child.type === "expression" ||
      child.type === "simple_expression"
    ) {
      if (hasRef) {
        parts.push(" := ");
      }
      parts.push(path.call(print, "children", i));
    } else if (child.type === "description_string") {
      parts.push(
        formatTrailingDescription(path.call(print, "children", i)),
      );
    } else if (child.type === "annotation_clause") {
      parts.push(indent([hardline, path.call(print, "children", i)]));
    }
  }
  parts.push(";");
  return group(parts);
}

/**
 * Print break_statement node
 */
export function printBreakStatement(
  _path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  return "break;";
}

/**
 * Print return_statement node
 */
export function printReturnStatement(
  _path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  return "return;";
}

/**
 * Print while_statement node
 */
export function printWhileStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printLoopBlock(path, print, "while");
}

/**
 * Print for_statement node
 */
export function printForStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printLoopBlock(path, print, "for");
}

/**
 * Print if_statement node
 */
export function printIfStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printIfBlock(path, print);
}

/**
 * Print else_if_statement_clause_list node
 */
export function printElseIfStatementClauseList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printClauseList(path, print);
}

/**
 * Print else_if_statement_clause node
 */
export function printElseIfStatementClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printElseIfBlockClause(path, print);
}

/**
 * Print when_statement node
 */
export function printWhenStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printWhenBlock(path, print);
}

/**
 * Print else_when_statement_clause_list node
 */
export function printElseWhenStatementClauseList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printClauseList(path, print);
}

/**
 * Print else_when_statement_clause node
 */
export function printElseWhenStatementClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printElseWhenBlockClause(path, print);
}

/**
 * Print function_application_statement node
 */
export function printFunctionApplicationStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [...printChildren(path, print), ";"];
}

/**
 * Print multiple_output_function_application_statement node
 */
export function printMultipleOutputFunctionApplicationStatement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "parenthesized_expression") {
      // The parenthesized_expression wraps the output_expression_list.
      // Use indent so items break to a deeper level when they exceed print width.
      const outputListIdx = child.children.findIndex(
        (c) => c.type === "output_expression_list",
      );
      if (outputListIdx >= 0) {
        const outputListDoc = path.call(
          print,
          "children",
          i,
          "children",
          outputListIdx,
        );
        parts.push(group(["(", indent([outputListDoc]), ")"]));
      } else {
        parts.push(path.call(print, "children", i));
      }
    } else if (child.type === "output_expression_list") {
      parts.push(
        group(["(", indent([path.call(print, "children", i)]), ")"]),
      );
    } else if (child.type === "component_reference") {
      // If the next child is function_call_args, this is the function name.
      // Group ` := funcName` so it breaks when the name would exceed print width.
      const nextChild =
        i + 1 < node.children.length ? node.children[i + 1] : null;
      if (nextChild && nextChild.type === "function_call_args") {
        parts.push(
          group([" :=", indent([line, path.call(print, "children", i)])]),
        );
      } else {
        parts.push(" := ", path.call(print, "children", i));
      }
    } else if (child.type === "function_application") {
      // Separate function name and args so `:= funcName` can break independently.
      const nameParts: Doc[] = [];
      let funcArgsDoc: Doc = "";
      for (let j = 0; j < child.children.length; j++) {
        if (child.children[j].type === "function_call_args") {
          funcArgsDoc = path.call(print, "children", i, "children", j);
        } else {
          nameParts.push(path.call(print, "children", i, "children", j));
        }
      }
      const funcNameDoc: Doc =
        nameParts.length === 1 ? nameParts[0] : nameParts;
      parts.push(
        group([" :=", indent([line, funcNameDoc])]),
        funcArgsDoc,
      );
    } else if (child.type === "function_call_args") {
      parts.push(path.call(print, "children", i));
    }
  }

  parts.push(";");
  return parts;
}
