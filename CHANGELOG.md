# Changelog

## [0.2.0](https://github.com/AntoineGautier/prettier-plugin-modelica/compare/v0.1.3...v0.2.0) (2026-12-22)

### ⚠ BREAKING CHANGES

* drop Node 20 support ([#11](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/11))
* the layout of the `Documentation` annotation changes in most
  files that are already formatted. Only white-space outside the strings is
  affected.
* the package no longer exports `options`,
  `usePrettierHTMLFormatter` and `setUsePrettierHTMLFormatter`, and
  `modelica-format` now follows the Prettier configuration of the project.

* drop Node 20 support ([#11](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/11)) ([39a9bca](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/39a9bcaf73cc7ef1afc39df7ae878b726176dede)), closes [#3](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/3) [#4](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/4)

### Bug Fixes

* compare tokens and comments in the correctness check ([#47](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/47)) ([862b9c4](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/862b9c4f233acabcf2bdf7f12d98ba5dc7bc9c79)), closes [#16](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/16)
* detect HTML documentation per the specification ([#30](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/30)) ([26f83d0](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/26f83d009cc0fc34a57b50e861220b3454d38c2a)), closes [#18](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/18)
* detect the annotation context at any nesting depth ([#33](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/33)) ([adec316](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/adec316bf6d6a66f8db5bcf4138beedc3fff946b)), closes [#21](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/21)
* format HTML documentation with links in one pass ([#44](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/44)) ([23a0329](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/23a0329ee9c04f67f2549a2128027a367fb8399e)), closes [#40](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/40)
* free parse trees to stop the WASM memory leak ([#31](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/31)) ([6b9076c](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/6b9076c3409da0983387cc3e65590917e3099630)), closes [#19](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/19)
* honor Prettier options in the CLI and in HTML documentation ([#32](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/32)), closes [#20](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/20)
* keep a comment before a leading `protected` on its own line ([#45](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/45)) ([9474a41](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/9474a41d2ca6d162d7e37bbdb10afb893fbaeb47)), closes [#43](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/43)
* keep comments from swallowing or dropping code ([#26](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/26)) ([42d4c8d](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/42d4c8dfcb66f08eb05de08e6759e1c3e5941a51)), closes [#12](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/12)
* keep tokens of valid constructs when printing ([#28](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/28)) ([92547d3](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/92547d34aa59b117501263ef29c305fbc106048b)), closes [#14](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/14)
* leave the links inside `<pre>` as written ([#46](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/46)) ([149665c](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/149665c0f2b3a291737d90ad265f50dc5e31b7fc)), closes [#42](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/42)
* measure HTML documentation line by line ([#35](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/35)) ([5d40185](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/5d4018552e8018b9fa1fb0aa176d5470a956bde9)), closes [#26](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/26) [#22](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/22)
* measure strings that contain newlines line by line ([#34](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/34)) ([3554d40](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/3554d408b4a0e9f5a6a9007308b16f4e338c2a54)), closes [#26](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/26) [#22](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/22)
* only treat the primitives of the specification as graphical ([#39](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/39)) ([53bdacc](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/53bdacc5d615a7d70a076403385600f3a756629f)), closes [#38](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/38)
* read the syntax tree by grammar field in the printers ([#36](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/36)) ([f89c636](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/f89c636292c2c08f42056c1218c58368ab35c47f)), closes [#23](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/23)
* refuse to format files with syntax errors ([#27](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/27)) ([3b8dca5](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/3b8dca5c6ebdd806d7369cef99bbde345937a12b)), closes [#13](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/13)
* restore nested preserved HTML tags and keep `$` sequences ([#29](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/29)) ([3aaac0e](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/3aaac0ef984e01e3975386cbca47c26d8ee8d980)), closes [#15](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/15)

## [0.1.3](https://github.com/AntoineGautier/prettier-plugin-modelica/compare/v0.1.2...v0.1.3) (2026-11-16)

### Bug Fixes

* preserve leading dot in global-scope names ([#10](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/10)) ([b189b4f](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/b189b4faea420ca59554b617d7eb5d65e6c36e30))

## [0.1.2](https://github.com/AntoineGautier/prettier-plugin-modelica/compare/v0.1.1...v0.1.2) (2026-10-02)

### Bug Fixes

* indent annotation after extends statement ([#8](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/8)) ([3ee7199](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/3ee7199dd1923f683e58cf096b2da83414f1209d))

## [0.1.1](https://github.com/AntoineGautier/prettier-plugin-modelica/compare/v0.1.0...v0.1.1) (2026-09-11)

### Bug Fixes

* preserved HTML tags no longer prefix-match longer tag names ([#4](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/4)) ([f8f317c](https://github.com/AntoineGautier/prettier-plugin-modelica/commit/f8f317c76ede39672be0614150b16a11ac2a2342)), closes [#2](https://github.com/AntoineGautier/prettier-plugin-modelica/issues/2)

## 0.1.0 (2026-08-19)

Initial public release: a Prettier plugin that formats Modelica source files using the [tree-sitter-modelica](https://github.com/OpenModelica/tree-sitter-modelica) grammar, with HTML annotations formatted via Prettier's built-in HTML formatter.
