# Chinese format

> 为 [Obsidian](https://obsidian.md) 打造的中文笔记一键排版插件：整理文本、规范 Markdown、统一中文排版，同时完整保护代码块与 YAML frontmatter。
>
> One-click Chinese note formatting for [Obsidian](https://obsidian.md) — clean up text, normalize Markdown, and unify typography without breaking your code blocks or YAML frontmatter.

**显示名 / Display name：`Chinese format`** · 插件 ID / Plugin ID：`zh-format-master`（目录与安装路径不变）· 中文称呼 / Chinese name：中文格式统一排版 · 版本 / Version：`1.5.14`

本插件零依赖、无需构建，是长期停更的「增强编辑（ZH）」的现代化替代与维护版。把 3 个文件放进库目录、启用即可——不需要 Node.js、不需要打包工具、也不需要 BRAT。
A zero-dependency, no-build plugin built as a modern, maintained replacement for the long-unmaintained "Enhanced Editing (ZH)" plugin. Drop three files into your vault and enable it — no Node.js, no bundler, no BRAT required.

## 为什么做这个插件 / Why this plugin

中文 Markdown 笔记有一类通用工具处理不好的排版问题。本插件在解决这些问题的同时，也修掉了旧插件与纯正则方案最突出的三个毛病。
Chinese Markdown notes have formatting problems that generic tools mishandle. This plugin fixes them while solving the three worst flaws of the old plugin and regex-only approaches.

1. **绝不破坏受保护内容 / Never corrupts protected content.** 排版前先把 YAML frontmatter、围栏代码块、行内代码、数学公式、链接替换为占位符，排完再原样还原。普通查找替换和旧插件都会改写代码里的空格与星号。 / Before formatting, YAML frontmatter, fenced code blocks, inline code, math, and links are replaced with placeholders and restored verbatim afterward. Ordinary find-and-replace and the old plugin both rewrite spaces and asterisks inside code.
2. **不会因多光标而改坏文本 / No multi-cursor text corruption.** 排版用一次「整段 / 全文」替换完成，而不是逐光标注入字符，规避 Obsidian 1.6+ 已知的多光标 bug。 / Formatting replaces a whole selection or the whole note in one pass instead of injecting characters per cursor, avoiding the known Obsidian 1.6+ multi-cursor bug.
3. **幂等、可撤销、有测试 / Idempotent, undoable, tested.** 连跑两次结果一致；一次 `Ctrl+Z` 整篇撤销；核心引擎有 146 项自动化测试。 / Running it twice produces the same result; one `Ctrl+Z` undoes the entire operation; the core engine has 146 automated tests.

## 功能（31 条命令）/ Features (31 commands)

**一键规范化**——`一键规范化当前笔记` 按安全顺序执行下列已开启规则，每条规则都可在设置里单独开关。
**One-click normalization** — `一键规范化当前笔记` runs the enabled rules below in a safe order, with per-rule toggles in settings.

| 类别 / Category | 命令 / Commands |
| --- | --- |
| 文本清理 / Text cleanup | 合并断行段落（PDF 复制粘贴产生）、修复破损语法（`1。列表` → `1. 列表`、`【文字】(url)` → `[文字](url)`）、去除行尾空格、合并连续空行、块级元素前后补空行、确保文末换行、批量删 / 插空行 / Merge broken paragraphs (from PDF copy-paste), fix broken syntax (`1。列表` → `1. 列表`, `【文字】(url)` → `[文字](url)`), trim trailing spaces, collapse consecutive blank lines, add blank lines around blocks, ensure final newline, batch remove / insert blank lines |
| Markdown 规范 / Markdown normalization | 统一无序列表符号（`*`、`+`、`•`、`●`、`·` → `-`）、有序列表重新编号、补 `#` 后的空格、修复跳级标题、整体升 / 降标题级别、按中文显示宽度对齐表格列（一个汉字占 2 格；支持居中 / 右对齐） / Unify unordered list markers (`*`, `+`, `•`, `●`, `·` → `-`), renumber ordered lists, fix missing space after `#`, fix skipped heading levels, shift heading levels up / down, align table columns by CJK display width (2 cells per Chinese character; supports center / right alignment) |
| 中文排版 / Chinese typography | 中英文 / 数字间加空格、去掉全角标点周围的杂散空格、保守地把英文标点转中文（仅当紧邻中文或位于含中文的行尾；默认关）、去掉 Markdown 语法但保留代码 / 公式内容、复制无语法纯文本到剪贴板 / Add spacing between CJK and Latin / digits, remove stray spaces around full-width punctuation, conservatively convert English punctuation to Chinese (only when adjacent to CJK, or at the end of a line containing CJK; off by default), strip Markdown syntax while preserving code / math content, copy plain text without syntax to clipboard |
| 结构识别（可选）/ Structure (optional) | 把 `第X回/章/节/卷…`、`第X讲/编/辑`、`一、/1、`、`（一）`、`1.1/2.3.1`、`上卷/卷一`、古籍「……第X」题名、常见无编号章节名（`序章`、`楔子`、`尾声`、`番外`、`后记`、`附录`…）识别为标题——行首带全角空格缩进也能识别；把第一个识别点之前的段落（最多 8 行 / 200 字）提升为上一级标题；在 `完` / `全文完` / `The End` 等完结字后插入分页分隔符 `---` / Detect `第X回/章/节/卷…`, `第X讲/编/辑`, `一、/1、`, `（一）`, `1.1/2.3.1`, `上卷/卷一`, ancient `……第X` titles, and common unnumbered sections (`序章`, `楔子`, `尾声`, `番外`, `后记`, `附录`, …) as headings — tolerating leading full-width-space indentation; promote the first paragraph before the first marker (max 8 lines / 200 characters) to the parent title; insert a page-break separator (`---`) after end marks such as `完` / `全文完` / `The End` |
| 段落分段 / Paragraph segmentation | **按中文段首缩进自动分段**：以设定的中文缩进（默认两个全角空格 `　　`）开头的行视为新段落，只在其前补空行、不删除缩进。把 Word / TXT 的「全角缩进 + 单换行」文本转成 Markdown 段落，在合并 / 缩进规则之前执行；默认开启且免费 / **Chinese indent-based segmentation**: a line starting with the configured Chinese indent (`　　` by default) is treated as a new paragraph; inserts a blank line before it without deleting the indent. Turns Word / TXT `full-width indent + single newline` text into Markdown paragraphs and runs before merge/indent rules; enabled by default and free |
| 视觉层 / Visual layer | 可选 CSS：段间距、行高、首行缩进——全局作用于阅读视图，无需「全选」；打印 / 导出 PDF 时可在完结分隔符处强制分页 / Optional CSS for paragraph spacing, line height, and first-line indent — applies globally to the reading view, no "select all" needed; optional hard page break on print / PDF export at end-mark separators |
| 段首缩进 / Paragraph indentation | 直接在 Markdown 源码里给每个正文段首写入两个全角空格（`　　`），使缩进在导出到 Word / PDF / 其他平台后依然保留；跳过标题、列表、引用、表格（含无外侧竖线的表格）、脚注、链接引用定义、代码、YAML、公式；附去除所设缩进的命令；幂等 / Insert two full-width spaces (`　　`) at the start of each body paragraph directly in the Markdown source, so the indentation survives export to Word / PDF / other platforms; skips headings, lists, quotes, tables (including tables without outer pipes), footnotes, link reference definitions, code, YAML, and math; includes a command to remove the configured indentation; idempotent |
| Word 转出 / Word export | **一键整理并复制到 Word**——默认富文本（`text/html`，附 `text/plain` 兜底），按中文编号粗细映射为 Word 标题 2~6 级并设真正的首行缩进；行内强调、代码、分隔线、链接、独立的 `---` 均保留；复制时不修改原笔记、遵循当前选区；可在设置切回纯文本 / **One-click format & copy to Word** — rich text by default (`text/html` with `text/plain` fallback), mapping Chinese numbering to Word Heading 2–6 styles and setting true first-line indentation; inline emphasis, code, separators, links, and standalone `---` are preserved; copies without modifying the note and respects the current selection; switchable to plain text in settings |

命令遵循一个简单的作用范围规则：**有选区只处理选区，无选区处理全文。** `一键规范化当前笔记` 始终处理全文。
Commands follow a simple scope rule: **with a selection they affect only the selection; with no selection they affect the whole note.** `一键规范化当前笔记` always affects the whole note.

### 章回 / 章节标题识别（v1.1.0）/ Chapter / section heading detection (v1.1.0)

适合古籍、讲义、按回分章的小说。 / Ideal for classical texts, lecture notes, and novels divided into chapters.

- `第` + 数字（中文或阿拉伯数字）+ `回 / 章 / 节 / 卷 / 部 / 篇 / 集 / 折 / 出 / 幕 / 讲 / 编 / 辑` → 下一级标题（默认 `##`） / `第` + number (Chinese or Arabic) + `回 / 章 / 节 / 卷 / 部 / 篇 / 集 / 折 / 出 / 幕 / 讲 / 编 / 辑` → next-level heading (default `##`)
- 中文或阿拉伯数字 + `、`（如 `一、总论`、`1、附表`）→ 下一级标题（可开关） / Chinese or Arabic number + `、` (e.g. `一、总论`, `1、附表`) → next-level heading (toggleable)
- 括号 / 点分 / 卷次 / 古籍题名编号（`（一）`、`（1）`、`1.1`、`2.3.1`、`上卷`、`卷一`、`脏腑经络先后病脉证第一`） / Parenthesized / dotted / volume / ancient-title numbering (`（一）`, `（1）`, `1.1`, `2.3.1`, `上卷`, `卷一`, `脏腑经络先后病脉证第一`)
- 常见无编号章节名（`序章`、`序言`、`序幕`、`楔子`、`引子`、`尾声`、`终章`、`前言`、`后记`、`后序`、`跋`、`番外`、`番外篇`、`外传`、`前传`、`附录`） / Common unnumbered sections (`序章`, `序言`, `序幕`, `楔子`, `引子`, `尾声`, `终章`, `前言`, `后记`, `后序`, `跋`, `番外`, `番外篇`, `外传`, `前传`, `附录`)
- 以上各类行首允许带全角空格缩进 / Leading full-width-space indentation is tolerated before any of the above.
- 第一个识别点之前的文字 → 上一级标题（默认 `#`），例如书名 / Text before the first detected marker → parent heading (default `#`), e.g. book title

```text
金匮要略                    →  # 金匮要略
第一回 脏腑经络先后病脉证    →  ## 第一回 脏腑经络先后病脉证
正文内容。                  →  正文内容。
一、总论                    →  ## 一、总论
```

### 完结字分页分隔符（v1.2.0）/ End-mark page separators (v1.2.0)

当整行（忽略两侧的 `【】（）——*。` 装饰）等于某个完结字时，在其后插入一条水平分隔线。
When an entire line (ignoring surrounding `【】（）——*。` decorations) equals an end mark, a horizontal rule is inserted after it.

- 默认关键词：`完,全文完,本章完,本回完,完结,终,完畢,The End`（可自定义，逗号分隔） / Default keywords: `完,全文完,本章完,本回完,完结,终,完畢,The End` (customizable, comma-separated)
- `（完）`、`【完】`、`—— 完 ——`、`全文完`、`完。` 都会匹配；正文里的 `完成`、`完善`、`写完这篇文章` **不会**误判 / `（完）`, `【完】`, `—— 完 ——`, `全文完`, `完。` all match; in-body words like `完成`, `完善`, `写完这篇文章` do **not**
- 幂等（跳过已有分隔线）；文末最后一个完结字后默认不插分隔线 / Idempotent (skips existing horizontal rules); the final end mark at end of file is not followed by a separator by default

```text
第一回 脏腑     →  第一回 脏腑
正文……         →  正文……
完              →  完
第二回 痉湿暍   →
                →  ---
                →
                →  第二回 痉湿暍
```

与章回识别配合，一次即可完成 `# 书名 → ## 第一回 → 完 → --- → ## 第二回`。
Combine with chapter detection to get `# Book → ## Chapter 1 → 完 → --- → ## Chapter 2` in one pass.

## 安装（手动）/ Installation (manual)

1. 下载 `main.js`、`manifest.json`、`styles.css` 到 `<你的库>/.obsidian/plugins/zh-format-master/`。（`main.js` 已自包含排版引擎，无需单独的 `formatters.js`。） / Download `main.js`, `manifest.json`, and `styles.css` into `<your-vault>/.obsidian/plugins/zh-format-master/`. (`main.js` is self-contained — the formatting engine is bundled inside, so no separate `formatters.js` file is needed.)
2. 重启 Obsidian。 / Restart Obsidian.
3. 进入 **设置 → 第三方插件**，关闭「安全模式」，启用 **Chinese format**。 / Go to **Settings → Community plugins**, turn off **Restricted mode**, and enable **Chinese format**.
4. 状态栏出现两个按钮：`一键排版`（一键规范化当前笔记）和 `一键转出`（转出到 Word 前用：整理并复制为可直接粘贴 Word 的文本，不改原笔记）。默认写富文本——中文编号（`第一回`、`一、`、`（一）`、`1.1`、`1.1.1`…）映射为 Word 标题 2~6 级并设两个字符首行缩进，粘贴后层级不丢，可在 Word「导航窗格」查看并生成目录；只收纯文本的平台会自动用纯文本兜底。两个按钮与富文本转出均可在设置里开关。 / Two items appear in the status bar: `一键排版` (runs one-click normalization) and `一键转出` (before exporting to Word: formats and copies text ready to paste directly into Word, without modifying the note). By default it writes rich text — Chinese numbering (`第一回`, `一、`, `（一）`, `1.1`, `1.1.1`, ...) is mapped to real Word Heading 2–6 styles with two-character first-line indentation, so hierarchy survives the paste and appears in Word's Navigation Pane / table of contents; a plain-text fallback is included for platforms that only accept plain text. Both buttons and rich-text export can be toggled in settings.

若希望自动更新，也可通过 **BRAT** 添加本仓库。 / You can also add the repository via **BRAT** if you prefer auto-updates.

## 使用 / Usage

按 `Ctrl+P`（macOS `Cmd+P`）搜索中文命令名，如 `一键规范化当前笔记` 或 `章回 / 数字序号识别为标题`。常用命令可在 **设置 → 快捷键** 里绑定。
Press `Ctrl+P` (`Cmd+P` on macOS) and search for the Chinese command name, e.g. `一键规范化当前笔记` or `章回 / 数字序号识别为标题`. Bind frequently used commands under **Settings → Hotkeys**.

批量改写前，可在设置里开启「一键规范化前自动备份原文到剪贴板」或先备份一份。所有操作都能用一次 `Ctrl+Z` 撤销。
Before a bulk rewrite, enable **auto-backup original note to clipboard** in settings or work on a copy. Every action is undoable with a single `Ctrl+Z`.

## 付费说明（付费功能披露）/ Pricing (paid features disclosure)

按照 [Obsidian 开发者政策](https://docs.obsidian.md/Plugins/Releasing/Submission+requirements+for+plugins)，在此明确披露。
In accordance with the [Obsidian developer policies](https://docs.obsidian.md/Plugins/Releasing/Submission+requirements+for+plugins), this is disclosed explicitly.

- **全文排版及全部功能永久免费**——一键规范化、断行合并、语法修复、列表 / 标题 / 表格规范、中英间隔、标点、空行、视觉样式，以及一键排版内自动完成的「长文序号规律体检 → 成体系的段落序号转小标题 → 后文首行缩进两格」与「清理正文多余空格」，均无次数限制，也不计入下面两项自动分段的 100 次额度。 / **All full-text formatting features are free forever** — one-click normalization, broken-line merging, syntax fixes, list/heading/table normalization, CJK–Latin spacing, punctuation, blank lines, visual styles, plus the automatic "scan numbering patterns in long documents → turn systematic paragraph numbers into subheadings → indent following paragraphs" and "remove excess spaces" steps inside one-click formatting; none has a usage limit or consumes the 100-use auto-segmentation quota below.
- **两项「自动分段」功能前 100 次免费，超额后请求付费**：`detectChapterHeadings`（章回 / 数字序号识别为标题）与 `insertEndMarkSeparator`（完结字分页分隔符）。超额后每次使用会弹软锁窗口，可选「仍要继续」或「取消」，并可显示赞助链接。任何功能都不会被硬性禁用。 / **Two "auto-segmentation" features are free for 100 uses, after which a payment is requested:** `detectChapterHeadings` (chapter / number heading detection) and `insertEndMarkSeparator` (end-mark page separators). After the free quota, a soft-lock dialog appears before each use with a **Continue anyway** / **Cancel** choice and an optional sponsor link. No feature is hard-blocked.
- **一键转出（「一键转出」按钮 /「一键整理并复制到 Word」命令）前 30 次免费**，与自动分段额度相互独立。按钮与命令共用一个计数，仅在成功复制到剪贴板后 +1（含选区复制）。超额后弹同样的软锁窗口（「仍要继续」/「取消」）；额度与开关均可在设置里调整。任何功能都不会被硬性禁用。 / **One-click Word export (`一键转出` button / `一键整理并复制到 Word` command) is free for 30 uses,** with a separate quota from auto-segmentation. The button and the command share one counter, incremented only after a successful clipboard copy (including selection copies). After the quota, the same soft-lock dialog appears with **Continue anyway** / **Cancel**; the quota and toggle are adjustable in settings. No feature is hard-blocked.
- **列表 / 引用块 / 表格转 Word 富文本并入上面的 30 次额度，不另计数**：默认开启，超额后软锁累计「仍要继续」3 次会自动暂停该能力（这些块暂按普通文本导出），**一键转出本身仍可用**，可在设置里重新开启。触发暂停时会弹「降级提醒」窗口，写明**本次仍兑现完整富文本、从下一次转出开始才降级**，之后的转出提示也会附重新开启入口。不硬性禁用任何功能。 / **Rich-text conversion of lists, blockquotes and tables is part of the same 30-use quota, with no separate counter.** Enabled by default; after the quota, three "Continue anyway" confirmations automatically pause this capability (these blocks fall back to plain text) while **one-click export itself keeps working**; it can be re-enabled in settings. A dedicated downgrade notice states that **the current export still gets full rich text and degradation starts from the next export**, and later exports keep showing the re-enable hint. No feature is ever hard-blocked.
- 计数纯本地：自动分段只在命令确实改动文本时计，一键转出只在成功复制后计，保存在插件本地数据中（honor system）。 / Usage is counted locally only when a command actually changes the text (or, for Word export, after a successful copy), and is stored in the plugin's local data (honor system).
- **付费完全自愿。** 无硬封、无联网校验、无授权验证，免费额度可在设置里自行调整。这是基于自觉的请求，不是强制付费墙。 / **Payment is entirely voluntary.** No feature is hard-blocked, there is no network check or license verification, and the free quota is adjustable in settings. This is an honor-system request, not a paywall.

## 隐私与数据 / Privacy and data

- **100% 本地离线。** 排版完全在 Obsidian 内完成，无账号、无 API Key、无网络请求、无遥测。 / **100% local and offline.** Formatting runs entirely inside Obsidian. No account, no API key, no network requests, and no telemetry.
- **笔记绝不离开你的设备。** 笔记内容不会发往任何服务器或第三方服务。 / **Your notes never leave your device.** No note content is sent to any server or third-party service.
- 所有设置与本地计数仅保存在 `<库>/.obsidian/plugins/zh-format-master/data.json`。删除该文件即可重置计数。 / All settings and the local usage counter are stored only in `<vault>/.obsidian/plugins/zh-format-master/data.json`. Deleting that file resets the counter.

### 支持作者 / Support

如果本插件对你有帮助，欢迎在 [GitHub 上赞助作者](https://github.com/sponsors/Grace-shanghai)，或扫下方支付宝收款码（打开支付宝 → 扫一扫）。打赏完全自愿，不解锁任何功能，任何排版功能都不受影响。
If you find this plugin useful and want to support its development, you can [sponsor the author on GitHub](https://github.com/sponsors/Grace-shanghai), or scan the Alipay QR code below (open Alipay → Scan). Support is entirely voluntary and unlocks nothing — every formatting feature remains available regardless.

<img src="donate-alipay.png" alt="支付宝收款码 / Alipay donation QR code" width="240" />

## 开发 / Development

纯 CommonJS，零运行时依赖。排版引擎在 `formatters.js`（测试直接调用它），`main.src.js` 为插件入口源码；`build.js` 把引擎内联进自包含的 `main.js`，以适配只分发 `main.js`、`manifest.json`、`styles.css` 三个文件的 Obsidian 社区目录（额外的 `.js` 文件不会被下载）。修改引擎或入口源码后重建 `main.js`：
Pure CommonJS, zero runtime dependencies. The formatting engine lives in `formatters.js` (used directly by the tests), and `main.src.js` is the plugin entry source; `build.js` inlines the engine into a self-contained `main.js` so it works with the Obsidian Community directory, which only distributes `main.js`, `manifest.json`, and `styles.css` (extra `.js` files are not downloaded). To rebuild `main.js` after editing the engine or entry source:

```bash
node build.js
node --test tests/*.test.js
```

172 项测试覆盖占位符保护机制、CRLF/BOM、块级公式、中文表格宽度、幂等性、嵌套有序列表、章回 / 有序层级识别（中文与阿拉伯数字、括号序号 `（一）`/`（1）`、多级点分 `1.1`/`2.3.1` 及 `、`/`：`/`:` 分隔符、卷次 `上卷`/`卷一`、古籍题名「……第X」、特殊章节名、行首全角缩进、`第X讲/编/辑`）、按编号粗细分派标题层级、按中文段首缩进自动分段、Word 富文本导出（标题 1~6、首行缩进、行内强调、代码块、分隔线、超链接、嵌套列表、嵌套引用块、带对齐表格）、完结字分页分隔符、文本层段首缩进与去除、独立 `---` 保留、一键复制 Word 命令与「一键转出」状态栏按钮（富文本 + 纯文本兜底）、Word 装饰分隔线 `***` 可逆保护 / 还原与独占行 `~~~` / 行内孤立 `*`、`~` → `……` 省略号转换（感知围栏、保护成对强调）、长文序号规律体检（编号体系归纳、误伤排除、段落序号转小标题与后文缩进）、清理正文多余空格（保留段首两格）、免费额度 / 软锁计费逻辑（自动分段 100 次与一键转出 30 次，含超额 3 次软提醒后自动降级富文本块能力）、一键转出功能保持回归（新增规则下标题层级 / 首行缩进 / 全部富文本块 / 纯文本兜底 / 降级开关仍完整），以及插件入口的 Obsidian API 冒烟测试。
172 tests cover the placeholder protection mechanism, CRLF/BOM handling, block math, CJK table width, idempotency, nested ordered lists, chapter / ordered-hierarchy detection (Chinese & Arabic numerals, parenthesized `(一)`/`(1)`, multi-level dotted `1.1`/`2.3.1` with `、`/`：`/`:` separators, volume `上卷`/`卷一`, ancient-book chapter titles `……第X`, special section names, leading full-width indentation, `第X讲/编/辑`), hierarchy-level assignment by numbering depth, Chinese-indent paragraph segmentation, Word HTML export (Heading 1–6, first-line indentation, inline emphasis, code blocks, separators, hyperlinks, nested lists, nested blockquotes, aligned tables), end-mark separators, text-layer paragraph indentation and removal, standalone `---` preservation, the one-click Word copy command and its `一键转出` status-bar button (rich text + plain-text fallback), reversible Word decorative-separator (`***`) protection/restoration and standalone-`~~~` / inline `*` `~` → `……` ellipsis conversion (fence-aware, emphasis-preserving), long-document numbering-pattern analysis (family grouping, false-positive exclusion, subheading conversion and following-paragraph indentation), excess-space cleanup (keeping the first-line indent), the free-quota / soft-lock paywall logic (both auto-segmentation 100 uses and one-click Word export 30 uses, including the 3-reminder auto-downgrade of rich-text blocks), a one-click export regression test proving heading hierarchy, first-line indentation, all rich-text blocks, plain-text fallback and the downgrade switch are preserved under the new default rules, and an Obsidian-API smoke test of the plugin entry point.

## 更新简史 / Recent changes

- **v1.5.14**：「一键转出」的 Word 富文本扩展至列表（含嵌套、有序 / 无序）、引用块（含 `> >` 嵌套）与 Markdown 表格（含 `:---:` 对齐、行内加粗 / 链接 / 代码），不再是纯文本字面量；该能力并入现有 30 次额度、默认开启，超额软锁累计「仍要继续」3 次后自动暂停该能力（一键转出仍可用，不硬封），暂停时弹专门的「降级提醒」窗口说明「本次仍兑现完整富文本、从下一次转出开始降级」，设置「六·补」可开关并调整次数上限、重新开启会清零已提醒次数。另新增**长文序号体检**（扫描各种有序符号、归纳编号体系、排除小数 / 量词 / 年份括号 / 句末标点等误伤后确认段落序号，转小标题并给后文首行缩进两格，并入一键排版、免费）与**清理正文多余空格**（保留段首两格），显示名改为 `Chinese format`（插件 ID 不变）。命令 33 条、测试 172 项。 / **Word rich-text export now covers lists** (nested, ordered / unordered), **blockquotes** (nested `> >`) and **Markdown tables** (`:---:` alignment, inline bold / links / code) instead of literal plain text. This capability shares the existing 30-use quota and is on by default; after three "Continue anyway" confirmations past the quota it pauses automatically (export itself keeps working, no hard block), with a dedicated downgrade notice stating that the current export still gets full rich text and degradation starts from the next export. Settings section「六·补」toggles it and the reminder limit; re-enabling resets the reminder counter. Also adds **numbering-pattern scanning** across long documents (detect systematic ordered symbols, exclude false positives, turn paragraph numbers into subheadings, indent following paragraphs — free, part of one-click formatting) and **excess-space cleanup** (keeping the two-character first-line indent); display name changed to `Chinese format` (plugin ID unchanged). Command count 33; tests: 172.
- **v1.5.13**：「一键转出」新增独立免费额度（默认 30 次，超额软锁不硬封），按钮与命令共用计数、仅成功复制后 +1；与自动分段 100 次额度相互独立；新增设置分组「六、一键转出额度」。测试 146 项。 / **One-click Word export free quota**: `一键转出` now has its own free quota of **30 uses** (soft lock, not hard-blocked), independent of the auto-segmentation 100-use quota. The button and the command share one counter, incremented only after a successful clipboard copy (selection copies included; failed copies do not count). New settings section「六、一键转出额度」. Tests: 146.
- **v1.5.12**：设置页顶部新增「支持作者（自愿打赏）」区块展示支付宝收款码（内联进 `main.js`），README 同步收款码；打赏完全自愿、不解锁任何功能，`fundingUrl` 不变。测试 139 项。 / **Alipay donation QR code**: added an optional "支持作者（自愿打赏）" section to the settings tab showing an Alipay QR code (inlined into `main.js`), plus a matching QR code in the README. Donations are fully voluntary and unlock nothing; `fundingUrl` remains unchanged. Tests: 139.
- **v1.5.11**：新增「按中文段首缩进自动分段」（默认纳入一键排版，不删除缩进）；章回识别支持全角缩进、特殊章节名（序章 / 楔子 / 尾声 / 番外 / 后记 / 附录等）与 `第X讲/编/辑`；修复 Word 富文本中的链接输出。命令 31 条、测试 139 项。 / **Chinese-indent paragraph segmentation** (free, enabled by default); **expanded chapter/section detection** (leading full-width indentation, unnumbered sections, `第X讲/编/辑`); **rich-text link fix**. Command count 31; tests: 139.
- **v1.5.10**：「一键转出」默认写 Word 富文本（含纯文本兜底）：按编号粗细把 `第一回/一、/（一）/1.1/1.1.1` 分派为 Word 标题 2~6，正文用真正的首行缩进 2 字符，可选进大纲 / 生成目录；新增「按编号粗细分派标题级别」与「一键转出为 Word 富文本」两个开关。测试 128 项。 / **Word export keeps real heading hierarchy**: `一键转出` writes rich text by default, mapping numbering to Word Heading 2–6 with true first-line indentation; added `chapterHierarchyLevels` and `exportRichHtml` toggles. Tests: 128.
- **v1.5.9**：状态栏新增「一键转出」按钮（转出前用，不改原笔记），配独立显示开关；多级点分编号支持编号后带顿号 / 冒号（`1.1、研究背景`、`1.1：文献综述`、`2.3.1：治法`）并护住小数比例。测试 120 项。 / **`一键转出` status-bar button** with its own show/hide toggle; **multi-level dotted numbering with `、` / `：` separators** while guarding against decimal ratios. Tests: 120.
- **v1.5.8**：章回 / 有序层级识别扩展至括号序号 `（一）`/`（1）`、多级点分 `1.1`/`2.3.1`、卷次 `上卷`/`卷一`、古籍题名「……第X」；单级 `1.`/`1)` 提供独立开关（默认关）；护住年份括号、小数加量词、句中括号等正文行。测试 117 项。 / **Expanded chapter / ordered-hierarchy detection**: parenthesized, multi-level dotted, volume, and ancient-book titles; opt-in single-level `1.`/`1)`; guards against false positives. Tests: 117.
- **v1.5.7**：新增 Word 分隔线与省略号处理：独占行装饰分隔行（`***`/`~~~~~~` 等）转可逆 `<!-- 分隔线：*** -->` 标记、还原命令或复制 Word 时自动恢复；表示省略的独占行 `~~~` 及正文对话中孤立的连续 `*`/`~` 转中文省略号 `……`（可见、不可逆，转回 doc 与 `~~~` 等效），保护成对强调与真围栏代码块；配套设置分组「Word ↔ Markdown 往返」；状态栏按钮「中文排版」改名「一键排版」。命令 30 条、测试 108 项。 / **Word decorative-separator protection & ellipsis conversion**, paired with the「Word ↔ Markdown 往返」settings group; status-bar button renamed to `一键排版`. Command count 30; tests: 108.
- **v1.5.6**：把中文使用说明（`help-zh.md`）内联进 `main.js`，社区目录只发 3 文件也能在 Obsidian 内直接查看；命令 28 条、测试 86 项。 / **Built-in Chinese usage guide** inlined into `main.js`; command count 28; tests: 86.
- **v1.5.5**：`main.js` 自包含，排版引擎内联进主文件，修复社区目录因额外 `formatters.js` 被判 unsupported files 而导致新装失败的问题。 / **Self-contained `main.js`**: engine inlined so the Community directory (3 files only) installs correctly.
- **v1.5.4**：移除不安全的「四个半角空格」缩进选项；修复 `stripMarkdown` 保留独立 `---`；改进段首缩进的段落边界判断；新增「去除段首缩进」与「一键整理并复制为 Word 纯文本」。命令 27 条、测试 85 项。 / Removed unsafe four-space indent option; fixed `stripMarkdown` to keep standalone `---`; added **Remove paragraph indentation** and **One-click format & copy as Word plain text**. Command count 27; tests: 85.
- **v1.5.3**：新增文本层段首缩进命令（`段首缩进两格`）；manifest `name` 改为纯 ASCII `zh-format-master`（插件 ID 不变）；新增 `fundingUrl` 与自愿付费 / 隐私说明。 / Added **text-layer paragraph indentation**; manifest `name` changed to pure ASCII `zh-format-master`; added `fundingUrl` and voluntary-payment / privacy disclosures.
- **v1.5.2**：缩短 manifest `description` 以满足社区目录「不含 Obsidian、≤200 字符」的要求。 / Shortened manifest `description` to comply with directory rules (no "Obsidian", ≤200 chars).
- **v1.5.1**：manifest `name` 改为纯 ASCII，以通过社区目录命名审核（插件 ID 不变）。 / Manifest `name` changed to pure ASCII to pass directory naming review (plugin ID unchanged).
- **v1.5.0**：两项自动分段功能的默认免费额度由 500 次调整为 100 次，软锁策略不变；默认值、设置 / 弹窗文案、披露、测试与文档同步更新。 / Default free quota for the two auto-segmentation features changed from 500 to 100 uses; soft lock unchanged; defaults, UI, disclosure, tests, and docs synced.
- **v1.4.0**：修复块级公式保护、Windows CRLF 与 UTF-8 BOM、嵌套占位符还原、有序列表按层级编号、主题分隔线误判、完结分隔符幂等、章回识别排除「第三回合 / 第一节课」等；更早期细节见 `使用说明.md` 的版本简史。 / Fixed block math protection, CRLF/BOM, nested placeholders, per-level ordered-list numbering, thematic-break misdetection, end-mark idempotency, and compound-word false positives; see `使用说明.md` for earlier details.

## 说明 / Notes

- 界面与命令名均为中文，因为本插件面向中文笔记。 / Interface and command names are in Chinese, as the plugin targets Chinese-language notes.
- 「英文标点转中文」默认关闭——仅建议用于纯中文正文，英文引文较多的笔记不要开；纯英文行不受影响。 / "Convert English punctuation to Chinese" is off by default — enable only for pure Chinese prose, not notes with many English quotations. Pure English lines are left unchanged.
- 表格对齐按显示宽度（汉字 = 2 格）计算，含嵌套语法的复杂表格建议运行后目检。 / Table alignment uses display width (Chinese = 2 cells); visually check complex tables with nested syntax after running.
- Word 富文本导出保留标题、段落、行内强调、代码块、分隔线、省略号、链接，以及列表（含嵌套）、引用块（含嵌套）与表格（含对齐）；设置里可关掉后三类，让它们按纯文本兜底。 / Word HTML export keeps headings, paragraphs, inline emphasis, code blocks, separators, ellipses, links, and — since v1.5.14 — lists (nested included), blockquotes (nested included) and tables (with alignment). The latter three can be turned off in settings to fall back to literal plain text.
