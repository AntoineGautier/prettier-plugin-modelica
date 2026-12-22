/**
 * Annotation handlers for Modelica printer
 * Handles: description_string, annotation_clause, external_clause, language_specification, external_function
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { hasTrailingLineComment } from "./comments.js";
import {
  group,
  hardline,
  indent,
  join,
  line,
  softline,
  printChildren,
  type PrintFn,
} from "./utils.js";

/**
 * Print description_string node
 */
export function printDescriptionString(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  // `STRING { "+" STRING }` (MLS 3.7 section A.2.7 Expressions): the
  // children are the strings and the `+` tokens between them
  const strings: Doc[] = [];
  path.each((childPath) => {
    if (childPath.node.type !== "+") {
      strings.push(print(childPath));
    }
  }, "children");
  return group(indent(join([" +", line], strings)));
}

/**
 * Print annotation_clause node
 */
export function printAnnotationClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  // The class-level annotation is followed by its own `;` (composition,
  // MLS 3.7 section A.2.2 Class Definition)
  const parent = path.getParentNode();
  const isClassLevel =
    parent?.type === "long_class_specifier" ||
    parent?.type === "extends_class_specifier";
  if (isClassLevel) {
    return ["annotation", ...printChildren(path, print), ";"];
  }
  return ["annotation", ...printChildren(path, print)];
}

/**
 * Print external_clause node
 */
export function printExternalClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = ["external"];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "language_specification") {
      parts.push(" ", path.call(print, "children", i));
    } else if (child.type === "external_function") {
      // A `//` comment after the language ends the line
      const previous = node.children[i - 1];
      parts.push(
        previous && hasTrailingLineComment(previous)
          ? indent([hardline, path.call(print, "children", i)])
          : [" ", path.call(print, "children", i)],
      );
    } else if (child.type === "annotation_clause") {
      parts.push(indent([hardline, path.call(print, "children", i)]));
    }
  }

  parts.push(";");
  return parts;
}

/**
 * Print language_specification node
 */
export function printLanguageSpecification(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printChildren(path, print);
}

/**
 * Print external_function node
 * Handles: component_reference = IDENT(expression_list) or just IDENT(expression_list)
 */
export function printExternalFunction(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = [];

  // Check if this has an assignment (output = func(...)) and/or empty parens
  // by looking at the raw syntax node (anonymous tokens aren't in node.children)
  const syntaxNode = node._syntaxNode;
  let hasAssignment = false;
  let hasEmptyParens = false;
  if (syntaxNode) {
    let foundOpenParen = false;
    for (let i = 0; i < syntaxNode.childCount; i++) {
      const child = syntaxNode.child(i);
      if (child && child.type === "=") {
        hasAssignment = true;
      }
      if (child && child.type === "(") {
        foundOpenParen = true;
      }
      if (child && child.type === ")" && foundOpenParen) {
        // Found () without expression_list in between
        hasEmptyParens = !node.children.some(c => c.type === "expression_list");
      }
    }
  }

  // Build output: [component_reference =] IDENT(expression_list)
  let foundFuncName = false;
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "component_reference" && !foundFuncName) {
      // This is the output variable (before the =)
      parts.push(path.call(print, "children", i));
      if (hasAssignment) {
        parts.push(" = ");
      }
    } else if (child.type === "IDENT") {
      // This is the function name
      foundFuncName = true;
      parts.push(path.call(print, "children", i));
      // Add empty parens if no expression_list follows
      if (hasEmptyParens) {
        parts.push("()");
      }
    } else if (child.type === "expression_list") {
      // Format arguments like regular function calls with breaking
      const args: Doc[] = [];
      for (let j = 0; j < child.children.length; j++) {
        args.push(path.call(print, "children", i, "children", j));
      }
      if (args.length === 0) {
        parts.push("()");
      } else if (args.length === 1) {
        parts.push(group(["(", args[0], ")"]));
      } else {
        // Closing paren attached to last arg
        parts.push(
          group(["(", indent([softline, join([",", line], args), ")"]),]),
        );
      }
    }
  }

  return parts;
}
