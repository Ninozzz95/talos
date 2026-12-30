# Native model provider adapters

Pinned 2026-09-08 in package-lock.json with npm integrity hashes:

| Package | Version | License | Upstream |
| --- | --- | --- | --- |
| ai | 7.0.93 | Apache-2.0 | https://github.com/vercel/ai |
| @ai-sdk/anthropic | 4.0.49 | Apache-2.0 | https://github.com/vercel/ai/tree/main/packages/anthropic |
| @ai-sdk/google | 4.0.64 | Apache-2.0 | https://github.com/vercel/ai/tree/main/packages/google |
| @ai-sdk/openai | 4.0.61 | Apache-2.0 | https://github.com/vercel/ai/tree/main/packages/openai |
| zod | 4.5.4 | MIT | https://github.com/colinhacks/zod |

Original LICENSE files are shipped by the installed npm distributions. Preserve
those files when redistributing the application and its dependencies. TALOS
uses the SDK as a transport adapter; execution policy, tools, checkpoints and
the agent loop remain owned by TALOS. The adapter does not use AI Gateway.

Upgrade gate: native-provider-adapter.test.mjs, model-destination.test.mjs,
kernel tests, full affected backend suite and real multi-turn composer tests
with images and a file tool for each direct provider. Verify exact Node support
and npm audit before changing pins. Rollback uses the previous package manifest
and lock with npm ci, together with the corresponding adapter commit. Persisted
image references and conversation originals must not be deleted during rollback.

Audit on this date also reports existing image-size/pptxgenjs findings outside
these new packages. No forced downgrade or unrelated dependency change applied.

## Desktop components, checked on 13 September 2026

The AGPL-3.0-only licence of the TALOS project does not replace the licences of
third-party components. Keep their texts and attributions in the
distribution; the notices of the monorepo are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

