/**
 * Element list handlers for Modelica printer
 * Handles: element_list, public_element_list, protected_element_list, named_element, import_clause, import_list, extends_clause, constraining_clause
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  group,
  indent,
  line,
  hardline,
  join,
  isClassDefinitionElement,
  printField,
  printOptional,
  printPrefixes,
  printTerminated,
  type PrintFn,
} from "./utils.js";

/**
 * Print element_list node: `{ element ";" }` (MLS 3.7 section A.2.2 Class
 * Definition), with blank lines around class definitions
 *
 * Comments are attached to the elements (see comments.ts): the ones leading
 * a class definition are printed with it, i.e. below the blank line.
 */
export function printElementList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const parts: Doc[] = [];
  let previous: ASTNode | undefined;
  path.each((elementPath) => {
    const element = elementPath.node;
    if (previous) {
      parts.push(hardline);
      if (
        isClassDefinitionElement(previous) ||
        isClassDefinitionElement(element)
      ) {
        parts.push(hardline);
      }
    }
    parts.push(printTerminated(elementPath, print));
    previous = element;
  }, "children");
  return parts;
}

/**
 * Print public_element_list node
 */
export function printPublicElementList(
  path: AstPath<ASTNode>,
  options: object,
  print: PrintFn,
): Doc {
  return [
    hardline,
    "public",
    hardline,
    printElementList(path, options, print),
  ];
}

/**
 * Print protected_element_list node
 */
export function printProtectedElementList(
  path: AstPath<ASTNode>,
  options: object,
  print: PrintFn,
): Doc {
  return [
    hardline,
    "protected",
    hardline,
    printElementList(path, options, print),
  ];
}

/**
 * Print named_element node:
 * `[ redeclare ] [ final ] [ inner ] [ outer ] ( class-definition |
 * component-clause | replaceable ( class-definition | component-clause )
 * [ constraining-clause description ] )` (MLS 3.7 section A.2.2 Class
 * Definition). The description after a constraining clause applies to the
 * whole declaration (section 7.3.2.1 Constraining-Clause Annotations).
 */
export function printNamedElement(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const onNextLine = (doc: Doc): Doc => indent([line, doc]);
  const head: Doc[] = [
    printPrefixes(path, print),
    printOptional(path, print, "classDefinition"),
    printOptional(path, print, "componentClause"),
  ];
  const tail: Doc[] = [
    printOptional(path, print, "constrainingClause", onNextLine),
    printOptional(path, print, "descriptionString", onNextLine),
    printOptional(path, print, "annotationClause", onNextLine),
  ];

  // A class definition spanning several lines ends with `end IDENT`: the
  // tail goes on that line if it fits
  return isClassDefinitionElement(path.node)
    ? [group(head), group(tail)]
    : group([head, tail]);
}

/**
 * Print import_clause node:
 * `import ( IDENT "=" name | name [ ".*" | "." ( "*" | "{" import-list "}" ) ] )
 * description` (MLS 3.7 section A.2.2 Class Definition; the forms are
 * defined in section 13.2 Importing Definitions from a Package)
 *
 * `".*"` and `"." "*"` are the same import: both are written `.*`.
 */
export function printImportClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group([
    "import ",
    printOptional(path, print, "alias", (doc) => [doc, " = "]),
    printField(path, print, "name"),
    printOptional(path, print, "wildcard", (doc) => [".", doc]),
    printOptional(path, print, "imports", (doc) => [".{", doc, "}"]),
    printOptional(path, print, "descriptionString", (doc) =>
      indent([line, doc]),
    ),
    printOptional(path, print, "annotationClause", (doc) =>
      indent([line, doc]),
    ),
  ]);
}

/**
 * Print import_list node
 */
export function printImportList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(", ", path.map(print, "children"));
}

/**
 * Print extends_clause node
 */
export function printExtendsClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group([
    "extends ",
    printField(path, print, "typeSpecifier"),
    printOptional(path, print, "classModification"),
    printOptional(path, print, "annotationClause", (doc) =>
      indent([hardline, doc]),
    ),
  ]);
}

/**
 * Print constraining_clause node
 */
export function printConstrainingClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return group([
    "constrainedby ",
    printField(path, print, "typeSpecifier"),
    printOptional(path, print, "classModification"),
  ]);
}
