/**
 * Prettier Plugin for Modelica
 * Uses tree-sitter (via WASM bindings, see parser.ts) for parsing
 */

import type {
  Parser,
  Printer,
  Plugin,
  SupportLanguage,
  SupportOption,
} from "prettier";
import { parse as parseModelica, ASTNode } from "./parser.js";
import {
  canAttachComment,
  handleComments,
  isBlockComment,
  printComment,
} from "./print/comments.js";
import {
  printModelica,
  embedHTML,
  usePrettierHTMLFormatter,
  setUsePrettierHTMLFormatter,
} from "./printer.js";

// Language definition
const languages: SupportLanguage[] = [
  {
    name: "Modelica",
    parsers: ["modelica"],
    extensions: [".mo"],
    vscodeLanguageIds: ["modelica"],
  },
];

// Parser definition
const parsers: Record<string, Parser> = {
  modelica: {
    async parse(text: string): Promise<ASTNode> {
      const result = await parseModelica(text);
      if (result.firstError) {
        // Tree-sitter recovers from syntax errors, but printing the recovered
        // tree would silently drop or alter code: refuse to format instead.
        // Prettier appends a code frame to the message from `loc`.
        const { message, line, column } = result.firstError;
        throw Object.assign(new SyntaxError(`${message} (${line}:${column})`), {
          loc: { start: { line, column } },
        });
      }
      return result.rootNode;
    },
    astFormat: "modelica-ast",
    locStart(node: ASTNode): number {
      return node.startIndex;
    },
    locEnd(node: ASTNode): number {
      return node.endIndex;
    },
  },
};

// Printer definition with embed support for HTML formatting
const printers: Record<string, Printer<ASTNode>> = {
  "modelica-ast": {
    print: printModelica,
    embed: embedHTML,
    // Comments are attached by Prettier and printed by the print function
    // itself (see print/comments.ts)
    printComment,
    canAttachComment,
    isBlockComment,
    handleComments,
    willPrintOwnComments: () => true,
    // Restrict Prettier's AST traversal (used by the embed preprocessing) to
    // actual child nodes. Without this, Prettier visits every enumerable
    // property of every node — including `_syntaxNode`, which drags the
    // traversal into the underlying tree-sitter tree and slows formatting ~40x.
    getVisitorKeys: () => ["children"],
  },
};

// Plugin options
const options: Record<string, SupportOption> = {
  modelicaIndentSize: {
    type: "int",
    category: "Modelica",
    default: 2,
    description: "Number of spaces per indentation level for Modelica code.",
  },
};

const plugin: Plugin<ASTNode> = {
  languages,
  parsers,
  printers,
  options,
};

export default plugin;
export {
  languages,
  parsers,
  printers,
  options,
  usePrettierHTMLFormatter,
  setUsePrettierHTMLFormatter,
};