| Package / component | Version | Licence | Upstream source of the licence |
| --- | --- | --- | --- |
| Electron | 44.3.0 | MIT | https://github.com/electron/electron/blob/v44.3.0/LICENSE |
| Go standard library/runtime, compiled into `talos-chat-upload.exe` | 1.27.1 | BSD-3-Clause | https://go.dev/dl/ ; exact licence in `native/GO-LICENSE.txt` |
| node-pty | 1.1.0 | MIT | https://github.com/microsoft/node-pty/blob/v1.1.0/LICENSE |
| electron-updater (automatic update of the shell, since 1 October 2026) | 6.8.9 | MIT | https://github.com/electron-userland/electron-builder/blob/master/LICENSE |
| builder-util-runtime, fs-extra, jsonfile, universalify, js-yaml, lazy-val, lodash.escaperegexp, lodash.isequal, tiny-typed-emitter, debug, ms (dependencies of electron-updater) | 9.7.0, 10.1.0, 6.2.1, 2.0.1, 4.3.2, 1.0.5, 4.1.2, 4.5.0, 2.1.0, 4.4.3, 2.1.3 | MIT | texts in the respective `node_modules` of the shell |
| graceful-fs, semver (dependencies of electron-updater) | 4.2.11, 7.8.5 | ISC | texts in the respective `node_modules` of the shell |
| argparse (dependency of js-yaml) | 2.0.1 | Python-2.0 | https://github.com/nodeca/argparse/blob/master/LICENSE |
| sax (dependency of electron-updater) | 1.6.1 | BlueOak-1.0.0 | https://github.com/isaacs/sax-js/blob/main/LICENSE.md |
| llama.cpp, CPU and Vulkan | b10517 (`dc72703fc69698b1ea68ece8d2dd8a96e6a4e1fe`) | MIT | https://github.com/ggml-org/llama.cpp/blob/b10517/LICENSE |
| png-js | 1.1.0 | MIT (text included in the package; field missing from the lock file) | https://github.com/foliojs/png.js/blob/master/LICENSE |
| sqlite-vec, including the optional native packages | 0.1.9 | MIT, the alternative chosen from `MIT OR Apache` | https://github.com/asg017/sqlite-vec/blob/v0.1.9/LICENSE-MIT |
| quickjs-emscripten, quickjs-emscripten-core, @jitl/quickjs-wasmfile-release-sync, @jitl/quickjs-ffi-types, @jitl/quickjs-wasmfile-release-asyncify, @jitl/quickjs-wasmfile-debug-sync, @jitl/quickjs-wasmfile-debug-asyncify (Wasm sandbox of Workflow programs, since 5 November 2026; all seven are installed as dependencies of quickjs-emscripten, only release-sync is used; they contain QuickJS by Fabrice Bellard and Charlie Gordon, MIT) | 0.31.0 | MIT | https://github.com/justjake/quickjs-emscripten/blob/main/LICENSE |
| elkjs (workflow diagram, worker `vendor/elk/elk-worker.min.js`) | 0.12.0 | GPL-3.0-or-later, the alternative chosen from `EPL-2.0 OR GPL-3.0-or-later` | https://github.com/kieler/elkjs/blob/0.12.0/LICENSE.md |
| @xyflow/system (pan, zoom and minimap of the diagram) | 0.0.83 | MIT | https://github.com/xyflow/xyflow/blob/main/packages/system/LICENSE |
| d3-zoom, d3-drag, d3-selection, d3-interpolate, d3-color, d3-dispatch, d3-timer, d3-transition (dependencies of @xyflow/system) | 3.x | ISC | https://github.com/d3/d3-zoom/blob/main/LICENSE |
| d3-ease (dependency of d3-transition) | 3.0.1 | BSD-3-Clause | https://github.com/d3/d3-ease/blob/main/LICENSE |
| Lucide (icon drawings copied into the sprite of `frontend/index.template.html`) | 1.25.0 | ISC | https://github.com/lucide-icons/lucide/blob/main/LICENSE |
| docx-preview (Word document viewer, `lettore-ospite-documento.js`, in the guest page) | 0.4.1 | Apache-2.0 | https://github.com/VolodymyrBaydalka/docxjs/blob/master/LICENSE |
| DOMPurify (cleaning of the HTML of documents) | 3.4.16 | Apache-2.0, the alternative chosen from `MPL-2.0 OR Apache-2.0` | https://github.com/cure53/DOMPurify/blob/main/LICENSE |
| pptx-viewer-core (presentation model, `lettore-ospite-presentazione.js`, in the guest page) | 4.6.0 | Apache-2.0, with NOTICE | https://github.com/ChristopherVR/pptx-viewer/tree/main/packages/core |
| mtx-decompressor (included in pptx-viewer-core) | 1.6.0 | MPL-2.0 | https://github.com/ChristopherVR/mtx-decompressor (the NOTICE also names pptx-viewer/packages/mtx-decompressor) |
| emf-converter (included in pptx-viewer-core) | 3.5.1 | Apache-2.0 | https://github.com/ChristopherVR/emf-converter |
| JSZip (OOXML archives) | 3.10.2 | MIT, the alternative chosen from `MIT OR GPL-3.0-or-later` | https://github.com/Stuk/jszip/blob/main/LICENSE.markdown |
| pako (dependency of pptx-viewer-core) | 1.0.11 | MIT AND Zlib | https://github.com/nodeca/pako/blob/1.0.11/LICENSE |
| SheetJS Community Edition (`xlsx`, spreadsheets, `lettore-foglio.js`) | 0.20.3 | Apache-2.0 | https://git.sheetjs.com/SheetJS/sheetjs |
| fast-xml-parser, fast-xml-builder, strnum, anynum, is-unsafe, xml-naming, path-expression-matcher, @nodable/entities (inside pptx-viewer-core) | 5.11.1, 1.3.1, 2.4.2, 1.0.1, 2.0.2, 0.3.0, 1.6.2, 3.0.0 | MIT | https://github.com/NaturalIntelligence/fast-xml-parser/blob/master/LICENSE |
| UTIF (TIFF images, inside pptx-viewer-core) | 3.1.0 | MIT | https://github.com/photopea/UTIF.js/blob/master/LICENSE |

- Electron: copyright of the Electron contributors and of GitHub Inc. (2013–2020).
  The text is included in the npm package and in the Electron distribution as
  `LICENSE`; also keep `LICENSES.chromium.html`, which documents Chromium
  and the other dependencies of the binary. The MIT label of Electron alone does not replace them.
