/**
 * Preparation and post-processing of the HTML documentation that embedHTML
 * (printer.ts) formats with Prettier's HTML parser
 */

// Tags are extracted in this order. Nesting in any order is supported: a
// preserved tag around one extracted earlier holds its placeholder, and
// blocks are restored in reverse order of extraction.
const DEFAULT_PRESERVED_TAGS = ["pre", "a", "code", "font"];

/**
 * Build a regex matching a preserved block: an opening tag with any
 * attributes, its (lazy) content, and the matching closing tag.
 *
 * The `(?=[\s>])` lookahead forces the whole tag name to match, so a short
 * preserved tag such as `<a>` cannot prefix-match a longer tag like
 * `<address>`.
 *
 * The `(?<!\/)` lookbehind excludes self-closed tags such as `<a name="x"/>`:
 * they have no content, and the next closing tag belongs to another element.
 */
function buildPreservedTagPattern(tag: string): RegExp {
  return new RegExp(`<${tag}(?=[\\s>])([^>]*)(?<!\\/)>(.*?)<\\/${tag}>`, "gis");
}

interface PreservedBlock {
  tag: string;
  placeholder: string;
  content: string;
}

/**
 * Prepare HTML for Prettier formatting
 * Extracts preserved blocks and de-escapes quotes
 * @param html - The HTML string, as written in the Modelica string literal
 * @param tabWidth - Width of one indentation level
 * @param preservedTags - Tags whose content Prettier must not format
 */
export function prepareHTMLForPrettier(
  html: string,
  tabWidth: number,
  preservedTags: string[] = DEFAULT_PRESERVED_TAGS,
): { processedHtml: string; preservedBlocks: PreservedBlock[] } {
  // 1. Extract preserved blocks
  const { processedHtml, preservedBlocks } = extractPreservedBlocks(
    html,
    tabWidth,
    preservedTags,
  );

  // 2. De-escape quotes for Prettier
  const unescaped = deescapeQuotes(processedHtml);

  return { processedHtml: unescaped, preservedBlocks };
}

/**
 * Post-process HTML after Prettier formatting
 * Removes base indent, re-escapes quotes and restores preserved blocks
 * @param html - The formatted HTML string
 * @param preservedBlocks - Blocks that were preserved during formatting
 * @param indentUnit - One indentation level, as used by Prettier to format the HTML
 * @param trimIndent - Whether to trim the base indent (true for top-level, false for nested in named_element)
 */
export function postProcessHTMLFromPrettier(
  html: string,
  preservedBlocks: PreservedBlock[],
  indentUnit: string,
  trimIndent: boolean,
): string {
  // 1. Remove Prettier's base indent from each line (only for top-level annotations)
  const trimmedIndent = trimIndent ? trimBaseIndent(html, indentUnit) : html;

  // 2. Move closing </html> to end of previous line (keep it attached to quote)
  // Only strip indent before </html> for top-level annotations
  const htmlFixed = attachClosingHtmlTag(
    trimmedIndent,
    trimIndent ? "" : indentUnit,
  );

  // 3. Re-escape quotes
  const reescaped = reescapeQuotes(htmlFixed);

  // 4. Restore preserved blocks. The white-space of <pre> is rendered: its
  // blocks, which are extracted first, are restored after the links are laid
  // out so that the ones they contain are left as is.
  const isPre = (block: PreservedBlock) => block.tag === "pre";
  const restored = restorePreservedBlocks(
    reescaped,
    preservedBlocks.filter((block) => !isPre(block)),
  );
  return restorePreservedBlocks(
    formatAnchorTags(restored, indentUnit),
    preservedBlocks.filter(isPre),
  );
}

/**
 * Normalize closing </html> tag.
 * Prettier puts </html> on its own line with varying indent, and adds trailing newline.
 * @param html - The HTML string
 * @param indent - The indent to put before </html>
 */
function attachClosingHtmlTag(html: string, indent: string): string {
  let result = html.replace(/\n\s*<\/html>/i, `\n${indent}</html>`);

  // Remove trailing newline/whitespace after </html>
  result = result.replace(/<\/html>\s*$/i, "</html>");

  return result;
}

/**
 * Lay out the anchor tags:
 * - Newline before the first <a of a line if preceded by non-empty content and
 *   whitespace (preserving indent). Without whitespace, as in `(<a`, a newline
 *   would add a space to the rendered text.
 * - Lines of a link after the first one indented by one level
 */
function formatAnchorTags(html: string, indentUnit: string): string {
  const separated = html.replace(
    /^([^\S\n]*)(\S.*?)[^\S\n]+(?=<a\s)/gm,
    "$1$2\n$1",
  );

  return separated.replace(
    buildPreservedTagPattern("a"),
    (link, _attributes, _content, offset: number) => {
      const line = separated.slice(separated.lastIndexOf("\n", offset - 1) + 1);
      const indent = /^\s*/.exec(line)![0];
      return link.replace(/\n[^\S\n]*(?=\S)/g, `\n${indent}${indentUnit}`);
    },
  );
}

/**
 * Remove one indentation level from each line of HTML content
 * Prettier adds a base indentation that we want to remove
 */
function trimBaseIndent(html: string, indentUnit: string): string {
  const lines = html.split("\n");
  const trimmedLines = lines.map((line) => {
    if (line.startsWith(indentUnit)) {
      return line.slice(indentUnit.length);
    }
    return line;
  });
  return trimmedLines.join("\n");
}

