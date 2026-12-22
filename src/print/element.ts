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
  type PrintFn,
} from "./utils.js";

/**
 * Build element list with blank lines around class definitions
 *
 * Comments are attached to the elements (see comments.ts): the ones leading
 * a class definition are printed with it, i.e. below the blank line.
 */
function buildElementList(
  node: ASTNode,
  elements: Doc[],
): Doc[] {
  const result: Doc[] = [];
  const blankLineBefore = new Set<number>();

  // First pass: identify where blank lines should go
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    const isClassDef = isClassDefinitionElement(child);
    const prevChild = i > 0 ? node.children[i - 1] : null;
    const prevIsClassDef = prevChild ? isClassDefinitionElement(prevChild) : false;

    if (i > 0 && (isClassDef || prevIsClassDef)) {
      blankLineBefore.add(i);
    }
  }

  // Second pass: build the result with appropriate blank lines
  for (let i = 0; i < elements.length; i++) {
    if (i > 0) {
      if (blankLineBefore.has(i)) {
        result.push(hardline, hardline);
      } else {
        result.push(hardline);
      }
    }
    result.push(elements[i]);
  }

  return result;
}

/**
 * Print element_list node
 */
export function printElementList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const elements = path.map(print, "children");
  return buildElementList(node, elements);
}

/**
 * Print public_element_list node
 */
export function printPublicElementList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const elements = path.map(print, "children");
  const result = buildElementList(node, elements);
  return [hardline, "public", hardline, result];
}

/**
 * Print protected_element_list node
 */
export function printProtectedElementList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const elements = path.map(print, "children");
  const result = buildElementList(node, elements);
  return [hardline, "protected", hardline, result];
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
  const node = path.getValue();
  const parts: Doc[] = [];
  const tail: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (!child.isNamed) {
      // Prefix keyword (redeclare, final, inner, outer, replaceable)
      parts.push(child.type, " ");
    } else if (
      child.type === "component_clause" ||
      child.type === "class_definition"
    ) {
      parts.push(path.call(print, "children", i));
    } else if (
      child.type === "constraining_clause" ||
      child.type === "description_string" ||
      child.type === "annotation_clause"
    ) {
      tail.push(indent([line, path.call(print, "children", i)]));
    }
  }

  // A class definition spanning several lines ends with `end IDENT`: the
  // tail goes on that line if it fits
  return isClassDefinitionElement(node)
    ? [group(parts), group(tail), ";"]
    : group([...parts, ...tail, ";"]);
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
  const node = path.getValue();
  const parts: Doc[] = ["import "];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.fieldName === "alias") {
      parts.push(child.text ?? "", " = ");
    } else if (child.type === "name") {
      parts.push(path.call(print, "children", i));
    } else if (child.fieldName === "wildcard") {
      parts.push(".*");
    } else if (child.type === "import_list") {
      parts.push(".{", path.call(print, "children", i), "}");
    } else if (
      child.type === "description_string" ||
      child.type === "annotation_clause"
    ) {
      parts.push(indent([line, path.call(print, "children", i)]));
    }
  }

  parts.push(";");
  return group(parts);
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
  const node = path.getValue();
  const parts: Doc[] = ["extends "];
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "extends") {
      // Skip - we already added "extends " manually above
    } else if (child.type === "type_specifier") {
      parts.push(path.call(print, "children", i));
    } else if (child.type === "class_modification") {
      parts.push(path.call(print, "children", i));
    } else if (child.type === "annotation_clause") {
      parts.push(indent([hardline, path.call(print, "children", i)]));
    }
  }
  parts.push(";");
  return group(parts);
}

/**
 * Print constraining_clause node
 */
export function printConstrainingClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = ["constrainedby "];
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "type_specifier") {
      parts.push(path.call(print, "children", i));
    } else if (child.type === "class_modification") {
      parts.push(path.call(print, "children", i));
    }
  }
  return group(parts);
}
