/**
 * Prettier printer for Modelica AST
 * Entry point that delegates to modular print handlers
 */

import type { AstPath, Doc } from "prettier";
import type { ASTNode } from "./parser.js";
import {
  prepareHTMLForPrettier,
  postProcessHTMLFromPrettier,
} from "./print/html-embed-formatter.js";
import { formatString } from "./print/multiline-string.js";
import { isDocumentationHTML, isInsideNamedElement } from "./print/utils.js";

// Re-export the main print function from the modular structure
export { printModelica } from "./print/index.js";

// Track reported HTML errors to prevent duplication
const reportedHTMLErrors = new Set<string>();

/**
 * Embed function for Prettier HTML formatter integration
 * This allows HTML in Modelica annotations to be formatted using Prettier's built-in HTML parser
 */
export function embedHTML(path: AstPath<ASTNode>, _options: any) {
  // Only HTML documentation (MLS 3.7 section 18.5.1): every other string is
  // printed as is by printString
  if (!isDocumentationHTML(path)) {
    return null;
  }
  const text = path.node.text ?? "";

  // Check if we're inside a named_element (nested annotation) vs top-level class annotation
  const insideNamedElement = isInsideNamedElement(path);

  // Extract string content (remove outer quotes)
  const match = text.match(/^"(.*)"$/s);
  if (!match) {
    return null;
  }

  const htmlContent = match[1];

  // Return an async function that Prettier will call
  return async (
    _textToDoc: (text: string, options: any) => Promise<Doc>,
    _print: (path: AstPath<ASTNode>) => Doc,
    _path: AstPath<ASTNode>,
    opts: any,
  ): Promise<Doc | undefined> => {
    try {
      // Step 1: Prepare HTML (extract preserved blocks, de-escape quotes)
      const { processedHtml, preservedBlocks } = prepareHTMLForPrettier(
        htmlContent,
        opts.tabWidth,
      );

      // Step 2: Format with Prettier's HTML parser
      const prettier = await import("prettier");
      const formattedHtml = await prettier.default.format(processedHtml, {
        parser: "html",
        printWidth: opts.printWidth,
        tabWidth: opts.tabWidth,
        useTabs: opts.useTabs,
        htmlWhitespaceSensitivity: "css",
      });

      // Step 3: Post-process (restore preserved blocks, re-escape quotes)
      // Trim indent only for top-level annotations (NOT inside named_element)
      const finalHtml = postProcessHTMLFromPrettier(
        formattedHtml,
        preservedBlocks,
        opts.useTabs ? "\t" : " ".repeat(opts.tabWidth),
        !insideNamedElement,
      );

      // Step 4: Return as a Doc (string wrapped in quotes)
      return formatString(`"${finalHtml}"`);
    } catch (error) {
      // Malformed HTML: keep this string as written and format the rest of
      // the file. Warn once per distinct error.
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const errorKey = `${htmlContent.substring(0, 100)}:${errorMessage.substring(0, 100)}`;
      if (!reportedHTMLErrors.has(errorKey)) {
        reportedHTMLErrors.add(errorKey);
        console.warn(
          "⚠ HTML documentation left unformatted, it could not be parsed:\n" +
            errorMessage,
        );
      }
      return formatString(text);
    }
  };
}
