/**
 * Class definition handlers for Modelica printer
 * Handles: stored_definitions, stored_definition, within_clause, class_definition, class_prefixes, long_class_specifier, short_class_specifier, derivative_class_specifier, extends_class_specifier, enumeration_class_specifier, enum_list, enumeration_literal
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { printDanglingComments } from "./comments.js";
import {
  callField,
  group,
  indent,
  line,
  softline,
  hardline,
  join,
  fieldNode,
  formatAssignmentRhs,
  formatAssignmentRhsCompact,
  formatTrailingDescription,
  isInsideClassModification,
  isInsideChoicesAnnotation,
  printField,
  printOptional,
  printPrefixes,
  printRepeated,
  printTerminated,
  type PrintFn,
} from "./utils.js";

/**
 * Print stored_definitions node
 */
export function printStoredDefinitions(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [join(hardline, path.map(print, "children")), hardline];
}

/**
 * Print stored_definition node: `[ final ] class-definition ";"`
 * (MLS 3.7 section A.2.1 Stored Definition – Within)
 */
export function printStoredDefinition(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printPrefixes(path, print),
    printField(path, print, "classDefinition"),
    ";",
  ];
}

/**
 * Print within_clause node
 */
export function printWithinClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    "within",
    printOptional(path, print, "name", (doc) => [" ", doc]),
    ";",
  ];
}

/**
 * Print class_definition node: `[ encapsulated ] class-prefixes
 * class-specifier` (MLS 3.7 section A.2.2 Class Definition), and
 * short_class_definition node, which has no `encapsulated`
 */
export function printClassDefinition(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printPrefixes(path, print),
    printField(path, print, "classPrefixes"),
    " ",
    printField(path, print, "classSpecifier"),
  ];
}

/**
 * Print class_prefixes node, which only consists of keywords
 */
export function printClassPrefixes(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(" ", path.map(print, "children"));
}

/**
 * Print long_class_specifier and extends_class_specifier nodes. Both have
 * the same body, a composition closed by `end IDENT` (MLS 3.7 section A.2.2
 * Class Definition, long-class-specifier and composition); they differ only
 * in their head.
 *
 * The `;` that ends the class definition is printed by the enclosing
 * stored_definition or element list.
 */
export function printClassBody(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  // The sections come in any order: they have no field
  const sections: Doc[] = [];
  path.each((childPath) => {
    switch (childPath.node.type) {
      case "element_list":
        sections.push(indent([line, print(childPath)]));
        break;
      case "public_element_list":
      case "protected_element_list":
        // The line break is not part of the section: a comment attached to it
        // is printed in front of it
        sections.push(indent([hardline, print(childPath)]));
        break;
      case "equation_section":
      case "algorithm_section":
        sections.push(hardline, print(childPath));
        break;
    }
  }, "children");

  // Comments of a class that has no element to carry them
  const dangling = printDanglingComments(path);

  return group([
    path.node.type === "extends_class_specifier" ? "extends " : "",
    printField(path, print, "identifier"),
    printOptional(path, print, "classModification"),
    printOptional(path, print, "descriptionString", (doc) =>
      indent([line, doc]),
    ),
    sections,
    printOptional(path, print, "externalClause", (doc) =>
      indent([hardline, doc]),
    ),
    fieldNode(path.node, "annotationClause")
      ? [
          hardline,
          callField(path, "annotationClause", (annotationPath) =>
            printTerminated(annotationPath, print),
          ),
        ]
      : "",
    dangling.length > 0 ? indent([hardline, dangling]) : "",
    hardline,
    "end ",
    printField(path, print, "endIdentifier"),
  ]);
}

/**
 * Print short_class_specifier node:
 * `IDENT "=" base-prefix type-specifier [ array-subscripts ]
 * [ class-modification ] description` (MLS 3.7 section A.2.2 Class
 * Definition)
 */
export function printShortClassSpecifier(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const inChoices = isInsideChoicesAnnotation(path);
  const rhs: Doc[] = [
    printOptional(path, print, "basePrefix", (doc) => [doc, " "]),
    printField(path, print, "typeSpecifier"),
    printOptional(path, print, "subscripts"),
    printOptional(path, print, "classModification"),
  ];
  const formatTrailing = (doc: Doc): Doc =>
    formatTrailingDescription(doc, inChoices);

  return group([
    printField(path, print, "identifier"),
    isInsideClassModification(path)
      ? formatAssignmentRhsCompact(rhs, inChoices)
      : formatAssignmentRhs(rhs),
    printOptional(path, print, "descriptionString", formatTrailing),
    printOptional(path, print, "annotationClause", formatTrailing),
  ]);
}

/**
 * Print derivative_class_specifier node:
 * `IDENT "=" der "(" type-specifier "," IDENT { "," IDENT } ")" description`
 * (MLS 3.7 section A.2.2 Class Definition; section 12.7.2 Partial
 * Derivatives of Functions)
 */
export function printDerivativeClassSpecifier(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const derArguments = [
    printField(path, print, "typeSpecifier"),
    ...printRepeated(path, print, "argument"),
  ];
  const formatTrailing = (doc: Doc): Doc => formatTrailingDescription(doc);

  return group([
    printField(path, print, "identifier"),
    formatAssignmentRhs(["der(", join(", ", derArguments), ")"]),
    printOptional(path, print, "descriptionString", formatTrailing),
    printOptional(path, print, "annotationClause", formatTrailing),
  ]);
}

/**
 * Print enumeration_class_specifier node:
 * `IDENT "=" enumeration "(" ( [ enum-list ] | ":" ) ")" description`
 * (MLS 3.7 section A.2.2 Class Definition; `enumeration(:)` is defined in
 * section 4.9.5.4 Unspecified Enumeration)
 */
export function printEnumerationClassSpecifier(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group([
    printField(path, print, "identifier"),
    " = enumeration(",
    printOptional(path, print, "enumerationLiterals", (doc) =>
      indent([softline, doc]),
    ),
    printOptional(path, print, "unspecified"),
    ")",
    printOptional(path, print, "descriptionString", (doc) =>
      indent([line, doc]),
    ),
    printOptional(path, print, "annotationClause", (doc) => [hardline, doc]),
  ]);
}

/**
 * Print enum_list node
 */
export function printEnumList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join([",", hardline], path.map(print, "children"));
}

/**
 * Print enumeration_literal node: `IDENT description` (MLS 3.7 section A.2.2
 * Class Definition)
 */
export function printEnumerationLiteral(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(" ", path.map(print, "children"));
}
