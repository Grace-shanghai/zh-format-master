# zh-format-master

> One-click Chinese note formatting for [Obsidian](https://obsidian.md) — clean up text, normalize Markdown, and unify typography without breaking your code blocks or YAML frontmatter.

**中文名：中文格式统一排版** · Plugin ID / Display name: `zh-format-master` · Version: `1.5.11`

A zero-dependency, no-build Obsidian plugin built as a modern, maintained replacement for the long-unmaintained "Enhanced Editing (ZH)" plugin. Drop three files into your vault and enable it — no Node.js, no bundler, no BRAT required.

## Why this plugin

Chinese Markdown notes have formatting problems that generic tools mishandle. This plugin fixes them while solving the three worst flaws of the old plugin and regex-only approaches:

1. **Never corrupts protected content.** Before formatting, YAML frontmatter, fenced code blocks, inline code, math, and links are replaced with placeholders and restored verbatim afterward. Ordinary find-and-replace and the old plugin both rewrite spaces and asterisks inside code.
2. **No multi-cursor text corruption.** Formatting replaces a whole selection or the whole note in one pass instead of injecting characters per cursor, avoiding the known Obsidian 1.6+ multi-cursor bug.
3. **Idempotent, undoable, tested.** Running it twice produces the same result; one `Ctrl+Z` undoes the entire operation; the core engine has 139 automated tests.

## Features (31 commands)

**One-click normalization** — `一键规范化当前笔记` runs the enabled rules below in a safe order, with per-rule toggles in settings.

| Category | Commands |
| --- | --- |
| Text cleanup | Merge broken paragraphs (from PDF copy-paste), fix broken syntax (`1。列表` → `1. 列表`, `【文字】(url)` → `[文字](url)`), trim trailing spaces, collapse consecutive blank lines, add blank lines around blocks, ensure final newline, batch remove / insert blank lines |
| Markdown normalization | Unify unordered list markers (`*`, `+`, `•`, `●`, `·` → `-`), renumber ordered lists, fix missing space after `#`, fix skipped heading levels, shift heading levels up / down, align table columns by CJK display width (2 cells per Chinese character; supports center / right alignment) |
| Chinese typography | Add spacing between CJK and Latin / digits, remove stray spaces around full-width punctuation, conservatively convert English punctuation to Chinese (only when adjacent to CJK, or at the end of a line containing CJK; off by default), strip Markdown syntax while preserving code / math content, copy plain text without syntax to clipboard |
| Structure (optional) | Detect `第X回/章/节/卷…`, `第X讲/编/辑`, `一、/1、`, `（一）`, `1.1/2.3.1`, `上卷/卷一`, ancient `……第X` titles, and common unnumbered sections (`序章`, `楔子`, `尾声`, `番外`, `后记`, `附录`, …) as headings — tolerating leading full-width-space indentation; promote the first paragraph before the first marker (max 8 lines / 200 characters) to the parent title; insert a page-break separator (`---`) after end marks such as `完` / `全文完` / `The End` |
| Paragraph segmentation | **Chinese indent-based segmentation**: a line starting with the configured Chinese indent (`　　` by default) is treated as a new paragraph; inserts a blank line before it without deleting the indent. Turns Word / TXT `full-width indent + single newline` text into Markdown paragraphs and runs before merge/indent rules; enabled by default and free |
| Visual layer | Optional CSS for paragraph spacing, line height, and first-line indent — applies globally to the reading view, no "select all" needed; optional hard page break on print / PDF export at end-mark separators |
| Paragraph indentation | Insert two full-width spaces (`　　`) at the start of each body paragraph directly in the Markdown source, so the indentation survives export to Word / PDF / other platforms; skips headings, lists, quotes, tables (including tables without outer pipes), footnotes, link reference definitions, code, YAML, and math; includes a command to remove the configured indentation; idempotent |
| Word export | **One-click format & copy to Word** — rich text by default (`text/html` with `text/plain` fallback), mapping Chinese numbering to Word Heading 2–6 styles and setting true first-line indentation; inline emphasis, code, separators, links, and standalone `---` are preserved; copies without modifying the note and respects the current selection; switchable to plain text in settings |

Commands follow a simple scope rule: **with a selection they affect only the selection; with no selection they affect the whole note.** `一键规范化当前笔记` always affects the whole note.

### Chapter / section heading detection (v1.1.0)

Ideal for classical texts, lecture notes, and novels divided into chapters:

- `第` + number (Chinese or Arabic) + `回 / 章 / 节 / 卷 / 部 / 篇 / 集 / 折 / 出 / 幕 / 讲 / 编 / 辑` → next-level heading (default `##`)
- Chinese or Arabic number + `、` (e.g. `一、总论`, `1、附表`) → next-level heading (toggleable)
- Parenthesized / dotted / volume / ancient-title numbering (`（一）`, `（1）`, `1.1`, `2.3.1`, `上卷`, `卷一`, `脏腑经络先后病脉证第一`)
- Common unnumbered sections (`序章`, `序言`, `序幕`, `楔子`, `引子`, `尾声`, `终章`, `前言`, `后记`, `后序`, `跋`, `番外`, `番外篇`, `外传`, `前传`, `附录`)
- Leading full-width-space indentation is tolerated before any of the above.
- Text before the first detected marker → parent heading (default `#`), e.g. book title

```text
金匮要略                    →  # 金匮要略
第一回 脏腑经络先后病脉证    →  ## 第一回 脏腑经络先后病脉证
正文内容。                  →  正文内容。
一、总论                    →  ## 一、总论
```

### End-mark page separators (v1.2.0)

When an entire line (ignoring surrounding `【】（）——*。` decorations) equals an end mark, a horizontal rule is inserted after it:

- Default keywords: `完,全文完,本章完,本回完,完结,终,完畢,The End` (customizable, comma-separated)
- `（完）`, `【完】`, `—— 完 ——`, `全文完`, `完。` all match; in-body words like `完成`, `完善`, `写完这篇文章` do **not**
- Idempotent (skips existing horizontal rules); the final end mark at end of file is not followed by a separator by default

```text
第一回 脏腑     →  第一回 脏腑
正文……         →  正文……
完              →  完
第二回 痉湿暍   →
                →  ---
                →
                →  第二回 痉湿暍
```

Combine with chapter detection to get `# Book → ## Chapter 1 → 完 → --- → ## Chapter 2` in one pass.

## Installation (manual)

1. Download `main.js`, `manifest.json`, and `styles.css` into `<your-vault>/.obsidian/plugins/zh-format-master/`. (`main.js` is self-contained — the formatting engine is bundled inside, so no separate `formatters.js` file is needed.)
2. Restart Obsidian.
3. Go to **Settings → Community plugins**, turn off **Restricted mode**, and enable **zh-format-master**.
4. Two items appear in the status bar: `一键排版` (runs one-click normalization) and `一键转出` (before exporting to Word: formats and copies text ready to paste directly into Word, without modifying the note). By default it writes rich text — Chinese numbering (`第一回`, `一、`, `（一）`, `1.1`, `1.1.1`, ...) is mapped to real Word Heading 2–6 styles with two-character first-line indentation, so hierarchy survives the paste and appears in Word's Navigation Pane / table of contents; a plain-text fallback is included for platforms that only accept plain text. Both buttons and rich-text export can be toggled in settings.

You can also add the repository via **BRAT** if you prefer auto-updates.

## Usage

Press `Ctrl+P` (`Cmd+P` on macOS) and search for the Chinese command name, e.g. `一键规范化当前笔记` (Normalize current note) or `章回 / 数字序号识别为标题` (Detect chapter headings). Bind frequently used commands under **Settings → Hotkeys**.

Before a bulk rewrite, enable **auto-backup original note to clipboard** in settings or work on a copy. Every action is undoable with a single `Ctrl+Z`.

## Pricing (paid features disclosure)

In accordance with the [Obsidian developer policies](https://docs.obsidian.md/Plugins/Releasing/Submission+requirements+for+plugins), this is disclosed explicitly:

- **All full-text formatting features are free forever** — one-click normalization, broken-line merging, syntax fixes, list/heading/table normalization, CJK–Latin spacing, punctuation, blank lines, and visual styles have no usage limit.
- **Two "auto-segmentation" features are free for 100 uses, after which a payment is requested:** `detectChapterHeadings` (chapter / number heading detection) and `insertEndMarkSeparator` (end-mark page separators). After the free quota, a soft-lock dialog appears before each use with a **Continue anyway** / **Cancel** choice and an optional sponsor link. No feature is hard-blocked.
- Usage is counted locally only when a command actually changes the text, and is stored in the plugin's local data (honor system).
- **Payment is entirely voluntary.** No feature is hard-blocked, there is no network check or license verification, and the free quota is adjustable in settings. This is an honor-system request, not a paywall.

## Privacy and data

- **100% local and offline.** Formatting runs entirely inside Obsidian. No account, no API key, no network requests, and no telemetry.
- **Your notes never leave your device.** No note content is sent to any server or third-party service.
- All settings and the local usage counter are stored only in `<vault>/.obsidian/plugins/zh-format-master/data.json`. Deleting that file resets the counter.

### Support

If you find this plugin useful and want to support its development, you can [sponsor the author on GitHub](https://github.com/sponsors/Grace-shanghai). Support is appreciated but never required — every formatting feature remains available regardless.

## Development

Pure CommonJS, zero runtime dependencies. The formatting engine lives in `formatters.js` (used directly by the tests), and `main.src.js` is the plugin entry source; `build.js` inlines the engine into a self-contained `main.js` so it works with the Obsidian Community directory, which only distributes `main.js`, `manifest.json`, and `styles.css` (extra `.js` files are not downloaded). To rebuild `main.js` after editing the engine or entry source:

```bash
node build.js
node --test tests/*.test.js
```

139 tests cover the placeholder protection mechanism, CRLF/BOM handling, block math, CJK table width, idempotency, nested ordered lists, chapter / ordered-hierarchy detection (Chinese & Arabic numerals, parenthesized `(一)`/`(1)`, multi-level dotted `1.1`/`2.3.1` with `、`/`：`/`:` separators, volume `上卷`/`卷一`, ancient-book chapter titles `……第X`, special section names, leading full-width indentation, `第X讲/编/辑`), hierarchy-level assignment by numbering depth, Chinese-indent paragraph segmentation, Word HTML export (Heading 1–6, first-line indentation, inline emphasis, code blocks, separators, hyperlinks), end-mark separators, text-layer paragraph indentation and removal, standalone `---` preservation, the one-click Word copy command and its `一键转出` status-bar button (rich text + plain-text fallback), reversible Word decorative-separator (`***`) protection/restoration and standalone-`~~~` / inline `*` `~` → `……` ellipsis conversion (fence-aware, emphasis-preserving), the free-quota / soft-lock paywall logic, and an Obsidian-API smoke test of the plugin entry point.

## Recent changes (v1.5.11)

- **Chinese-indent paragraph segmentation**: a new rule treats every line starting with the configured Chinese indent (default two full-width spaces) as a new paragraph and inserts a blank line before it, without deleting the indent. It fixes Word/TXT text that uses `full-width indent + single newline` instead of blank lines, runs before merge/indent rules, is free, and is enabled by default; the new command is **按中文段首缩进自动分段**.
- **Expanded chapter/section detection**: leading full-width-space indentation is now tolerated; common unnumbered sections (`序章`, `楔子`, `尾声`, `番外`, `后记`, `附录`, …) and `第X讲/编/辑` are recognized. This also lets Word-exported documents map more chapter headings to real Word heading levels.
- **Rich-text link fix**: Word HTML export now renders normal Markdown links (`[text](url)`), wikilinks (`[[note|alias]]`), autolinks, bare URLs, and emails as proper visible text/hyperlinks instead of outputting the Markdown source as the link.
- Renamed the Word copy command from “一键整理并复制为 Word 纯文本（不改笔记）” to “一键整理并复制到 Word（不改笔记）” and updated tooltips/docs, since rich text is now the default and plain text is the fallback.
- Command count is now 31; tests: 139.

## Recent changes (v1.5.10)

- **Word export keeps real heading hierarchy**: `一键转出` now writes rich text (`text/html` + `text/plain` fallback) by default. Chinese numbering (`第X回/章/卷`, `一、`, `（一）`, `1.`, `（1）`, `1.1`, `1.1.1`, ...) is mapped to real Word Heading 2–6 styles by numbering depth (normalized to the levels actually present, no skipped levels), so the pasted document shows hierarchy in Word's Navigation Pane and can generate a table of contents; body paragraphs use a true two-character first-line indent. Adding `chapterHierarchyLevels` (optional setting for note-level detection) and `exportRichHtml` (toggle back to plain text). Hierarchy assignment is export-only — it does not modify the note or consume the auto-segmentation quota. Tests: 128.

## Recent changes (v1.5.9)

- **`一键转出` status-bar button**: a second status-bar button next to `一键排版`, intended for use right before exporting to Word — one click formats, strips Markdown syntax, applies two-space paragraph indentation, and copies plain text to the clipboard ready to paste directly into Word / WPS / WeChat Official Accounts, without modifying the note. Has its own show/hide toggle (effective immediately) and respects selection.
- **Multi-level dotted numbering with `、` / `：` separators**: `1.1`/`2.3.1` headings now also match `1.1、研究背景`, `1.1：文献综述`, `2.3.1：治法`, while guarding against decimal ratios (`1.5：3.2 比例`) and decimals plus units. Tests: 120.

## Recent changes (v1.5.8)

- **Expanded chapter / ordered-hierarchy detection**: **章回 / 数字序号识别为标题** now recognizes the common Chinese long-form numbering systems — `第X回/章/节/卷`, `一、`/`1、` (dunhao), `（一）`/`（1）` (parenthesized, official-document & paper levels), `1.1`/`2.3.1` (multi-level dotted academic numbering), `上卷`/`中卷`/`卷一` (volume), and ancient-book chapter titles ending in `第X` (e.g. `脏腑经络先后病脉证第一`). Single-level `1.`/`1)` is available behind an opt-in setting (default off, since it collides with Markdown ordered lists). Guards against false positives on year parentheses `(2023)`, decimals plus units (`1.5 倍剂量`, `3.2 克`), in-sentence parentheses, and sentence-ending punctuation. Tests: 117.

## Recent changes (v1.5.7)

- **Word decorative-separator protection & ellipsis conversion**: Word/doc uses multiple `*` / `~` in two ways — standalone-line decorative separators (`***`, `******`, `~~~~~~`, `* * *`, etc., misparsed by Markdown as bold / strikethrough / fence) and omission marks (a standalone `~~~` or an isolated run of `*`/`~` inside dialogue, misparsed as an unclosed code fence). Two commands (**Word 分隔线保护 / 省略号转换** / **还原 Word 分隔线标记**) handle both: standalone decorative lines become a reversible `<!-- 分隔线：*** -->` marker (visible in source, hidden in preview, restored before returning to Word), while omission marks become the Chinese ellipsis `……` (visible, never parsed as a fence, irreversible — when returning to doc, `……` and `~~~` are equivalent). Paired emphasis (`**bold**`, `~~strike~~`, `***bold-italic***`) and real `~~~lang` code blocks are left untouched. Copy-to-Word / strip-Markdown restores separator markers automatically by default (toggleable); `……` is kept as-is. Status bar button renamed from `中文排版` to `一键排版`. Command count is now 30; tests: 108.

## Recent changes (v1.5.6)

- **Built-in Chinese usage guide**: inlined a Chinese help document (`help-zh.md`) into `main.js` via `build.js`, so users who install from the Community directory (which only downloads three files) can open it directly inside Obsidian — via the **查看中文使用说明** command or the button at the top of the settings tab. Covers how to invoke commands, why bold/strikethrough Markdown syntax remains after formatting (and how to strip it), copying to Word with indentation, and FAQ.
- Command count is now 28; tests: 86.

## Recent changes (v1.5.5)

- **Self-contained `main.js`**: inlined the formatting engine into `main.js` via `build.js`, so the plugin installs and works correctly from the Obsidian Community directory (which only downloads `main.js`, `manifest.json`, and `styles.css`, and had flagged `formatters.js` as an unsupported extra file that would not be downloaded, breaking fresh installs). Manual installation is now three files; `formatters.js`, `main.src.js`, and `build.js` remain in the repository for development and testing.

## Recent changes (v1.5.4)

- Removed the unsafe "four half-width spaces" indent option: Markdown treats four leading ASCII spaces as an indented code block. Saved values using that option now fall back to two full-width spaces.
- Fixed `stripMarkdown` so standalone `---` separators are preserved; only actual table separator rows containing `|` are removed.
- Improved paragraph indentation: headings, chapter-like lines, code blocks, tables, footnotes, and link reference definitions now act as paragraph boundaries and are skipped, so the next paragraph is indented even without a blank line.
- Added **Remove paragraph indentation** (`去除段首缩进`) to strip the configured text-layer indent from body lines.
- Added **One-click format & copy as Word plain text** (`一键整理并复制为 Word 纯文本（不改笔记）`): applies the current one-click rules plus text-layer indentation, strips Markdown, and copies to the clipboard without modifying the note; selection-aware.
- Command count is now 27; tests: 85.

## Recent changes (v1.5.3)

- Added a **text-layer paragraph indentation** command (`段首缩进两格`): writes two full-width spaces (`　　`) at the start of body paragraphs in the Markdown source so the indentation survives export to Word / PDF / other platforms. Skips headings, lists, quotes, tables, code blocks, YAML, math, and chapter-like lines; idempotent; configurable indent characters and per-line vs per-block mode in settings. Free (not counted toward the auto-segmentation quota).
- Changed the manifest `name` to `zh-format-master` (matching the plugin id and repository name) for a shorter, clearer display name in Obsidian. This is pure ASCII with hyphens and complies with the directory naming guidelines; the id is unchanged, so existing installations are unaffected.
- Added `fundingUrl` pointing to GitHub Sponsors, and expanded the README with a voluntary-payment clarification, a privacy/offline section, and a sponsor link.

## Recent changes (v1.5.2)

- Shortened the manifest `description` to comply with the Obsidian Community directory rule that the word "Obsidian" must not appear in a plugin's description (it is implied by context), and to fit the directory's 200-character short-description limit.

## Recent changes (v1.5.1)

- Renamed the manifest `name` to pure ASCII (`Chinese Format and Typography Unifier`) to comply with the Obsidian Community directory naming guidelines (the Chinese display name was rejected by directory review). Plugin `id` is unchanged (`zh-format-master`), so existing installations are unaffected.

## Recent changes (v1.5.0)

- The default free quota for the two auto-segmentation features is now **100 uses** (previously 500). The soft lock is unchanged: after the quota you can still choose **Continue anyway** or **Cancel**, and the limit remains adjustable in settings. Existing saved settings are not overwritten.
- Default values, fallback values in the settings/dialog code, the pricing disclosure, tests, and documentation were updated to 100.

## v1.4.0

- Fixed block math protection: multi-line `$$ ... $$` blocks no longer receive list or spacing edits.
- Windows CRLF and UTF-8 BOM files are handled safely; fenced code blocks close correctly and the original line-ending style is preserved.
- Nested placeholders (for example `%%` inside a link URL) now restore correctly instead of leaking private-use tokens.
- Ordered lists are renumbered per nesting level, and continuation lines no longer reset the outer counter.
- Thematic breaks such as `* * *` are no longer treated as bullet lists.
- Custom end-mark separators are idempotent, and `mergeBrokenParagraphs` honors the configured end markers.
- Chapter detection ignores `第三回合` / `第一节课` and similar compounds; only the first paragraph before the first marker (max 8 lines / 200 characters) is promoted to the book title, so prefaces are left alone.
- `stripMarkdown` preserves code and math content while removing only their fence/backtick delimiters.
- Punctuation cleanup no longer breaks `#`, `-`, `>`, or `1.` block markers; bare URLs, HTML tags, and inline math starting with digits or CJK are protected.
- The status-bar toggle now applies immediately, and closing the quota dialog with Esc cancels the pending command cleanly.

## Notes

- Interface and command names are in Chinese, as the plugin targets Chinese-language notes.
- "Convert English punctuation to Chinese" is off by default — enable only for pure Chinese prose, not notes with many English quotations. Pure English lines are left unchanged.
- Table alignment uses display width (Chinese = 2 cells); visually check complex tables with nested syntax after running.
- Word HTML export currently keeps headings, paragraphs, inline emphasis, code blocks, separators, ellipses, and links as rich text; Markdown lists, blockquotes, and tables still fall back to literal plain text and are a candidate for a future release.
