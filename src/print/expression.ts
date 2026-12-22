/**
 * Expression handlers for Modelica printer
 * Handles: if_expression, else_if_clause, range_expression, binary_expression, unary_expression, parenthesized_expression, output_expression_list, expression_list
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "../parser.js";
import { hasTrailingLineComment } from "./comments.js";
import {
  callField,
  fieldNode,
  group,
  indent,
  indentIfBreak,
  line,
  hardline,
  join,
  conditionalGroup,
  printAtPosition,
  printField,
  printOptional,
  printRepeated,
  currentPosition,
  currentSkewGroup,
  printWithSkewGroup,
  formatBinaryRhs,
  type PrintFn,
} from "./utils.js";

/** Print the child in the given field in "mid-line" position */
function printMidLine(
  path: AstPath<ASTNode>,
  print: PrintFn,
  field: string,
): Doc {
  return printAtPosition("mid-line", () => printField(path, print, field));
}

/**
 * Print if_expression node
 *
 * The condition and the then/else values are glued after `if `/`then `/`else `
 * so they print in "mid-line" position and indent their own continuation
 * lines. Layout of the then/else branches depends on this expression's own
 * position: at a line start they stay aligned with `if`; mid-line they are
 * indented relative to the line the `if` starts on.
 */
export function printIfExpression(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const { node } = path;
  const position = currentPosition();

  // The condition stays glued after `if `, so it can still sit on a fluid
  // binding value's skewed first line: the skew group survives into it, and
  // a parenthesized condition compensates one level for its content (see
  // currentSkewGroup).
  const skewGroupId = currentSkewGroup();
  const printCondition = () => printField(path, print, "condition");
  const condition = printAtPosition("mid-line", () =>
    skewGroupId
      ? printWithSkewGroup(skewGroupId, printCondition)
      : printCondition(),
  );
  const thenExprDoc = printMidLine(path, print, "thenExpression");
  const elseIfClauses = printRepeated(path, print, "elseIfClause");
  const elseExprDoc = printMidLine(path, print, "elseExpression");

  // Greedy clause packing: each conditionalGroup state keeps the longest
  // prefix of clauses that fits on the current line, hard-breaks, and lays
  // out the rest by the same rule at the real position. ConditionalGroup fit
  // checks see the trailing line content (`;`, closing parens) that fill
  // ignores, stop at the first hardline, and hardlines inside states don't
  // propagate breaks to enclosing groups.
  const clauses: Doc[] = [
    group(["then ", thenExprDoc]),
    ...elseIfClauses.map((doc) => group(doc)),
    group(["else ", elseExprDoc]),
  ];
  const n = clauses.length;

  // A `//` comment after the condition or after a clause ends its line, so
  // the next clause cannot be packed behind it: one clause per line.
  if (node.children.slice(0, -1).some((child) => hasTrailingLineComment(child))) {
    const broken = [hardline, join(hardline, clauses)];
    return [
      "if ",
      condition,
      position === "line-start" ? broken : indent(broken),
    ];
  }

  // tails[i] lays out clauses[i..] starting at a line start
  const tails: Doc[] = new Array(n);
  tails[n - 1] = clauses[n - 1];
  for (let i = n - 2; i >= 0; i--) {
    const states: Doc[] = [];
    for (let j = n - 1; j > i; j--) {
      const prefix = join(" ", clauses.slice(i, j + 1));
      states.push(j === n - 1 ? prefix : [prefix, hardline, tails[j + 1]]);
    }
    states.push([clauses[i], hardline, tails[i + 1]]);
    tails[i] = conditionalGroup(states);
  }

  // States for the condition's own line: keep k clauses after the condition
  const coreStates: Doc[] = [];
  for (let k = n; k >= 1; k--) {
    const prefix = join(" ", clauses.slice(0, k));
    coreStates.push(k === n ? [" ", prefix] : [" ", prefix, hardline, tails[k]]);
  }
  coreStates.push([hardline, tails[0]]);
  const core = conditionalGroup(coreStates);

  if (position === "line-start") {
    return ["if ", condition, core];
  }

  return ["if ", condition, indent(core)];
}

/**
 * Print else_if_clause node
 */
export function printElseIfClause(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    group(["elseif ", printMidLine(path, print, "condition")]),
    line,
    "then ",
    printMidLine(path, print, "expression"),
  ];
}

/**
 * Print range_expression node
 */
export function printRangeExpression(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(":", path.map(print, "children"));
}