- node-pty: keep `node_modules/node-pty/LICENSE` in full, including
  the attributions to Christopher Jeffrey (2012–2015), Daniel Imms (2016) and
  Microsoft Corporation and all the other notices contained in the file.
- llama.cpp: copyright 2023–2026 The ggml authors; copy included in
  [desktop/assets/llama-LICENSE.txt](desktop/assets/llama-LICENSE.txt).
  Also keep the notices and the DLLs of the verified CPU/Vulkan archives.
- png-js: copyright 2017 Devon Govett, MIT in `node_modules/png-js/LICENSE`.
- sqlite-vec: copyright 2024 Alex Garcia. The metadata `MIT OR Apache` is not
  a valid SPDX expression; the MIT choice is documented without changing the lock file.
- elkjs (graph refactor, 26 September 2026): author of the npm package Ulf Rüegg
  (`package.json`). The package is dual-licensed (`EPL-2.0 OR GPL-3.0-or-later`,
  the SPDX expression of its `package.json`); for distribution with TALOS
  (AGPL-3.0-only) the GPL-3.0-or-later alternative applies, compatible with the AGPL-3.0
  (GPLv3 §13). The package includes only the EPL-2.0 text (`node_modules/elkjs/LICENSE.md`),
  which the build copies next to the worker as `vendor/elk/LICENSE-elkjs`.
- @xyflow/system: copyright 2019-2025 webkid GmbH, MIT; the build copies its
  text to `vendor/xyflow/LICENSE-system`. The d3 modules it brings along are
  copyright Mike Bostock (ISC; d3-ease BSD-3-Clause): their texts are in the
  respective packages in `node_modules`.
- Lucide: «ISC License. Copyright (c) 2026 Lucide Icons and Contributors. Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.» Some Lucide drawings derive from Feather: «The MIT License (MIT). Copyright (c) 2013-present Cole Bemis. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.»
- File viewer (26 September 2026): the three Office renderers are minified bundles
  without licence comments, so the build copies the texts to `vendor/lettore/`
  (`LICENSE-docx-preview`, `LICENSE-dompurify`, `LICENSE-pptx-viewer-core`,
  `LICENSE-mtx-decompressor`, `LICENSE-emf-converter`, `LICENSE-jszip`,
  `LICENSE-pako`, `LICENSE-xlsx`) and keeps the NOTICE of pptx-viewer-core
  (`NOTICE-pptx-viewer-core`, Apache-2.0 §4(d): «Copyright (c) 2025-present
  pptx-viewer contributors»). Authors from the `package.json` files: docx-preview
  Volodymyr Baydalka; DOMPurify Mario Heiderich, Cure53; pptx-viewer-core,
  mtx-decompressor and emf-converter ChristopherVR; JSZip Stuart Knightley;
  xlsx SheetJS. mtx-decompressor is a port of libeot (Brennan T. Vincent,
  MPL-2.0): the source remains available at the address in the table, as
  the NOTICE says (MPL-2.0 §3.2(a)); no file carries the «Incompatible
  With Secondary Licenses» notice (Exhibit B), checked on 26 September 2026.
  The MIT packages that pptx-viewer-core brings into the bundle (list measured on
  the esbuild metafile on 26 September 2026) have their text copied next to it
  (`LICENSE-<package>`): copyright Natural Intelligence (anynum,
  fast-xml-builder, is-unsafe, strnum, xml-naming), Amit Kumar Gupta
  (fast-xml-parser), Photopea (utif), path-expression-matcher (2024, no
  holder named in the text). @nodable/entities (author Amit Gupta, MIT from its
  `package.json`) carries no licence file in the package: the attribution
  is here.

## Direct dependencies of the local server, checked on 29 December 2026

Version, licence and holder are read from the `package.json` and the licence file of each installed package.

