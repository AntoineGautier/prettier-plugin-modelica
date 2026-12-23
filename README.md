# prettier-plugin-modelica

[![npm version](https://img.shields.io/npm/v/prettier-plugin-modelica.svg)](https://www.npmjs.com/package/prettier-plugin-modelica)

A [Prettier](https://prettier.io/) plugin for formatting Modelica code.

Uses the [tree-sitter-modelica](https://github.com/OpenModelica/tree-sitter-modelica) grammar for parsing, which generates an abstract syntax tree (AST) that Prettier then formats back into consistently styled source code.

HTML documentation is formatted using Prettier's built-in HTML formatter.
As in the Modelica Language Specification (section 18.5.1), a string is HTML only if it is the value of `info` or `revisions` in the `Documentation` annotation and starts with `<html>` or `<HTML>`; every other string is left as is.
A documentation string whose HTML cannot be parsed is left as is, with a warning, and the rest of the file is formatted.
Certain tags are excluded from formatting to preserve their original integration into the document:
see `DEFAULT_PRESERVED_TAGS` in [src/print/html-embed-formatter.ts](src/print/html-embed-formatter.ts).

## Installation

From [npm](https://www.npmjs.com/package/prettier-plugin-modelica):

```bash
npm install --save-dev prettier-plugin-modelica prettier
```

From source (for contributing or testing unreleased changes):

```bash
git clone https://github.com/AntoineGautier/prettier-plugin-modelica.git
cd prettier-plugin-modelica
git submodule update --init
npm run setup
npm install && npm run build
```

## Usage

> [!NOTE]
> The examples below use `--plugin prettier-plugin-modelica` and `npx modelica-format`, which apply
> when installed from npm. If you built from source instead, use `--plugin ./dist/index.js` and
> `npm run format -- path/to/file.mo`.

### Format a file (preview to stdout)

```bash
# Directly with prettier
prettier --plugin prettier-plugin-modelica path/to/file.mo
# CLI equivalent
npx modelica-format path/to/file.mo
```

### Format and write back to the same file

```bash
# Directly with prettier
prettier --plugin prettier-plugin-modelica path/to/file.mo --write
# CLI equivalent
npx modelica-format path/to/file.mo --write
```

### Format and save to a different file

```bash
# Directly with prettier
prettier --plugin prettier-plugin-modelica path/to/file.mo > formatted.mo
# CLI equivalent
npx modelica-format path/to/file.mo -o formatted.mo
```

### Configuration

Both Prettier and the CLI read the [Prettier configuration](https://prettier.io/docs/configuration)
(`.prettierrc`, `.editorconfig`, ...) that applies to the file. The plugin has no options of its own:
use Prettier's `printWidth`, `tabWidth` and `useTabs`, which also apply to HTML documentation.

To disable the formatting of HTML documentation, set `"embeddedLanguageFormatting": "off"`:
the HTML is left as is, and the Modelica code is still formatted.

### Files with syntax errors

A file that does not parse is not formatted: both Prettier and the CLI report the location of
the first syntax error and leave the file untouched.

```text
SyntaxError: Syntax error near "=" (3:7)
  1 | model M
  2 | equation
> 3 |   x = = 1;
    |       ^
  4 | end M;
```

### Check correctness (the formatter doesn't break code)

```bash
npx modelica-format path/to/file.mo --check
```

The formatted output must parse, and have the same code tokens and the same comments as the
original. A comment may move past a token, and the layout of block comments may change.
The contents of HTML documentation are not checked: Prettier's HTML formatter rewrites them.

> [!TIP]
> The `--check` option can be combined with `--write` or `--output` options.
> If the correctness check fails, the formatting will not produce any output.

### Print the syntax tree (from source only)

```bash
npm run parse -- path/to/file.mo
# Only the nodes that overlap lines 10 to 20
npm run parse -- path/to/file.mo --start 10 --end 20
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for commit message conventions and the release process.

## License

This project is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**.

See the [LICENSE](LICENSE) file for the full license text and copyright notice.

The package includes a compiled copy of the [tree-sitter-modelica](https://github.com/OpenModelica/tree-sitter-modelica) grammar, used under the AGPL v3, which is why this project is under the same license:

- Copyright (c) 1998-CurrentYear, Open Source Modelica Consortium (OSMC)
- Copyright (C) 2022 Perpetual Labs, Ltd.
