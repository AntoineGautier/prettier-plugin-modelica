/**
 * Main router for Modelica printer
 * Delegates to specialized handler modules based on node type
 */

import type { AstPath, Doc, ParserOptions } from "prettier";
import type { ASTNode } from "../parser.js";
import {
  appendDanglingComments,
  breakAfterCommentedNode,
  printWithComments,
} from "./comments.js";
import { breakOverflowingGroups } from "./multiline-string.js";
import {
  printChildren,
  printChildrenWithSpaces,
  withContext,
  type PrintArgs,
  type PrintContext,
  type PrintFn,
  type PrintHandler,
} from "./utils.js";

import { printString, printToken } from "./terminal.js";

import {
  printStoredDefinitions,
  printStoredDefinition,
  printWithinClause,
  printClassDefinition,
  printClassPrefixes,
  printClassBody,
  printShortClassSpecifier,
  printDerivativeClassSpecifier,
  printEnumerationClassSpecifier,
  printEnumList,
  printEnumerationLiteral,
} from "./class.js";

import {
  printElementList,
  printPublicElementList,
  printProtectedElementList,
  printNamedElement,
  printImportClause,
  printImportList,
  printExtendsClause,
  printConstrainingClause,
} from "./element.js";

import {
  printComponentClause,
  printComponentList,
  printComponentDeclaration,
} from "./component.js";

import {
  printModification,
  printClassModification,
  printArgumentList,
  printElementModification,
  printClassRedeclaration,
  printComponentRedeclaration,
} from "./modification.js";

import {
  printBodyList,
  printClauseList,
  printElseIfBlockClause,
  printElseWhenBlockClause,
  printFunctionCall,
  printIfBlock,
  printLoopBlock,
  printSection,
  printWhenBlock,
} from "./block.js";

import {
  printSimpleEquation,
  printConnectClause,
  printForIndices,
  printForIndex,
} from "./equation.js";

import {
  printAssignmentStatement,
  printBreakStatement,
  printReturnStatement,
  printMultipleOutputFunctionApplicationStatement,
} from "./statement.js";

import {
  printIfExpression,
  printElseIfClause,
  printRangeExpression,
  printBinaryExpression,
  printUnaryExpression,
  printParenthesizedExpression,
  printOutputExpressionList,
  printExpressionList,
} from "./expression.js";

import {
  printArrayConstructor,
  printArrayArguments,
  printArrayConcatenation,
  printArrayComprehension,
  printArraySubscripts,
  printSubscript,
} from "./array.js";

import {
  printFunctionCallArgs,
  printArguments,
  printNamedArgument,
  printFunctionPartialApplication,
} from "./function.js";

import { printName, printComponentReference } from "./name.js";

import {
  printDescriptionString,
  printAnnotationClause,
  printExternalClause,
  printExternalFunction,
} from "./annotation.js";

/** Nodes whose children are printed one after the other, without separator */
const printConcatenated: PrintHandler = (path, _options, print, context) =>
  printChildren(path, withContext(print, context));