| Package | Version | License | Upstream |
|---|---:|---|---|
| @modelcontextprotocol/client | 2.0.0 | MIT in `package.json`; its LICENSE also names Apache-2.0 (see below) | https://github.com/modelcontextprotocol/typescript-sdk |
| @napi-rs/keyring | 1.3.0 | MIT | https://github.com/Brooooooklyn/keyring-node |
| @vscode/ripgrep (with the `rg.exe` of `@vscode/ripgrep-win32-x64`) | 1.18.0 | MIT | https://github.com/microsoft/vscode-ripgrep |
| canonicalize | 5.1.0 | Apache-2.0 | https://github.com/erdtman/canonicalize |
| croner | 10.0.1 | MIT | https://github.com/hexagon/croner |
| docx | 9.5.1 | MIT | https://github.com/dolanmiu/docx |
| eld | 2.1.0 | Apache-2.0 | https://github.com/nitotm/efficient-language-detector-js |
| eventsource-parser | 4.1.0 | MIT | https://github.com/rexxars/eventsource-parser |
| iconv-lite | 0.7.3 | MIT | https://github.com/pillarjs/iconv-lite |
| jszip | 3.10.1 | MIT, the alternative chosen from `MIT OR GPL-3.0-or-later` | https://github.com/Stuk/jszip |
| markdown-it | 14.3.0 | MIT | https://github.com/markdown-it/markdown-it |
| pdf-lib | 1.17.1 | MIT | https://github.com/Hopding/pdf-lib |
| pdfjs-dist | 6.3.289 | Apache-2.0 | https://github.com/mozilla/pdf.js |
| pdfmake | 0.3.11 | MIT | https://github.com/bpampuch/pdfmake |
| pptxgenjs | 4.0.1 | MIT | https://github.com/gitbrent/PptxGenJS |
| qrcode-generator | 2.0.4 | MIT | https://github.com/kazuhikoarase/qrcode-generator |
| unicode-segmenter | 0.15.0 | MIT | https://github.com/cometkim/unicode-segmenter |
| web-push | 3.6.7 | MPL-2.0 | https://github.com/web-push-libs/web-push |
| ws | 8.21.3 | MIT | https://github.com/websockets/ws |

- Copyright lines of the MIT packages: @napi-rs/keyring (c) 2020 N-API for Rust;
  @vscode/ripgrep (c) Microsoft Corporation; croner (c) 2015-2021 Hexagon;
  docx (c) 2016 Dolan; eventsource-parser (c) 2026 Espen Hovlandsdal;
  iconv-lite (c) 2011 Alexander Shtuchkin; jszip (c) 2009-2016 Stuart Knightley,
  David Duponchel, Franz Buchinger, António Afonso; markdown-it (c) 2014 Vitaly
  Puzrin, Alex Kocharin; pdf-lib (c) 2019 Andrew Dillon; pdfmake (c) 2014-2015
  bpampuch; pptxgenjs (c) 2015-2022 Brent Ely; unicode-segmenter (c) 2024
  Hyeseong Kim; ws (c) 2011 Einar Otto Stangvik, 2013 Arnout Kazemier and
  contributors, 2016 Luigi Pinca and contributors.
- @modelcontextprotocol/client: copyright (c) 2024-2025 Model Context Protocol
  a Series of LF Projects, LLC. Its LICENSE says that the project is moving from
  MIT to Apache-2.0: new code is under Apache-2.0, the contributions not yet
  relicensed stay under MIT. Keep its LICENSE in full.
- eld: copyright 2023 Nito T.M. canonicalize: its LICENSE names no holder; the
  contributors in `package.json` are Samuel Erdtman and Anders Rundgren.
- pdfjs-dist: its LICENSE names no holder; `build/pdf.mjs` says «Copyright 2024
  Mozilla Foundation». Also keep the licence files in its `cmaps`, `iccs`,
  `standard_fonts` and `wasm` folders.
- qrcode-generator: copyright (c) 2009 Kazuhiko Arase, from the header of
  `dist/qrcode.mjs`. The package carries no licence file: the attribution is here.
- web-push: copyright 2015 Marco Castelluccio, MPL-2.0. The source remains
  available at the address in the table (MPL-2.0 §3.2(a)).

The audit of the four lock files (backend, frontend, desktop, context-engine) includes
development dependencies and optional platforms, not only the installed Windows
product. No occurrence of SSPL, BUSL, CC-BY-NC or Elastic was found.
MPL-2.0 requires respecting the obligations on the covered files and checking
that no notice of incompatibility with secondary licenses has been applied;
the notice template in the appendix of the MPL is not by itself such a declaration.
