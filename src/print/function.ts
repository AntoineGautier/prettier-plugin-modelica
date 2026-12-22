/**
 * Function call handlers for Modelica printer
 * Handles: function_call_args, function_arguments, named_arguments, named_argument, function_partial_application
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  hasLeadingEndOfLineComment,
  hasLeadingOwnLineComment,
  hasTrailingLineComment,
  printListBelowComment,
  printListBelowOpener,
  printListNextToOpener,
} from "./comments.js";
import {
  callField,
  fieldNode,
  group,
  indent,
  line,
  softline,
  hardline,
  join,
  fill,
  ifBreak,
  indentIfBreak,
  isInsideAnnotation,
  isGraphicalPrimitive,
  isInsideChoicesAnnotation,
  isInsideGraphicalPrimitive,
  printField,
  withContext,
  type PrintContext,
  type PrintFn,
} from "./utils.js";

/** Fields of a call that hold a list of arguments, in source order */
const ARGUMENT_LISTS = ["arguments", "namedArguments"];

/**
 * Print the arguments of a call, positional then named (MLS 3.7 section A.2.7
 * Expressions, function-arguments).
 *
 * Arguments print in the default "mid-line" position: even when the call
 * breaks and an argument starts its own line, an if-expression argument reads
 * best with its then/else branches indented past `if`.
 */
function printCallArguments(path: AstPath<ASTNode>, print: PrintFn): Doc[] {
  return ARGUMENT_LISTS.filter((field) => fieldNode(path.node, field)).flatMap(
    (field) =>
      callField(path, field, (listPath) =>
        listPath.map(print, "children"),
      ),
  );
}

/**
 * Print function_call_args node
 */
export function printFunctionCallArgs(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const { node } = path;

  // Reduction expression, e.g. `sum(e for i in 1:n)` (MLS 3.7 section 10.3.4.1
  // Reduction Expressions)
  if (fieldNode(node, "indices")) {
    const printStart = withContext(print, context);
    return group([
      "(",
      printField(path, printStart, "index"),
      " for ",
      printField(path, printStart, "indices"),
      ")",
    ]);
  }

  if (node.children.length === 0) {
    return "()";
  }

  if (isInsideAnnotation(path)) {
    const { parent } = path;
    if (parent && isGraphicalPrimitive(parent)) {
      const args = printCallArguments(path, print);
      // A comment leading the first argument rules out the place next to the
      // parenthesis
      const [first] = node.children[0].children;
      if (hasLeadingOwnLineComment(first)) {
        return printListBelowOpener("(", args, ")");
      }
      return hasLeadingEndOfLineComment(first)
        ? printListBelowComment("(", args, ")")
        : printListNextToOpener("(", args, ")");
    }

    const lists = path.map(withContext(print, context), "children");
    if (lists.length === 1) {
      return group(["(", lists[0], ")"]);
    }
    return group(["(", indent([softline, join([",", line], lists), ")"])]);
  }

  const allArgs = printCallArguments(path, print);

  // A call opening on the first line of a broken binding value sits two
  // columns right of the indentation state (see formatFluidAssignmentRhs);
  // without compensation its broken argument list would land flush with the
  // call's own line. indentIfBreak adds the missing level exactly when the
  // ` =` group broke.
  const { skewGroupId } = context;
  const compensateSkew = (d: Doc): Doc =>
    skewGroupId ? indentIfBreak(d, { groupId: skewGroupId }) : d;

  if (allArgs.length === 1) {
    return group(["(", compensateSkew(indent([softline, allArgs[0]])), ")"]);
  }

  // Multiple arguments - three formatting options using nested ifBreak:
  // 1. All inline: func(a, b, c) - everything fits on one line
  // 2. Break after '(', args inline: func(\n  a, b, c) - outer breaks, inner doesn't
  // 3. Each arg on own line: func(\n  a,\n  b,\n  c) - both outer and inner break
  //
  // Nested groups (like Prettier JS):
  // - Outer group: decides whether function call breaks at all
  // - Inner group: if outer broke, decides whether args inline or separate lines
  return group([
    "(",
    compensateSkew(indent([
      ifBreak(
        // When outer breaks - line and inner group for args
        [
          line,
          // Each arg on its own line if this group breaks, else args inline
          group(join([",", line], allArgs))
        ],
        // When outer doesn't break - softline and inline args
        [softline, join([",", line], allArgs)]
      )
    ])),
    ")"
  ]);
}

/**
 * Print function_arguments and named_arguments nodes. Only calls in an
 * annotation print these lists as a whole: the others lay out the individual
 * arguments (see printFunctionCallArgs and printFunctionPartialApplication).
 */
export function printArguments(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const args = path.map(withContext(print, context), "children");

  if (isInsideChoicesAnnotation(path)) {
    return join([",", line], args);
  }

  if (isInsideGraphicalPrimitive(path)) {
    // Continuation lines of a nested call's argument list (e.g. inside
    // DynamicSelect) indent one step past the line the call starts on.
    return indent(join([",", line], args));
  }

  const { children } = path.node;
  return fill(
    args.flatMap((arg, i) =>
      i === 0
        ? [arg]
        : [
            // A `//` comment after the previous argument ends the line
            [",", hasTrailingLineComment(children[i - 1]) ? hardline : line],
            arg,
          ],
    ),
  );
}

/**
 * Print named_argument node
 */
export function printNamedArgument(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printField(path, print, "identifier"),
    "=",
    // The value is glued after `name=`; it indents its own continuation
    // lines, so no indent wrapper is needed here.
    printField(path, print, "expression"),
  ];
}

/**
 * Print function_partial_application node:
 * `function type-specifier "(" [ named-arguments ] ")"` (MLS 3.7 section
 * A.2.7 Expressions)
 */
export function printFunctionPartialApplication(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const args = printCallArguments(path, print);
  return [
    "function ",
    printField(path, print, "typeSpecifier"),
    // Either all args fit inline or all break
    args.length > 0
      ? group(["(", indent([softline, join([",", line], args)]), ")"])
      : "()",
  ];
}