// Map of node types to handler functions
const handlers: Record<string, PrintHandler> = {
  // Terminal nodes
  IDENT: printToken,
  UNSIGNED_INTEGER: printToken,
  UNSIGNED_REAL: printToken,
  STRING: printString,

  // Class definitions
  stored_definitions: printStoredDefinitions,
  stored_definition: printStoredDefinition,
  within_clause: printWithinClause,
  class_definition: printClassDefinition,
  short_class_definition: printClassDefinition,
  class_prefixes: printClassPrefixes,
  long_class_specifier: printClassBody,
  extends_class_specifier: printClassBody,
  short_class_specifier: printShortClassSpecifier,
  derivative_class_specifier: printDerivativeClassSpecifier,
  enumeration_class_specifier: printEnumerationClassSpecifier,
  enum_list: printEnumList,
  enumeration_literal: printEnumerationLiteral,
  base_prefix: printToken,

  // Element lists
  element_list: printElementList,
  public_element_list: printPublicElementList,
  protected_element_list: printProtectedElementList,
  named_element: printNamedElement,
  import_clause: printImportClause,
  import_list: printImportList,
  extends_clause: printExtendsClause,
  constraining_clause: printConstrainingClause,

  // Components
  component_clause: printComponentClause,
  component_list: printComponentList,
  component_declaration: printComponentDeclaration,
  declaration: printConcatenated,

  // Modifications
  modification: printModification,
  class_modification: printClassModification,
  argument_list: printArgumentList,
  element_modification: printElementModification,
  class_redeclaration: printClassRedeclaration,
  component_redeclaration: printComponentRedeclaration,

  // Equations
  equation_section: printSection,
  equation_list: printBodyList,
  simple_equation: printSimpleEquation,
  connect_clause: printConnectClause,
  for_equation: printLoopBlock,
  for_indices: printForIndices,
  for_index: printForIndex,
  if_equation: printIfBlock,
  else_if_equation_clause_list: printClauseList,
  else_if_equation_clause: printElseIfBlockClause,
  when_equation: printWhenBlock,
  else_when_equation_clause_list: printClauseList,
  else_when_equation_clause: printElseWhenBlockClause,
  function_application_equation: printFunctionCall,

  // Statements
  algorithm_section: printSection,
  statement_list: printBodyList,
  assignment_statement: printAssignmentStatement,
  break_statement: printBreakStatement,
  return_statement: printReturnStatement,
  while_statement: printLoopBlock,
  for_statement: printLoopBlock,
  if_statement: printIfBlock,
  else_if_statement_clause_list: printClauseList,
  else_if_statement_clause: printElseIfBlockClause,
  when_statement: printWhenBlock,
  else_when_statement_clause_list: printClauseList,
  else_when_statement_clause: printElseWhenBlockClause,
  function_application_statement: printFunctionCall,
  multiple_output_function_application_statement:
    printMultipleOutputFunctionApplicationStatement,

  // Expressions
  expression: printConcatenated,
  if_expression: printIfExpression,
  else_if_clause: printElseIfClause,
  simple_expression: printConcatenated,
  range_expression: printRangeExpression,
  binary_expression: printBinaryExpression,
  unary_expression: printUnaryExpression,
  primary_expression: printConcatenated,
  end_expression: printToken,
  literal_expression: printConcatenated,
  string_literal_expression: printConcatenated,
  unsigned_integer_literal_expression: printConcatenated,
  unsigned_real_literal_expression: printConcatenated,
  logical_literal_expression: printToken,
  parenthesized_expression: printParenthesizedExpression,
  output_expression_list: printOutputExpressionList,
  expression_list: printExpressionList,

  // Arrays
  array_constructor: printArrayConstructor,
  array_arguments: printArrayArguments,
  array_concatenation: printArrayConcatenation,
  array_comprehension: printArrayComprehension,
  array_subscripts: printArraySubscripts,
  subscript: printSubscript,

  // Function calls
  function_application: printConcatenated,
  function_call_args: printFunctionCallArgs,
  function_arguments: printArguments,
  named_arguments: printArguments,
  named_argument: printNamedArgument,
  function_partial_application: printFunctionPartialApplication,

  // Names and references
  name: printName,
  component_reference: printComponentReference,
  type_specifier: printConcatenated,

  // Annotations
  description_string: printDescriptionString,
  annotation_clause: printAnnotationClause,
  external_clause: printExternalClause,
  language_specification: printConcatenated,
  external_function: printExternalFunction,
};

/**
 * Main print function for Modelica AST
 */
export const printModelica = (
  path: AstPath<ASTNode>,
  options: object,
  print: PrintFn,
  args?: PrintArgs | number,
): Doc => {
  const { node } = path;

  if (!node) {
    return "";
  }

  const { terminator, ...context }: PrintArgs =
    typeof args === "object" ? args : {};

  // Comments attached to the node (see comments.ts). Handlers that have a
  // place for dangling comments print them; the rest are appended here.
  let doc = appendDanglingComments(
    path,
    printNode(path, options, print, context),
  );
  // The comments that follow the node come after its terminator
  if (terminator) {
    doc = [doc, terminator];
  }
  const { originalText, printWidth } = options as ParserOptions<ASTNode>;
  const printed = breakAfterCommentedNode(
    node,
    printWithComments(path, doc, originalText),
  );
  if (path.parent === null) {
    breakOverflowingGroups(printed, printWidth);
  }
  return printed;
};

function printNode(
  path: AstPath<ASTNode>,
  options: object,
  print: PrintFn,
  context: PrintContext,
): Doc {
  const { node } = path;

  // Look up handler for this node type
  const handler = handlers[node.type];
  if (handler) {
    return handler(path, options, print, context);
  }

  // Default fallback for unhandled node types (keyword and operator tokens
  // end up here and print as their text)
  if (!node.children || node.children.length === 0) {
    return node.text ?? "";
  }
  return printChildrenWithSpaces(path, print);
}