// Operators by precedence (MLS 3.7 section 3.2 Operator Precedence and
// Associativity)
const LOGICAL_OPERATORS = new Set(["and", "or"]);
const COMPARISON_OPERATORS = new Set(["==", "<>", "<", ">", "<=", ">="]);
const ADDITIVE_OPERATORS = new Set(["+", "-", ".+", ".-"]);
const MULTIPLICATIVE_OPERATORS = new Set(["*", "/", ".*", "./"]);

const operatorOf = (node: ASTNode): string =>
  fieldNode(node, "operator")?.type ?? "";

/** Operands and operators of a chain, in source order */
interface OperatorChain {
  operands: Doc[];
  operandNodes: ASTNode[];
  operators: string[];
}

/**
 * Print the operands of the binary_expression at `path`. An operand that is
 * itself a binary_expression with one of the given operators is replaced by
 * its own operands.
 */
function printOperatorChain(
  path: AstPath<ASTNode>,
  print: PrintFn,
  operators: Set<string>,
): OperatorChain {
  const chain: OperatorChain = { operands: [], operandNodes: [], operators: [] };

  const visitBinary = (binaryPath: AstPath<ASTNode>): void => {
    callField(binaryPath, "operand1", visitOperand);
    chain.operators.push(operatorOf(binaryPath.node));
    callField(binaryPath, "operand2", visitOperand);
  };

  const visitOperand = (operandPath: AstPath<ASTNode>): void => {
    // A simple_expression wraps a single node, e.g. a binary_expression
    const [inner] = operandPath.node.children;
    if (
      inner?.type === "binary_expression" &&
      operators.has(operatorOf(inner))
    ) {
      operandPath.call(visitBinary, "children", 0);
      return;
    }
    // The first operand keeps this chain's own position; the others are
    // glued after their operator (or start a broken, indented line, which
    // reads best with the same mid-line layout).
    chain.operands.push(
      chain.operands.length === 0
        ? print(operandPath)
        : printAtPosition("mid-line", () => print(operandPath)),
    );
    chain.operandNodes.push(operandPath.node);
  };

  visitBinary(path);
  return chain;
}

/**
 * True for an operand that can stay next to its operator and break inside
 * its own brackets
 */
function isHuggable(operand: ASTNode): boolean {
  let node = operand;
  while (
    node.type === "simple_expression" ||
    node.type === "primary_expression"
  ) {
    node = node.children[0];
  }
  return (
    node.type === "function_application" ||
    node.type === "parenthesized_expression" ||
    node.type === "array_constructor"
  );
}

/**
 * Print binary_expression node
 */
export function printBinaryExpression(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const operator = operatorOf(path.node);

  if (LOGICAL_OPERATORS.has(operator)) {
    return printLogicalChain(path, print, operator);
  }
  // Only same-precedence operators join one flat chain: a multiplicative
  // sub-chain inside an additive chain stays a single operand, so breaks
  // prefer the additive operators and a product that must break indents
  // one level deeper than the +/- continuation lines.
  for (const operators of [ADDITIVE_OPERATORS, MULTIPLICATIVE_OPERATORS]) {
    if (operators.has(operator)) {
      return printArithmeticChain(path, print, operators);
    }
  }

  const operand1 = printField(path, print, "operand1");
  // A `//` comment after the first operand ends the line
  const forceBreak = hasTrailingLineComment(fieldNode(path.node, "operand1"));

  if (COMPARISON_OPERATORS.has(operator)) {
    // The right-hand side only breaks onto its own (indented) line, so it
    // prints in "line-start" position.
    const operand2 = printAtPosition("line-start", () =>
      printField(path, print, "operand2"),
    );
    return group([operand1, formatBinaryRhs(operator, operand2, forceBreak)]);
  }

  // Exponentiation
  const operand2 = printField(path, print, "operand2");
  return group([
    operand1,
    " ",
    operator,
    forceBreak ? indent([hardline, operand2]) : group([line, operand2]),
  ]);
}

/**
 * Print a chain of the same logical operator: it breaks before each operator
 */
function printLogicalChain(
  path: AstPath<ASTNode>,
  print: PrintFn,
  operator: string,
): Doc {
  const chain = printOperatorChain(path, print, new Set([operator]));
  const [first, ...others] = chain.operands;
  return group([
    first,
    indent(others.map((operand) => [line, operator, " ", operand])),
  ]);
}

/**
 * Print a chain of arithmetic operators of the same precedence: it breaks
 * after the operators
 */
