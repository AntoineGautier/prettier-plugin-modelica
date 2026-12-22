/**
 * Class definition handlers for Modelica printer
 * Handles: stored_definitions, stored_definition, within_clause, class_definition, class_prefixes, long_class_specifier, short_class_specifier, derivative_class_specifier, extends_class_specifier, enumeration_class_specifier, enum_list, enumeration_literal, base_prefix
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { printDanglingComments } from "./comments.js";
import {
  group,
  indent,
  line,
  softline,
  hardline,
  join,
  formatAssignmentRhs,
  formatAssignmentRhsCompact,
  formatTrailingDescription,
  isInsideClassModification,
  isInsideChoicesAnnotation,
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
  return [join(" ", path.map(print, "children")), ";"];
}

/**
 * Print within_clause node
 */
export function printWithinClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = ["within"];
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "name") {
      parts.push(" ", path.call(print, "children", i));
    }
  }
  parts.push(";");
  return parts;
}

/**
 * Print class_definition node
 */
export function printClassDefinition(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = [];
  for (let i = 0; i < node.children.length; i++) {
    if (i > 0) parts.push(" ");
    parts.push(path.call(print, "children", i));
  }
  return parts;
}

/**
 * Print class_prefixes node
 */
export function printClassPrefixes(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  // The node only consists of keywords. Rebuild it from them instead of
  // copying its text, which also spans the comments written in between.
  const keywords: string[] = [];
  const syntaxNode = node._syntaxNode;
  if (syntaxNode) {
    for (let i = 0; i < syntaxNode.childCount; i++) {
      const child = syntaxNode.child(i);
      if (child && !child.isNamed) {
        keywords.push(child.type);
      }
    }
  }
  return keywords.length > 0 ? keywords.join(" ") : (node.text ?? "");
}

/**
 * Print long_class_specifier and extends_class_specifier nodes. Both have
 * the same body, a composition closed by `end IDENT` (MLS 3.7 section A.2.2
 * Class Definition, long-class-specifier and composition); they differ only
 * in their head.
 *
 * The `;` that ends the class definition is printed by the enclosing
 * stored_definition or named_element.
 */
function printClassBody(path: AstPath<ASTNode>, print: PrintFn): Doc {
  const node = path.node;
  const parts: Doc[] = [];
  let endIdentifier = "";

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    const printChild = () => path.call(print, "children", i);
    switch (child.type) {
      case "extends":
        parts.push("extends ");
        break;
      case "IDENT":
        if (child.fieldName === "endIdentifier") {
          endIdentifier = child.text ?? "";
        } else {
          parts.push(child.text ?? "");
        }
        break;
      case "class_modification":
        parts.push(printChild());
        break;
      case "description_string":
      case "element_list":
        parts.push(indent([line, printChild()]));
        break;
      case "public_element_list":
      case "protected_element_list":
        // These start with a line break of their own
        parts.push(indent(printChild()));
        break;
      case "equation_section":
      case "algorithm_section":
      case "annotation_clause":
        parts.push(hardline, printChild());
        break;
      case "external_clause":
        parts.push(indent([hardline, printChild()]));
        break;
    }
  }

  // Comments of a class that has no element to carry them
  const dangling = printDanglingComments(path);
  if (dangling.length > 0) {
    parts.push(indent([hardline, dangling]));
  }

  parts.push(hardline, "end ", endIdentifier);
  return group(parts);
}

/**
 * Print long_class_specifier node
 */
export function printLongClassSpecifier(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printClassBody(path, print);
}

/**
 * Print short_class_specifier node
 */
export function printShortClassSpecifier(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const node = path.getValue();
  const parts: Doc[] = [];
  const inChoices = isInsideChoicesAnnotation(path);
  const inClassMod = isInsideClassModification(path);

  const rhsParts: Doc[] = [];
  const trailingParts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "IDENT") {
      parts.push(child.text ?? "");
    } else if (child.type === "base_prefix") {
      rhsParts.push(path.call(print, "children", i), " ");
    } else if (
      child.type === "type_specifier" ||
      // `type TN = T[N]` (MLS 3.7 section 4.6.1 Short Class Definitions)
      child.type === "array_subscripts" ||
      child.type === "class_modification"
    ) {
      rhsParts.push(path.call(print, "children", i));
    } else if (child.type === "description_string") {
      trailingParts.push(
        formatTrailingDescription(
          path.call(print, "children", i),
          inChoices,
        ),
      );
    } else if (child.type === "annotation_clause") {
      trailingParts.push(
        formatTrailingDescription(
          path.call(print, "children", i),
          inChoices,
        ),
      );
    }
  }

  if (rhsParts.length > 0) {
    if (inClassMod) {
      parts.push(formatAssignmentRhsCompact(rhsParts, inChoices));
    } else {
      parts.push(formatAssignmentRhs(rhsParts));
    }
  }

  parts.push(...trailingParts);

  return group(parts);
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
  const node = path.getValue();
  const parts: Doc[] = [];
  const derArguments: Doc[] = [];
  const trailingParts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.fieldName === "identifier") {
      parts.push(child.text ?? "");
    } else if (child.type === "type_specifier") {
      derArguments.push(path.call(print, "children", i));
    } else if (child.fieldName === "argument") {
      derArguments.push(child.text ?? "");
    } else if (
      child.type === "description_string" ||
      child.type === "annotation_clause"
    ) {
      trailingParts.push(
        formatTrailingDescription(path.call(print, "children", i)),
      );
    }
  }

  parts.push(
    formatAssignmentRhs(["der(", join(", ", derArguments), ")"]),
    ...trailingParts,
  );
  return group(parts);
}

/**
 * Print extends_class_specifier node
 */
export function printExtendsClassSpecifier(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return printClassBody(path, print);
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
  const node = path.getValue();
  let name = "";
  let literals: Doc = "";
  const trailingParts: Doc[] = [];

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "IDENT") {
      name = child.text ?? "";
    } else if (child.type === "enum_list") {
      literals = indent([softline, path.call(print, "children", i)]);
    } else if (child.fieldName === "unspecified") {
      literals = ":";
    } else if (child.type === "description_string") {
      trailingParts.push(indent([line, path.call(print, "children", i)]));
    } else if (child.type === "annotation_clause") {
      trailingParts.push(hardline, path.call(print, "children", i));
    }
  }

  return group([
    name,
    " = enumeration(",
    literals,
    ")",
    ...trailingParts,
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
  const literals = path.map(print, "children");
  const parts: Doc[] = [];
  for (let i = 0; i < literals.length; i++) {
    if (i > 0) {
      parts.push(",", hardline);
    }
    parts.push(literals[i]);
  }
  return parts;
}

/**
 * Print enumeration_literal node
 */
export function printEnumerationLiteral(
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
    } else if (
      // `IDENT description` (MLS 3.7 section A.2.2 Class Definition)
      child.type === "description_string" ||
      child.type === "annotation_clause"
    ) {
      parts.push(" ", path.call(print, "children", i));
    }
  }
  return parts;
}

/**
 * Print base_prefix node
 */
export function printBasePrefix(
  path: AstPath<ASTNode>,
  _options: object,
  _print: PrintFn,
): Doc {
  const node = path.getValue();
  return node.text ?? "";
}
