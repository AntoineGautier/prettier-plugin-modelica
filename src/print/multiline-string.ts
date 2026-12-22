/**
 * Layout of strings that contain newlines
 *
 * A newline is a character of the string (MLS 3.7 section 2.4.4 Strings), so
 * the string is printed as is. Only the layout around it is decided here: a
 * group stays on one line, apart from the newlines of its strings, if each of
 * the resulting lines fits. The text of the strings does not count: breaking
 * the group only helps a line that holds one of its possible line breaks.
 *
 * Prettier checks the first of these lines (its fit check stops at the first
 * line break), breakOverflowingGroups checks the others.
 */

import type { Doc, doc } from "prettier";
import { util } from "prettier";
import { builders, group, join } from "./utils.js";

/**
 * Format the text of a string, with its newlines as line breaks that neither
 * indent the next line nor break the enclosing groups (which `literalline`
 * does)
 */
export function formatString(text: string): Doc {
  if (!text.includes("\n")) {
    return text;
  }
  // A pending `//` comment is written at the next line break: the boundary
  // writes it in front of the string instead of inside it.
  return [
    builders.lineSuffixBoundary,
    join(builders.literallineWithoutBreakParent, text.split("\n")),
  ];
}

/** Line, or part of a line, of a doc printed flat */
interface Segment {
  width: number;
  /** True if it holds a possible line break */
  breakable: boolean;
}

/** Lines of a doc printed flat */
interface FlatLines {
  /** Up to the first line break */
  first: Segment;
  /** After the last line break; undefined if there is none */
  last?: Segment;
  /** Width of the widest breakable line between these two */
  widest: number;
}

/** The type definitions of Prettier omit the contents of indentIfBreak */
const contentsOf = (d: Doc): Doc => (d as { contents: Doc }).contents;

const text = (width: number): FlatLines => ({
  first: { width, breakable: false },
  widest: 0,
});

const joinSegments = (a: Segment, b: Segment): Segment => ({
  width: a.width + b.width,
  breakable: a.breakable || b.breakable,
});

function concat(a: FlatLines, b: FlatLines): FlatLines {
  if (!a.last) {
    return { ...b, first: joinSegments(a.first, b.first) };
  }
  const joined = joinSegments(a.last, b.first);
  if (!b.last) {
    return { ...a, last: joined };
  }
  return {
    first: a.first,
    last: b.last,
    widest: Math.max(a.widest, joined.breakable ? joined.width : 0, b.widest),
  };
}

/**
 * Break the groups that would print a line wider than `printWidth` after a
 * newline of a string. A string starts these lines at the first column, so
 * their width does not depend on where the group is printed.
 */
export function breakOverflowingGroups(root: Doc, printWidth: number): void {
  const measured = new Map<Doc, FlatLines>();

  const measure = (d: Doc): FlatLines => {
    if (typeof d === "string") {
      return text(util.getStringWidth(d));
    }
    let lines = measured.get(d);
    if (!lines) {
      lines = measureParts(d);
      measured.set(d, lines);
    }
    return lines;
  };

  const measureParts = (d: Exclude<Doc, string>): FlatLines => {
    if (Array.isArray(d)) {
      return d.map(measure).reduce(concat, text(0));
    }
    switch (d.type) {
      case "fill":
        return d.parts.map(measure).reduce(concat, text(0));
      case "group":
      case "indent":
      case "indent-if-break":
        return measure(contentsOf(d));
      case "if-break":
        return measure(d.flatContents);
      case "line":
        if (d.hard) {
          // The line after a hardline is indented, i.e. depends on the
          // position: it is left to Prettier's fit checks
          const width = d.literal ? 0 : -Infinity;
          return { ...text(0), last: { width, breakable: false } };
        }
        return { first: { width: d.soft ? 0 : 1, breakable: true }, widest: 0 };
      default:
        // Comments (line-suffix) and docs without any text. The printers do
        // not use the other docs that have contents (align, label).
        return text(0);
    }
  };

  // Smallest width of the text glued to the end of each group: a group that
  // is part of several layouts (conditionalGroup) is only broken if it
  // overflows in all of them
  const groups = new Map<doc.builders.Group, number>();
  const visited = new Map<Doc, Map<number, number>>();

  // `after` is the width of the text between the end of `d` and the next
  // possible line break. Returns the same width measured from the start.
  const visit = (d: Doc, after: number): number => {
    if (typeof d === "string") {
      return measure(d).first.width + after;
    }
    let results = visited.get(d);
    if (!results) {
      visited.set(d, (results = new Map()));
    }
    let result = results.get(after);
    if (result === undefined) {
      result = visitParts(d, after);
      results.set(after, result);
    }
    return result;
  };

  const visitParts = (d: Exclude<Doc, string>, after: number): number => {
    if (Array.isArray(d)) {
      return d.reduceRight<number>((width, part) => visit(part, width), after);
    }
    switch (d.type) {
      case "fill":
        breakSeparators(d.parts);
        return visit(d.parts, after);
      case "group":
        groups.set(d, Math.min(groups.get(d) ?? Infinity, after));
        d.expandedStates?.forEach((state) => visit(state, after));
        return visit(d.contents, after);
      case "indent":
      case "indent-if-break":
        return visit(contentsOf(d), after);
      case "if-break":
        return Math.min(
          visit(d.breakContents, after),
          visit(d.flatContents, after),
        );
      case "line":
        return 0;
      default:
        return after;
    }
  };

  // A fill breaks a separator if the items around it do not fit on one line,
  // which it only checks up to the first line break as well
  const breakSeparators = (parts: Doc[]): void => {
    for (let i = 1; i < parts.length - 1; i += 2) {
      const { last } = measure(parts[i - 1]);
      const next =
        measure(parts[i]).first.width + measure(parts[i + 1]).first.width;
      if (last && last.width + next > printWidth) {
        parts[i] = group(parts[i], { shouldBreak: true });
      }
    }
  };

  visit(root, 0);
  for (const [candidate, after] of groups) {
    const { last, widest } = measure(candidate.contents);
    if (
      widest > printWidth ||
      (last?.breakable && last.width + after > printWidth)
    ) {
      candidate.break = true;
    }
  }
}