function printArithmeticChain(
  path: AstPath<ASTNode>,
  print: PrintFn,
  chainOperators: Set<string>,
): Doc {
  const {
    operands,
    operandNodes,
    operators: ops,
  } = printOperatorChain(path, print, chainOperators);

  // Each break-before group carries an id so that a hugging operand can
  // be indented exactly when the immediately preceding operand broke
  // onto its own (indented) line: the hug then continues that line, and
  // its content (e.g. an argument list) must indent from that line, not
  // from the chain's base level. When the preceding segment did not
  // break (or hugged instead, leaving its id group unprinted),
  // indentIfBreak resolves to no indent and the hug keeps the chain's
  // base level — unless the chain tops a fluid binding value, whose
  // first line is skewed two columns right of the state (see
  // currentSkewGroup): a first-line hug then compensates on the fluid
  // group instead.
  const skewGroupId = currentSkewGroup();
  const exprParts: Doc[] = [operands[0]];
  let prevBreakGroupId: symbol | undefined;

  for (let i = 0; i < ops.length; i++) {
    const operand = operands[i + 1];
    const breakGroupId = Symbol("operand");

    if (hasTrailingLineComment(operandNodes[i])) {
      exprParts.push(
        " ",
        ops[i],
        indent(
          group([hardline, operand], { id: breakGroupId }),
        ),
      );
    } else if (isHuggable(operandNodes[i + 1])) {
      const hug = group(operand, { shouldBreak: true });
      // indentIfBreak DROPS its contents when the referenced group was
      // never printed (groupModeMap lookup yields neither break nor
      // flat), so every state must record the break-group's mode: the
      // zero-width marker registers it as flat in the states that keep
      // the operand on the current line.
      const flatMarker = group("", { id: breakGroupId });
      const hugIndentGroupId = prevBreakGroupId ?? skewGroupId;
      exprParts.push(
        conditionalGroup([
          // Option 1: all inline
          [flatMarker, " ", ops[i], " ", operand],
          // Option 2: operand hugs the operator and breaks internally
          [
            flatMarker,
            " ",
            ops[i],
            " ",
            hugIndentGroupId
              ? indentIfBreak(hug, { groupId: hugIndentGroupId })
              : hug,
          ],
          // Option 3: break before the operand
          [
            " ",
            ops[i],
            indent(group([line, operand], { id: breakGroupId })),
          ],
        ]),
      );
    } else {
      exprParts.push(
        " ",
        ops[i],
        indent(group([line, operand], { id: breakGroupId })),
      );
    }
    prevBreakGroupId = breakGroupId;
  }

  return group(exprParts);
}

/**
 * Print unary_expression node
 */
export function printUnaryExpression(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return [
    printField(path, print, "operator"),
    operatorOf(path.node) === "not" ? " " : "",
    printField(path, print, "operand"),
  ];
}

/**
 * Print parenthesized_expression node
 *
 * When the parenthesis opens the first line of a broken binding value, that
 * line sits two columns right of the indentation state (see
 * formatFluidAssignmentRhs) and the content's continuation lines would land
 * flush with the `(`; indentIfBreak adds the missing level exactly when the
 * ` =` group broke. The content prints with the skew cleared (it now
 * compensates here, one level for the whole parenthesis) in its existing
 * "mid-line" position — a defined skew group implies the parenthesis was
 * reached through pass-through prints from the binding value's mid-line
 * context.
 */
export function printParenthesizedExpression(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const skewGroupId = currentSkewGroup();
  if (!skewGroupId) {
    return group(["(", printOptional(path, print, "expressions"), ")"]);
  }
  const content = printAtPosition("mid-line", () =>
    printOptional(path, print, "expressions"),
  );
  return group(["(", indentIfBreak(content, { groupId: skewGroupId }), ")"]);
}

/**
 * Print output_expression_list node
 *
 * Handles the case where some output slots are empty, indicated by
 * consecutive commas or a leading comma. For example:
 *   (,labels,cluSiz) - empty first slot
 *   (a,,c) - empty middle slot
 *
 * The parser keeps the commas of this node among its children.
 */
export function printOutputExpressionList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  const parts: Doc[] = [];
  path.each((childPath) => {
    if (childPath.node.fieldName === "comma") {
      // The space comes before the next expression, if any
      parts.push(",");
    } else {
      if (parts.length > 0) {
        parts.push(line);
      }
      parts.push(print(childPath));
    }
  }, "children");
  return parts;
}

/**
 * Print expression_list node
 */
export function printExpressionList(
  path: AstPath<ASTNode>,
  _options: object,
  print: PrintFn,
): Doc {
  return join(", ", path.map(print, "children"));
}
