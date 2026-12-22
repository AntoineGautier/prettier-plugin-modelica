/**
 * Equation handlers for Modelica printer
 * Handles: equation_section, equation_list, simple_equation, connect_clause, for_equation, for_indices, for_index, if_equation, else_if_equation_clause_list, else_if_equation_clause, when_equation, else_when_equation_clause_list, else_when_equation_clause, function_application_equation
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
  hardline,
  join,
  formatTrailingDescription,
  printAtPosition,
  printChildren,
  type PrintFn,
} from "./utils.js";

/**
 * Print equation_section node
 */
export function printEquationSection(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printSection(path, print, "equation");
}

/**
 * Print equation_list node
 */
export function printEquationList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printBodyList(path, print);
}

/**
 * Print simple_equation node
 */
export function printSimpleEquation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const exprChildren = node.children.filter(
    (c) => c.type === "simple_expression" || c.type === "expression",
  );

  if (exprChildren.length === 2) {
    const result: Doc[] = [];
    let firstExprDone = false;
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      if (
        (child.type === "simple_expression" ||
          child.type === "expression") &&
        !firstExprDone
      ) {
        result.push(path.call(print, "children", i), " = ");
        firstExprDone = true;
      } else if (
        child.type === "simple_expression" ||
        child.type === "expression"
      ) {
        // The right-hand side is glued after `lhs = ` and indents its own
        // continuation lines.
        const idx = i;
        result.push(
          printAtPosition("mid-line", () => path.call(print, "children", idx)),
        );
      } else if (child.type === "description_string") {
        result.push(
          formatTrailingDescription(path.call(print, "children", i)),
        );
      }
    }
    result.push(";");
    return group(result);
  }

  const parts: Doc[] = [];
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "simple_expression" || child.type === "expression") {
      parts.push(path.call(print, "children", i));
    } else if (child.type === "description_string") {
      parts.push(
        formatTrailingDescription(path.call(print, "children", i)),
      );
    }
  }
  parts.push(";");
  return group(parts);
}

/**
 * Print connect_clause node
 */
export function printConnectClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = ["connect("];
  const args: Doc[] = [];
  let hasAnnotation = false;
  let descriptionDoc: Doc | null = null;

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "component_reference") {
      args.push(path.call(print, "children", i));
    } else if (child.type === "description_string") {
      descriptionDoc = path.call(print, "children", i);
    } else if (child.type === "annotation_clause") {
      hasAnnotation = true;
      parts.push(join(", ", args), ")");
      if (descriptionDoc) {
        parts.push(" ", descriptionDoc);
      }
      parts.push(indent([hardline, path.call(print, "children", i)]));
      parts.push(";");
    }
  }

  if (!hasAnnotation) {
    parts.push(join(", ", args), ")");
    if (descriptionDoc) {
      parts.push(" ", descriptionDoc);
    }
    parts.push(";");
  }
  return parts;
}

/**
 * Print for_equation node
 */
export function printForEquation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printLoopBlock(path, print, "for");
}

/**
 * Print for_indices node
 */
export function printForIndices(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(", ", path.map(print, "children"));
}

/**
 * Print for_index node
 */
export function printForIndex(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = [];
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "IDENT") {
      parts.push(child.text ?? "");
    } else if (child.type === "in") {
      // Skip - we add "in" manually below
    } else if (
      child.type === "expression" ||
      child.type === "simple_expression"
    ) {
      parts.push(" in ", path.call(print, "children", i));
    }
  }
  return parts;
}

/**
 * Print if_equation node
 */
export function printIfEquation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printIfBlock(path, print);
}

/**
 * Print else_if_equation_clause_list node
 */
export function printElseIfEquationClauseList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printClauseList(path, print);
}

/**
 * Print else_if_equation_clause node
 */
export function printElseIfEquationClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printElseIfBlockClause(path, print);
}

/**
 * Print when_equation node
 */
export function printWhenEquation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printWhenBlock(path, print);
}

/**
 * Print else_when_equation_clause_list node
 */
export function printElseWhenEquationClauseList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printClauseList(path, print);
}

/**
 * Print else_when_equation_clause node
 */
export function printElseWhenEquationClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printElseWhenBlockClause(path, print);
}

/**
 * Print function_application_equation node
 */
export function printFunctionApplicationEquation(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [...printChildren(path, print), ";"];
}