/**
 * Generate a placeholder of exact same length as the match, preserving newlines.
 * Uses PSBL as the root marker with different start (___) and end (###) markers.
 * This ensures placeholders are unambiguous even when contiguous or separated by newlines.
 * For short matches, may slightly exceed the match length to fit the marker.
 * The prefix ___PSBL{index}_ is always kept intact (never split by newlines).
 */
function generatePlaceholder(match: string, blockIndex: number): string {
  const targetLength = match.length;
  const indexStr = blockIndex.toString();
  const prefix = `___PSBL${indexStr}_`;
  const suffix = "###";
  const minLength = prefix.length + suffix.length;

  // Count newlines and their positions in the original match
  const newlinePositions: number[] = [];
  for (let i = 0; i < match.length; i++) {
    if (match[i] === "\n") {
      newlinePositions.push(i);
    }
  }

  if (newlinePositions.length === 0) {
    // No newlines - simple case
    if (targetLength <= minLength) {
      // Short match - allow slightly exceeding length
      return prefix + suffix;
    }
    // Pad with underscores to match length
    const padding = "_".repeat(targetLength - minLength);
    return prefix + padding + suffix;
  }

  // Has newlines - preserve their positions but keep prefix/suffix intact
  // Shift newlines that would fall within prefix or suffix
  const safeNewlinePositions = newlinePositions.filter(
    (pos) => pos >= prefix.length && pos < targetLength - suffix.length,
  );

  // Build the placeholder
  const chars: string[] = [];

  // Add prefix first
  for (let i = 0; i < prefix.length && i < targetLength; i++) {
    chars.push(prefix[i]);
  }

  // Add middle section with preserved newlines
  const middleStart = prefix.length;
  const middleEnd = targetLength - suffix.length;

  for (let i = middleStart; i < middleEnd; i++) {
    if (safeNewlinePositions.includes(i)) {
      chars.push("\n");
    } else {
      chars.push("_");
    }
  }

  // Add suffix
  for (let i = 0; i < suffix.length; i++) {
    chars.push(suffix[i]);
  }

  return chars.join("");
}

/**
 * Extract preserved blocks and replace with placeholders
 * Preserved blocks (like <pre>, <code>, <a>) won't be formatted by Prettier
 * Placeholders maintain the length and newline positions of the printed block
 */
function extractPreservedBlocks(
  html: string,
  tabWidth: number,
  preservedTags: string[],
): { processedHtml: string; preservedBlocks: PreservedBlock[] } {
  const preservedBlocks: PreservedBlock[] = [];
  let processedHtml = html;
  let blockIndex = 0;
  const lineStart = "\n" + " ".repeat(tabWidth);

  for (const tag of preservedTags) {
    // Match opening tag with any attributes, content, and closing tag
    const pattern = buildPreservedTagPattern(tag);
    processedHtml = processedHtml.replace(pattern, (match) => {
      // formatAnchorTags indents the lines of a link: measure them with that
      // indent instead of the one in the source, which would make the layout
      // depend on it (and a second pass differ from the first one)
      const measured =
        tag === "a" ? match.replace(/\n\s*/g, lineStart) : match;
      const placeholder = generatePlaceholder(measured, blockIndex);
      preservedBlocks.push({ tag, placeholder, content: match });
      blockIndex++;
      return placeholder;
    });
  }

  return { processedHtml, preservedBlocks };
}

/**
 * Restore preserved blocks by replacing placeholders with original content
 * Uses regex to match placeholders that may have been reformatted (whitespace changes)
 *
 * Blocks are restored in reverse order of extraction: a block extracted later
 * may contain the placeholder of a block extracted earlier (e.g. `<font>`
 * around `<code>`), which only appears once the outer block is restored.
 * The content is inserted through a function replacer so that `$` sequences
 * in it are not interpreted as replacement patterns.
 */
function restorePreservedBlocks(
  html: string,
  preservedBlocks: PreservedBlock[],
): string {
  let result = html;
  for (const block of [...preservedBlocks].reverse()) {
    // Extract the index from the placeholder to build a flexible regex
    // Placeholder format: ___PSBL{index}_ followed by underscores/newlines and ending with ###
    const indexMatch = block.placeholder.match(/___PSBL(\d+)_/);
    if (indexMatch) {
      const index = indexMatch[1];
      // Match ___PSBL{index}_ followed by underscores/whitespace, ending with ###
      // The ### suffix is unique and won't be confused with the ___ prefix of another placeholder
      // Include \s to handle cases where Prettier replaces newlines with spaces
      const pattern = new RegExp(`___PSBL${index}_[_\\s]*###`, "g");
      result = result.replace(pattern, () => block.content);
    } else {
      // Fallback to exact match
      result = result.replace(block.placeholder, () => block.content);
    }
  }
  return result;
}

/**
 * De-escape quotes in HTML content
 * Converts \" to " so Prettier can parse HTML properly
 */
function deescapeQuotes(html: string): string {
  return html.replace(/\\"/g, '"');
}

/**
 * Re-escape quotes in HTML content
 * Converts " back to \" for Modelica string literal
 */
function reescapeQuotes(html: string): string {
  return html.replace(/"/g, '\\"');
}
