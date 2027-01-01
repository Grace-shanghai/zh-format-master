/*
 * main.js —— 中文格式统一排版（zh-format-master）Obsidian 插件入口
 * 本文件由 build.js 自动生成（引擎已内联），请勿直接编辑。
 * 修改请改 formatters.js / main.src.js 后运行：node build.js
 */
/*
 * main.src.js —— Chinese Format（插件 id：zh-format-master）Obsidian 插件入口源码
 *
 * 引擎在 formatters.js，经 build.js 内联后产出自包含的 main.js。
 * 请修改本文件后运行：node build.js
 */

'use strict';

const { Plugin, PluginSettingTab, Setting, Notice, MarkdownView, Modal, MarkdownRenderer, setIcon } = require('obsidian');
const F = (function () {
  const module = { exports: {} };
  const exports = module.exports;
/*
 * formatters.js —— 中文格式统一排版插件的纯文本格式化引擎
 *
 * 设计要点：
 * 1. 所有规则前先做「片段保护」：YAML frontmatter、围栏代码块、块公式、
 *    Obsidian 注释、行内代码、行内公式、Wiki/普通链接与图片一律替换为
 *    私有区占位符，处理完毕再还原。彻底解决老插件和正则「不认代码块」的问题。
 * 2. 全部规则都是纯函数，可脱离 Obsidian 单独测试，天然幂等、可重复执行。
 * 3. 一键规范化按安全顺序串行执行：先修断行，再统一标记，最后处理空行与间距。
 */

'use strict';

const TOKEN_OPEN = '\uE000';
const TOKEN_CLOSE = '\uE001';
// B = 块级片段（占整行），I = 行内片段
const TOKEN_RE = /\uE000([BI])(\d+)\uE001/g;
const BLOCK_TOKEN_LINE_RE = /^[ \t]*\uE000B\d+\uE001[ \t]*$/;

const CJK = '\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff';
const CJK_CHAR = new RegExp('[' + CJK + ']');
const WIDE_CHAR = /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;

const DEFAULT_SETTINGS = {
  // 一键规范化启用的规则
  rules: {
    splitParagraphsByIndent: true, // 按中文段首缩进识别段落并补空行；只补空行，不删缩进
    mergeBrokenParagraphs: true,
    fixBrokenSyntax: true,
    normalizeBulletList: true,
    normalizeOrderedList: true,
    fixHeadingSpace: true,
    fixHeadingIncrement: true,
    alignTableColumns: true,
    convertEnglishPunctuation: false,
    spaceCjkLatin: false, // 默认关：避免统一格式后留下可见空格；需要时用「添加中英/中数间隔」命令
    removeSpaceAroundCjkPunct: true,
    trimTrailingSpaces: true,
    removeExtraSpaces: true,    // 清理正文多余可见空格（保留段首两格缩进）
    autoOrderedHeadings: true,  // 长文序号规律体检 → 段落序号转小标题 → 后文缩进两格（并入一键排版）
    removeRedundantBlankLines: true, // 收尾删除文首/文末、列表/表格/引用块内部的多余空行
    collapseBlankLines: true,
    blankLinesAroundBlocks: true,
    ensureFinalNewline: true,
    detectChapterHeadings: false, // 结构识别较激进，默认仅手动命令调用，可在设置纳入一键
    insertEndMarkSeparator: false, // 同上，按需手动或设置开启
    indentParagraphs: false        // 段首加两个全角空格（文本层，导出仍保留）；默认仅手动命令调用
  },
  indentChars: '\u3000\u3000',   // 段首缩进字符，默认两个全角空格（中文「空两格」）
  indentEveryLine: false,        // 逐行缩进（适合单行分段的古籍/小说）；默认仅每段首行
  bulletStyle: '-',          // '-' | '*' | '+'
  maxConsecutiveBlankLines: 1,
  spaceAroundNumbers: true,  // 中英间隔是否包含数字
  autoOrderedHeadingsMinCount: 2, // 判定「文中格式相对固定」时，同一编号体系至少重复出现的次数
  autoOrderedHeadingsNormalize: true,  // 混乱序号自动统一为文中出现最多的写法（默认开；关则只统一层级、原文序号不动）
  autoOrderedHeadingsTarget: 'auto',    // 目标写法：'auto' 取出现最多者，也可指定 chapter:cn / chapter:ar / dunhao:cn / dunhao:ar / paren:cn / paren:ar / dot:dot / singleDot:ar
  autoOrderedHeadingsRenumber: true,    // 统一写法时按全文出现顺序连续重排序号值，避免混用后出现重复编号
  autoOrderedHeadingsStrictSequence: false, // 严格连续：连目标写法行也按出现顺序重排（默认关，宁可少改原文）
  autoOrderedHeadingsMaxLevels: 6,  // 标题 / 大纲层级上限（3~6，默认 6 不削弱原有 h1~h6；设 5 即常用 3~5 级）
  keepHardLineBreaks: false, // 行尾两个空格的硬换行是否保留
  chapterUpperLevel: 1,      // 第一个「第X回/一、」之前内容提升为上一级标题的级别
  chapterLowerLevel: 2,      // 「第X回/章/节」「一、」识别为下一级标题的级别
  chapterAutoLevel: false,   // 依据已有标题层级自动决定上下级
  chapterNumberAsHeading: true, // 同时把「一、」「（一）」「1.1」「上卷」「……第X」等有序层级行识别为标题
  chapterSingleDotAsHeading: false, // 是否把「1. 标题」「1) 标题」单级编号也识别为标题（默认关，避免把有序列表变标题）
  chapterHierarchyLevels: false, // 章回识别是否按编号粗细分派不同标题级别（默认关，保持原有同级行为；一键转出 Word 时始终分派）
  exportRichHtml: true,          // 一键转出是否写富文本（标题样式+首行缩进），关闭则退回纯文本
  endMarkers: '完,全文完,本章完,本回完,完结,终,完畢,The End', // 命中即插入分页分隔符的完结标记
  endSeparator: '---',       // 分页分隔符（可设为 --- / *** / ___ 等）
  endSeparatorPrintBreak: false, // 打印/导出时是否让分隔符强制分页
  endSeparatorSkipLast: true,    // 文末最后一个完结标记后不再插分隔符
  paragraphSpacing: '1.15em',
  lineHeight: '1.75',
  firstLineIndent: false,
  applyStyles: false,
  backupBeforeFormat: false,
  showStatusBar: true,
  showExportStatusBar: true,  // 状态栏「一键转出」按钮（转出前用，复制为可直接粘贴 Word 的内容，默认富文本）
  // 格式工具栏（类 Word 顶部工具栏风格）
  toolbarPosition: 'top',    // 'top' 视图顶部 | 'floating' 编辑区上方浮动 | 'hidden' 不显示（仍可用状态栏）
  toolbarCompact: true,     // tiny：只显示图标，名称走悬停提示；关则图标 + 中文短标签
  toolbarPreset: 'common',  // 'minimal' 仅两个主按钮 | 'common' 主按钮 + 常用命令 | 'full' 全部
  autoRestoreSep: true,      // 去语法 / 复制 Word 时自动把「分隔线」标记还原为原始 *** / ~~~
  // 自动分段（章回识别 / 完结分页）：免费额度与超额软锁
  autoSegmentUsage: 0,          // 已成功执行自动分段的次数
  autoSegmentLimit: 100,        // 免费额度
  autoSegmentPaywallEnabled: true, // 达到额度后是否弹出付费确认（软锁）
  autoSegmentSponsorUrl: '',    // 付费 / 赞助链接（可选，显示在提示弹窗中）
  autoSegmentMessage: '',       // 自定义付费提示文案（可选）
  // 一键转出（复制为可粘贴 Word 的富文本/纯文本）：免费额度与超额软锁
  exportUsage: 0,               // 已成功执行一键转出的次数
  exportLimit: 30,              // 免费额度（默认 30）
  exportPaywallEnabled: true,   // 达到额度后是否弹出付费确认（软锁）
  exportMessage: '',            // 自定义付费提示文案（可选）
  // 列表/引用块/表格转 Word 富文本（并入一键转出 30 次额度，不新增计数）
  exportRichBlocks: true,             // 默认开；超额软锁累计确认 3 次后自动关闭，一键转出仍可用
  exportRichBlocksReminderLimit: 3,  // 超额后允许「仍要继续」的次数，达到后自动降级该能力
  exportPaywallContinueCount: 0     // 超额后已确认「仍要继续」的次数
};

/** 属于「自动分段」、受免费额度约束的规则 */
const AUTO_SEGMENT_RULES = ['detectChapterHeadings', 'insertEndMarkSeparator'];

function isAutoSegmentRule(name) {
  return AUTO_SEGMENT_RULES.includes(name);
}

/**
 * 规范化段首缩进字符：行首四个及以上半角空格或 Tab 会被 Markdown
 * 当成缩进代码块，因此这类值统一回退到默认的两个全角空格。
 */
function normalizeIndentChars(value) {
  if (typeof value !== 'string') return DEFAULT_SETTINGS.indentChars;
  if (value === '') return '';
  if (/^ {4,}/.test(value) || value.includes('\t') || /[\r\n]/.test(value)) {
    return DEFAULT_SETTINGS.indentChars;
  }
  return value;
}

/** 是否已用尽免费额度且开启了软锁（自动分段 100 次） */
function needsPaymentGate(settings) {
  const cfg = mergeSettings(settings);
  return !!cfg.autoSegmentPaywallEnabled && (Number(cfg.autoSegmentUsage) || 0) >= (Number(cfg.autoSegmentLimit) || 0);
}

/** 一键转出是否已用尽免费额度且开启了软锁（默认 30 次） */
function needsExportPaymentGate(settings) {
  const cfg = mergeSettings(settings);
  return !!cfg.exportPaywallEnabled && (Number(cfg.exportUsage) || 0) >= (Number(cfg.exportLimit) || 0);
}

/**
 * 超额软锁累计「仍要继续」达到上限后，是否应关闭「列表/引用/表格富文本」能力。
 * 只降级该能力，一键转出本身仍可用（不硬封）；关闭后返回 false，避免重复提示。
 */
function shouldDisableRichBlocks(settings) {
  const cfg = mergeSettings(settings);
  if (cfg.exportRichBlocks === false) return false;
  const limit = Math.max(0, Number(cfg.exportRichBlocksReminderLimit) || 0);
  return (Number(cfg.exportPaywallContinueCount) || 0) >= limit;
}

function mergeSettings(overrides) {
  const s = Object.assign({}, DEFAULT_SETTINGS, overrides || {});
  s.rules = Object.assign({}, DEFAULT_SETTINGS.rules, (overrides && overrides.rules) || {});
  s.indentChars = normalizeIndentChars(s.indentChars);
  return s;
}

/* ============================================================
 * 一、片段保护
 * ============================================================ */

const BOM = '\uFEFF';

function detectLineEnding(text) {
  if (text.includes('\r\n')) return '\r\n';
  if (text.includes('\r')) return '\r';
  return '\n';
}

function normalizeLineEndings(text) {
  return text.replace(/\r\n?/g, '\n');
}

function restoreLineEndings(text, eol) {
  return eol === '\n' ? text : text.replace(/\n/g, eol);
}

/**
 * 公开入口统一处理 BOM 与 CRLF：规则内部始终使用 LF，
 * 结束后再按原文件的换行风格写回，避免 Windows 下代码围栏闭合失败。
 */
function withCleanLineEndings(text, fn) {
  const hasBom = text.charCodeAt(0) === 0xfeff;
  const eol = detectLineEnding(text);
  const source = normalizeLineEndings(hasBom ? text.slice(1) : text);
  const out = fn(source);
  if (typeof out === 'string') {
    const restored = restoreLineEndings(out, eol);
    return hasBom ? BOM + restored : restored;
  }
  if (out && typeof out.text === 'string') {
    const restored = restoreLineEndings(out.text, eol);
    out.text = hasBom ? BOM + restored : restored;
  }
  return out;
}

/*
 * 显式换行标记归一：必须发生在 protectFragments 之前。
 * 从 Word / 网页 / doc 粘进来的文本常带 <br>、<br/>、<w:br/>、<bar> 之类换行标记，
 * 或只含 &nbsp; / \u00A0 的「看着是空行、其实有内容」的行。protectFragments 会把
 * <...> 当 HTML 标签保护成占位符，后续空行规则看不到它们，一键转出到 Word 时
 * 这些行就变成 <p>&lt;br&gt;</p> / <p>&amp;nbsp;</p> 的可见空行。
 * 这里把独占一行的这类标记清空成真空行，交给 collapseBlankLines /
 * removeRedundantBlankLines 正常压缩；行内标记保留，由 inlineToHtml 转成真 <br>。
 */
const BREAK_MARKER_ANY_RE = /<\s*\/?\s*(?:br|bar|w:br|v:br)\b[^>]*\/?\s*>|&(?:nbsp|#160|#xa0|#x0a0);|[\u00a0\v\f\u2028\u2029]/gi;

function normalizeBreakMarkers(protectedText, p) {
  return protectedText.split('\n').map((line) => {
    // 块级占位符（YAML / 围栏代码 / 块公式 / 分隔线标记）整行原样保留，内部内容不受影响
    if (BLOCK_TOKEN_LINE_RE.test(line)) return line;
    let cleaned = line.replace(TOKEN_RE, (tok) => {
      if (!p || !p.map.has(tok)) return tok;
      return p.kinds.get(tok) === 'htmltag' ? '' : tok;
    });
    cleaned = cleaned.replace(BREAK_MARKER_ANY_RE, '');
    // 独占一行的换行标记 / &nbsp; / 空 HTML 标签 → 真空行；行内标记保留，交给 inlineToHtml 转成真 <br>
    if (cleaned !== line && cleaned.trim() === '') return '';
    return line;
  }).join('\n');
}

function isBreakTag(content) {
  return /^<\s*\/?\s*(?:br|bar|w:br|v:br)\b[^>]*\/?\s*>$/i.test(content || '');
}

function protectFragments(text) {
  let counter = 0;
  const map = new Map();
  const kinds = new Map();
  const add = (content, type, kind) => {
    const token = TOKEN_OPEN + type + (counter++) + TOKEN_CLOSE;
    map.set(token, content);
    kinds.set(token, kind);
    return token;
  };
  // 支持嵌套占位符（例如注释里含链接或链接 URL 里含 %%）：反复还原直到稳定
  const restore = (s) => {
    let out = s;
    for (let depth = 0; depth < 20; depth++) {
      const next = out.replace(TOKEN_RE, (m) => (map.has(m) ? map.get(m) : m));
      if (next === out) return out;
      out = next;
    }
    return out;
  };

  // 1) YAML frontmatter（仅文档开头）
  let work = text;
  work = work.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?=\r?\n|$)/, (m) => add(m, 'B', 'frontmatter'));

  // 2) 围栏代码块与块级公式：逐行扫描，成对闭合
  const lines = work.split('\n');
  const out = [];
  let fence = null; // { ch, len }
  let mathBlock = false;
  let buffer = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      buffer.push(line);
      const close = new RegExp('^[ \\t]{0,3}' + fence.ch + '{' + fence.len + ',}[ \\t]*$');
      if (close.test(line)) {
        out.push(add(buffer.join('\n'), 'B', 'fence'));
        fence = null;
        buffer = [];
      }
      continue;
    }
    if (mathBlock) {
      buffer.push(line);
      if (line.trim() === '$$' || /\$\$[ \t]*$/.test(line)) {
        out.push(add(buffer.join('\n'), 'B', 'mathblock'));
        mathBlock = false;
        buffer = [];
      }
      continue;
    }
    const fm = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
    if (fm) {
      fence = { ch: fm[1][0], len: fm[1].length };
      buffer = [line];
      continue;
    }
    // 单行块公式 $$...$$（整行）
    if (/^[ \t]*\$\$[\s\S]*\$\$[ \t]*$/.test(line)) {
      out.push(add(line, 'B', 'mathblock'));
      continue;
    }
    // 多行块公式：以 $$ 开头的一行（可以只有 $$）
    if (/^[ \t]*\$\$/.test(line)) {
      mathBlock = true;
      buffer = [line];
      continue;
    }
    out.push(line);
  }
  if (fence || mathBlock) {
    // 未闭合的代码块 / 公式块到文末：末尾换行是文件结尾而非内容，去掉以保证重复执行幂等
    if (buffer.length > 1 && buffer[buffer.length - 1] === '') buffer.pop();
    out.push(add(buffer.join('\n'), 'B', fence ? 'fence' : 'mathblock'));
  }
  work = out.join('\n');

  // 3) 行内片段：图片 / 链接 / Wiki 链接 / 行内代码 / 行内公式 / 自动链接 / HTML 标签 / 裸 URL
  const inlineRe = /!\[\[[^\]\n]+\]\]|!\[[^\]\n]*\]\([^)\n]+\)|\[\[[^\]\n]+\]\]|\[[^\]\n]*\]\([^)\n]+\)|(?<![\\`])(`+)(?!`)([^\n]*?)(?<!`)\1(?!`)|\$\$(?!\$)[^$\n]*?\$\$|(?<![\\$])\$(?!\$)(?=\S)[^$\n]*?(?<=\S)\$(?!\$)|<(?:https?|mailto|ftp)[^>\s]+>|<\/?[A-Za-z][^>\n]*>|\b(?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi;
  work = work.replace(inlineRe, (m) => {
    let kind = 'url';
    if (m.startsWith('![[')) kind = 'embed';
    else if (m.startsWith('![')) kind = 'image';
    else if (m.startsWith('[[')) kind = 'wikilink';
    else if (m.startsWith('[')) kind = 'link';
    else if (m.startsWith('`')) kind = 'inlinecode';
    else if (m.startsWith('$')) kind = 'inlinemath';
    else if (m.startsWith('<')) kind = /^<(?:https?|mailto|ftp)/i.test(m) ? 'autolink' : 'htmltag';
    else if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(m)) kind = 'email';
    return add(m, 'I', kind);
  });

  // 4) 独占一行的「分隔线」注释：用块级占位保护，使其作为结构行不被合并段落误吞
  work = work.replace(/^[ \t]*<!--\s*分隔线[:：]\s*[*~][*~ \t]*?\s*-->[ \t]*$/gm, (m) => add(m, 'B', 'sep'));

  // 5) Obsidian 注释 %%...%% 与 HTML 注释 <!--...-->
  // 放在行内片段之后：代码、链接里的 %% 先被保护，不会与注释跨段配对。
  work = work.replace(/%%[\s\S]*?%%/g, (m) => add(m, 'I', 'comment'));
  work = work.replace(/<!--[\s\S]*?-->/g, (m) => add(m, 'I', 'htmlcomment'));

  return { text: work, restore, map, kinds };
}

/* ============================================================
 * 二、基础工具
 * ============================================================ */

const SENTENCE_END = /[。！？；：.!?;:)\]】》」』”’]$/;
const SENTENCE_PUNCT_END_RE = /[。；，！？,;.!?](?:[ \t]*)$/;
const THEMATIC_BREAK_RE = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const STRUCTURAL_LINE = /^\s*(?:#{1,6}(?:[ \t]|$)|>|[-*+]\s+|\d+[.)]\s+|\||\uE000B\d+\uE001)/;
// 整行只有一个行内占位符（图片 / 嵌入 / 单独成行的链接、公式、代码）：不是正文段落，
// 不该被写入段首缩进，也不该被当成普通段落参与空行判断，保证「图片 / 表格保持原样、原位」。
const INLINE_TOKEN_ONLY_LINE_RE = /^[ \t\u3000]*\uE000I\d+\uE001[ \t\u3000]*$/;

function isStructural(line) {
  return STRUCTURAL_LINE.test(line) || THEMATIC_BREAK_RE.test(line) || BLOCK_TOKEN_LINE_RE.test(line)
    || INLINE_TOKEN_ONLY_LINE_RE.test(line) || line.trim() === '';
}

function visualWidth(str, map) {
  const real = str.replace(TOKEN_RE, (m) => (map.has(m) ? map.get(m) : ''));
  let width = 0;
  for (const ch of real.replace(/\\(.)/g, '$1')) {
    if (ch === '\n' || ch === '\r') continue;
    width += WIDE_CHAR.test(ch) ? 2 : 1;
  }
  return width;
}

function padCell(content, width, align, map) {
  const w = visualWidth(content, map);
  const diff = Math.max(0, width - w);
  if (align === 'right') return ' '.repeat(diff) + content;
  if (align === 'center') {
    const left = Math.floor(diff / 2);
    return ' '.repeat(left) + content + ' '.repeat(diff - left);
  }
  return content + ' '.repeat(diff);
}

/* ============================================================
 * 三、逐条规则（输入输出均为「已保护」文本）
 * ============================================================ */

/** 修复 PDF / 网页复制来的意外断行；空行分隔的段落不被合并 */
function mergeBrokenParagraphs(protectedText, cfg) {
  const endMarks = parseEndMarkers(cfg && cfg.endMarkers);
  const isEndMarkLine = (l) => endMarks.has(endMarkCore(l));
  const blocks = protectedText.split(/(\n{2,})/);
  const result = [];
  for (let i = 0; i < blocks.length; i++) {
    if (/^\n{2,}$/.test(blocks[i])) {
      result.push(blocks[i]);
      continue;
    }
    const lines = blocks[i].split('\n');
    const merged = [];
    for (let j = 0; j < lines.length; j++) {
      const line = lines[j];
      const prev = merged.length ? merged[merged.length - 1] : null;
      const canContinue =
        prev !== null &&
        prev.trim() !== '' &&
        !SENTENCE_END.test(prev.trim()) &&
        !isStructural(line) &&
        !isStructural(prev) &&
        !isEndMarkLine(line) &&
        !isEndMarkLine(prev) &&
        !/\s$/.test(prev);
      if (canContinue) {
        const a = prev.slice(-1);
        const b = line.slice(0, 1);
        const joinSpace = /[A-Za-z0-9]/.test(a) && /[A-Za-z0-9]/.test(b) ? ' ' : '';
        merged[merged.length - 1] = prev + joinSpace + line.trimStart();
      } else {
        merged.push(line);
      }
    }
    result.push(merged.join('\n'));
  }
  return result.join('');
}

/** 修复常见错误语法：1。列表、误用的【】() 链接 */
function fixBrokenSyntax(protectedText) {
  return protectedText
    // 允许全角段首缩进：整理后的正文行可能已被写入「　　」再走到本规则
    .replace(/^([ \t\u3000]*\d+)。[ \t]*/gm, '$1. ')
    // URL 已被占位符保护，且裸 URL 正则常连右括号一起吞掉：占位符情形还原时自带右括号，
    // 不再补；普通文本情形则补回被可选匹配消费掉的右括号。
    .replace(/【([^】\n]+)】\((\uE000I\d+\uE001|[^)\n]+)\)?/g,
      (m, a, b) => '[' + a + '](' + b + (/^\uE000I\d+\uE001$/.test(b) ? '' : ')'));
}

/** 无序列表符号统一（- / * / +），并转换 •、●、· 等伪列表；分割线（* * *）保持不变 */
function normalizeBulletList(protectedText, style) {
  const s = style === '*' || style === '+' ? style : '-';
  return protectedText
    .split('\n')
    .map((line) => {
      if (THEMATIC_BREAK_RE.test(line)) return line;
      return line.replace(/^([ \t]*)(?:[-*+]|[\u2022\u25cf\u25cb\u00b7])[ \t]+/, '$1' + s + ' ');
    })
    .join('\n');
}

/** 有序列表编号连续重排；按缩进维护栈，嵌套列表与续行不会打断外层编号 */
function normalizeOrderedList(protectedText) {
  const lines = protectedText.split('\n');
  const stack = []; // { indent, marker, num }
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([ \t]*)(\d+)([.)])[ \t]+(.*)$/);
    if (m) {
      const indent = m[1].length;
      const marker = m[3];
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
      let top = stack[stack.length - 1];
      if (top && top.indent === indent) {
        if (top.marker === marker) top.num++;
        else {
          top.marker = marker;
          top.num = 1;
        }
      } else {
        top = { indent, marker, num: 1 };
        stack.push(top);
      }
      lines[i] = m[1] + top.num + marker + ' ' + m[4];
    } else if (lines[i].trim() !== '') {
      const indent = (lines[i].match(/^[ \t]*/) || [''])[0].length;
      // 缩进更深的行视为列表项续行，不清空编号栈；同级的正文才重置
      if (!stack.length || indent <= stack[stack.length - 1].indent) stack.length = 0;
    }
  }
  return lines.join('\n');
}

/** 修 ##标题 这类缺少空格的写法 */
function fixHeadingSpace(protectedText) {
  return protectedText.replace(/^(#{1,6})([^# \t])/gm, '$1 $2');
}

/** 标题层级不跳级（仅在已有上级标题时收敛，避免误改首个标题） */
function fixHeadingIncrement(protectedText) {
  const lines = protectedText.split('\n');
  let prev = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([ \t]*)(#{1,6})([ \t]+)(.*)$/);
    if (!m) continue;
    let level = m[2].length;
    if (prev > 0 && level > prev + 1) level = prev + 1;
    lines[i] = m[1] + '#'.repeat(level) + m[3] + m[4];
    prev = level;
  }
  return lines.join('\n');
}

/** 标题层级统一升 / 降一级（clamp 在 1~6） */
function shiftHeadingLevel(protectedText, delta) {
  const d = delta < 0 ? -1 : 1;
  return protectedText.replace(/^([ \t]*)(#{1,6})([ \t]+)/gm, (m, indent, hashes, sp) => {
    const level = Math.min(6, Math.max(1, hashes.length + d));
    return indent + '#'.repeat(level) + sp;
  });
}

/** 表格竖线对齐（按中文显示宽度计算，支持 :--- / :---: / ---: ） */
function alignTableColumns(protectedText, map) {
  const lines = protectedText.split('\n');
  const isTableLine = (l) => /^[ \t]*\|/.test(l) && /\|[ \t]*$/.test(l);
  // 分隔行必须带 |，否则「| 标题 | 下一行 ---」会被误当成表格，把独立分割线 / setext 标题吃掉
  const isDivider = (l) => l.includes('|') && l.includes('-')
    && /^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/.test(l);

  const splitCells = (line) => {
    let inner = line.trim();
    if (inner.startsWith('|')) inner = inner.slice(1);
    if (inner.endsWith('|')) inner = inner.slice(0, -1);
    // 忽略 \| 转义分隔符
    const cells = [];
    let cur = '';
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '\\' && inner[i + 1] === '|') {
        cur += '\\|';
        i++;
      } else if (inner[i] === '|') {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += inner[i];
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  for (let i = 0; i < lines.length; i++) {
    if (!isTableLine(lines[i]) || i + 1 >= lines.length || !isDivider(lines[i + 1])) continue;
    const start = i;
    let end = i + 1;
    while (end + 1 < lines.length && isTableLine(lines[end + 1]) && !isDivider(lines[end + 1])) end++;

    const tableLines = lines.slice(start, end + 1);
    const parsed = tableLines.map((l, idx) => ({
      cells: splitCells(l),
      isDivider: idx === 1
    }));
    const aligns = parsed[1].cells.map((c) =>
      /^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'right' : 'left'
    );
    const colCount = Math.max(...parsed.map((r) => r.cells.length));
    const widths = new Array(colCount).fill(0);
    for (const row of parsed) {
      if (row.isDivider) continue;
      for (let c = 0; c < row.cells.length; c++) {
        widths[c] = Math.max(widths[c], visualWidth(row.cells[c], map));
      }
    }
    for (let c = 0; c < colCount; c++) widths[c] = Math.max(widths[c], 3);
    // 对齐后的分隔行每列仍须至少 3 个短横（两侧冒号另算），否则 GFM / Word 导出会
    // 把它当成普通正文行，整张表在「一键转出」时无法识别为表格。
    for (let c = 0; c < colCount; c++) {
      const content = parsed[1].cells[c] || '';
      const leftColon = content.startsWith(':');
      const rightColon = content.endsWith(':');
      widths[c] = Math.max(widths[c], 3 + (leftColon ? 1 : 0) + (rightColon ? 1 : 0));
    }

    for (let r = 0; r < parsed.length; r++) {
      const row = parsed[r];
      const padded = [];
      for (let c = 0; c < colCount; c++) {
        const content = row.cells[c] || '';
        if (row.isDivider) {
          const leftColon = content.startsWith(':');
          const rightColon = content.endsWith(':');
          const dashes = '-'.repeat(Math.max(1, widths[c] - (leftColon ? 1 : 0) - (rightColon ? 1 : 0)));
          padded.push((leftColon ? ':' : '') + dashes + (rightColon ? ':' : ''));
        } else {
          padded.push(padCell(content, widths[c], aligns[c] || 'left', map));
        }
      }
      lines[start + r] = '| ' + padded.join(' | ') + ' |';
    }
    i = end;
  }
  return lines.join('\n');
}

/** 英文标点按中文语境转全角（保守策略：仅当紧邻中文字符时转换） */
function convertEnglishPunctuation(protectedText) {
  const pairs = [
    [',', '，'], [';', '；'], [':', '：'], ['?', '？'], ['!', '！'],
    ['(', '（'], [')', '）']
  ];
  let s = protectedText;
  for (const [en, zh] of pairs) {
    const esc = en === '(' || en === ')' || en === '?' || en === '.' ? '\\' + en : en;
    const reLeft = new RegExp('([' + CJK + '])' + esc, 'g');
    s = s.replace(reLeft, '$1' + zh);
    const reRight = new RegExp(esc + '([' + CJK + '])', 'g');
    s = s.replace(reRight, zh + '$1');
  }
  // 英文词或数字后的标点，若其后紧跟空白 + 中文，也视为中文句内标点
  s = s.replace(new RegExp('([A-Za-z0-9]),[ \\t]+(?=[' + CJK + '])', 'g'), '$1， ');
  s = s.replace(new RegExp('([A-Za-z0-9]);[ \\t]+(?=[' + CJK + '])', 'g'), '$1； ');
  s = s.replace(new RegExp('([A-Za-z0-9]):[ \\t]+(?=[' + CJK + '])', 'g'), '$1： ');
  s = s.replace(new RegExp('([A-Za-z0-9])![ \\t]+(?=[' + CJK + '])', 'g'), '$1！ ');
  s = s.replace(new RegExp('([A-Za-z0-9])\\?[ \\t]+(?=[' + CJK + '])', 'g'), '$1？ ');
  // 句号：只在行内有中文时转换行尾句号，避免误伤 3.14、文件名与纯英文行
  s = s
    .split('\n')
    .map((line) => (CJK_CHAR.test(line) ? line.replace(/\.([ \t]*)$/, '。$1') : line))
    .join('\n');
  s = s.replace(new RegExp('([' + CJK + '])\\.(?=[ \\t])', 'g'), '$1。');
  return s;
}

/** 中文与英文 / 数字之间补空格 */
function spaceCjkLatin(protectedText, withNumbers) {
  const latin = withNumbers === false ? 'A-Za-z' : 'A-Za-z0-9';
  return protectedText
    .replace(new RegExp('([' + CJK + '])([' + latin + '])', 'g'), '$1 $2')
    .replace(new RegExp('([' + latin + '])([' + CJK + '])', 'g'), '$1 $2');
}

/** 清理全角标点旁多余的空格（标点保留 # / - / > / 1. 等 Markdown 块标记后的必要空格） */
function removeSpaceAroundCjkPunct(protectedText) {
  const markerOnly = /^[ \t]*(?:(?:#{1,6}|>|[-*+]|\d+[.)])[ \t]*)+$/;
  return protectedText
    .split('\n')
    .map((line) =>
      line.replace(/[ \t]+([，。！？；：、）】》」』（【《「『])/g, (m, punct, offset, whole) => {
        const before = whole.slice(0, offset);
        if (before.trim() === '' || markerOnly.test(before)) return m;
        return punct;
      })
    )
    .join('\n')
    .replace(/([，。！？；：、）】》」』])[ \t]+/g, '$1')
    .replace(/([（【《「『])[ \t]+/g, '$1');
}

/** 去除行尾空格 */
function trimTrailingSpaces(protectedText, keepHardLineBreaks) {
  if (keepHardLineBreaks) {
    return protectedText
      .split('\n')
      .map((line) => (/  $/.test(line) ? line.replace(/[ \t]*  $/, '  ') : line.replace(/[ \t]+$/, '')))
      .join('\n');
  }
  return protectedText.replace(/[ \t]+$/gm, '');
}

/** 压缩连续空行（含只有空格的“空行”），最多保留 max 个空行 */
function collapseBlankLines(protectedText, max) {
  const n = Number(max);
  const m = Math.max(0, Number.isFinite(n) ? n : 1);
  const lines = protectedText.split('\n');
  const endedWithNewline = lines.length > 1 && lines[lines.length - 1] === '';
  if (endedWithNewline) lines.pop();
  const out = [];
  let blankRun = 0;
  for (const line of lines) {
    if (line.trim() === '') {
      blankRun++;
      if (blankRun <= m) out.push('');
    } else {
      blankRun = 0;
      out.push(line);
    }
  }
  const joined = out.join('\n');
  return endedWithNewline ? joined + '\n' : joined;
}

/**
 * 去除「多余但只有一行」的空行——这是压缩连续空行管不到的部分：
 * 文首 / 文末空行、同一列表内部、同一标准表格（表格行以 | 开头）内部、同一引用块内部被插入的空行。
 * 段落之间与块前后的单个空行是中文分段与 Markdown 块语义所必需，一律保留；
 * 代码块 / YAML / 块公式已被块级占位符保护，内部空行不受影响。
 */
function removeRedundantBlankLines(protectedText) {
  const lines = String(protectedText).split('\n');
  const isList = (l) => /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/.test(l);
  const isOrderedList = (l) => /^[ \t]*\d+[.)][ \t]+/.test(l);
  // 只把以 | 开头的行视为表格行：普通段落里的「A | B」不能被当成表格而吞掉空行。
  // （无外侧竖线的表格在观测上无法与这类正文稳定区分，宁可保留空行、不破坏段落。）
  const isTable = (l) => /^[ \t]*\|/.test(l) && !/^[ \t]{0,3}>/.test(l);
  const isQuote = (l) => /^[ \t]{0,3}>/.test(l);
  const nextNonBlankIndex = (start) => {
    for (let j = start; j < lines.length; j++) {
      if (lines[j].trim() !== '') return j;
    }
    return -1;
  };
  // 只有周围确实存在 Markdown 表格分隔行（--- | ---）时，才把两行看成同一张表；
  // 避免把正文里的「A | B」两段误当表格而删掉段落空行。
  const hasTableSeparatorAround = (blankIndex) => {
    const scan = (start, step) => {
      for (let j = start; j >= 0 && j < lines.length; j += step) {
        const l = lines[j];
        if (l.trim() === '') continue;
        if (!isTable(l)) return false;
        if (isTableSepLine(l)) return true;
      }
      return false;
    };
    return scan(blankIndex - 1, -1) || scan(blankIndex + 1, 1);
  };
  const out = [];
  let seenContent = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() !== '') { out.push(line); seenContent = true; continue; }
    if (!seenContent) continue;                 // 文首空行
    const nextIndex = nextNonBlankIndex(i + 1);
    const next = nextIndex >= 0 ? lines[nextIndex] : '';
    if (next === '') continue;                   // 文末空行，交 ensureFinalNewline 收尾
    // 下一行若是新表格的表头（后面跟分隔行），空行属于块边界，必须保留；
    // 否则「两张相邻表格」会被误拼成一张表。
    const afterNextIndex = nextNonBlankIndex(nextIndex + 1);
    if (isTable(next) && afterNextIndex >= 0 && isTableSepLine(lines[afterNextIndex])) {
      out.push('');
      continue;
    }
    const prev = out.length ? out[out.length - 1] : '';
    const sameList = isList(prev) && isList(next) && isOrderedList(prev) === isOrderedList(next);
    const sameTable = isTable(prev) && isTable(next) && hasTableSeparatorAround(i);
    const sameQuote = isQuote(prev) && isQuote(next);
    if (sameList || sameTable || sameQuote) continue;
    out.push('');
  }
  return out.join('\n');
}

/** 标题、表格、代码块、引用、分割线等块元素前后补空行 */
function blankLinesAroundBlocks(protectedText, max) {
  const lines = protectedText.split('\n');
  const isBlockStart = (l) =>
    /^[ \t]{0,3}#{1,6}[ \t]+/.test(l) ||
    BLOCK_TOKEN_LINE_RE.test(l) ||
    /^[ \t]*\|/.test(l) ||
    /^[ \t]{0,3}>/.test(l) ||
    THEMATIC_BREAK_RE.test(l);
  const isList = (l) => /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/.test(l);

  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prev = out.length ? out[out.length - 1] : null;
    if (isBlockStart(line) && prev !== null && prev.trim() !== '' && !isBlockStart(prev) && !isList(prev)) {
      out.push('');
    }
    out.push(line);
    const next = lines[i + 1];
    if (
      next !== undefined &&
      next.trim() !== '' &&
      (isBlockStart(line) && !isBlockStart(next) && !isList(next)) &&
      !(isList(line) && isList(next)) &&
      !(isBlockStart(line) && /^[ \t]*\|/.test(next))
    ) {
      out.push('');
    }
  }
  return collapseBlankLines(out.join('\n'), max === undefined ? 1 : max);
}

/** 文件末尾补一个换行 */
function ensureFinalNewline(text) {
  if (text === '') return text;
  return text.replace(/\n+$/, '') + '\n';
}

/** 批量去除所有空行 */
function removeAllBlankLines(protectedText) {
  return protectedText
    .split('\n')
    .filter((l) => l.trim() !== '')
    .join('\n');
}

/** 每个非空行之间插入空行 */
function insertBlankLines(protectedText) {
  const lines = protectedText.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    if (lines[i].trim() !== '' && lines[i + 1] !== undefined && lines[i + 1].trim() !== '') {
      out.push('');
    }
  }
  return out.join('\n');
}

/** 去掉围栏代码块的外层围栏，保留代码正文 */
function unwrapCodeFence(content) {
  const lines = content.split('\n');
  const fm = lines[0] && lines[0].match(/^[ \t]{0,3}(`{3,}|~{3,})/);
  if (!fm) return content;
  if (lines.length === 1) return '';
  const close = new RegExp('^[ \\t]{0,3}' + fm[1][0] + '{' + fm[1].length + ',}[ \\t]*$');
  const end = close.test(lines[lines.length - 1]) ? -1 : undefined;
  return lines.slice(1, end).join('\n');
}

/**
 * 把被保护的片段还原为纯文本：代码/公式只去定界符，内容原样保留；
 * 图片保留 alt 文字、嵌入保留文件名作占位（不再凭空消失），注释、frontmatter 丢弃；链接保留可见文字。
 */
function plainFromFragment(content, kind) {
  switch (kind) {
    case 'frontmatter':
    case 'comment':
    case 'htmlcomment':
      return '';
    case 'image': {
      const m = content.match(/^!\[([^\]]*)\]\(/);
      return m && m[1] ? m[1] : '';
    }
    case 'embed': {
      const m = content.match(/^!\[\[([^\]|]+)/);
      return m ? '[' + m[1] + ']' : '';
    }
    case 'fence':
      return unwrapCodeFence(content);
    case 'mathblock': {
      let body = content.replace(/^[ \t]*\$\$/, '');
      body = body.replace(/\$\$[ \t]*$/, '');
      return body.trim();
    }
    case 'inlinecode': {
      const run = (content.match(/^`+/) || [''])[0];
      if (run && content.endsWith(run) && content.length >= run.length * 2) {
        let code = content.slice(run.length, content.length - run.length);
        if (/^ .* $/.test(code) && !/^ +$/.test(code)) code = code.slice(1, -1);
        return code;
      }
      return content;
    }
    case 'inlinemath': {
      if (content.startsWith('$$') && content.endsWith('$$')) return content.slice(2, -2);
      if (content.startsWith('$') && content.endsWith('$')) return content.slice(1, -1);
      return content;
    }
    case 'wikilink': {
      const alias = content.match(/^\[\[([^\]|]+)\|([^\]]+)\]\]$/);
      if (alias) return stripMarkdown(alias[2]);
      const simple = content.match(/^\[\[([^\]]+)\]\]$/);
      if (simple) return stripMarkdown(simple[1]);
      return content;
    }
    case 'link': {
      const m = content.match(/^\[([^\]]*)\]\([^)]+\)$/);
      if (m) return stripMarkdown(m[1]);
      return content;
    }
    case 'autolink':
      return content.replace(/^<([^>\n]+)>$/, '$1');
    case 'htmltag':
      // 行内换行标记在纯文本兜底里落成真换行，而不是字面 <br> 文字
      return isBreakTag(content) ? '\n' : content;
    default:
      return content;
  }
}

/* ============================================================
 * Word ↔ Markdown 装饰分隔线保护 & 省略号转换
 * ------------------------------------------------------------
 * 原 Word/doc 中用于装饰分隔的 *** / ****** / ~~~~~~ / * * * 等，粘进 Markdown
 * 会被误认成粗体 / 删除线 / 围栏代码块。保护命令把它们转成
 * 「<!-- 分隔线：原始串 -->」：源码可见「分隔线」字样、渲染时不显示、
 * 不再被任何 Markdown 规则误解析，且保留原始符号串以便精确还原。
 *
 * 而恰好三个 ~~~ 独占一行常表示「此处省略」：转成中文省略号 ……（不可逆、
 * 预览可见、永不被当围栏）。转回 doc 时 …… 与 ~~~ 等效（均表示省略），
 * 无需还原成 ~~~。
 * ============================================================ */
const SEP_MARK_RE = /<!--\s*分隔线[:：]\s*([*~][*~ \t]*?)\s*-->/g;
const SEP_MARK_TEST_RE = /<!--\s*分隔线[:：]/;
// 整行仅由 >=3 个连续 * 或 ~（允许中间空格）组成，如 ***、******、~~~~~~、* * *
const DECOR_SEP_LINE_RE = /^([ \t]*)((?:\*[ \t]*){3,}|(?:~[ \t]*){3,})[ \t]*$/;
// 恰好三个连续 ~ 独占一行（允许首尾空白）= 表示「此处省略」
const ELLIPSIS_LINE_RE = /^([ \t]*)~{3}[ \t]*$/;
const SEP_SENTINEL_OPEN = '\uE010';
const SEP_SENTINEL_CLOSE = '\uE011';
// 行内成对强调（粗斜体 / 粗体 / 删除线 / 下划线强调）：需保护，避免被当成对话省略号
// 用负向前后瞻限定「恰好成对、不被额外同符号包裹」，避免 ~~~文字~~~ 被 ~~...~~ 偏移误匹配
const INLINE_EMPHASIS_RE = /(?<!\*)\*\*\*(?!\*)[^*\n]+?(?<!\*)\*\*\*(?!\*)|(?<!\*)\*\*(?!\*)[^*\n]+?(?<!\*)\*\*(?!\*)|(?<!~)~~(?!~)[^~\n]+?(?<!~)~~(?!~)|(?<!_)___(?!_)[^_\n]+?(?<!_)___(?!_)|(?<!_)__(?!_)[^_\n]+?(?<!_)__(?!_)/g;
// 行内孤立的连续多个 * 或 ~（>=2，非成对强调）：docx 对话中作省略号
const INLINE_ELLIPSIS_RE = /\*{2,}|~{2,}/g;
const EMPH_SENTINEL_OPEN = '\uE012';
const EMPH_SENTINEL_CLOSE = '\uE013';

/** 行内：保护成对强调后，把孤立的连续多个 * / ~ 转为中文省略号 …… */
function convertInlineEllipsis(line) {
  const emph = [];
  const held = line.replace(INLINE_EMPHASIS_RE, (m) => {
    const tok = EMPH_SENTINEL_OPEN + emph.length + EMPH_SENTINEL_CLOSE;
    emph.push(m);
    return tok;
  });
  const replaced = held.replace(INLINE_ELLIPSIS_RE, '……');
  if (!emph.length) return replaced;
  return replaced.replace(
    new RegExp(EMPH_SENTINEL_OPEN + '(\\d+)' + EMPH_SENTINEL_CLOSE, 'g'),
    (m, i) => emph[Number(i)]
  );
}

/** Word → Markdown：装饰分隔行转可逆「分隔线」注释；省略号（独占行 ~~~ / 行内连续 *、~）转 ……，幂等 */
function protectWordSeparators(text) {
  return withCleanLineEndings(text, (source) => {
    const lines = source.split('\n');
    const out = [];
    let fence = null; // { ch, len }，跟踪围栏代码块，避免误保护 / 误转换其闭合行
    for (const line of lines) {
      if (fence) {
        out.push(line);
        const close = new RegExp('^[ \\t]{0,3}' + fence.ch + '{' + fence.len + ',}[ \\t]*$');
        if (close.test(line)) fence = null;
        continue;
      }
      if (SEP_MARK_TEST_RE.test(line)) {
        out.push(line);
        continue;
      }
      const em = line.match(ELLIPSIS_LINE_RE);
      if (em) {
        out.push(em[1] + '……');
        continue;
      }
      const m = line.match(DECOR_SEP_LINE_RE);
      if (m) {
        out.push(m[1] + '<!-- 分隔线：' + m[2].trim() + ' -->');
        continue;
      }
      const fm = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
      if (fm) {
        fence = { ch: fm[1][0], len: fm[1].length };
        out.push(line); // 围栏开启行（如 ~~~python）原样，不做行内省略号转换
        continue;
      }
      out.push(convertInlineEllipsis(line));
    }
    return out.join('\n');
  });
}

/** Markdown → Word：把「分隔线」注释还原为原始 *** / ~~~ 符号串，幂等 */
function restoreWordSeparators(text) {
  return text.replace(SEP_MARK_RE, (m, sym) => sym);
}

/** 抽出分隔线标记到哨兵占位，避免去语法时被注释删除 / 强调规则误处理 */
function extractWordSeparators(text) {
  const seps = [];
  const out = text.replace(SEP_MARK_RE, (m, sym) => {
    const tok = SEP_SENTINEL_OPEN + seps.length + SEP_SENTINEL_CLOSE;
    seps.push(sym);
    return tok;
  });
  return { text: out, seps };
}

function injectWordSeparators(text, seps) {
  if (!seps.length) return text;
  const re = new RegExp(SEP_SENTINEL_OPEN + '(\\d+)' + SEP_SENTINEL_CLOSE, 'g');
  return text.replace(re, (m, i) => seps[Number(i)]);
}

/** 去除选中文本的所有 Markdown 语法，得到纯文本 */
function stripMarkdown(text, settings) {
  // 先抽出「分隔线」标记，去语法结束后原样还原为 *** / ~~~（默认开启，可在设置关闭）
  const shouldRestore = !settings || settings.autoRestoreSep !== false;
  const sep = shouldRestore ? extractWordSeparators(text) : { text: text.replace(SEP_MARK_RE, ''), seps: [] };
  const working = sep.text;
  // 先保护代码、公式、链接、注释等片段：外层语法照常去除，片段内容原样保留
  const p = protectFragments(working);
  let s = normalizeBreakMarkers(p.text, p);
  s = s.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/, '');      // frontmatter（兜底）
  s = s.replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n[ \t]*\2[ \t]*$/gm, '$1$3'); // 围栏（兜底）
  s = s.replace(/!\[\[([^\]|]+)\|([^\]]+)\]\]/g, '');                    // 嵌入图片
  s = s.replace(/!\[\[[^\]]+\]\]/g, '');
  s = s.replace(/!\[[^\]]*\]\([^)]+\)/g, '');
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');                   // Wiki 链接别名
  s = s.replace(/\[\[([^\]]+)\]\]/g, '$1');
  s = s.replace(/\[([^\]]*)\]\([^)]+\)/g, '$1');                         // 普通链接
  s = s.replace(/%%[\s\S]*?%%/g, '');                                    // 注释
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '');                       // 任务列表
  s = s.replace(/^([ \t]*)(?:[-*+]|\d+[.)])\s+/gm, '$1');                // 列表符号
  s = s.replace(/^[ \t]*#{1,6}[ \t]+/gm, '');                            // 标题井号
  s = s.replace(/^[ \t]{0,3}>[ \t]?/gm, '');                             // 引用
  // 表格分隔行：只删除含竖线的行，保留独立的 --- 水平线（章节 / 分页分隔线）
  s = s.replace(/^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/gm, (m) => (m.includes('|') ? '' : m));
  s = s.replace(/\|/g, ' ');                                             // 表格竖线
  s = s.replace(/\*\*\*(.+?)\*\*\*/g, '$1').replace(/___(.+?)___/g, '$1');
  s = s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
  s = s.replace(/==(.+?)==/g, '$1');
  s = s.replace(/~~(.+?)~~/g, '$1');
  s = s.replace(/`([^`\n]+)`/g, '$1');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2');
  s = s.replace(/(^|[^_])_([^_\n]+)_/g, '$1$2');
  s = s.replace(/\\([\\`*_{}\[\]()#+\-.!|>])/g, '$1');
  const resolve = (str) => {
    let out = str;
    for (let depth = 0; depth < 20; depth++) {
      const next = out.replace(TOKEN_RE, (m) => {
        if (!p.map.has(m)) return m;
        return plainFromFragment(p.map.get(m), p.kinds.get(m));
      });
      if (next === out) return out;
      out = next;
    }
    return out;
  };
  return injectWordSeparators(resolve(s), sep.seps);
}

/* ============================================================
 * 三·补、章回 / 数字序号 → 标题识别
 * ============================================================ */

const CN_NUM = '零〇一二两三四五六七八九十百千万';
const CHAPTER_UNITS = '回章节卷部篇集折出幕讲编辑';
const LEADING_WS = '[ \\t\\u3000]*';
// 「第一回」「第三章」「第二节」「第十卷」「第一讲」「第一编」等
const CHAPTER_RE = new RegExp('^' + LEADING_WS + '第[' + CN_NUM + '0-9]+[' + CHAPTER_UNITS + '][^\\n]*$');
// 「一、」「十二、」「1、」「10、」等数字 + 顿号（公文/社科第一层）
const NUMBER_DUNHAO_RE = new RegExp('^' + LEADING_WS + '[' + CN_NUM + '0-9]+、[ \\t]*\\S[^\\n]*$');
// 「（一）」「（十二）」「（1）」「(10)」等括号序号（公文第二/四层、论文列项）
// 阿拉伯数字限 1–2 位，避免把「（2023）」等年份括号误判
const PAREN_NUMBER_RE = new RegExp('^' + LEADING_WS + '[（(](?:[' + CN_NUM + ']+[ \\t]*|\\d{1,2})[）)][ \\t]*\\S?[^\\n]*$');
// 「1.1」「1.1.1」「2.3.4」多级点分编号（学术论文章节编号）
// 编号与标题之间可为空白，也可为顿号「、」或冒号「：/:」，如「1.1、研究背景」「2.3.1：治法」
// 用负向前瞻排除「1.5 倍剂量」「3.2 克」这类小数 + 量词/单位的正文行
const DOT_NUMBER_RE = new RegExp(
  '^' + LEADING_WS + '\\d+(?:\\.\\d+)+(?:[ \\t]+|[ \\t]*[、：:][ \\t]*)(?!' +
  '\\d' +
  '|(?:倍|公斤|千克|克|毫克|微克|毫升|升|米|厘米|毫米|千米|公里|字|个|人|天|日|年|月|岁|元|分|秒|小时|寸|尺|两|钱|斤|合|勺|杯|滴|粒|片|丸|剂|副|服|次|遍|行|页|卷|篇|章|条|款|项|度|℃|%)' +
  '|[a-zA-Z]{1,3}(?:[ \\t]|$))' +
  '\\S[^\\n]*$'
);
// 「1. 标题」「1) 标题」单级数字点号（与 Markdown 有序列表重合，需独立开关才启用）
const SINGLE_DOT_NUMBER_RE = /^[ \t\u3000]*\d+[.)][ \t]+\S[^\n]*$/;
// 古籍篇题「脏腑经络先后病脉证第一」「妇人杂病脉证并治第二十二」：≥2 个汉字 + 末尾「第X」
const ANCIENT_PIAN_RE = new RegExp('^' + LEADING_WS + '[\\u3400-\\u9fff]{2,}[ \\t]*第[' + CN_NUM + ']+[ \\t]*$');
// 卷次「上卷」「中卷」「下卷」「卷一」「卷第二」「卷上」（独占行或空白后接卷名）
const VOLUME_RE = new RegExp('^' + LEADING_WS + '(?:[上中下]卷|卷[第上中下' + CN_NUM + '0-9]+)(?:[ \\t]+\\S[^\\n]*)?$');
// 常见无编号章节 / 前后附件标题（可选标题，须用空白、冒号或括号分隔）
const SPECIAL_CHAPTER_RE = new RegExp(
  '^' + LEADING_WS + '(?:序章|序言|序幕|楔子|引子|尾声|终章|后记|后序|跋|前言|番外|番外篇|外传|前传|附录)' +
  '(?:[ \\t：:（(][^\\n]*)?$'
);
const HEADING_LINE_RE = /^[ \t\u3000]*#{1,6}[ \t]+/;

/** 是否属于「章回 / 有序层级序号」行：供章回识别与段首缩进共用，确保口径一致 */
function isChapterLikeLine(line, cfg) {
  if (CHAPTER_RE.test(line) || SPECIAL_CHAPTER_RE.test(line)) return true;
  if (cfg && cfg.chapterNumberAsHeading === false) return false;
  return NUMBER_DUNHAO_RE.test(line)
    || PAREN_NUMBER_RE.test(line)
    || DOT_NUMBER_RE.test(line)
    || (!!(cfg && cfg.chapterSingleDotAsHeading) && SINGLE_DOT_NUMBER_RE.test(line))
    || ANCIENT_PIAN_RE.test(line)
    || VOLUME_RE.test(line);
}

/**
 * 编号层级权重：数值越大表示编号越细、层级越深。
 * 供「按编号分派标题级别」使用，把不同编号体系映射为连续的标题层级：
 * 第X回/卷/篇、上卷、……第X (10) < 一、/1、 (20) < （一） (30) < 1. (35，需开关)
 * < （1） (40) < 1.1 (45) < 1.1.1 (50) < 1.1.1.1 (55) …
 */
function chapterRank(line, cfg) {
  if (CHAPTER_RE.test(line) || SPECIAL_CHAPTER_RE.test(line) || VOLUME_RE.test(line) || ANCIENT_PIAN_RE.test(line)) return 10;
  if (NUMBER_DUNHAO_RE.test(line)) return 20;
  if (PAREN_NUMBER_RE.test(line)) {
    return /^[ \t\u3000]*[（(][ \t]*\d/.test(line) ? 40 : 30;
  }
  if (DOT_NUMBER_RE.test(line)) {
    const m = line.match(/^[ \t\u3000]*(\d+(?:\.\d+)+)/);
    const depth = m ? m[1].split('.').length : 2;
    return 45 + (depth - 2) * 5;
  }
  if (cfg && cfg.chapterSingleDotAsHeading && SINGLE_DOT_NUMBER_RE.test(line)) return 35;
  return 0;
}

/**
 * 第一个识别点之前的第一段正文 → 上一级标题（如书名 / 总标题）。
 * 只提升第一段，且最多 8 行 / 200 字，避免把整篇序言压成一个标题。
 * 供 detectChapterHeadings 与 autoOrderedHeadings 共用，保证两条链路口径一致。
 */
function promotePrefixToHeading(lines, first, upper, cfg) {
  const out = lines.slice();
  const prefixTexts = [];
  const prefixIndexes = [];
  let insertAt = -1;
  let hasExistingHeading = false;
  let structuralPrefix = false;
  let sentencePrefix = false;
  let paragraphEnded = false;
  let paragraphOpen = false;
  for (let i = 0; i < first; i++) {
    const l = lines[i];
    if (l.trim() === '' || BLOCK_TOKEN_LINE_RE.test(l)
      || /^[ \t\u3000]*(?:\uE000[BI]\d+\uE001[ \t\u3000]*)+$/.test(l)) {
      if (paragraphOpen) paragraphEnded = true;
      continue;
    }
    if (HEADING_LINE_RE.test(l)) { hasExistingHeading = true; break; }
    if (paragraphEnded) continue;
    if (isStructural(l)) {
      if (!paragraphOpen) structuralPrefix = true;
      paragraphEnded = true;
      continue;
    }
    if (insertAt === -1) insertAt = i;
    prefixIndexes.push(i);
    prefixTexts.push(l.trim());
    paragraphOpen = true;
    // 段落式句子（句末标点、句内逗号 / 分号）、被跳过的章回样式行都不当作书名/总标题提升；
    // 混乱长文开头的正文常被修断行合并成一个带逗号的句子，不能误提升成标题。
    if (SENTENCE_PUNCT_END_RE.test(l) || /[，,；;]/.test(l) || isChapterLikeLine(l, cfg)) sentencePrefix = true;
  }
  const joined = prefixTexts.join(' ');
  const tooLong = prefixTexts.length > 8 || joined.length > 200;
  if (!hasExistingHeading && !structuralPrefix && !sentencePrefix && paragraphOpen && insertAt !== -1 && !tooLong && joined) {
    out[insertAt] = '#'.repeat(upper) + ' ' + joined;
    for (const idx of prefixIndexes.slice(1)) out[idx] = '';
  }
  return out;
}

/**
 * 把「第X回/章/节…」「一、」「1、」「（一）」「（1）」「1.1」「上卷」「……第X」等
 * 有序层级序号识别为下一级标题；把第一个识别点之前的第一段正文提升为上一级标题（如书名 / 总标题）。
 * 已受保护的块（YAML、代码块、块公式）与已有标题不会被改动，天然幂等。
 */
function detectChapterHeadings(protectedText, cfg) {
  const lines = protectedText.split('\n');
  const isProtectedBlock = (l) => BLOCK_TOKEN_LINE_RE.test(l);
  const isOnlyToken = (l) => /^[ \t\u3000]*(?:\uE000[BI]\d+\uE001[ \t\u3000]*)+$/.test(l);
  const isChapterLike = (l) => isChapterLikeLine(l, cfg);
  const isHit = (l) => {
    if (HEADING_LINE_RE.test(l) || isProtectedBlock(l) || !l.trim()) return false;
    if (!isChapterLike(l)) return false;
    // 以句末标点结尾的行通常是正文段落，而非标题
    if (SENTENCE_PUNCT_END_RE.test(l)) return false;
    // 「第三回合」「第一节课」等是次数/课时，不是分回/分节
    if (/^[ \t\u3000]*第[^ \t]*回合/.test(l) || /^[ \t\u3000]*第[^ \t]*节课/.test(l)) return false;
    return true;
  };

  const hits = [];
  for (let i = 0; i < lines.length; i++) if (isHit(lines[i])) hits.push(i);
  if (!hits.length) return protectedText;

  const clampLevel = (v, def) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 6 ? n : def;
  };
  let upper = clampLevel(cfg.chapterUpperLevel, 1);
  let lower = clampLevel(cfg.chapterLowerLevel, 2);
  if (cfg.chapterAutoLevel) {
    // 依据第一个识别点之前已有标题的最高级别自动决定
    let minHeading = 7;
    for (let i = 0; i < hits[0]; i++) {
      const m = lines[i].match(/^[ \t]*(#{1,6})[ \t]+/);
      if (m) minHeading = Math.min(minHeading, m[1].length);
    }
    if (minHeading <= 6) {
      upper = minHeading;
      lower = Math.min(6, minHeading + 1);
    }
  }

  // 按「归一族首次出现顺序」分派标题级别（可选）：先出现的族更浅，同族恒同级，
  // 与长文序号体检口径一致，避免混合体系时按硬编码粗细权重排错层级。
  // 默认关闭以保持原有「全部识别为 lower 级」行为；一键转出 Word 时启用。
  let levelOfHit = null;
  if (cfg.chapterHierarchyLevels) {
    const pseudoHits = hits.map((i) => {
      const p = parseOrderedNumber(lines[i].trim(), cfg);
      return { family: p ? p.family : 'unknown', parsed: p };
    });
    levelOfHit = inferFamilyLevels(pseudoHits, lower, cfg.autoOrderedHeadingsMaxLevels).levelOf;
  }
  // 文档里已经转成 Markdown 标题的序号行，记下「归一族 → 标题级别」。
  // 之后新增的同类序号行（如已有「#### （一）国内研究」，又写「（二）国外研究」）
  // 必须对齐到同一级别，否则会被按粗细分派成 3 级，Word 导航窗格层级就乱了。
  const existingLevels = new Map();
  for (const l of lines) {
    const m = l.match(/^[ \t]*(#{1,6})[ \t]+(.*)$/);
    if (!m) continue;
    const p = parseOrderedNumber(m[2].trim(), cfg);
    if (!p) continue;
    const k = numberingLevelKey({ family: p.family, parsed: p });
    if (!existingLevels.has(k)) existingLevels.set(k, m[1].length);
  }
  const levelFor = (i) => {
    const p = parseOrderedNumber(lines[i].trim(), cfg);
    if (p) {
      const known = existingLevels.get(numberingLevelKey({ family: p.family, parsed: p }));
      if (known) return known;
    }
    if (!levelOfHit) return lower;
    return levelOfHit({ family: p ? p.family : 'unknown', parsed: p });
  };

  const out = lines.slice();
  for (const i of hits) {
    out[i] = '#'.repeat(levelFor(i)) + ' ' + lines[i].trim();
  }

  return promotePrefixToHeading(out, hits[0], upper, cfg).join('\n');
}

/* ============================================================
 * 三·补二、完结标记 → 分页分隔符
 * ============================================================ */

// 完结行两端允许出现的装饰符号（不含汉字与数字）
const END_DECOR_RE = /^[\s【】\[\]（）()《》〈〉「」『』"'‘’—–\-_*·•:：!！。\.、~～]+|[\s【】\[\]（）()《》〈〉「」『』"'‘’—–\-_*·•:：!！。\.、~～]+$/g;

function parseEndMarkers(raw) {
  const list = String(raw || DEFAULT_SETTINGS.endMarkers)
    .split(/[,，、;；\n]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  return new Set(list.length ? list : ['完']);
}

function endMarkCore(line) {
  return line.trim().replace(END_DECOR_RE, '').toLowerCase();
}

/**
 * 看到「完 / 全文完 / 本章完 / （完） / —— 完 ——」等完结标记时，
 * 在其后插入分页分隔符（默认 ---，前后留空行）。
 * 仅当整行（去掉装饰符号后）恰好等于完结标记才触发，避免误伤正文中的「完成」「完善」。
 * 已存在分隔符则跳过（幂等）；文末的完结标记默认不追加分隔符。
 */
function insertEndMarkSeparator(protectedText, cfg) {
  const markers = parseEndMarkers(cfg.endMarkers);
  const sep = String(cfg.endSeparator || '---').trim() || '---';
  const skipLast = cfg.endSeparatorSkipLast !== false;
  const lines = protectedText.split('\n');
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    out.push(line);
    if (BLOCK_TOKEN_LINE_RE.test(line) || !markers.has(endMarkCore(line))) continue;

    // 找下一个非空行
    let j = i + 1;
    while (j < lines.length && lines[j].trim() === '') j++;
    const hasFollowingContent = j < lines.length;
    // 幂等：后面已有分隔符（自定义分隔符或任意标准水平线）则不再插入，并保留原有空行
    if (hasFollowingContent && (lines[j].trim() === sep || THEMATIC_BREAK_RE.test(lines[j]))) continue;
    if (skipLast && !hasFollowingContent) continue;

    out.push('', sep, '');
    i = j - 1; // 跳过原有空行，避免叠加
  }
  return out.join('\n');
}

/* ============================================================
 * 三·补三、段首缩进（文本层，导出 Word / 其他平台仍保留）
 * ============================================================ */

// 已在段首出现的缩进字符（全角空格、半角空格、制表符）
const LEADING_INDENT_RE = /^[\u3000 \t]/;
// 脚注定义与 Markdown 引用式链接定义：[^1]: ... / [ref]: url
const REFERENCE_DEF_RE = /^[ \t]*\[[^\]\n]+\]:/;
// 会被 Markdown 解释为缩进代码块的写法
const INDENTED_CODE_RE = /^(?: {4}|\t)/;

/** 找出所有 Markdown 表格行（含没有首尾竖线的表格），供缩进 / 去缩进跳过 */
function findTableLineIndexes(lines) {
  const indexes = new Set();
  const isDivider = (l) =>
    l.includes('|') && /^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(?:\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/.test(l);
  for (let i = 1; i < lines.length; i++) {
    if (!isDivider(lines[i]) || !lines[i - 1].includes('|') || isDivider(lines[i - 1])) continue;
    indexes.add(i - 1);
    indexes.add(i);
    for (let j = i + 1; j < lines.length && lines[j].includes('|') && !isDivider(lines[j]); j++) {
      indexes.add(j);
    }
  }
  return indexes;
}

/**
 * 按中文段首缩进自动分段：把以当前 indentChars 开头的行视为新段落起点，
 * 若它前面不是空行则补一个空行。只补空行，不删除、不改写缩进。
 * 用于把 Word / TXT 复制来的「段首全角缩进 + 单换行」文本变成 Markdown 段落；
 * 补出的空行还能防止合并段落时把两段吞成一段，并让带缩进的章回标题可被识别。
 */
function splitParagraphsByIndent(protectedText, cfg) {
  const indent = normalizeIndentChars(cfg.indentChars);
  if (!indent) return protectedText;
  const lines = protectedText.split('\n');
  const out = [];
  for (const line of lines) {
    if (line.trim() === '') { out.push(line); continue; }
    if (!line.startsWith(indent)) { out.push(line); continue; }
    // 图片 / 表格 / 列表 / 标题 / 引用等结构行即使带段首缩进，也不是「新段落」，
    // 不要给它们补空行而把表格、图片或列表拆坏（结构行保持原位）。
    if (isStructural(line.replace(/^[ \t\u3000]+/, ''))) { out.push(line); continue; }
    if (out.length && out[out.length - 1].trim() !== '') out.push('');
    out.push(line);
  }
  return out.join('\n');
}

/**
 * 给正文段落的第一行加段首缩进（默认两个全角空格「　　」），适应中文排版习惯。
 * 因为是真正写入 Markdown 源码的字符，导出到 Word / PDF / 其他平台时缩进仍在，
 * 区别于纯渲染层的 CSS text-indent。
 *
 * 规则：
 * - 只处理「段落首行」：空行或结构行（标题、列表、引用、表格、代码块 / YAML / 块公式、
 *   分割线、章回 / 数字顿号行、脚注定义、引用式链接定义）之后的第一个正文行；
 *   段落内续行（软换行）不加。
 * - 已有缩进（全角/半角空格、Tab）的行跳过，保证幂等。
 * - 若整篇都是单行分段（行间无空行，如古籍 / 小说正文），可用 indentEveryLine 逐行加。
 */
function indentParagraphs(protectedText, cfg) {
  const indent = normalizeIndentChars(cfg.indentChars);
  if (!indent) return protectedText;
  const everyLine = !!cfg.indentEveryLine;
  const lines = protectedText.split('\n');
  const tableLines = findTableLineIndexes(lines);
  let prevBlank = true; // 文件开头视为新段落起点

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') { prevBlank = true; continue; }
    if (isStructural(line) || isChapterLikeLine(line, cfg) || tableLines.has(i) || REFERENCE_DEF_RE.test(line)) {
      // 结构行跳过，同时作为段落边界：下一行正文应视为新段首行
      prevBlank = true;
      continue;
    }
    const isFirstOfBlock = prevBlank;
    prevBlank = false;
    if (!everyLine && !isFirstOfBlock) continue;
    if (LEADING_INDENT_RE.test(line)) continue;
    lines[i] = indent + line;
  }
  return lines.join('\n');
}

/**
 * 去除「段首缩进」写入的缩进字符（按当前 indentChars 每行移除一次）。
 * 跳过标题、列表、引用、带首尾竖线的表格、代码块、章回行和缩进代码块等结构；
 * 脚注 / 引用式链接定义和无外框表格若曾被误缩进，这里会清理掉。
 */
function removeIndentParagraphs(protectedText, cfg) {
  const indent = normalizeIndentChars(cfg.indentChars);
  if (!indent) return protectedText;
  const lines = protectedText.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    if (isStructural(line) || isChapterLikeLine(line, cfg)) continue;
    if (INDENTED_CODE_RE.test(line)) continue;
    if (!line.startsWith(indent)) continue;
    lines[i] = line.slice(indent.length);
  }
  return lines.join('\n');
}

/* ============================================================
 * 三·补四、长文序号规律体检 → 有序段落序号整理（并入「一键排版」，免费）
 *
 * 用户诉求：① 自动在长文中搜索各种有序符号；② 总结出数字规律、在文中格式
 * 相对固定后，确认这些数字是「段落序号」而非正文里的数字；③ 把段落序号做
 * 成小标题；④ 序号之后的正文段落首行缩进两格。
 * 本能力并入「一键排版」，属于全文排版范畴，不计入自动分段 100 次额度。
 * ============================================================ */

// 编号体系分类（顺序即判定优先级）：先扫描、再按体系归纳规律。
// 「归一族」把同一体系的中 / 阿写法合并（chapter、dunhao、paren），避免「（三）」与「（3）」
// 这类只差写法差异被当成不同层级；风格 style 单独记录，供「统一为文中最多写法」使用。
const NUMBERING_FAMILIES = [
  { key: 'chapter', label: '第X回/章/节/卷', re: CHAPTER_RE },
  { key: 'volume', label: '上卷/卷一', re: VOLUME_RE },
  { key: 'ancient', label: '古籍篇题……第X', re: ANCIENT_PIAN_RE },
  { key: 'special', label: '序章/尾声/附录', re: SPECIAL_CHAPTER_RE },
  { key: 'dunhao', label: '一、/1、', re: NUMBER_DUNHAO_RE },
  { key: 'paren', label: '（一）/（1）', re: PAREN_NUMBER_RE },
  { key: 'dot', label: '1.1/2.3.1', re: DOT_NUMBER_RE },
  { key: 'singleDot', label: '1. 标题', re: SINGLE_DOT_NUMBER_RE }
];
// 可参与「自动统一写法」的族：卷次 / 古籍篇题 / 序章尾声等属于篇题名，不改成数字序号
const NORMALIZABLE_FAMILIES = ['chapter', 'dunhao', 'paren', 'dot', 'singleDot'];
const STYLE_LABELS = {
  'chapter:cn': '第X章（中文数字）', 'chapter:ar': '第X章（阿拉伯数字）',
  'dunhao:cn': '一、', 'dunhao:ar': '1、',
  'paren:cn': '（一）', 'paren:ar': '（1）',
  'dot:dot': '1.1', 'singleDot:ar': '1. 标题'
};

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_DIGIT_ARR = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 中文数字 / 阿拉伯数字 → 整数，支持「十二」「二十三」「一百零三」「第2章」等 */
function cnNumberToInt(s) {
  const str = String(s == null ? '' : s).trim();
  if (/^\d+$/.test(str)) return parseInt(str, 10);
  if (!new RegExp('^[零〇一二两三四五六七八九十百千万]+$').test(str)) return NaN;
  let total = 0, section = 0, num = 0;
  for (const ch of str) {
    if (Object.prototype.hasOwnProperty.call(CN_DIGITS, ch)) num = CN_DIGITS[ch];
    else if (ch === '万') { total += (section + (num || 1)) * 10000; section = 0; num = 0; }
    else {
      const unit = ch === '十' ? 10 : ch === '百' ? 100 : 1000;
      section += (num || 1) * unit;
      num = 0;
    }
  }
  return total + section + num;
}

/** 整数 → 中文数字（覆盖 0~9999，古籍章回足够） */
function intToCn(n) {
  let v = Math.max(0, Math.floor(Number(n) || 0));
  if (v === 0) return '零';
  if (v < 10) return CN_DIGIT_ARR[v];
  if (v < 20) return '十' + (v % 10 ? CN_DIGIT_ARR[v % 10] : '');
  if (v < 100) return CN_DIGIT_ARR[Math.floor(v / 10)] + '十' + (v % 10 ? CN_DIGIT_ARR[v % 10] : '');
  if (v < 1000) {
    return CN_DIGIT_ARR[Math.floor(v / 100)] + '百' + (v % 100 === 0 ? ''
      : (v % 100 < 10 ? '零' + CN_DIGIT_ARR[v % 100] : intToCn(v % 100)));
  }
  return CN_DIGIT_ARR[Math.floor(v / 1000)] + '千' + (v % 1000 === 0 ? ''
    : (v % 1000 < 100 ? '零' + intToCn(v % 1000) : intToCn(v % 1000)));
}

const NUM_TOKEN = '[' + CN_NUM + '0-9]+';
const ORDINAL_PARTS = [
  { family: 'chapter', re: new RegExp('^([ \\t\\u3000]*第(' + NUM_TOKEN + ')([' + CHAPTER_UNITS + ']))[ \\t]*(\\S[^\\n]*)?$') },
  { family: 'volume', re: VOLUME_RE },
  { family: 'ancient', re: ANCIENT_PIAN_RE },
  { family: 'special', re: SPECIAL_CHAPTER_RE },
  { family: 'dunhao', re: new RegExp('^([ \\t\\u3000]*(' + NUM_TOKEN + ')、[ \\t]*)(\\S[^\\n]*)?$') },
  { family: 'paren', re: new RegExp('^([ \\t\\u3000]*[（(]([' + CN_NUM + ']+|\\d{1,2})[）)][ \\t]*)(\\S?[^\\n]*)?$') },
  { family: 'dot', re: new RegExp('^([ \\t\\u3000]*(\\d+(?:\\.\\d+)+)(?:[ \\t]+|[ \\t]*[、：:][ \\t]*))([^\\n]*)$') },
  { family: 'singleDot', re: /^([ \t\u3000]*(\d+)[.)][ \t]+)(\S[^\n]*)?$/ }
];

/**
 * 解析一条有序序号行 → { family, style, key, value, parts, raw, title, rewriteable }。
 * family 为归一族；style 记录中 / 阿写法；key = family:style 即「写法」。
 * 卷次 / 古籍篇题 / 序章尾声只用于层级推断，不参与自动统一改写。
 */
function parseOrderedNumber(line, cfg) {
  const text = String(line);
  for (const f of NUMBERING_FAMILIES) {
    if (f.key === 'singleDot' && !(cfg && cfg.chapterSingleDotAsHeading)) continue;
    if (!f.re.test(text)) continue;
    const base = {
      family: f.key, label: f.label, raw: '', title: text.trim(),
      value: NaN, parts: null, rewriteable: NORMALIZABLE_FAMILIES.includes(f.key)
    };
    if (f.key === 'volume' || f.key === 'ancient' || f.key === 'special') {
      return Object.assign(base, { style: 'none', key: f.key + ':none' });
    }
    const m = text.match(ORDINAL_PARTS.find((x) => x.family === f.key).re);
    if (!m) return null;
    const title = (m[3] || '').trim();
    if (f.key === 'chapter') {
      const style = /^\d+$/.test(m[2]) ? 'ar' : 'cn';
      return Object.assign(base, { style, key: 'chapter:' + style, raw: m[1].trim(),
        value: cnNumberToInt(m[2]), unit: m[3], title: (m[4] || '').trim() });
    }
    if (f.key === 'dunhao') {
      const style = /^\d+$/.test(m[2]) ? 'ar' : 'cn';
      return Object.assign(base, { style, key: 'dunhao:' + style, raw: m[1].trim(),
        value: cnNumberToInt(m[2]), title });
    }
    if (f.key === 'paren') {
      const style = /^\d+$/.test(m[2]) ? 'ar' : 'cn';
      return Object.assign(base, { style, key: 'paren:' + style, raw: m[1].trim(),
        value: cnNumberToInt(m[2]), title });
    }
    if (f.key === 'dot') {
      const parts = m[2].split('.').map(Number);
      return Object.assign(base, { style: 'dot', key: 'dot:dot', raw: m[1].trim(),
        value: parts[parts.length - 1], parts, title });
    }
    // singleDot
    return Object.assign(base, { style: 'ar', key: 'singleDot:ar', raw: m[1].trim(),
      value: Number(m[2]), title });
  }
  return null;
}

/** 按目标写法重新渲染序号行（不改标题文字；序号值默认沿用原值） */
function renderOrderedNumber(parsed, targetKey, valueOverride, partsOverride, unitOverride) {
  if (!parsed || !targetKey) return null;
  const [family, style] = targetKey.split(':');
  const v = Number.isFinite(valueOverride) ? valueOverride : parsed.value;
  if (!Number.isFinite(v) || v < 0) return null;
  const cn = intToCn(v);
  const unit = unitOverride || parsed.unit || '章';
  let prefix;
  switch (family + ':' + style) {
    case 'chapter:cn': prefix = '第' + cn + unit; break;
    case 'chapter:ar': prefix = '第' + v + unit; break;
    case 'dunhao:cn': prefix = cn + '、'; break;
    case 'dunhao:ar': prefix = v + '、'; break;
    case 'paren:cn': prefix = '（' + cn + '）'; break;
    case 'paren:ar': prefix = '（' + v + '）'; break;
    case 'singleDot:ar': prefix = v + '. '; break;
    case 'dot:dot': {
      const parts = (partsOverride && partsOverride.length) ? partsOverride
        : (parsed.parts && parsed.parts.length > 1 ? parsed.parts : [1, v]);
      prefix = parts.join('.') + '、';
      break;
    }
    default: return null;
  }
  const sep = (family === 'chapter' || family === 'singleDot') ? ' ' : '';
  return prefix + (parsed.title ? sep + parsed.title : '');
}

/**
 * 生成「统一写法」改写计划：Map<行号, 新文本>。报告与实际整理共用，保证口径一致。
 *
 * 关键原则：**按层级分别统一，绝不跨层压平**。
 * 「第X章 / 一、 / （一） / 1.1」是不同层级的写法，若全篇统一成出现最多的一种
 * （如都改成「第X章」），二三级小标题会被改名成「第三章/第四章」并与真正的章回串号，
 * 层级语义随之崩坏（粘到 Word 里导航窗格也就乱了）。因此每个层级（归一族 / 点分段数）
 * 单独统计主流写法，只在该层内部做中文数字 ↔ 阿拉伯数字、分隔符的统一。
 * 策略（尽量少改原文）：
 * - 目标写法的行（锚点）保留原序号值与单位，只统一分隔符；
 * - 同层不同风格只转换写法，保留原值与原单位；默认不重排版号；
 * - 关闭 autoOrderedHeadingsRenumber 时不做任何补位；
 * - 打开 autoOrderedHeadingsStrictSequence 则按层内出现顺序 1、2、3… 严格连续重排。
 */
function buildNormalizationPlan(report, cfg) {
  const plan = new Map();
  if (!report || !report.levelTargets || cfg.autoOrderedHeadingsNormalize === false) return plan;
  const targets = report.levelTargets;
  const renumber = cfg.autoOrderedHeadingsRenumber !== false;
  const strict = cfg.autoOrderedHeadingsStrictSequence === true;
  // 每层独立的锚点与游标，避免层间串号
  const anchors = new Map();
  const cursors = new Map();
  const setOf = (lk) => { if (!anchors.has(lk)) anchors.set(lk, new Set()); return anchors.get(lk); };
  for (const h of report.hits) {
    if (!h.parsed.rewriteable) continue;
    const lk = numberingLevelKey(h);
    if (targets.get(lk) === h.key && Number.isFinite(h.value)) setOf(lk).add(h.value);
  }
  for (const h of report.hits) {
    if (!h.parsed.rewriteable) continue;
    const lk = numberingLevelKey(h);
    const targetKey = targets.get(lk);
    if (!targetKey) continue;
    const used = setOf(lk);
    let cursor = cursors.get(lk) || 0;
    let value = h.value, parts = h.parsed.parts, unit = h.parsed.unit || '章';
    if (strict && renumber) {
      cursor += 1;
      value = cursor;
      if (targetKey === 'dot:dot') parts = h.parsed.parts && h.parsed.parts.length > 1 ? h.parsed.parts : [1, value];
    } else if (h.key === targetKey) {
      cursor = Number.isFinite(h.value) ? Math.max(cursor, h.value) : cursor;
    } else if (renumber) {
      do { cursor += 1; } while (used.has(cursor));
      value = cursor;
    }
    cursors.set(lk, cursor);
    const rendered = renderOrderedNumber(h.parsed, targetKey, value, parts, unit);
    if (rendered && rendered !== h.text) plan.set(h.line, rendered);
  }
  return plan;
}

/** 层级键：多级点分按段数细分（1.1 与 1.1.1 不同级），其余按归一族 */
function numberingLevelKey(h) {
  if (h.family === 'dot' && h.parsed && h.parsed.parts) return 'dot#' + h.parsed.parts.length;
  return h.family;
}

/** 按「族首次出现顺序」推断层级：先出现的族更浅，同族恒为同级，不再依赖硬编码粗细权重 */
function inferFamilyLevels(hits, lower, maxLevel) {
  const cap = Math.max(3, Math.min(6, Number(maxLevel) || 6));
  const order = [];
  for (const h of hits) {
    const k = numberingLevelKey(h);
    if (!order.includes(k)) order.push(k);
  }
  const levels = order.map((family, idx) => ({ family, level: Math.min(cap, lower + idx) }));
  const map = new Map(levels.map((x) => [x.family, x.level]));
  const levelOf = (h) => map.get(numberingLevelKey(h)) || lower;
  return { levels, map, levelOf };
}

function numberingFamilyOf(line, cfg) {
  const p = parseOrderedNumber(line, cfg);
  return p ? NUMBERING_FAMILIES.find((f) => f.key === p.family) || null : null;
}

/**
 * 只读体检：扫描全文的各种有序符号，把每条序号归一解析为「族 + 风格 + 序号值」，
 * 归纳规律、排除疑似正文的数字行，判定「文中格式是否相对固定」，并给出：
 * - 按族首次出现顺序推断的标题层级（不再依赖硬编码粗细权重）
 * - 出现最多的写法（target）与混用冲突（conflicts）
 * 不改动文本，供报告展示与实际整理共用。
 */
function analyzeNumberingPatterns(protectedText, cfg) {
  const lines = String(protectedText).split('\n');
  const families = new Map();
  const styleCounts = new Map();
  const hits = [];
  const rejected = [];
  const bareSuspected = [];
  const BARE_RE = new RegExp('^[ \\t\\u3000]*(?:[' + CN_NUM + ']+|\\d{1,3})[ \\t\\u3000]*$');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (HEADING_LINE_RE.test(l) || BLOCK_TOKEN_LINE_RE.test(l) || !l.trim()) continue;
    // 疑似裸序号（「四」「3」独占一行）只报告，不自动转标题，避免误伤正文数字行
    if (BARE_RE.test(l)) { bareSuspected.push({ line: i, text: l.trim() }); continue; }
    if (!isChapterLikeLine(l, cfg)) continue;
    // 确认环节：句末标点结尾、次数/课时、超长行都更像正文而非段落序号
    if (SENTENCE_PUNCT_END_RE.test(l) || /^[ \t\u3000]*第[^ \t]*回合/.test(l)
      || /^[ \t\u3000]*第[^ \t]*节课/.test(l) || l.trim().length > 80) {
      rejected.push({ line: i, text: l.trim().slice(0, 40), reason: '疑似正文' });
      continue;
    }
    const parsed = parseOrderedNumber(l, cfg);
    if (!parsed) { rejected.push({ line: i, text: l.trim().slice(0, 40), reason: '未归类' }); continue; }
    hits.push({ line: i, text: l.trim(), family: parsed.family, style: parsed.style,
      key: parsed.key, value: parsed.value, parsed, rank: chapterRank(l, cfg) });
    const prev = families.get(parsed.family) || { key: parsed.family, label: parsed.label, count: 0, samples: [] };
    prev.count++;
    if (prev.samples.length < 3) prev.samples.push(l.trim().slice(0, 40));
    families.set(parsed.family, prev);
    if (parsed.rewriteable) {
      const st = styleCounts.get(parsed.key) || { key: parsed.key, label: STYLE_LABELS[parsed.key] || parsed.key, count: 0 };
      st.count++;
      styleCounts.set(parsed.key, st);
    }
  }
  const list = [...families.values()];
  const minCount = Math.max(2, Number(cfg && cfg.autoOrderedHeadingsMinCount) || 2);
  // 「格式相对固定」：至少一种编号体系重复出现，且确认的段落序号不少于 2 处
  const stable = list.some((f) => f.count >= minCount) && hits.length >= 2;
  const n = Number(cfg && cfg.chapterLowerLevel);
  const lower = Number.isInteger(n) && n >= 1 && n <= 6 ? n : 2;
  const { levels, levelOf } = inferFamilyLevels(hits, lower, cfg && cfg.autoOrderedHeadingsMaxLevels);
  // 目标写法：默认取出现次数最多的「族:风格」，并列时按体系优先级取先者；也可由设置指定
  const styles = [...styleCounts.values()].sort((a, b) => b.count - a.count
    || NUMBERING_FAMILIES.findIndex((f) => f.key === a.key.split(':')[0])
      - NUMBERING_FAMILIES.findIndex((f) => f.key === b.key.split(':')[0]));
  // 每个层级单独统计主流写法：层级本身靠写法区分，不能全篇压成出现最多的一种
  // （否则「一、」「（一）」「1.1」都会被改写成「第X章」，二三级小标题与章回串号）
  const levelStyleCounts = new Map();
  for (const h of hits) {
    if (!h.parsed.rewriteable) continue;
    const lk = numberingLevelKey(h);
    if (!levelStyleCounts.has(lk)) levelStyleCounts.set(lk, new Map());
    const m = levelStyleCounts.get(lk);
    m.set(h.key, (m.get(h.key) || 0) + 1);
  }
  const levelTargets = new Map();
  for (const [lk, m] of levelStyleCounts) {
    const best = [...m.entries()].sort((a, b) => b[1] - a[1]
      || NUMBERING_FAMILIES.findIndex((f) => f.key === a[0].split(':')[0])
        - NUMBERING_FAMILIES.findIndex((f) => f.key === b[0].split(':')[0]))[0][0];
    levelTargets.set(lk, best);
  }
  const primaryLevel = levels[0] && levels[0].family;
  const wanted = cfg && cfg.autoOrderedHeadingsTarget;
  // 设置里强制指定的写法只作用于「该写法所属的层级」，其他层级仍用各自写法，避免层级被压平
  if (wanted && wanted !== 'auto') {
    const fam = wanted.split(':')[0];
    const lk = [...levelTargets.keys()].find((k) => k === fam || k.indexOf(fam + '#') === 0);
    if (lk) levelTargets.set(lk, wanted);
    else if (levelStyleCounts.has(primaryLevel) && levelStyleCounts.get(primaryLevel).has(wanted)) {
      levelTargets.set(primaryLevel, wanted);
    }
  }
  const primaryKey = levelTargets.get(primaryLevel);
  const target = styles.find((st) => st.key === primaryKey)
    || (primaryKey ? { key: primaryKey, label: STYLE_LABELS[primaryKey] || primaryKey, count: 0 } : null);
  // 混用冲突：同一族出现多种写法，或全文出现多种可改写族
  const conflicts = [];
  for (const f of list) {
    const keys = [...styleCounts.keys()].filter((k) => k.startsWith(f.key + ':'));
    if (keys.length > 1) conflicts.push({ type: '同族多写法', family: f.key, keys });
  }
  if (styles.length > 1) conflicts.push({ type: '跨族写法混用', keys: styles.map((s) => s.key) });
  const report = { families: list, hits, rejected, count: hits.length, stable, minCount,
    styleCounts: styles, target, levelTargets, conflicts, levels, levelOf, normalized: 0, bareSuspected };
  report.plan = buildNormalizationPlan(report, cfg);
  report.normalized = report.plan.size;
  return report;
}

/** 把体检确认的段落序号统一写法、按文中嵌套层级转小标题，并给之后正文段落首行缩进两格 */
function autoOrderedHeadings(protectedText, cfg) {
  const report = analyzeNumberingPatterns(protectedText, cfg);
  if (!report.stable) return protectedText;
  const lines = String(protectedText).split('\n');
  const n = Number(cfg.chapterLowerLevel);
  const lower = Number.isInteger(n) && n >= 1 && n <= 6 ? n : 2;
  // 已有 Markdown 标题记录了「归一族 → 现有标题级别」。后续运行只新增了该族的
  // 若干序号行时（如已有 #### （一）（二），又补了（三）（四）），必须沿用这个
  // 级别；否则只统计新行会把新标题重新分派成二级，造成层级跳变、Word 导航窗格混乱。
  const existingLevels = new Map();
  for (const l of lines) {
    const m = l.match(/^[ \t]*(#{1,6})[ \t]+(.*)$/);
    if (!m) continue;
    const p = parseOrderedNumber(m[2].trim(), cfg);
    if (!p) continue;
    const k = numberingLevelKey({ family: p.family, parsed: p });
    if (!existingLevels.has(k)) existingLevels.set(k, m[1].length);
  }
  for (const h of report.hits) {
    const text = report.plan.has(h.line) ? report.plan.get(h.line) : h.text;
    const known = existingLevels.get(numberingLevelKey(h));
    const level = known || report.levelOf(h);
    lines[h.line] = '#'.repeat(level) + ' ' + text;
  }
  // 与「章回识别」口径一致：第一个识别点之前的第一段短正文提升为上一级标题（书名 / 总标题）
  const u = Number(cfg.chapterUpperLevel);
  const upper = Number.isInteger(u) && u >= 1 && u <= 6 ? u : 1;
  let out = promotePrefixToHeading(lines, report.hits[0].line, upper, cfg).join('\n');
  // 先给标题等结构行前后补空行，让「后面的段落」成为独立的段首行，缩进才落得下去
  out = blankLinesAroundBlocks(out, cfg.maxConsecutiveBlankLines);
  out = indentParagraphs(out, cfg);
  return out;
}

/* ============================================================
 * 三·补五、清理正文多余空格（保留段首两格缩进）
 * ============================================================ */

const EXTRA_PUNCT = '，。！？；：、）】》」』（【《「『';
const MD_LEAD_RE = /^([ \t\u3000]*(?:#{1,6}|>|[-*+]|\d+[.)])[ \t]+)/;

/**
 * 统一格式后仍可能留下可见空格：中英 / 中数间隔、全角标点旁、行尾、行内连续半角空格。
 * 本规则只清「正文里多余的」，保留：段首缩进字符（默认两个全角空格）、
 * Markdown 结构标记后的必要空格、表格行、块级占位符行、英文单词内部的单空格。
 */
function removeExtraSpaces(protectedText, cfg) {
  const indent = normalizeIndentChars(cfg.indentChars);
  const keepHardBreaks = !!cfg.keepHardLineBreaks;
  return String(protectedText).split('\n').map((line) => {
    if (BLOCK_TOKEN_LINE_RE.test(line) || /^[ \t]*\|/.test(line) || /^[ \t]*(?: {4}|\t)/.test(line)) return line;
    let lead = '';
    let body = line;
    // 段首缩进（写入文本层的刻意空格）原样保留
    if (indent && body.startsWith(indent)) { lead = indent; body = body.slice(indent.length); }
    const md = body.match(MD_LEAD_RE);
    if (md) { lead += md[1]; body = body.slice(md[1].length); }
    else {
      const ws = body.match(/^[ \t\u3000]+/);
      if (ws) { lead += ws[0]; body = body.slice(ws[0].length); }
    }
    // 汉字与拉丁字母 / 数字之间的空格（含「版本 2026」「Word 文档」）
    body = body.replace(new RegExp('([' + CJK + '])[ \\t]+([A-Za-z0-9])', 'g'), '$1$2');
    body = body.replace(new RegExp('([A-Za-z0-9])[ \\t]+([' + CJK + '])', 'g'), '$1$2');
    // 汉字之间的单个空格多为作者内容（如「第一回 脏腑经络先后病脉证」），不动
    // 全角标点前后的空格
    body = body.replace(new RegExp('[ \\t]+([' + EXTRA_PUNCT + '])', 'g'), '$1');
    body = body.replace(new RegExp('([' + EXTRA_PUNCT + '])[ \\t]+', 'g'), '$1');
    // 行尾空格（保留硬换行时仍保留恰好两个半角空格），先摘出行尾再压缩行内空格
    let tail = '';
    if (keepHardBreaks && / {2}$/.test(body)) { tail = '  '; body = body.replace(/[ \t]* {2}$/, ''); }
    else body = body.replace(/[ \t]+$/, '');
    // 行内连续半角空格压成一个（英文单词内部正常空格保留）
    body = body.replace(/[ \t]{2,}/g, ' ');
    return lead + body + tail;
  }).join('\n');
}

/* ============================================================
 * 四、单条命令入口与一键总控
 * ============================================================ */

/** 执行单条规则，自动完成「保护 → 处理 → 还原」 */
function runRule(name, text, settings) {
  const cfg = mergeSettings(settings);
  return withCleanLineEndings(text, (source) => {
    // 去语法命令需要看到原始 Markdown，不做片段保护（内部会自行保护代码/公式等）
    if (name === 'stripMarkdown') return stripMarkdown(source, cfg);
    const p = protectFragments(source);
    let out = normalizeBreakMarkers(p.text, p);
    switch (name) {
      case 'splitParagraphsByIndent': out = splitParagraphsByIndent(out, cfg); break;
      case 'mergeBrokenParagraphs': out = mergeBrokenParagraphs(out, cfg); break;
      case 'fixBrokenSyntax':       out = fixBrokenSyntax(out); break;
      case 'normalizeBulletList':   out = normalizeBulletList(out, cfg.bulletStyle); break;
      case 'normalizeOrderedList':  out = normalizeOrderedList(out); break;
      case 'fixHeadingSpace':       out = fixHeadingSpace(out); break;
      case 'fixHeadingIncrement':   out = fixHeadingIncrement(out); break;
      case 'headingLevelUp':        out = shiftHeadingLevel(out, 1); break;
      case 'headingLevelDown':      out = shiftHeadingLevel(out, -1); break;
      case 'alignTableColumns':     out = alignTableColumns(out, p.map); break;
      case 'convertEnglishPunctuation': out = convertEnglishPunctuation(out); break;
      case 'spaceCjkLatin':         out = spaceCjkLatin(out, cfg.spaceAroundNumbers); break;
      case 'removeSpaceAroundCjkPunct': out = removeSpaceAroundCjkPunct(out); break;
      case 'removeExtraSpaces':     out = removeExtraSpaces(out, cfg); break;
      case 'autoOrderedHeadings':   out = autoOrderedHeadings(out, cfg); break;
      case 'trimTrailingSpaces':    out = trimTrailingSpaces(out, cfg.keepHardLineBreaks); break;
      case 'collapseBlankLines':    out = collapseBlankLines(out, cfg.maxConsecutiveBlankLines); break;
      case 'removeRedundantBlankLines': out = removeRedundantBlankLines(out); break;
      case 'blankLinesAroundBlocks': out = blankLinesAroundBlocks(out, cfg.maxConsecutiveBlankLines); break;
      case 'ensureFinalNewline':    out = ensureFinalNewline(out); break;
      case 'removeAllBlankLines':   out = removeAllBlankLines(out); break;
      case 'insertBlankLines':      out = insertBlankLines(out); break;
      case 'detectChapterHeadings': out = detectChapterHeadings(out, cfg); break;
      case 'insertEndMarkSeparator': out = insertEndMarkSeparator(out, cfg); break;
      case 'indentParagraphs':      out = indentParagraphs(out, cfg); break;
      case 'removeIndentParagraphs': out = removeIndentParagraphs(out, cfg); break;
      default: throw new Error('Unknown formatter rule: ' + name);
    }
    return p.restore(out);
  });
}

/** 一键规范化：按安全顺序执行所有已启用的规则 */
const FORMAT_PIPELINE = [
  'autoOrderedHeadings', // 先体检长文序号规律并转成小标题，避免后续修断行把连续编号行合并
  'detectChapterHeadings', // 若开启，须在修断行之前先识别结构
  'splitParagraphsByIndent', // 识别完章节后再按中文段首缩进拆段，避免被合并断行吞掉
  'mergeBrokenParagraphs',
  'fixBrokenSyntax',
  'normalizeBulletList',
  'normalizeOrderedList',
  'fixHeadingSpace',
  'fixHeadingIncrement',
  'convertEnglishPunctuation',
  'spaceCjkLatin',
  'removeSpaceAroundCjkPunct',
  'trimTrailingSpaces',
  'removeExtraSpaces',
  'collapseBlankLines',
  'blankLinesAroundBlocks',
  'insertEndMarkSeparator',
  'indentParagraphs', // 文本层缩进放在靠后位置，避免影响前面基于行首空白的空行/结构判断
  'splitParagraphsByIndent', // 第二遍：给 indentParagraphs 本次新写入缩进的段落补空行，保证同一次执行幂等
  'removeRedundantBlankLines', // 最后收尾：删前面各步可能留下的文首 / 块内多余空行
  'alignTableColumns', // 表格对齐放最后：等空行收尾与空格/标点规则完成后再定稿，保证一次执行即幂等
  'ensureFinalNewline'
];

function formatWholeText(text, settings) {
  const cfg = mergeSettings(settings);
  return withCleanLineEndings(text, (source) => {
    const p = protectFragments(source);
    let out = normalizeBreakMarkers(p.text, p);
    const applied = [];
    let numbering = null;
    const apply = (name, fn) => {
      const next = fn(out);
      if (next !== out && !applied.includes(name)) applied.push(name);
      out = next;
    };
    for (const name of FORMAT_PIPELINE) {
      if (!cfg.rules[name]) continue;
      switch (name) {
        case 'autoOrderedHeadings':
          if (numbering === null) numbering = analyzeNumberingPatterns(out, cfg);
          apply(name, () => autoOrderedHeadings(out, cfg)); break;
        case 'splitParagraphsByIndent': apply(name, () => splitParagraphsByIndent(out, cfg)); break;
        case 'detectChapterHeadings': apply(name, () => detectChapterHeadings(out, cfg)); break;
        case 'mergeBrokenParagraphs': apply(name, () => mergeBrokenParagraphs(out, cfg)); break;
        case 'fixBrokenSyntax':       apply(name, () => fixBrokenSyntax(out)); break;
        case 'normalizeBulletList':   apply(name, () => normalizeBulletList(out, cfg.bulletStyle)); break;
        case 'normalizeOrderedList':  apply(name, () => normalizeOrderedList(out)); break;
        case 'fixHeadingSpace':       apply(name, () => fixHeadingSpace(out)); break;
        case 'fixHeadingIncrement':   apply(name, () => fixHeadingIncrement(out)); break;
        case 'alignTableColumns':     apply(name, () => alignTableColumns(out, p.map)); break;
        case 'convertEnglishPunctuation': apply(name, () => convertEnglishPunctuation(out)); break;
        case 'spaceCjkLatin':         apply(name, () => spaceCjkLatin(out, cfg.spaceAroundNumbers)); break;
        case 'removeSpaceAroundCjkPunct': apply(name, () => removeSpaceAroundCjkPunct(out)); break;
        case 'removeExtraSpaces':     apply(name, () => removeExtraSpaces(out, cfg)); break;
        case 'trimTrailingSpaces':    apply(name, () => trimTrailingSpaces(out, cfg.keepHardLineBreaks)); break;
        case 'collapseBlankLines':    apply(name, () => collapseBlankLines(out, cfg.maxConsecutiveBlankLines)); break;
        case 'removeRedundantBlankLines': apply(name, () => removeRedundantBlankLines(out)); break;
        case 'blankLinesAroundBlocks':apply(name, () => blankLinesAroundBlocks(out, cfg.maxConsecutiveBlankLines)); break;
        case 'insertEndMarkSeparator':apply(name, () => insertEndMarkSeparator(out, cfg)); break;
        case 'ensureFinalNewline':    apply(name, () => ensureFinalNewline(out)); break;
        case 'indentParagraphs':      apply(name, () => indentParagraphs(out, cfg)); break;
      }
    }
    return { text: p.restore(out), applied, numbering };
  });
}

/* ============================================================
 * 1.6 原子化重排（一键排版 / 一键转出使用）
 * ------------------------------------------------------------
 * 在现有规则完成结构整理后，再做一层“原子化”：
 * - 普通段落内部的软/硬换行全部去掉，只保留段落块边界；
 * - 成对强调用内部哨兵保护，孤立/装饰性的多重 *、~ 转成……；
 * - 对话双引号 ASCII "..." 转中文成对引号；
 * - 标题、列表、引用、表格、代码、公式、图片等结构块保持不动；
 * - 最后统一加段首缩进。
 * 段落/标题的真实换行由块结构保留，不在文字里留下可见的多余回车。
 * ============================================================ */

/**
 * 1.6 预处理的 * / ~ 规则：
 * - 独立成行的 *** / ~~~ / * * * 等装饰行 → ……（~~~ 不再当作代码围栏）；
 * - 成对强调（**重点** / ~~删除~~ / ***粗斜***）原样保留；
 * - 行内孤立的连续多个 * / ~ → ……；
 * - 真正的 ``` / ~~~lang 围栏代码块内部不动。
 */
function atomicNormalizeEmphasisRuns(text) {
  return withCleanLineEndings(text, (source) => {
    const lines = source.split('\n');
    const out = [];
    let fence = null;
    for (const line of lines) {
      if (fence) {
        out.push(line);
        const close = new RegExp('^[ \\t]{0,3}' + fence.ch + '{' + fence.len + ',}[ \\t]*$');
        if (close.test(line)) fence = null;
        continue;
      }
      const trimmed = line.trim();
      if (/^(?:\*[ \t]*){3,}$/.test(trimmed) || /^(?:~[ \t]*){3,}$/.test(trimmed)) {
        out.push(line.replace(/^([ \t]*).*$/, '$1……'));
        continue;
      }
      const open = line.match(/^[ \t]{0,3}(`{3,}|~{3,})(.*)$/);
      if (open) {
        fence = { ch: open[1][0], len: open[1].length };
        out.push(line);
        continue;
      }
      out.push(line);
    }
    const p = protectFragments(out.join('\n'));
    const converted = p.text.split('\n').map((line) => convertInlineEllipsis(line)).join('\n');
    return p.restore(converted);
  });
}

/** ASCII 双引号成对转中文引号；已有的中文引号和历史引号标记不动 */
function normalizeChineseDoubleQuotes(text) {
  return text.replace(/"([^"\n]*)"/g, '“$1”');
}

/** 1.6 原子化时：整行装饰性星号/波浪号、行内孤立连续符号 → ……；成对强调不动 */
function atomicInlineText(text) {
  if (!text) return text;
  const trimmed = text.trim();
  if (/^(?:\*[ \t]*){3,}$/.test(trimmed) || /^(?:~[ \t]*){3,}$/.test(trimmed)) return '……';
  return normalizeChineseDoubleQuotes(convertInlineEllipsis(text));
}

/** 1.6：判断一行是否应作为结构块保留（不参与段落合并） */
function atomicStructuralLine(line) {
  if (line.trim() === '') return true;
  if (BLOCK_TOKEN_LINE_RE.test(line) || INLINE_TOKEN_ONLY_LINE_RE.test(line)) return true;
  if (STRUCTURAL_LINE.test(line)) return true;
  // 保留 --- / ___ 装饰分隔线；*** / ~~~ 按用户新规则转省略号，因此不在这里保护
  if (/^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) return true;
  return false;
}

/** 合并一个普通段落块内的软/硬换行（保留块边界；英文词间补空格） */
function joinAtomicParagraph(lines) {
  let out = '';
  for (const raw of lines) {
    const line = raw.replace(/^[ \t\u3000]+/, '');
    if (line === '') continue;
    if (!out) { out = line; continue; }
    const a = out.slice(-1);
    const b = line.slice(0, 1);
    const joinSpace = /[A-Za-z0-9]/.test(a) && /[A-Za-z0-9]/.test(b) ? ' ' : '';
    out += joinSpace + line;
  }
  return out;
}

/** 1.6 原子化重排：段落内去回车 → 处理 * / ~ 与引号 → 最后统一首行缩进 */
function atomicReflow(text, cfg) {
  return withCleanLineEndings(text, (source) => {
    const p = protectFragments(source);
    const blocks = p.text.split(/\n[ \t]*\n+/);
    const rebuilt = [];
    for (const block of blocks) {
      if (block.trim() === '') continue;
      const lines = block.split('\n');
      const structural = lines.some(atomicStructuralLine);
      if (!structural) {
        rebuilt.push(atomicInlineText(joinAtomicParagraph(lines)));
      } else {
        rebuilt.push(lines.map((line) => {
          if (BLOCK_TOKEN_LINE_RE.test(line) || INLINE_TOKEN_ONLY_LINE_RE.test(line)) return line;
          return atomicInlineText(line);
        }).join('\n'));
      }
    }
    let out = rebuilt.join('\n\n');
    if (cfg.rules.indentParagraphs) out = indentParagraphs(out, cfg);
    out = ensureFinalNewline(out);
    return p.restore(out);
  });
}

/** 一键规范化 1.6：旧规则全部保留，再走原子化重排 */
function formatAtomicText(text, settings) {
  const cfg = mergeSettings(settings);
  const pre = atomicNormalizeEmphasisRuns(text);
  const base = formatWholeText(pre, settings);
  const after = atomicReflow(base.text, cfg);
  const applied = base.applied.slice();
  if (after !== text && !applied.includes('atomicReflow')) applied.push('atomicReflow');
  return { text: after, applied, numbering: base.numbering };
}

/* ============================================================
 * 五、一键转出 Word：转出前源文整理 + 富文本 HTML
 * ============================================================ */

/**
 * 一键转出前的源文整理（仅用于本次导出，不改写原笔记）：
 * 优先做长文序号归一——混乱写法统一为文中出现最多的写法、按文中嵌套推断连续标题层级；
 * 若全文序号不成体系，则退回章回识别（仍分派层级），避免连续编号行被「修复断行」合并。
 * 二者都在占位符保护下执行，代码块 / 表格 / 图片不受影响。
 */
function prepareExportSource(text, settings) {
  const cfg = mergeSettings(settings);
  return withCleanLineEndings(text, (source) => {
    const p = protectFragments(source);
    const cleaned = normalizeBreakMarkers(p.text, p);
    const report = analyzeNumberingPatterns(cleaned, { ...cfg, chapterHierarchyLevels: true });
    const out = report.stable
      ? autoOrderedHeadings(cleaned, cfg)
      : detectChapterHeadings(cleaned, { ...cfg, chapterHierarchyLevels: true });
    return p.restore(out);
  });
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 行内强调标记（已 HTML 转义后的文本）→ rich HTML */
function emphasisToHtml(escaped) {
  return escaped.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/==(.+?)==/g, '<mark>$1</mark>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
}

/** 行内链接片段（Markdown 链接 / Wiki 链接 / 自动链接 / 裸 URL / 邮箱）→ HTML */
function linkFragmentToHtml(content, kind) {
  if (kind === 'link') {
    const m = content.match(/^\[([^\]]*)\]\(([^)]+)\)$/);
    if (m) {
      const target = m[2].trim();
      const tm = target.match(/^([^\s]+)(?:\s+["'][\s\S]*["'])?$/);
      const url = (tm ? tm[1] : target).replace(/^<|>$/g, '');
      const text = emphasisToHtml(escapeHtml(m[1]));
      if (/^(?:javascript|vbscript|data):/i.test(url)) return text;
      return '<a href="' + escapeHtml(url) + '">' + text + '</a>';
    }
    return escapeHtml(content);
  }
  if (kind === 'wikilink') {
    const m = content.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    return escapeHtml(m ? (m[2] || m[1]) : content);
  }
  if (kind === 'autolink') {
    const m = content.match(/^<([^>\s]+)>$/);
    if (m) return '<a href="' + escapeHtml(m[1]) + '">' + escapeHtml(m[1]) + '</a>';
    return escapeHtml(content);
  }
  if (kind === 'email') {
    const address = content.replace(/^mailto:/i, '');
    return '<a href="mailto:' + escapeHtml(address) + '">' + escapeHtml(address) + '</a>';
  }
  if (kind === 'url') {
    const href = /^www\./i.test(content) ? 'http://' + content : content;
    return '<a href="' + escapeHtml(href) + '">' + escapeHtml(content) + '</a>';
  }
  return escapeHtml(content || '');
}

/** 图片 / 嵌入片段 → Word 富文本 HTML。
 *  剪贴板 HTML 只能引用图片地址、无法内嵌图片二进制，因此：
 *  - `![alt](src)` 输出真正的 `<img>`（http(s) / data URI / 本地路径转 file:/// 都有机会被 Word 加载）；
 *  - `![[文件名|尺寸]]` 是 Obsidian 内部嵌入、没有可直接引用的地址，输出可见的 `[文件名]` 占位，
 *    至少保证图片位置不丢失，而不是渲染成空段落。
 */
function imageFragmentToHtml(content, kind) {
  if (kind === 'image') {
    const m = content.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (!m) return escapeHtml(content);
    const alt = m[1];
    const target = m[2].trim();
    const tm = target.match(/^([^\s]+)(?:\s+["'][\s\S]*["'])?$/);
    const url = (tm ? tm[1] : target).replace(/^<|>$/g, '');
    if (/^(?:javascript|vbscript):/i.test(url)) return escapeHtml(alt || content);
    let src = url;
    if (/^[A-Za-z]:[\\/]/.test(src)) src = 'file:///' + src.replace(/\\/g, '/');
    return '<img src="' + escapeHtml(src) + '" alt="' + escapeHtml(alt) + '">';
  }
  if (kind === 'embed') {
    const m = content.match(/^!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    return escapeHtml(m ? '[' + m[1] + ']' : content);
  }
  return '';
}

/** 行内 Markdown → HTML：保护的代码/链接/公式按 kind 渲染，强调标记转 strong/del/em/mark */
function inlineToHtml(fragment, p) {
  const held = [];
  let work = fragment.replace(TOKEN_RE, (m) => {
    const idx = held.length;
    held.push(m);
    return '\uE020' + idx + '\uE021';
  });
  work = emphasisToHtml(escapeHtml(work));
  work = work.replace(/\uE020(\d+)\uE021/g, (m, i) => {
    const tok = held[Number(i)];
    const content = p.map.get(tok);
    const kind = p.kinds.get(tok);
    if (kind === 'comment' || kind === 'htmlcomment') return '';
    if (kind === 'embed' || kind === 'image') return imageFragmentToHtml(content, kind);
    if (kind === 'inlinecode') return '<code>' + escapeHtml(content.replace(/^`+|`+$/g, '')) + '</code>';
    if (kind === 'inlinemath') return escapeHtml(content);
    if (kind === 'link' || kind === 'wikilink' || kind === 'autolink' || kind === 'url' || kind === 'email') {
      return linkFragmentToHtml(content, kind);
    }
    // 行内换行标记转成 Word 认得的 <br>，避免以字面 <br> 文字出现在文档里
    if (kind === 'htmltag' && isBreakTag(content)) return '<br>';
    return escapeHtml(content || tok);
  });
  return work;
}

/* ---- 列表 / 引用块 / 表格 → Word 富文本块（受 exportRichBlocks 开关控制）---- */

/**
 * Word 专有 CSS：把 <h1>~<h6> 声明为内建标题样式并设定「大纲级别」。
 * 普通 HTML 的 <hN> 粘贴进 Word 常只保留字号/加粗，不赋内建「标题 N」样式，
 * 因此导航窗格为空；mso-style-name / mso-outline-level 是 Word 自己生成的 HTML 里
 * 使用的方言，配合标签内联属性可做双保险。
 */
const WORD_HEADING_STYLE = [1, 2, 3, 4, 5, 6]
  .map((n) => 'h' + n + '{mso-style-name:"Heading ' + n + '";mso-style-priority:9;mso-style-unhide:no;mso-style-qformat:yes;mso-style-next:Normal;mso-style-link:"Heading ' + n + ' Char";mso-outline-level:' + n + '}')
  .join('');

/**
 * Word 内建标题样式的样式表定义（剪贴板 HTML 的条件注释方言）。
 * 只靠 <hN> + mso-outline-level，中文 Word 粘贴时可能把 <hN> 当成「HTML 标题」
 * 建一个同名自定义样式，大纲级别仍是「正文文本」，导航窗格就是空的。
 * 这里用 Word 自己保存 HTML 时使用的 styleId / w:outlineLvl 明确定义 Heading1~6，
 * Word 粘贴时会把它们认成内建标题样式，二三级小标题才能进导航窗格 / 自动目录。
 * w:outlineLvl 从 0 起算，mso-outline-level 从 1 起算。
 */
const WORD_STYLE_XML = '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument>'
  + '<w:Styles>'
  + [1, 2, 3, 4, 5, 6].map((n) =>
      '<w:style w:type="paragraph" w:styleId="Heading' + n + '">'
      + '<w:name w:val="heading ' + n + '"/><w:basedOn w:val="Normal"/>'
      + '<w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="' + (n - 1) + '"/></w:pPr>'
      + '<w:rPr><w:b/><w:sz w:val="' + (36 - (n - 1) * 2) + '"/></w:rPr>'
      + '</w:style>').join('')
  + '</w:Styles></xml><![endif]-->';

/** 标题段落的视觉样式：即使样式表被忽略，粘贴后仍能看出层级 */
const WORD_HEADING_VISUAL = [1, 2, 3, 4, 5, 6]
  .map((n) => 'h' + n + '.MsoHeading' + n + ',p.MsoHeading' + n
    + '{mso-style-name:"Heading ' + n + '";mso-style-priority:9;mso-style-link:"Heading ' + n + ' Char";mso-outline-level:' + n
    + ';font-size:' + (18 - (n - 1) * 2) + 'pt;font-weight:bold;margin:12pt 0 6pt 0}')
  .join('');

/** 与 Heading N 配对的字符样式，Word 保存 HTML 时会用它把段落大纲样式挂到标题上 */
const WORD_HEADING_CHAR = [1, 2, 3, 4, 5, 6]
  .map((n) => 'span.Heading' + n + 'Char{mso-style-name:"Heading ' + n + ' Char";mso-style-priority:9;mso-style-link:"Heading ' + n + '";font-weight:bold}')
  .join('');

/** 分隔线：<hr> 在 Word 里会显示成上下带边框的空心长框，改用单条浅色细线段落 */
const WORD_HR_LINE = '<p style="border-bottom:1px solid #bfbfbf; margin:0.5em 0; font-size:1pt; line-height:1pt">&nbsp;</p>';

/** 表格浅色框边（Word 里无边框表格只剩栅格角标，看不出是表格） */
const WORD_TABLE_BORDER = 'border:1px solid #d0d7de';
const WORD_CELL_PADDING = 'padding:4px 6px';

const LIST_ITEM_RE = /^([ \t\u3000]*)(?:([-*+])|(\d+)[.)])[ \t]+(.*)$/;
const QUOTE_LINE_RE = /^([ \t]*)(?:>[ \t]?)(.*)$/;
const TABLE_SEP_RE = /^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(?:\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/;

/** 表格分隔行：至少一段 --- / :---: / ---: 且由 | 分隔 */
function isTableSepLine(line) {
  if (!/\|/.test(line)) return false;
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((s) => s.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function splitTableRow(line) {
  let inner = line.trim();
  if (inner.startsWith('|')) inner = inner.slice(1);
  if (inner.endsWith('|') && inner[inner.length - 2] !== '\\') inner = inner.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '\\' && inner[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (inner[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += inner[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

/** 生成 ul/ol（支持按缩进层级嵌套） */
function renderListBlock(items, inline) {
  const indents = [...new Set(items.map((i) => i.indent))].sort((a, b) => a - b);
  const levelOf = (w) => indents.indexOf(w);
  let out = '';
  const stack = []; // 每层当前列表标签 ul/ol
  for (const it of items) {
    const lvl = levelOf(it.indent);
    const tag = it.ordered ? 'ol' : 'ul';
    while (stack.length > lvl + 1) out += '</li></' + stack.pop() + '>';
    if (stack.length === lvl + 1) {
      if (stack[lvl] !== tag) {
        out += '</li></' + stack.pop() + '><' + tag + '>';
        stack.push(tag);
      } else {
        out += '</li>';
      }
    } else {
      while (stack.length < lvl + 1) {
        out += '<' + tag + '>';
        stack.push(tag);
      }
    }
    out += '<li>' + inline(it.content);
  }
  for (let i = stack.length - 1; i >= 0; i--) out += '</li></' + stack[i] + '>';
  return out;
}

/** 把引用块内的行按嵌套 > 层级渲染为 blockquote（内层仍可做标题/正文） */
function renderQuoteBlock(lines, inline, classify, rankToLevel, lower, headTag) {
  headTag = headTag || ((lvl, content) => '<h' + lvl + '>' + content + '</h' + lvl + '>');
  const grouped = [];
  for (const line of lines) {
    let depth = 0;
    let rest = line;
    let m;
    while ((m = rest.match(QUOTE_LINE_RE))) {
      depth++;
      rest = m[2];
    }
    grouped.push({ depth, text: rest });
  }
  const render = (arr, base) => {
    let out = '';
    let i = 0;
    while (i < arr.length) {
      const d = arr[i].depth;
      if (d < base) { i++; continue; }
      const buf = [];
      while (i < arr.length && arr[i].depth === d) buf.push(arr[i].text), i++;
      out += '<blockquote>';
      for (const text of buf) {
        const info = classify(text);
        if (info && info.kind === 'rank') {
          const lvl = rankToLevel.get(info.rank) || lower;
          out += headTag(lvl, inline(info.content));
        } else if (info && info.kind === 'heading') {
          out += headTag(info.level, inline(info.content));
        } else {
          out += '<p>' + inline(text) + '</p>';
        }
      }
      // 更深层递归
      const deeper = [];
      while (i < arr.length && arr[i].depth > d) deeper.push(arr[i]), i++;
      if (deeper.length) out += render(deeper, d + 1);
      out += '</blockquote>';
    }
    return out;
  };
  return render([...grouped], 0);
}

/** 生成 table（含对齐 style，单元格走 inline 富文本） */
function renderTableBlock(lines, inline) {
  const rows = lines.filter((l) => !isTableSepLine(l)).map(splitTableRow);
  if (!rows.length) return '';
  const sep = lines.find(isTableSepLine);
  const aligns = sep ? splitTableRow(sep).map((c) => /^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : /^:-+/.test(c) ? 'left' : '') : [];
  // 浅色框边 + 少量内边距；表头加极浅底色，粘进 Word 后能看清行列
  const styleOf = (i, tag) => {
    const parts = [];
    if (aligns[i]) parts.push('text-align:' + aligns[i]);
    parts.push(WORD_TABLE_BORDER, WORD_CELL_PADDING);
    if (tag === 'th') parts.push('background:#f7f8fa');
    return ' style="' + parts.join(';') + '"';
  };
  const cell = (v, i, tag) => '<' + tag + styleOf(i, tag) + '>' + inline(v) + '</' + tag + '>';
  let out = '<table style="border-collapse:collapse;' + WORD_TABLE_BORDER + '">';
  out += '<thead><tr>' + rows[0].map((v, i) => cell(v, i, 'th')).join('') + '</tr></thead>';
  if (rows.length > 1) {
    out += '<tbody>' + rows.slice(1).map((r) => '<tr>' + r.map((v, i) => cell(v, i, 'td')).join('') + '</tr>').join('') + '</tbody>';
  }
  return out + '</table>';
}

/**
 * 从已格式化（或原始）文本生成 Word 可识别的富文本 HTML：
 * - 「第X回 / 一、 / （一） / 1.1 / 1.1.1 …」按编号粗细分派为 <h2>~<h6>（Word 标题样式，可进大纲/目录）
 * - 已有手写标题保留级别；正文段落用 text-indent:2em，不重复叠加源码里的全角空格
 * - 代码块、公式、分隔线、省略号、行内加粗/删除线均保留
 * - 与一键转出的纯文本兜底口径一致（autoRestoreSep 还原分隔线标记）
 */
function buildWordHtml(text, settings) {
  const cfg = mergeSettings(settings);
  return withCleanLineEndings(text, (source) => {
    const p = protectFragments(source);
    const lines = normalizeBreakMarkers(p.text, p).split('\n');
    const lower = Math.min(6, Math.max(1, Number(cfg.chapterLowerLevel) || 2));

    // 第一遍：识别所有「按编号分派级别」的标题行，收集 rank 并去重排序
    const classify = (line) => {
      if (BLOCK_TOKEN_LINE_RE.test(line) || line.trim() === '') return null;
      const hm = line.match(/^[ \t\u3000]*(#{1,6})[ \t]+(.*)$/);
      const content = hm ? hm[2].trim() : line.trim();
      // 已是 Markdown 标题的行优先用其标题级别，避免一键排版推断好的层级被 rank 再分派覆盖
      if (hm) return { kind: 'heading', level: hm[1].length, content };
      const isChapter = isChapterLikeLine(content, cfg)
        && !SENTENCE_PUNCT_END_RE.test(content)
        && !/^[ \t]*第[^ \t]*回合/.test(content)
        && !/^[ \t]*第[^ \t]*节课/.test(content);
      if (isChapter) return { kind: 'rank', rank: chapterRank(content, cfg), content };
      return null;
    };
    const ranks = [...new Set(lines.map(classify).filter((c) => c && c.kind === 'rank').map((c) => c.rank))].sort((a, b) => a - b);
    const cap = Math.max(3, Math.min(6, Number(cfg.autoOrderedHeadingsMaxLevels) || 6));
    const rankToLevel = new Map(ranks.map((r, idx) => [r, Math.min(cap, lower + idx)]));

    const bodyChunks = [];
    let codeFence = null;
    let codeBuf = [];
    const flushCode = () => {
      if (!codeFence) return;
      bodyChunks.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>');
      codeFence = null;
      codeBuf = [];
    };

    const inline = (s) => inlineToHtml(s, p);
    const richBlocks = cfg.exportRichBlocks !== false;
    // 标题同时写入 Word 大纲级别，保证粘进 Word 后出现在「导航窗格」；目录由用户在 Word 中自行生成
    const headTag = (lvl, content) =>
      '<h' + lvl + ' class="MsoHeading' + lvl + '" style="mso-outline-level:' + lvl + '">'
      + content + '</h' + lvl + '>';

    for (let idx = 0; idx < lines.length;) {
      const line = lines[idx];
      const bt = line.match(BLOCK_TOKEN_LINE_RE);
      if (bt) {
        const tok = bt[0].trim();
        const content = p.map.get(tok) || '';
        const kind = p.kinds.get(tok);
        if (kind === 'frontmatter') continue;
        if (kind === 'fence') {
          const fl = content.split('\n');
          if (fl.length && /^[ \t]{0,3}(`{3,}|~{3,})/.test(fl[0])) fl.shift();
          if (fl.length && /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/.test(fl[fl.length - 1])) fl.pop();
          bodyChunks.push('<pre><code>' + escapeHtml(fl.join('\n')) + '</code></pre>');
        }
        else if (kind === 'mathblock') bodyChunks.push('<div>' + inlineToHtml(content, p) + '</div>');
        else if (kind === 'sep') {
          const sm = content.match(SEP_MARK_RE);
          const sym = sm ? sm[0].replace(SEP_MARK_RE, '$1') : '';
          bodyChunks.push(cfg.autoRestoreSep !== false
            ? '<p style="text-align:center">' + escapeHtml(sym.trim()) + '</p>'
            : WORD_HR_LINE);
        } else {
          bodyChunks.push('<p>' + inlineToHtml(content, p) + '</p>');
        }
        idx++;
        continue;
      }
      if (line.trim() === '') { idx++; continue; }
      if (THEMATIC_BREAK_RE.test(line)) {
        bodyChunks.push(WORD_HR_LINE);
        idx++;
        continue;
      }

      // 富文本块（默认开启；关闭或超额 3 次软提醒后自动降级为普通文本兜底）
      if (richBlocks) {
        // 表格：当前行含 |，且下一行是 :---: 分隔行
        if (/\|/.test(line) && idx + 1 < lines.length && isTableSepLine(lines[idx + 1])) {
          const buf = [line, lines[idx + 1]];
          let k = idx + 2;
          while (k < lines.length && /\|/.test(lines[k]) && lines[k].trim() !== ''
            && !BLOCK_TOKEN_LINE_RE.test(lines[k])) {
            buf.push(lines[k]);
            k++;
          }
          bodyChunks.push(renderTableBlock(buf, inline));
          idx = k;
          continue;
        }
        // 引用块：连续 > 行（支持 > > 嵌套）
        if (QUOTE_LINE_RE.test(line)) {
          const buf = [];
          let k = idx;
          while (k < lines.length && QUOTE_LINE_RE.test(lines[k])) {
            buf.push(lines[k]);
            k++;
          }
          bodyChunks.push(renderQuoteBlock(buf, inline, classify, rankToLevel, lower, headTag));
          idx = k;
          continue;
        }
        // 列表：连续 - / * / + / 1. / 1) 行，按缩进层级嵌套
        if (LIST_ITEM_RE.test(line)) {
          const items = [];
          let k = idx;
          while (k < lines.length) {
            const m = lines[k].match(LIST_ITEM_RE);
            if (!m) break;
            items.push({ indent: m[1].replace(/\t/g, '  ').length, ordered: !!m[3], content: m[4] });
            k++;
          }
          if (items.length) {
            bodyChunks.push(renderListBlock(items, inline));
            idx = k;
            continue;
          }
        }
      }

      const info = classify(line);
      if (info && info.kind === 'rank') {
        const lvl = rankToLevel.get(info.rank) || lower;
        bodyChunks.push(headTag(lvl, inline(info.content)));
        idx++;
        continue;
      }
      if (info && info.kind === 'heading') {
        bodyChunks.push(headTag(info.level, inline(info.content)));
        idx++;
        continue;
      }
      // 正文：源码层已写入全角空格缩进的段落改用 CSS text-indent，避免 Word 里双重缩进；
      // 未缩进的行（如「完」、列表、引用）保持不缩进，与纯文本兜底一致
      // 独占一行的图片 / 嵌入不套首行缩进，保持原样、原位
      const isImageOnly = INLINE_TOKEN_ONLY_LINE_RE.test(line) || /^[ \t\u3000]*!\[[^\]\n]*\]\([^)\n]+\)[ \t\u3000]*$/.test(line);
      const hadIndent = /^[\u3000 \t]+/.test(line) && !isImageOnly;
      const text = line.replace(/^[\u3000 \t]+/, '');
      bodyChunks.push(hadIndent
        ? '<p style="text-indent:2em">' + inline(text) + '</p>'
        : '<p>' + inline(text) + '</p>');
      idx++;
    }
    // 带 Word 命名空间与 <style> 声明，让 Word 把 <hN> 认成内建标题样式（导航窗格可见）
    return '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">'
      + '<head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta charset="utf-8">'
      + '<meta name="Generator" content="Microsoft Word 15"><meta name="ProgId" content="Word.Document">'
      + WORD_STYLE_XML
      + '<style>' + WORD_HEADING_STYLE + WORD_HEADING_VISUAL + WORD_HEADING_CHAR + '</style></head>'
      + '<body>\n' + bodyChunks.join('\n') + '\n</body></html>';
  });
}

module.exports = {
  DEFAULT_SETTINGS,
  mergeSettings,
  protectFragments,
  runRule,
  formatWholeText,
  formatAtomicText,
  prepareExportSource,
  buildWordHtml,
  escapeHtml,
  chapterRank,
  analyzeNumberingPatterns,
  parseOrderedNumber,
  renderOrderedNumber,
  inferFamilyLevels,
  buildNormalizationPlan,
  cnNumberToInt,
  intToCn,
  protectWordSeparators,
  restoreWordSeparators,
  FORMAT_PIPELINE,
  AUTO_SEGMENT_RULES,
  isAutoSegmentRule,
  needsPaymentGate,
  needsExportPaymentGate,
  shouldDisableRichBlocks,
  // 便于单测导出
  _internals: {
    mergeBrokenParagraphs, fixBrokenSyntax, normalizeBulletList, normalizeOrderedList,
    fixHeadingSpace, fixHeadingIncrement, shiftHeadingLevel, alignTableColumns,
    convertEnglishPunctuation, spaceCjkLatin, removeSpaceAroundCjkPunct,
    trimTrailingSpaces, collapseBlankLines, removeRedundantBlankLines, blankLinesAroundBlocks, ensureFinalNewline,
    removeAllBlankLines, insertBlankLines, stripMarkdown, visualWidth, detectChapterHeadings,
    insertEndMarkSeparator, parseEndMarkers, endMarkCore, indentParagraphs, removeIndentParagraphs,
    protectWordSeparators, restoreWordSeparators,
    normalizeIndentChars, findTableLineIndexes, splitParagraphsByIndent,
    analyzeNumberingPatterns, autoOrderedHeadings, removeExtraSpaces,
    parseOrderedNumber, renderOrderedNumber, inferFamilyLevels, buildNormalizationPlan, cnNumberToInt, intToCn,
    atomicReflow, atomicInlineText, normalizeChineseDoubleQuotes, atomicStructuralLine, joinAtomicParagraph,
    atomicNormalizeEmphasisRuns
  }
};

  return module.exports;
})();

// 内置中文使用说明，由 build.js 从 help-zh.md 内联注入（社区目录只发 3 文件也能查看）
const HELP_ZH = "# Chinese Format · 使用说明\n\n一键规范化中文 Markdown 笔记：修复断行、按中文段首缩进自动分段、统一空行 / 列表 / 标题 / 表格、加中英间隔、识别章回标题、在「完」处插分页符。纯本地、离线可用，自动保护代码块与 YAML。\n\n---\n\n## 一、怎么启动？需要背快捷键吗？\n\n**不需要背快捷键**，有四种方式，任选其一：\n\n1. **状态栏按钮（最省事）**：打开任意一篇 Markdown 笔记，屏幕右下角有两个按钮：\n   - 「**一键排版**」：点一下把当前笔记一键规范化，可用 `Ctrl+Z` 一步撤销。\n   - 「**一键转出**」：**转出到 Word 前用**——点一下即把内容整理成可直接粘贴 Word 的富文本（含标题层级与首行缩进）并复制到剪贴板（不改原笔记），到 Word / WPS / 公众号直接 `Ctrl+V` 粘贴即可。\n   两个按钮都可在设置「四、其他」里单独开关，即时生效。\n2. **格式工具栏（类 Word 顶部工具栏风格）**：笔记标题下方默认有一条图标工具栏，风格类似 Word 顶部工具栏，鼠标悬停显示功能说明。两个主按钮「一键排版」「一键转出」始终在最前，后面是「序号体检」「修复断行」「修复语法」「表格对齐」「中文说明」等常用命令。到「设置 → 四·补、格式工具栏」可切换位置（视图顶部 / 编辑区上方浮动 / 不显示）、tiny 紧凑样式（仅图标）、按钮方案（精简 2 / 常用 7 / 全部 14）。**按钮直接复用命令面板的命令**，因此选区、免费额度与软锁提醒的口径完全一致。\n3. **命令面板（推荐，功能最全）**：按 `Ctrl+P`（Mac 为 `Cmd+P`）打开命令面板，输入「一键规范化」或具体功能名（如「段首缩进」「章回」「Word」），回车执行。\n4. **快捷键（可选，自己绑）**：到「设置 → 快捷键」搜索 `Chinese Format` 或命令名，给常用命令绑快捷键。建议：\n   - 一键规范化当前笔记 → `Ctrl+Alt+F`\n   - 段首缩进两格 → `Ctrl+Alt+I`\n   - 一键整理并复制到 Word → `Ctrl+Alt+C`\n   - 查看本使用说明 → `Ctrl+Alt+H`\n\n> 所有命令都支持「有选区只处理选区、没选区处理全文」。\n\n---\n\n## 二、为什么还有黑体字和删除线？要先手动删 `**`、`~~` 吗？\n\n**不用手动删，也不该先删。**\n\n「一键规范化」是**排版整理**，会**保留** Markdown 语法（`#` 标题、成对的 `**粗体**` / `~~删除线~~`、`> 引用` 等），并整理断行、空行、列表、标题层级、表格对齐、中英间隔；1.6 起还会在最后做原子化重排：连续装饰性 `*` / `~` 转 `……`、ASCII 对话双引号转中文、段落内软/硬回车合并并统一末步缩进。所以笔记里出现黑体、删除线，是 Markdown 本身的正常样式，不是没清理干净。\n\n想去掉这些语法、得到纯文本时，用下面两条命令之一：\n\n| 命令 | 作用 | 是否改动原笔记 |\n| --- | --- | --- |\n| **去除所有 Markdown 语法（转为纯文本）** | 去掉 `**`、`~~`、`#`、`>`、`[]()` 等全部标记，留下纯文字 | 改（可用 `Ctrl+Z` 撤销） |\n| **一键整理并复制到 Word** | 先规范化，再按编号分派标题层级 + 段首缩进 + 去语法，直接复制富文本到剪贴板 | **不改**，可直接粘到 Word |\n\n`stripMarkdown` 已完整处理 `***`、`**`、`__`、`~~`、`==`、`*`、`_` 等行内语法，无需事先手工删除任何符号。\n\n---\n\n## 三、直接转贴到 Word / WPS / 公众号（导出保留缩进）\n\n本插件的改动全部**写进文本本身**，不依赖 Obsidian 的显示样式，所以复制粘贴到 Word 等处版式能带过去。\n\n**最省事：点状态栏「一键转出」按钮**——不改原笔记，一次把内容整理好并复制到剪贴板，到 Word / WPS / 公众号直接 `Ctrl+V`。「一键转出」按钮与「一键整理并复制为 Word 文本」命令**共用前 30 次免费额度**，仅在成功复制到剪贴板后计 1 次；超额后弹软锁提醒自愿付费，点「仍要继续」仍可使用，无硬封；额度与开关在设置「六、一键转出额度」里可调整。\n\n默认写入**富文本**（含 Word 标题样式与首行缩进）：`第一回` / `序章` / `尾声` / `番外` / `后记` → 标题 2、`一、` → 标题 3、`（一）` → 标题 4、`1.1` → 标题 5、`1.1.1` → 标题 6，按文中编号体系首次出现顺序推断层级（同体系恒同级），标题会显式写入 Word 的「大纲级别」（内建 `Heading 1~6` 样式，并在导出 HTML 里附上 Word 内建样式定义 `w:styleId` / `w:outlineLvl` 与 `MsoHeadingN` 类），粘贴后可在 Word「导航窗格」（Word 2007 为「文档结构图」）看到二三级起的层级；目录由用户在 Word 中自行生成；正文用真正的「首行缩进 2 字符」。想改回纯文本，在设置「Word ↔ Markdown 往返」里关闭「一键转出为 Word 富文本」即可。\n\n**或用命令**：按 `Ctrl+P` → 执行「**一键整理并复制到 Word**」→ 粘贴，效果与按钮相同。\n\n> 剪贴板会同时放一份纯文本兜底，粘到公众号 / 记事本等只收纯文本的地方依然干净。层级分派只用于这次导出，不会改动原笔记、也不计入自动分段额度。转出前会先把「第一章 / 第2章 / （3）/ 四、」这类混乱序号**按层级各自统一写法**（同层内中 / 阿互转，不同层保留各自写法以区分层级），再按文中嵌套分派连续标题层级，所以 Word 里是统一风格且层级分明的标题（目录由用户在 Word 中自行生成）。\n>\n> 当前富文本覆盖：标题层级、段首缩进、加粗 / 删除线、代码块、分隔线、省略号、链接，以及**列表（含嵌套、有序 / 无序）、引用块（含 `> >` 嵌套）、表格（含对齐、行内样式与浅色框边）**。表格每个单元格都带浅灰框线与少量内边距、表头有极浅底色，粘到 Word 后能看清行列；独立的 `---` 分隔线改为一条浅灰细线，不会再出现上下带边框的空心长框。后三类默认开启并并入 30 次额度、不另计数；超额后软锁累计「仍要继续」3 次会自动暂停这三类（暂按普通文本导出），**一键转出本身仍可用**，在设置「六·补」可重新开启或调整次数上限。触发暂停时会弹「富文本块能力已自动暂停（降级提醒）」窗口：只暂停这三类、不硬封，**本次仍兑现完整富文本，从下一次转出开始才降级**；降级生效后的转出提示也会附一句重新开启的入口。\n\n> **图片 / 表格保持原样、原位**：独占一行的 `![说明](路径)`、`![[文件名]]` 不会被写入段首缩进。一键转出时前者输出真正的 `<img>`（`http(s)` / `data` URI，本地路径自动转 `file:///`），后者是 Obsidian 内部嵌入、没有可直接引用的地址，输出可见的 `[文件名]` 占位，纯文本兜底保留说明文字，因此图片位置不会再变成空段落，表格也不挪位。⚠️ 剪贴板富文本无法内嵌图片二进制，本地图片 / 内部嵌入在 Word 里可能只显示占位文字，需要图片实体请在 Word 里另行插入，这是平台限制。\n\n也可分三步：①「一键规范化当前笔记」→ ②「段首缩进两格」→ ③「提取无语法文本到剪贴板」→ 粘贴。\n\n> 从 Word / TXT 粘贴的文本若**每段开头有两个全角空格、段间没有空行**：直接点「一键排版」即可（内置「按中文段首缩进自动分段」默认开启，会补空行、不删缩进）；要分章再跑「章回 / 数字序号识别为标题」。\n\n> 注意：`---` 粘到 Word 只是一条浅灰细线（不是空心长框），也不是 Word 的强制分页符；真正的 PDF 强制分页请用 Obsidian「打印 / 导出 PDF」并配合「打印 / 导出 PDF 时在该分隔符后分页」选项。在 Word 里**不要**再设「首行缩进 2 字符」，否则会变成四格。\n\n---\n\n## 四、段首缩进两格\n\n命令「**段首缩进两格（正文写入全角空格，导出保留）**」往正文段落行首写入两个全角空格 `　　`（中文习惯的「每段空两格」），导出 / 转贴 Word 后仍保留。空行分段时只缩每段首行；一行一段的古籍 / 小说可在设置里打开「段首缩进逐行生效」。会自动跳过标题、列表、引用、表格、分割线、章回行、代码块、YAML、公式，重复执行不会叠加缩进。想撤销用「**去除段首缩进**」。\n\n> 与「设置 → 视觉排版 → 中文正文首行缩进 2 字符」的区别：后者只是 Obsidian 显示效果（`text-indent`），导出不带；要导出保留请用上面的文本层命令。\n\n---\n\n## 四·补、Word 里的多个 `*` / `~` 怎么处理？\n\nWord / doc 里的多个 `*` 或 `~` 有**两种用法**，粘进 Markdown 都会乱，本插件按位置区分处理：\n\n| 位置 / 用法 | 命令处理后 | 可逆性 | 转回 doc |\n| --- | --- | --- | --- |\n| 独占一行的装饰分隔行 `***` / `******` / `~~~~~~` / `* * *` | `<!-- 分隔线：*** -->`（源码可见、预览不显示） | 可逆 | 还原回原始符号 |\n| 表示省略：独占行恰好三个 `~~~`，或正文对话中孤立的连续多个 `*` / `~` | `……`（中文省略号，预览可见） | 不可逆 | `……` 与 `~~~` 等效，无需还原 |\n\n**三步用法**：\n\n1. **粘进 Obsidian 后先执行「Word 分隔线保护 / 省略号转换（***/~~~，转 MD 前）」**：\n   - 独占行的装饰分隔行 → 可逆 `<!-- 分隔线：*** -->` 标记，不再被误认成粗体 / 删除线 / 围栏。\n   - 独占行的恰好三个 `~~~`，以及**正文对话里孤立的连续多个 `*` / `~`**（如「他愣住了***半晌」「我~~~~记不清了」）→ 中文省略号 `……`，预览可见、永不被当围栏代码块（不可逆）。\n   - 成对的 `**粗体**`、`~~删除线~~`、`***粗斜体***` 等强调语法**保护不动**；单个 `*`/`~` 与带语言标记的真围栏代码块（如 `~~~python`）及其闭合行也不动。\n2. **编辑 / 整理照常进行**：一键规范化、去语法都不会破坏标记或省略号。\n3. **转回 Word / 文档前**：执行「还原 Word 分隔线标记」，或直接用「一键整理并复制到 Word」——设置里「去语法 / 复制 Word 时自动还原分隔线标记」默认开启，会把 `<!-- 分隔线：*** -->` 还原回原始 `***` / `~~~~~~`；而 `……` 原样保留即可，**转回 doc 时 `……` 与 `~~~` 等效（都表示省略），无需再还原成 `~~~`**。\n\n入口都在命令面板（搜「分隔线」或「省略号」）和设置页顶部的「Word ↔ Markdown 往返」分组里。处理与还原都可重复执行不会叠加，`Ctrl+Z` 可撤销。\n\n> 提醒：1.6 起一键排版 / 一键转出已经内置对连续 `*` / `~` 的原子化（转 `……`，成对强调保留）；如果你想把独占 `***` 保留为**可逆分隔线标记**，仍可先手动执行「Word 分隔线保护 / 省略号转换」。\n\n---\n\n## 四·补二、长文序号体检与空格清理（已并入「一键排版」）\n\n点「一键排版」时会自动做四件事，不必逐条手动执行：\n\n1. **扫描长文中的各种有序符号**：`第X回 / 章 / 节 / 卷`、`一、` / `1、`、`（一）` / `（1）`、`1.1` / `2.3.1`、`上卷` / `卷一`、`……第X`、`序章` / `尾声` 等，按编号体系归纳规律。\n2. **确认是段落序号**：当文中格式相对固定（某类序号重复出现、全文确认的段落序号不少于 2 处），并排除小数 + 量词 `1.5 倍剂量`、年份括号 `（2023）`、句末标点结尾等疑似正文的数字后，才认定为段落序号；偶发单处数字不会动。\n3. **做小标题**：按文中编号体系首次出现顺序推断连续的标题级别（默认从标题 2 起，先出现的体系更浅、同体系恒同级；`1.1` 与 `1.1.1` 按点分段数细分），第一个识别点之前的第一段短正文提升为上一级标题（如书名）。\n4. **后文首行缩进两格**：给序号 / 小标题之后的正文段落写入两个全角空格，粘到 Word 仍是真正的首行缩进。\n\n**序号格式混乱时（如 `第一章` / `第2章` / `（3）` / `四、` 混用）**：先把中 / 阿写法归一为同一编号体系（`第2章` 与 `第二章`、`（三）` 与 `（3）` 不再分裂成不同层级），再**每个层级各自取本层出现最多的写法**统一：已是目标写法的行只统一分隔符、序号值不动；同层不同风格只换写法（`第2章` → `第二章`）并保留「回 / 章 / 节」单位；**不同层级不会互相压平**，所以「一、」「（一）」「1.1」不会被改名为「第三章」并与真正的章回串号。后续新写一条同类序号（如已有「（一）」再写「（二）」），会自动对齐已有标题层级。`四`、`3` 独占一行的疑似裸序号**只报告、不自动转标题**。不想改原文序号，可在设置「二·补二」关掉「混乱序号自动统一为文中出现最多的写法」，此时只统一标题层级；强制指定目标写法时只作用于该写法所属的层级。连续多次点「一键排版」不会重复生成或劣化已有小标题，完成提示会告诉您当前有几个小标题、分别是几级。\n\n完成提示会给出「几类体系 / 几处段落序号 / 已统一几处写法」，以及当前小标题数量与层级。想先看清规律与将改写的每一行，用命令面板「**查看长文序号体检报告**」，打开只预览；点底部「确认并执行」后才处理，不确认则不改笔记。这一步属于**全文排版、永久免费**，不计入「章回识别 / 完结分页」的 100 次额度；可在设置「二·补二」关闭，或把「同一编号体系至少重复几次」调大更保守。\n\n**空格口径**：一键排版默认清掉正文里多余的可见空格（中英 / 中数间隔、全角标点旁、行尾、行内连续半角空格），但**保留段首缩进两格**写入的两个全角空格、Markdown 结构必要空格与作者内容里汉字之间的单空格。想要「中英之间加空格」的老行为，可在设置「一、一键规范化启用的规则」打开「添加中英 / 中数间隔」并关掉「清理正文多余空格」。\n\n**空行口径**：「一键排版」最后会做两级空行收尾，都默认开启、免费——① **压缩连续空行**：多个空行压成 1 个（设置「二、规则参数」可调 0~3）；② **去除多余空行**：删掉文首 / 文末空行、同一列表项之间、同一标准表格行之间（表格行以 `|` 开头；无外侧竖线的表格保留原样，避免把正文里的 `A | B` 误当表格）、同一引用块内部被插入的空行（这些会让列表变松散或把表格 / 引用块截断）。**段落之间与块前后的单个空行保留**，代码块 / YAML / 块公式内部空行不动。想单独执行用命令面板「去除多余空行（保留段落分隔）」；想让全文完全不留空行，用「批量去除空行」命令（会连段落分隔一起删，慎用）。另外从 Word / 网页粘进来的 `<br>`、`<br/>`、`<bar>`、`<w:br/>`、独占一行的 `&nbsp;` 等**显式换行标记**也会先归一成真空行再交给上面两级收尾；行内的这类标记转成真正的换行，不再以字面 `<br>` 文字出现，粘到 Word 也不会留下可见空行。代码块 / YAML / 公式内部不受影响。\n\n---\n\n## 四·补三、1.6 原子化重排\n\n一键排版 / 一键转出在现有规则之后还会再做一层原子化：\n\n- 成对 `**粗体**`、`~~删除线~~`、`***粗斜体***`：保护并保留。\n- 孤立或装饰性的连续 `*` / `~`（如 `***`、`~~~`、`* * *`、行内 `**` / `~~`）：转成中文省略号 `……`。\n- 真正的 ``` 或带语言标记的 `~~~python` 围栏代码块：内部不动。\n- ASCII 对话双引号（`\"...\"`）成对转中文引号（`“...”`）；代码/链接内的引号不动。\n- 一个段落内的软/硬回车会合并；空行分隔的段落边界保留；最后再统一加首行缩进。\n- 标题、列表、引用、表格、公式、图片等结构块保护，不参与文本重排。\n\n## 五、章回识别与完结分页（前 100 次免费）\n\n- 「**章回 / 数字序号识别为标题**」：把中文长文常见有序层级识别为下一级标题——「第X回 / 章 / 节 / 卷 / 讲 / 编 / 辑」「一、」「1、」「（一）」「（1）」「1.1」「2.3.1」「上卷 / 卷一」「脏腑经络先后病脉证第一」等；「序章 / 楔子 / 尾声 / 番外 / 后记 / 附录」等无编号章节名也识别；行首带全角空格缩进也能识别；第一个识别点之前的内容提升为上一级标题。年份括号 `（2023）`、小数加量词 `1.5 倍剂量`、有序列表 `1. 第一项` 等不会误判；要连「1. 标题」单级编号也识别，可在设置里打开「单级编号识别」开关（默认关）。\n- 「**在『完』等完结字处插入分页分隔符**」：遇到整行「完」「全文完」「完结」等（关键词可在设置里改）后插入 `---`。\n\n全文排版及其他所有功能**永久免费**；仅这两项自动分段功能每人前 100 次免费，「一键转出」另有独立的前 30 次免费额度（见「三」）。两项额度超额后都弹软锁提醒自愿付费，点「仍要继续」仍可使用、点「取消」不影响其他操作，无硬封。列表 / 引用块 / 表格的富文本转换并入一键转出的 30 次额度、不另计数，超额软锁累计 3 次「仍要继续」后仅暂停这三类（不硬封）；暂停时弹降级提醒窗口说明「本次仍完整富文本、从下次开始降级」，之后每次转出的提示也会给出重新开启入口。无联网、无遥测、无授权校验，计数只保存在本地。\n\n---\n\n## 六、保护机制与撤销\n\nYAML frontmatter、围栏代码块、行内代码、数学公式、链接都会自动保护，不会被规则误伤。所有对笔记的改写都可 `Ctrl+Z` 一步撤销；「一键规范化前自动备份原文到剪贴板」开关可额外留底。\n\n---\n\n## 七、常见问题\n\n| 问题 | 解答 |\n| --- | --- |\n| 点状态栏按钮没反应？ | 需先打开一篇 Markdown 笔记；确认「设置 → 第三方插件」已启用本插件、且未处于安全模式。 |\n| 一键规范化后仍有 `**`、`~~`？ | 这是正常的，规范化保留 Markdown 语法。要去语法见「二」。 |\n| 导出 Word 没有缩进 / 变成四格？ | 用「段首缩进两格」文本命令而非 CSS 首行缩进；Word 里别再设首行缩进 2 字符。 |\n| 误操作了怎么恢复？ | `Ctrl+Z` 一步撤销；跨会话后可用「去除段首缩进」或「备份当前笔记原文到剪贴板」兜底。 |\n| 想看完整说明？ | 本弹窗即是精简版；完整版见仓库 `使用说明.md`。 |\n";
// 支付宝收款码，由 build.js 从 donate-alipay.png 内联为 data URI（社区目录只发 3 文件也能显示）
const DONATE_ALIPAY_URI = "data:image/png;base64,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";

const RULE_LABELS = {
  splitParagraphsByIndent: '段首缩进分段',
  mergeBrokenParagraphs: '修复断行',
  fixBrokenSyntax: '修复错误语法',
  normalizeBulletList: '统一列表符号',
  normalizeOrderedList: '有序列表重编号',
  fixHeadingSpace: '标题空格',
  fixHeadingIncrement: '标题层级',
  alignTableColumns: '表格对齐',
  convertEnglishPunctuation: '标点转换',
  spaceCjkLatin: '中英间隔',
  removeSpaceAroundCjkPunct: '标点空格',
  trimTrailingSpaces: '行尾空格',
  collapseBlankLines: '空行压缩',
  blankLinesAroundBlocks: '块前后空行',
  ensureFinalNewline: '末尾换行',
  detectChapterHeadings: '章回/序号转标题',
  insertEndMarkSeparator: '完结处插分页符',
  indentParagraphs: '段首缩进两格',
  autoOrderedHeadings: '长文序号体检 / 段落序号整理',
  removeExtraSpaces: '清理正文多余空格',
  removeRedundantBlankLines: '去除多余空行',
  atomicReflow: '原子化重排（* / ~、引号、段落内去回车）'
};

// 序号写法中文名（体检报告展示各层级目标写法用，与引擎 STYLE_LABELS 一致）
const STYLE_LABELS_LOCAL = {
  'chapter:cn': '第X章（中文数字）', 'chapter:ar': '第X章（阿拉伯数字）',
  'dunhao:cn': '一、', 'dunhao:ar': '1、',
  'paren:cn': '（一）', 'paren:ar': '（1）',
  'dot:dot': '1.1', 'singleDot:ar': '1. 标题'
};

/*
 * 格式工具栏按钮（类 Word 顶部工具栏 / 一排图标命令 风格）。
 * id 必须与下方 registerCommand 注册的命令 id 一致：按钮直接复用命令回调，
 * 因此命令面板、状态栏、工具栏三处共享同一套额度计费与软锁逻辑，不产生旁路。
 */
const TOOLBAR_BUTTONS = [
  { id: 'format-whole-note', icon: 'wand-2', label: '一键排版', tip: '一键规范化当前笔记（全篇）', primary: true },
  { id: 'format-and-copy-word-plain-text', icon: 'clipboard-copy', label: '一键转出', tip: '整理并复制为可粘贴 Word 的内容（默认富文本，不改原笔记）', primary: true },
  { id: 'numbering-report', icon: 'list-ordered', label: '序号体检', tip: '查看长文序号体检报告（可确认执行）', common: true },
  { id: 'merge-broken-paragraphs', icon: 'align-left', label: '修复断行', tip: '修复意外断行（合并段落）', common: true },
  { id: 'fix-broken-syntax', icon: 'wrench', label: '修复语法', tip: '修复错误语法（1。列表 / 误用链接）', common: true },
  { id: 'align-table-columns', icon: 'table', label: '表格对齐', tip: '对齐表格列（含中文宽度）', common: true },
  { id: 'show-help', icon: 'circle-help', label: '中文说明', tip: '查看中文使用说明', common: true },
  { id: 'auto-ordered-headings', icon: 'heading-1', label: '序号转标题', tip: '长文序号体检：确认段落序号 → 转小标题 → 后文缩进两格' },
  { id: 'remove-extra-spaces', icon: 'eraser', label: '清理空格', tip: '清理正文多余空格（保留段首两格缩进）' },
  { id: 'remove-redundant-blank-lines', icon: 'list', label: '去多余空行', tip: '去除多余空行（保留段落分隔）' },
  { id: 'collapse-blank-lines', icon: 'list', label: '压缩空行', tip: '压缩连续空行' },
  { id: 'detect-chapter-headings', icon: 'book-open', label: '章回标题', tip: '章回 / 数字序号识别为标题' },
  { id: 'indent-paragraphs', icon: 'indent', label: '段首缩进', tip: '段首缩进两格（正文写入全角空格，导出保留）' },
  { id: 'strip-markdown', icon: 'file-text', label: '去语法', tip: '去除所有 Markdown 语法（转为纯文本）' }
];

class FormatMasterPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.commandActions = {};
    this.applyBodyStyles();
    this.registerAllCommands();
    this.refreshStatusBar();
    this.refreshToolbar();
    this.registerToolbarEvents();
    this.addSettingTab(new FormatMasterSettingTab(this.app, this));
  }

  onunload() {
    document.body.classList.remove('format-master-styles');
    document.body.classList.remove('format-master-indent');
    document.body.classList.remove('format-master-print-break');
    if (this.statusBarItem) this.statusBarItem.remove();
    this.statusBarItem = null;
    if (this.exportStatusBarItem) this.exportStatusBarItem.remove();
    this.exportStatusBarItem = null;
    if (this.toolbarEl && this.toolbarEl.remove) this.toolbarEl.remove();
    this.toolbarEl = null;
  }

  async loadSettings() {
    this.settings = F.mergeSettings(await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.applyBodyStyles();
    this.refreshStatusBar();
    this.refreshToolbar();
  }

  /** 注册命令时留存回调，供格式工具栏按钮复用（不绕过额度 / 软锁） */
  registerCommand(cmd) {
    if (!this.commandActions) this.commandActions = {};
    this.commandActions[cmd.id] = cmd.callback;
    return this.addCommand(cmd);
  }

  toolbarButtons() {
    const preset = this.settings.toolbarPreset || 'common';
    if (preset === 'full') return TOOLBAR_BUTTONS.slice();
    if (preset === 'minimal') return TOOLBAR_BUTTONS.filter((b) => b.primary);
    return TOOLBAR_BUTTONS.filter((b) => b.primary || b.common);
  }

  /**
   * 格式工具栏：类 Word 顶部工具栏风格，支持 tiny 紧凑样式。
   * 位置支持「视图顶部 / 编辑区上方浮动 / 不显示」；按钮为图标 + 悬停提示，
   * tiny 样式下只留图标，窄视口时标签自动收缩。点击统一调用命令回调。
   * 无 DOM / 无活动 Markdown 视图时安全跳过，便于纯函数测试与后台加载。
   */
  refreshToolbar() {
    if (this.toolbarEl && this.toolbarEl.remove) this.toolbarEl.remove();
    this.toolbarEl = null;
    const s = this.settings;
    const position = s.toolbarPosition || 'top';
    const doc = typeof document !== 'undefined' ? document : null;
    if (position === 'hidden' || !doc || !doc.createElement || !doc.body) return;

    const bar = doc.createElement('div');
    bar.className = 'zh-format-toolbar';
    bar.setAttribute('data-position', position);
    if (bar.classList) {
      if (s.toolbarCompact !== false) bar.classList.add('is-tiny');
      if (position === 'floating') bar.classList.add('is-floating');
    }

    for (const b of this.toolbarButtons()) {
      const btn = doc.createElement('button');
      btn.className = 'zh-format-tool-btn' + (b.primary ? ' is-primary' : '');
      btn.setAttribute('type', 'button');
      btn.setAttribute('data-command', b.id);
      btn.setAttribute('title', b.tip || b.label);
      btn.setAttribute('aria-label', b.tip || b.label);
      const iconEl = doc.createElement('span');
      iconEl.className = 'zh-format-tool-icon';
      try { if (typeof setIcon === 'function') setIcon(iconEl, b.icon); } catch (e) { /* 图标缺失不影响按钮 */ }
      btn.appendChild(iconEl);
      const labelEl = doc.createElement('span');
      labelEl.className = 'zh-format-tool-label';
      labelEl.textContent = b.label;
      btn.appendChild(labelEl);
      this.registerDomEvent(btn, 'click', () => {
        const fn = this.commandActions && this.commandActions[b.id];
        if (fn) fn();
        else new Notice('命令不可用：' + b.id);
      });
      bar.appendChild(btn);
    }

    const ws = this.app && this.app.workspace;
    const view = ws && typeof ws.getActiveViewOfType === 'function' ? ws.getActiveViewOfType(MarkdownView) : null;
    const host = view && view.containerEl;
    if (position !== 'floating' && host && typeof host.insertBefore === 'function') {
      const content = typeof host.querySelector === 'function' ? host.querySelector('.view-content') : null;
      if (content) host.insertBefore(bar, content);
      else if (typeof host.prepend === 'function') host.prepend(bar);
      else host.appendChild(bar);
    } else if (doc.body.appendChild) {
      doc.body.appendChild(bar);
    }
    this.toolbarEl = bar;
  }

  /** 切换标签 / 布局变化后把顶部工具栏重新挂到当前视图（浮动与隐藏模式无需重挂） */
  registerToolbarEvents() {
    const ws = this.app && this.app.workspace;
    if (typeof this.registerEvent !== 'function' || !ws || typeof ws.on !== 'function') return;
    const rerender = () => {
      if ((this.settings.toolbarPosition || 'top') === 'top') this.refreshToolbar();
    };
    try {
      this.registerEvent(ws.on('active-leaf-change', rerender));
      this.registerEvent(ws.on('layout-change', rerender));
    } catch (e) { /* 老版本 API 缺失时保持静态工具栏 */ }
  }

  applyBodyStyles() {
    const s = this.settings;
    document.body.classList.toggle('format-master-styles', !!s.applyStyles);
    document.body.style.setProperty('--fm-p-spacing', s.paragraphSpacing || '1.15em');
    document.body.style.setProperty('--fm-line-height', s.lineHeight || '1.75');
    document.body.classList.toggle('format-master-indent', !!s.firstLineIndent);
    document.body.classList.toggle('format-master-print-break', !!s.endSeparatorPrintBreak);
  }

  /** 按设置添加 / 移除状态栏按钮（「一键排版」「一键转出」），无需重启 Obsidian */
  refreshStatusBar() {
    if (this.settings.showStatusBar) {
      if (!this.statusBarItem) {
        this.statusBarItem = this.addStatusBarItem();
        this.statusBarItem.addClass('format-master-status');
        this.statusBarItem.setText('一键排版');
        this.statusBarItem.setAttribute('title', 'Chinese Format：点击一键规范化当前笔记');
        this.registerDomEvent(this.statusBarItem, 'click', () => {
          this.runWholeNoteFormat();
        });
      }
    } else if (this.statusBarItem) {
      this.statusBarItem.remove();
      this.statusBarItem = null;
    }

    if (this.settings.showExportStatusBar !== false) {
      if (!this.exportStatusBarItem) {
        this.exportStatusBarItem = this.addStatusBarItem();
        this.exportStatusBarItem.addClass('format-master-status');
        this.exportStatusBarItem.setText('一键转出');
        this.exportStatusBarItem.setAttribute('title', '一键转出到 Word：整理并复制为可粘贴 Word 的内容（默认富文本，不改原笔记）');
        this.registerDomEvent(this.exportStatusBarItem, 'click', () => {
          this.formatAndCopyPlainText();
        });
      }
    } else if (this.exportStatusBarItem) {
      this.exportStatusBarItem.remove();
      this.exportStatusBarItem = null;
    }
  }

  /** 取得当前 Markdown 编辑器，无则提示 */
  getEditor() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.editor) {
      new Notice('请先打开一篇 Markdown 笔记');
      return null;
    }
    return view.editor;
  }

  /**
   * 自动分段（章回识别 / 完结分页）免费额度检查。
   * 未达额度直接放行并计数；达到额度后弹软锁窗口，用户确认才继续。
   * 返回 true 表示允许本次执行，false 表示取消。
   */
  async allowAutoSegment() {
    if (!F.needsPaymentGate(this.settings)) {
      this.settings.autoSegmentUsage = (Number(this.settings.autoSegmentUsage) || 0) + 1;
      await this.saveData(this.settings);
      return true;
    }
    const confirmed = await new Promise((resolve) => {
      const modal = new AutoSegmentPaywallModal(this.app, this.settings, resolve);
      modal.open();
    });
    if (confirmed) {
      this.settings.autoSegmentUsage = (Number(this.settings.autoSegmentUsage) || 0) + 1;
      await this.saveData(this.settings);
    }
    return !!confirmed;
  }

  /**
   * 一键转出（复制为可粘贴 Word 的内容）免费额度检查。
   * 与自动分段 100 次额度相互独立，默认 30 次；按钮与命令共用本方法，因此共用计数。
   * 未达额度直接放行；达到额度后弹软锁窗口，用户确认「仍要继续」才继续复制。
   * 返回 true 表示允许本次转出，false 表示取消。
   */
  async allowExport() {
    if (!F.needsExportPaymentGate(this.settings)) return true;
    const confirmed = !!(await new Promise((resolve) => {
      const modal = new ExportPaywallModal(this.app, this.settings, resolve);
      modal.open();
    }));
    if (confirmed) {
      // 超额后每次点「仍要继续」累计一次；累计 3 次后自动关闭「列表/引用/表格富文本」，
      // 一键转出本身仍可用（不硬封）。从本次之后的导出开始降级。
      this.settings.exportPaywallContinueCount = (Number(this.settings.exportPaywallContinueCount) || 0) + 1;
      await this.saveData(this.settings);
    }
    return confirmed;
  }

  /** 一键转出成功后计数 +1（仅在剪贴板写入成功时调用） */
  async countExport() {
    this.settings.exportUsage = (Number(this.settings.exportUsage) || 0) + 1;
    await this.saveData(this.settings);
  }

  /**
   * 执行单条规则：有选区则只处理选区，无选区则处理全文。
   * 用一次 replaceRange / replaceSelection 完成，保证 Ctrl+Z 一步撤销。
   */
  async runRule(ruleName, label) {
    const editor = this.getEditor();
    if (!editor) return;

    const isAutoSegment = F.isAutoSegmentRule(ruleName);
    const selection = editor.getSelection();
    const source = selection || editor.getValue();
    const result = F.runRule(ruleName, source, this.settings);
    if (result === source) {
      new Notice('没有需要修改的地方');
      return;
    }
    // 仅在确实产生改动、且属于自动分段功能时才计入额度并走软锁
    if (isAutoSegment && !(await this.allowAutoSegment())) {
      new Notice('已取消本次自动分段');
      return;
    }
    if (selection) {
      editor.replaceSelection(result);
      new Notice(label + '：已处理选中内容');
      return;
    }
    this.replaceWholeEditor(editor, result);
    new Notice(label + '：已处理全文（Ctrl+Z 可撤销）');
  }

  /**
   * 确认执行体检报告：只处理生成报告时的范围（选区或全文）。
   * 选区 / 活动笔记发生变化时放弃，避免确认弹窗打开期间误改别处。
   */
  async confirmNumberingReport(editor, selectionText) {
    if (!editor || this.getEditor() !== editor) {
      new Notice('活动笔记已切换，请重新打开体检报告');
      return;
    }
    const currentSelection = editor.getSelection();
    if (selectionText) {
      if (currentSelection !== selectionText) {
        new Notice('选区已变化，请重新打开体检报告');
        return;
      }
      const result = F.runRule('autoOrderedHeadings', selectionText, this.settings);
      if (result === selectionText) {
        new Notice('没有需要修改的地方');
        return;
      }
      editor.replaceSelection(result);
      new Notice('长文序号体检：已处理选中内容');
      return;
    }
    if (currentSelection) {
      new Notice('选区已变化，请重新打开体检报告');
      return;
    }
    const source = editor.getValue();
    const result = F.runRule('autoOrderedHeadings', source, this.settings);
    if (result === source) {
      new Notice('没有需要修改的地方');
      return;
    }
    this.replaceWholeEditor(editor, result);
    new Notice('长文序号体检：已处理全文（Ctrl+Z 可撤销）');
  }

  /** 执行纯文本变换（选区优先，一步撤销），用于 Word 分隔线保护 / 还原 */
  runTransform(fn, label) {
    const editor = this.getEditor();
    if (!editor) return;
    const selection = editor.getSelection();
    const source = selection || editor.getValue();
    const result = fn(source);
    if (result === source) {
      new Notice('没有需要修改的地方');
      return;
    }
    if (selection) {
      editor.replaceSelection(result);
      new Notice(label + '：已处理选中内容');
      return;
    }
    this.replaceWholeEditor(editor, result);
    new Notice(label + '：已处理全文（Ctrl+Z 可撤销）');
  }

  /** 一键规范化：始终作用于当前笔记全文 */
  async runWholeNoteFormat() {
    const editor = this.getEditor();
    if (!editor) return;

    const original = editor.getValue();
    const { text, applied, numbering } = F.formatAtomicText(original, this.settings);
    if (text === original) {
      new Notice('已是规范状态，无需修改（段落序号已转成小标题，不会重复生成）');
      return;
    }
    // 一键规范化若纳入了自动分段规则，同样计入免费额度并走软锁
    if (applied.some((name) => F.isAutoSegmentRule(name)) && !(await this.allowAutoSegment())) {
      new Notice('已取消本次规范化（含自动分段）');
      return;
    }
    // 确认真正执行后再备份，避免取消/无改动时覆盖用户剪贴板
    if (this.settings.backupBeforeFormat) {
      try {
        await navigator.clipboard.writeText(original);
      } catch (e) {
        new Notice('剪贴板备份失败，可改用「备份当前笔记到剪贴板」命令');
      }
    }
    this.replaceWholeEditor(editor, text);
    const names = applied.map((fn) => RULE_LABELS[fn] || fn).join('、');
    // 序号体检报告摘要：让「先总结规律、再确认段落序号」的结果可见
    const num = numbering;
    let numInfo = '';
    if (num && num.stable) {
      numInfo = '；序号体检：' + num.families.length + ' 类体系 / ' + num.count + ' 处段落序号，已转小标题并给后文缩进两格';
      if (num.target && this.settings.autoOrderedHeadingsNormalize !== false) {
        numInfo += '；已统一 ' + num.normalized + ' 处写法为「' + num.target.label + '」';
      }
      if (num.bareSuspected && num.bareSuspected.length) {
        numInfo += '；另有 ' + num.bareSuspected.length + ' 处疑似裸序号未动（可用「查看长文序号体检报告」确认）';
      }
    }
    const heads = text.split('\n').filter((l) => /^#{1,6}[ \t]/.test(l));
    const levels = [...new Set(heads.map((l) => l.match(/^#+/)[0].length))].sort((a, b) => a - b);
    const headInfo = heads.length
      ? '；现有 ' + heads.length + ' 个小标题，层级 ' + levels.join('/') + '（一键转出后可在 Word 导航窗格查看）'
      : '';
    new Notice('已规范化：' + names + '（Ctrl+Z 可撤销）' + numInfo + headInfo);
  }

  /**
   * 一键整理并复制为 Word 文本（由「一键转出」按钮与同名命令调用）：
   * 按当前一键规则整理，强制写入段首缩进，再复制到剪贴板。不修改原笔记；有选区时只处理选区。
   * 富文本模式（默认开）：额外按编号粗细分派标题层级，同时写 text/html（Word 标题样式 +
   * 首行缩进）与 text/plain 兜底；关闭开关则退回原来的纯文本复制。
   */
  async formatAndCopyPlainText() {
    const editor = this.getEditor();
    if (!editor) return;

    const selection = editor.getSelection();
    const source = selection || editor.getValue();
    const rich = this.settings.exportRichHtml !== false;
    // 导出前先整理序号结构：混乱写法归一为文中出现最多的写法、按文中嵌套分派连续标题层级，
    // 避免连续章回/编号行被「修复断行」合并成一整段，保证粘到 Word 的是统一风格 + 标题层级。
    // 仅用于本次导出，不改写原笔记、不计入自动分段额度。
    const exportSource = F.prepareExportSource(source, this.settings);
    const settings = {
      ...this.settings,
      rules: { ...this.settings.rules, indentParagraphs: true }
    };
    const formatted = F.formatAtomicText(exportSource, settings);
    // 一键转出免费额度（默认 30 次）软锁：按钮与命令共用本方法，故共用计数
    if (!(await this.allowExport())) {
      new Notice('已取消本次转出');
      return;
    }
    // 如果当前设置包含自动分段规则并实际执行了，同样走额度 / 软锁
    if (formatted.applied.some((name) => F.isAutoSegmentRule(name)) && !(await this.allowAutoSegment())) {
      new Notice('已取消本次转出（含自动分段）');
      return;
    }
    // 超额软锁累计「仍要继续」3 次后自动关闭富文本块能力（不硬封，一键转出仍可用）。
    // 先给用户明确的降级提醒，本次仍兑现完整富文本，从下一次导出开始降级为普通文本兜底。
    let wordSettings = this.settings;
    let justDowngraded = false;
    if (F.shouldDisableRichBlocks(this.settings)) {
      this.settings.exportRichBlocks = false;
      await this.saveData(this.settings);
      await new Promise((resolve) => {
        const modal = new RichBlocksDowngradeModal(this.app, this.settings, resolve);
        modal.open();
      });
      justDowngraded = true;
      wordSettings = { ...this.settings, exportRichBlocks: true };
    }
    const plain = F.runRule('stripMarkdown', formatted.text, this.settings);
    const scope = selection ? '已复制选中内容' : '已复制全文';
    // 降级已生效后，每次富文本转出都附一句说明，避免用户误以为列表变平是排版出错
    const degradeHint = justDowngraded
      ? '（本次仍是完整富文本；从下次转出起列表 / 引用块 / 表格降级为普通文本，可在设置「六·补」重新开启）'
      : (wordSettings.exportRichBlocks === false
        ? '（列表 / 引用块 / 表格已按普通文本导出，可在设置「六·补」重新开启）'
        : '');
    if (rich && typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
      try {
        const html = F.buildWordHtml(formatted.text, wordSettings);
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' })
        });
        await navigator.clipboard.write([item]);
        await this.countExport();
        new Notice(scope + '为可粘贴 Word 的富文本（含标题层级与首行缩进，原笔记未改动）' + degradeHint);
        return;
      } catch (e) { /* 富文本写入失败则回退纯文本 */ }
    }
    try {
      await navigator.clipboard.writeText(plain);
      await this.countExport();
      new Notice(scope + '为 Word 纯文本（原笔记未改动）');
    } catch (e) {
      new Notice('剪贴板不可用，请手动复制');
    }
  }

  /** 全量替换编辑器内容，保留光标大致位置，并合并为一次撤销事务 */
  replaceWholeEditor(editor, newText) {
    let cursorOffset = null;
    try {
      cursorOffset = editor.posToOffset(editor.getCursor());
    } catch (e) { /* 某些版本可能不支持，忽略 */ }

    const last = editor.lastLine();
    editor.replaceRange(newText, { line: 0, ch: 0 }, { line: last, ch: editor.getLine(last).length });

    if (cursorOffset !== null) {
      try {
        editor.setCursor(editor.offsetToPos(Math.min(cursorOffset, newText.length)));
      } catch (e) { /* 忽略 */ }
    }
  }

  registerAllCommands() {
    this.registerCommand({
      id: 'show-help',
      name: '查看中文使用说明',
      callback: () => new HelpModal(this.app).open()
    });

    this.registerCommand({
      id: 'protect-word-separators',
      name: 'Word 分隔线保护 / 省略号转换（***/~~~，转 MD 前）',
      callback: () => this.runTransform(F.protectWordSeparators, '分隔线保护/省略号转换')
    });

    this.registerCommand({
      id: 'restore-word-separators',
      name: '还原 Word 分隔线标记（标记 → ***/~~~~~~，转回文档前）',
      callback: () => this.runTransform(F.restoreWordSeparators, '还原分隔线标记')
    });

    this.registerCommand({
      id: 'format-whole-note',
      name: '一键规范化当前笔记（全篇）',
      callback: () => this.runWholeNoteFormat()
    });

    this.registerCommand({
      id: 'format-and-copy-word-plain-text',
      name: '一键整理并复制到 Word（不改笔记）',
      callback: () => this.formatAndCopyPlainText()
    });

    const rules = [
      ['split-paragraphs-by-indent', 'splitParagraphsByIndent', '按中文段首缩进自动分段'],
      ['merge-broken-paragraphs', 'mergeBrokenParagraphs', '修复意外断行（合并段落）'],
      ['fix-broken-syntax', 'fixBrokenSyntax', '修复错误语法（1。列表 / 误用链接）'],
      ['normalize-bullet-list', 'normalizeBulletList', '统一无序列表符号'],
      ['normalize-ordered-list', 'normalizeOrderedList', '有序列表重新编号'],
      ['fix-heading-space', 'fixHeadingSpace', '修复标题缺空格（##标题 → ## 标题）'],
      ['fix-heading-increment', 'fixHeadingIncrement', '修复标题跳级'],
      ['heading-level-up', 'headingLevelUp', '标题层级整体升高一级'],
      ['heading-level-down', 'headingLevelDown', '标题层级整体降低一级'],
      ['align-table-columns', 'alignTableColumns', '对齐表格列（含中文宽度）'],
      ['convert-english-punctuation', 'convertEnglishPunctuation', '英文标点转中文标点'],
      ['space-cjk-latin', 'spaceCjkLatin', '添加中英 / 中数间隔'],
      ['remove-space-around-cjk-punct', 'removeSpaceAroundCjkPunct', '清理全角标点旁多余空格'],
      ['remove-extra-spaces', 'removeExtraSpaces', '清理正文多余空格（保留段首两格缩进）'],
      ['trim-trailing-spaces', 'trimTrailingSpaces', '去除行尾空格'],
      ['collapse-blank-lines', 'collapseBlankLines', '压缩连续空行'],
      ['remove-redundant-blank-lines', 'removeRedundantBlankLines', '去除多余空行（保留段落分隔）'],
      ['blank-lines-around-blocks', 'blankLinesAroundBlocks', '块元素前后补空行'],
      ['ensure-final-newline', 'ensureFinalNewline', '文件末尾补换行'],
      ['remove-all-blank-lines', 'removeAllBlankLines', '批量去除空行'],
      ['insert-blank-lines', 'insertBlankLines', '批量插入空行'],
      ['detect-chapter-headings', 'detectChapterHeadings', '章回 / 数字序号识别为标题'],
      ['auto-ordered-headings', 'autoOrderedHeadings', '长文序号体检：确认段落序号 → 转小标题 → 后文缩进两格'],
      ['insert-end-mark-separator', 'insertEndMarkSeparator', '在「完」等完结字处插入分页分隔符'],
      ['indent-paragraphs', 'indentParagraphs', '段首缩进两格（正文写入全角空格，导出保留）'],
      ['remove-indent-paragraphs', 'removeIndentParagraphs', '去除段首缩进（按当前缩进字符）'],
      ['strip-markdown', 'stripMarkdown', '去除所有 Markdown 语法（转为纯文本）']
    ];
    for (const [id, rule, label] of rules) {
      this.registerCommand({
        id,
        name: label,
        callback: () => this.runRule(rule, label)
      });
    }

    this.registerCommand({
      id: 'copy-plain-text',
      name: '提取无语法文本到剪贴板',
      callback: async () => {
        const editor = this.getEditor();
        if (!editor) return;
        const source = editor.getSelection() || editor.getValue();
        const plain = F.runRule('stripMarkdown', source, this.settings);
        try {
          await navigator.clipboard.writeText(plain);
          new Notice('已复制无语法文本');
        } catch (e) {
          new Notice('剪贴板不可用，请手动复制');
        }
      }
    });

    this.registerCommand({
      id: 'backup-to-clipboard',
      name: '备份当前笔记原文到剪贴板',
      callback: async () => {
        const editor = this.getEditor();
        if (!editor) return;
        try {
          await navigator.clipboard.writeText(editor.getValue());
          new Notice('已备份原文到剪贴板');
        } catch (e) {
          new Notice('剪贴板不可用');
        }
      }
    });

    this.registerCommand({
      id: 'numbering-report',
      name: '查看长文序号体检报告',
      callback: () => {
        const editor = this.getEditor();
        if (!editor) return;
        const selection = editor.getSelection();
        const report = F.analyzeNumberingPatterns(selection || editor.getValue(), this.settings);
        new NumberingReportModal(this.app, report, this.settings, {
          scope: selection ? '选区' : '全文',
          onConfirm: () => this.confirmNumberingReport(editor, selection)
        }).open();
      }
    });
  }
}

class FormatMasterSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: '一键排版 · 设置' });
    const intro = containerEl.createEl('p');
    intro.setText('一键规范化按安全顺序执行下方已开启的规则，最后做原子化重排（多重 * / ~ 转省略号、对话双引号规范、段落内去回车、按块恢复段落并统一缩进）。YAML、代码块、行内代码、公式与链接会自动保护，所有改动均可用 Ctrl+Z 一步撤销。');

    new Setting(containerEl)
      .setName('中文使用说明')
      .setDesc('怎么调用、粗体/删除线要不要先删、如何转贴 Word 保留缩进、分隔线与省略号处理——点开即看')
      .addButton((b) => b.setButtonText('查看使用说明').setCta().onClick(() => new HelpModal(this.app).open()));

    if (DONATE_ALIPAY_URI) {
      containerEl.createEl('h3', { text: '支持作者（自愿打赏）' });
      const donateIntro = containerEl.createEl('p');
      donateIntro.setText('如果这个插件帮你省了时间，欢迎请作者喝杯茶。打赏完全自愿，不解锁任何功能——全文排版及所有功能始终可用，不打赏也不影响使用。');
      const qr = containerEl.createDiv({ cls: 'zh-format-master-donate' });
      qr.createEl('img', { attr: { src: DONATE_ALIPAY_URI, alt: '支付宝收款码' } });
      const tip = containerEl.createEl('p');
      tip.setText('打开支付宝「扫一扫」即可；如二维码过期或想支持其他方式，可在 GitHub 仓库 README 查看最新收款信息。');
    }

    containerEl.createEl('h3', { text: 'Word ↔ Markdown 往返（分隔线 *** / 省略号 ~~~）' });
    const sepIntro = containerEl.createEl('p');
    sepIntro.setText('Word / doc 里的多个 * / ~ 分两种用法：独占一行的 ***、~~~~~~、* * * 等是装饰分隔行，会被 Markdown 误当成粗体 / 删除线 / 围栏代码块——用「处理」命令转成可逆的「<!-- 分隔线：*** -->」标记（源码可见、渲染不显示），转回文档前还原为原始符号；而独占行的恰好三个 ~~~，以及正文对话中孤立的连续多个 * / ~（表示省略号），则转成中文省略号 ……（预览可见、永不被当围栏，不可逆；转回 doc 时 …… 与 ~~~ 都表示省略、等效，无需还原）。成对的 **粗体** / ~~删除线~~ / ***粗斜体*** 等强调语法会保护不动。');
    new Setting(containerEl)
      .setName('分隔线保护 / 省略号转换（Word → MD）')
      .setDesc('独占行装饰分隔行转可逆「分隔线」注释；独占行 ~~~ 与行内孤立连续 * / ~ 转 ……（不可逆，转回 doc 与 ~~~ 等效）；成对强调不动')
      .addButton((b) => b.setButtonText('立即处理').onClick(() => this.plugin.runTransform(F.protectWordSeparators, '分隔线保护/省略号转换')));
    new Setting(containerEl)
      .setName('还原分隔线标记（MD → Word）')
      .setDesc('把「分隔线」标记还原回原始 *** / ~~~~~~；…… 为普通省略号，无需还原')
      .addButton((b) => b.setButtonText('立即还原').onClick(() => this.plugin.runTransform(F.restoreWordSeparators, '还原分隔线标记')));
    new Setting(containerEl)
      .setName('去语法 / 复制 Word 时自动还原分隔线标记')
      .setDesc('开启后，「提取无语法文本」「一键整理并复制到 Word」会把分隔线标记还原为原始 *** / ~~~~~~；…… 原样保留')
      .addToggle((t) => t.setValue(this.plugin.settings.autoRestoreSep !== false).onChange(async (v) => {
        this.plugin.settings.autoRestoreSep = v;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName('一键转出为 Word 富文本（保留标题层级与首行缩进）')
      .setDesc('开启后点状态栏「一键转出」会写入带 Word 标题样式（标题 1~6）与首行缩进的富文本，可按编号粗细分出标题层级，并在 Word 导航窗格可见；目录由用户在 Word 中自行插入。关闭则退回纯文本。同时保留纯文本兜底，粘到公众号等处依然干净')
      .addToggle((t) => t.setValue(this.plugin.settings.exportRichHtml !== false).onChange(async (v) => {
        this.plugin.settings.exportRichHtml = v;
        await this.plugin.saveSettings();
      }));

    containerEl.createEl('h3', { text: '一、一键规范化启用的规则' });
    for (const [key, label] of Object.entries(RULE_LABELS)) {
      new Setting(containerEl)
        .setName(label)
        .addToggle((t) => t.setValue(!!this.plugin.settings.rules[key]).onChange(async (v) => {
          this.plugin.settings.rules[key] = v;
          await this.plugin.saveSettings();
        }));
    }

    containerEl.createEl('h3', { text: '二、规则参数' });
    new Setting(containerEl)
      .setName('无序列表统一符号')
      .setDesc('把 *、+、• 等统一为所选符号')
      .addDropdown((d) => d.addOption('-', '-（推荐）').addOption('*', '*').addOption('+', '+')
        .setValue(this.plugin.settings.bulletStyle).onChange(async (v) => {
          this.plugin.settings.bulletStyle = v;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('连续空行最多保留')
      .setDesc('0 = 不留空行，1 = 合并为一个空行；一键排版另有「去除多余空行」规则（默认开），负责清掉文首 / 列表 / 表格 / 引用块内的单行冗余空行')
      .addSlider((s) => s.setLimits(0, 3, 1).setValue(this.plugin.settings.maxConsecutiveBlankLines)
        .setDynamicTooltip().onChange(async (v) => {
          this.plugin.settings.maxConsecutiveBlankLines = v;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('中英间隔包含数字')
      .setDesc('例如「版本2026」→「版本 2026」')
      .addToggle((t) => t.setValue(!!this.plugin.settings.spaceAroundNumbers).onChange(async (v) => {
        this.plugin.settings.spaceAroundNumbers = v;
        await this.plugin.saveSettings();
      }));

    const spaceDesc = containerEl.createEl('p');
    spaceDesc.setText('「清理正文多余空格」默认开启：统一格式后清掉中英 / 中数间隔、全角标点旁、行尾与行内连续的可见空格，但保留「段首缩进两格」写入的两个全角空格和 Markdown 结构必要空格；若手动开启「添加中英 / 中数间隔」，其空格也会在后续被清掉。');

    new Setting(containerEl)
      .setName('保留行尾两个空格的硬换行')
      .setDesc('关闭时连同 Markdown 硬换行空格一起清除')
      .addToggle((t) => t.setValue(!!this.plugin.settings.keepHardLineBreaks).onChange(async (v) => {
        this.plugin.settings.keepHardLineBreaks = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('一键规范化前自动备份原文到剪贴板')
      .setDesc('执行前把整篇原文复制到剪贴板，便于兜底')
      .addToggle((t) => t.setValue(!!this.plugin.settings.backupBeforeFormat).onChange(async (v) => {
        this.plugin.settings.backupBeforeFormat = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('段首缩进字符')
      .setDesc('「段首缩进两格」命令写入的字符；默认两个全角空格。四个半角空格会被 Markdown 当成代码块，已不再提供')
      .addDropdown((d) => d
        .addOption('\u3000\u3000', '两个全角空格（空两格，推荐）')
        .addOption('\u3000', '一个全角空格')
        .addOption('  ', '两个半角空格')
        .setValue(this.plugin.settings.indentChars || '\u3000\u3000')
        .onChange(async (v) => {
          this.plugin.settings.indentChars = v;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('段首缩进逐行生效')
      .setDesc('开：每个正文行都缩进（适合古籍 / 小说等一行一段）；关：只缩进每个段落（空行或标题等结构行之后）的首行')
      .addToggle((t) => t.setValue(!!this.plugin.settings.indentEveryLine).onChange(async (v) => {
        this.plugin.settings.indentEveryLine = v;
        await this.plugin.saveSettings();
      }));

    containerEl.createEl('h3', { text: '二·补、章回 / 数字序号识别为标题' });
    const chapDesc = containerEl.createEl('p');
    chapDesc.setText('把「第一回 / 第三章 / 第二节 / 第十卷」「一、」「1、」「（一）」「（1）」「1.1」「上卷 / 卷一」「脏腑经络先后病脉证第一」等有序层级行识别为下一级标题；第一个识别点之前的正文提升为上一级标题（如书名）。默认仅通过命令手动触发，开启上方「章回/序号转标题」后也会纳入一键规范化。');

    new Setting(containerEl)
      .setName('识别数字 / 括号 / 古籍篇题等有序层级行')
      .setDesc('含「一、」「1、」（顿号）、「（一）」「（1）」（括号序号）、「1.1」「2.3.1」（多级点分）、「上卷 / 卷一」（卷次）、「……第X」（古籍篇题）；关闭则只识别带「第」字和回/章/节等量词的行')
      .addToggle((t) => t.setValue(this.plugin.settings.chapterNumberAsHeading !== false).onChange(async (v) => {
        this.plugin.settings.chapterNumberAsHeading = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('把「1. 标题」「1) 标题」单级编号也识别为标题')
      .setDesc('默认关闭：这类行与 Markdown 有序列表同形，开启后会把有序列表也升级为标题，仅在处理无列表的纯文本时建议打开')
      .addToggle((t) => t.setValue(!!this.plugin.settings.chapterSingleDotAsHeading).onChange(async (v) => {
        this.plugin.settings.chapterSingleDotAsHeading = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('按编号粗细分派不同标题级别')
      .setDesc('默认关闭：所有识别行统一为下方「下一级标题级别」。开启后按「第一回/卷 > 一、 > （一） > 1. > （1） > 1.1 > 1.1.1」从浅到深依次分派连续层级，适合层级分明地转出 Word；一键转出 Word 时始终启用分派，不受此开关影响')
      .addToggle((t) => t.setValue(!!this.plugin.settings.chapterHierarchyLevels).onChange(async (v) => {
        this.plugin.settings.chapterHierarchyLevels = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('按已有标题层级自动决定上下级')
      .setDesc('开启后忽略下方两个固定级别，依文中已有标题自动推断')
      .addToggle((t) => t.setValue(!!this.plugin.settings.chapterAutoLevel).onChange(async (v) => {
        this.plugin.settings.chapterAutoLevel = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('上一级标题级别（第一个识别点之前）')
      .addDropdown((d) => [1, 2, 3, 4, 5, 6].forEach((n) => d.addOption(String(n), '#'.repeat(n)))
        .setValue(String(this.plugin.settings.chapterUpperLevel)).onChange(async (v) => {
          this.plugin.settings.chapterUpperLevel = Number(v);
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('下一级标题级别（章回 / 数字序号行）')
      .addDropdown((d) => [1, 2, 3, 4, 5, 6].forEach((n) => d.addOption(String(n), '#'.repeat(n)))
        .setValue(String(this.plugin.settings.chapterLowerLevel)).onChange(async (v) => {
          this.plugin.settings.chapterLowerLevel = Number(v);
          await this.plugin.saveSettings();
        }));

    containerEl.createEl('h3', { text: '二·补二、长文序号体检（已并入「一键排版」）' });
    const numDesc = containerEl.createEl('p');
    numDesc.setText('一键排版会自动扫描全文各种有序符号（第一章 / 第2章 / 一、 / 1、 / （一） / （3） / 1.1 / 上卷 / ……第X / 序章 等），把中 / 阿写法归一为同一编号体系、归纳规律；排除小数 + 量词、年份括号、句末标点等疑似正文的数字后才确认段落序号，转成小标题、给后文首行缩进两格，并自动把混乱写法统一为文中出现最多的写法。标题层级按文中体系首次出现顺序推断，不再按预设粗细权重。属于全文排版、永久免费，不计入 100 次额度。');
    new Setting(containerEl)
      .setName('同一编号体系至少重复几次才算成体系')
      .setDesc('默认 2：某类序号至少出现 2 次且全文确认的段落序号不少于 2 处才套用，避免偶发数字行被误判；调大更保守')
      .addSlider((s) => s.setLimits(2, 6, 1).setValue(Number(this.plugin.settings.autoOrderedHeadingsMinCount) || 2)
        .setDynamicTooltip().onChange(async (v) => {
          this.plugin.settings.autoOrderedHeadingsMinCount = v;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('查看长文序号体检报告')
      .setDesc('先列出识别到的编号体系、各写法次数、混用冲突、推断的标题层级、疑似正文 / 裸序号与将改写的行；底部点「确认并执行」才处理，不确认不会改动笔记')
      .addButton((b) => b.setButtonText('查看 / 确认').onClick(() => {
        const editor = this.plugin.getEditor();
        if (!editor) return;
        const selection = editor.getSelection();
        const report = F.analyzeNumberingPatterns(selection || editor.getValue(), this.plugin.settings);
        new NumberingReportModal(this.app, report, this.plugin.settings, {
          scope: selection ? '选区' : '全文',
          onConfirm: () => this.plugin.confirmNumberingReport(editor, selection)
        }).open();
      }));

    new Setting(containerEl)
      .setName('混乱序号自动统一（按层级）')
      .setDesc('默认开：每个标题层级各自取本层出现最多的写法，只做层内中 / 阿互转，不同层级不会被压成同一种写法；关闭则只统一标题层级，原文序号一字不动。古籍「第X回/卷/篇」保留原号与单位')
      .addToggle((t) => t.setValue(this.plugin.settings.autoOrderedHeadingsNormalize !== false).onChange(async (v) => {
        this.plugin.settings.autoOrderedHeadingsNormalize = v;
        await this.plugin.saveSettings();
      }));

    const NUM_TARGETS = [
      ['auto', '自动（文中出现最多）'],
      ['chapter:cn', '第X章（中文数字）'], ['chapter:ar', '第X章（阿拉伯数字）'],
      ['dunhao:cn', '一、'], ['dunhao:ar', '1、'],
      ['paren:cn', '（一）'], ['paren:ar', '（1）'],
      ['dot:dot', '1.1 多级点分'], ['singleDot:ar', '1. 标题']
    ];
    new Setting(containerEl)
      .setName('统一后的目标写法')
      .setDesc('默认「自动」：每个层级各自取文中出现最多的写法，不同层级保留不同写法以区分层级；强制指定时只作用于该写法所属层级。仅在上一条开关开启时生效')
      .addDropdown((d) => NUM_TARGETS.forEach(([k, label]) => d.addOption(k, label))
        .setValue(String(this.plugin.settings.autoOrderedHeadingsTarget || 'auto'))
        .onChange(async (v) => {
          this.plugin.settings.autoOrderedHeadingsTarget = v;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('同层序号连续补空位')
      .setDesc('默认开：同一层级内改写写法时按出现顺序补进不与已有编号冲突的空位；不同层级各排各的，绝不跨层串号。关闭则保留原序号值，可能出现重复编号')
      .addToggle((t) => t.setValue(this.plugin.settings.autoOrderedHeadingsRenumber !== false).onChange(async (v) => {
        this.plugin.settings.autoOrderedHeadingsRenumber = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('统一风格时序号严格连续')
      .setDesc('默认关：已是目标写法的行保留原号（少改原文），层内补位可能出现序号不单调。开启后各层级内部按出现顺序 1、2、3… 严格连续重排，但不会把不同层级压成同一种写法')
      .addToggle((t) => t.setValue(this.plugin.settings.autoOrderedHeadingsStrictSequence === true).onChange(async (v) => {
        this.plugin.settings.autoOrderedHeadingsStrictSequence = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('标题 / 大纲层级上限')
      .setDesc('默认 6（不削弱原有 h1~h6）：按文中编号体系出现顺序分派连续标题级别，最多到该级；设为 5 即常用的 3~5 级。Word 导航窗格据此显示标题层级；目录由用户在 Word 中自行插入')
      .addSlider((s) => s.setLimits(3, 6, 1).setValue(Number(this.plugin.settings.autoOrderedHeadingsMaxLevels) || 6)
        .setDynamicTooltip().onChange(async (v) => {
          this.plugin.settings.autoOrderedHeadingsMaxLevels = v;
          await this.plugin.saveSettings();
        }));

    containerEl.createEl('h3', { text: '二·补三、完结标记 → 分页分隔符' });
    const endDesc = containerEl.createEl('p');
    endDesc.setText('当整行（去掉【】（）——等装饰后）恰好是完结标记时，在其后插入一条分页分隔符。仅在行内容完整等于标记时触发，不会误伤「完成」「完善」等正文。默认仅通过命令手动触发，开启上方「完结处插分页符」后也会纳入一键规范化。');

    new Setting(containerEl)
      .setName('完结标记关键词')
      .setDesc('逗号或顿号分隔；整行等于其中之一即触发')
      .addText((t) => t.setValue(this.plugin.settings.endMarkers).onChange(async (v) => {
        this.plugin.settings.endMarkers = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('插入的分隔符')
      .setDesc('任意 Markdown 水平线，如 --- / *** / ___')
      .addText((t) => t.setValue(this.plugin.settings.endSeparator).onChange(async (v) => {
        this.plugin.settings.endSeparator = v || '---';
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('文末最后一个完结标记后不插入分隔符')
      .addToggle((t) => t.setValue(this.plugin.settings.endSeparatorSkipLast !== false).onChange(async (v) => {
        this.plugin.settings.endSeparatorSkipLast = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('打印 / 导出 PDF 时在该分隔符后分页')
      .setDesc('仅影响打印预览与导出，不改变屏幕阅读')
      .addToggle((t) => t.setValue(!!this.plugin.settings.endSeparatorPrintBreak).onChange(async (v) => {
        this.plugin.settings.endSeparatorPrintBreak = v;
        await this.plugin.saveSettings();
      }));

    containerEl.createEl('h3', { text: '三、视觉排版（渲染层，作用于预览视图）' });
    const vdesc = containerEl.createEl('p');
    vdesc.setText('视觉统一不需要全选：开启后自动应用到所有笔记，新写的笔记也自动一致。');

    new Setting(containerEl)
      .setName('启用排版样式')
      .addToggle((t) => t.setValue(!!this.plugin.settings.applyStyles).onChange(async (v) => {
        this.plugin.settings.applyStyles = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('段落间距')
      .addText((t) => t.setValue(this.plugin.settings.paragraphSpacing).onChange(async (v) => {
        this.plugin.settings.paragraphSpacing = v || '1.15em';
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('行高')
      .addText((t) => t.setValue(this.plugin.settings.lineHeight).onChange(async (v) => {
        this.plugin.settings.lineHeight = v || '1.75';
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('中文正文首行缩进 2 字符')
      .addToggle((t) => t.setValue(!!this.plugin.settings.firstLineIndent).onChange(async (v) => {
        this.plugin.settings.firstLineIndent = v;
        await this.plugin.saveSettings();
      }));

    containerEl.createEl('h3', { text: '四、其他' });
    new Setting(containerEl)
      .setName('显示状态栏「一键排版」按钮')
      .setDesc('即时生效，无需重启 Obsidian')
      .addToggle((t) => t.setValue(!!this.plugin.settings.showStatusBar).onChange(async (v) => {
        this.plugin.settings.showStatusBar = v;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName('显示状态栏「一键转出」按钮')
      .setDesc('点击即整理并复制为可粘贴 Word 的内容（默认富文本，不改原笔记），到 Word 直接粘贴；即时生效')
      .addToggle((t) => t.setValue(this.plugin.settings.showExportStatusBar !== false).onChange(async (v) => {
        this.plugin.settings.showExportStatusBar = v;
        await this.plugin.saveSettings();
      }));

    containerEl.createEl('h3', { text: '四·补、格式工具栏（类 Word 顶部工具栏风格）' });
    const toolbarIntro = containerEl.createEl('p');
    toolbarIntro.setText(
      '采用类 Word 顶部工具栏：一排图标命令 + 悬停提示，可贴在视图顶部或浮动在编辑区上方，支持 tiny 紧凑样式。工具栏按钮直接复用命令面板里已注册的命令，因此额度、软锁、选区行为与命令面板完全一致；原有状态栏两个按钮不受影响。'
    );
    new Setting(containerEl)
      .setName('工具栏位置')
      .setDesc('「视图顶部」贴在笔记标题下方，切换标签自动跟随；「编辑区上方浮动」浮在内容上方；「不显示」则只用状态栏按钮。即时生效')
      .addDropdown((d) => d
        .addOption('top', '视图顶部')
        .addOption('floating', '编辑区上方浮动')
        .addOption('hidden', '不显示')
        .setValue(this.plugin.settings.toolbarPosition || 'top')
        .onChange(async (v) => {
          this.plugin.settings.toolbarPosition = v;
          await this.plugin.saveSettings();
        }));
    new Setting(containerEl)
      .setName('tiny 紧凑样式（仅图标）')
      .setDesc('开启后按钮只显示图标、名称走悬停提示，即紧凑图标（tiny）风格；关闭则图标 + 中文短标签，窗口变窄时标签也会自动收起')
      .addToggle((t) => t.setValue(this.plugin.settings.toolbarCompact !== false).onChange(async (v) => {
        this.plugin.settings.toolbarCompact = v;
        await this.plugin.saveSettings();
      }));
    new Setting(containerEl)
      .setName('工具栏按钮方案')
      .setDesc('精简 = 仅「一键排版 / 一键转出」；常用 = 两个主按钮 + 序号体检 / 修复断行 / 修复语法 / 表格对齐 / 中文说明；全部 = 14 个命令。两个主按钮始终在前')
      .addDropdown((d) => d
        .addOption('minimal', '精简（2 个主按钮）')
        .addOption('common', '常用（7 个按钮）')
        .addOption('full', '全部（14 个按钮）')
        .setValue(this.plugin.settings.toolbarPreset || 'common')
        .onChange(async (v) => {
          this.plugin.settings.toolbarPreset = v;
          await this.plugin.saveSettings();
        }));

    containerEl.createEl('h3', { text: '五、自动分段额度（章回识别 / 完结分页）' });
    const usageNote = containerEl.createEl('p');
    usageNote.setText(
      '全文排版及其他所有功能永久免费；「一键转出」另有独立免费额度（见下）。本项仅「章回 / 数字序号识别为标题」与「在『完』处插入分页分隔符」计入额度：已使用 ' +
      (Number(this.plugin.settings.autoSegmentUsage) || 0) + ' / ' +
      (Number(this.plugin.settings.autoSegmentLimit) || 100) + ' 次。'
    );

    new Setting(containerEl)
      .setName('达到额度后弹出付费提醒（软锁）')
      .setDesc('达到免费额度后，每次使用自动分段需先确认「仍要继续」才执行；关闭则不再提醒。')
      .addToggle((t) => t.setValue(!!this.plugin.settings.autoSegmentPaywallEnabled).onChange(async (v) => {
        this.plugin.settings.autoSegmentPaywallEnabled = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('免费额度（次）')
      .setDesc('默认 100，超过后按上面的软锁策略提示付费。')
      .addText((t) => t.setValue(String(this.plugin.settings.autoSegmentLimit)).onChange(async (v) => {
        const n = parseInt(v, 10);
        this.plugin.settings.autoSegmentLimit = isNaN(n) || n < 1 ? 100 : n;
        await this.plugin.saveSettings();
        this.display();
      }));

    new Setting(containerEl)
      .setName('付费 / 赞助链接（可选）')
      .setDesc('填 Buy Me a Coffee、GitHub Sponsors 或你的收款页，会显示在提醒弹窗中。')
      .addText((t) => t.setValue(this.plugin.settings.autoSegmentSponsorUrl || '').onChange(async (v) => {
        this.plugin.settings.autoSegmentSponsorUrl = v.trim();
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('自定义提醒文案（可选）')
      .setDesc('留空则用默认文案；可在 README 中按规定声明付费功能。')
      .addTextArea((t) => t.setValue(this.plugin.settings.autoSegmentMessage || '').onChange(async (v) => {
        this.plugin.settings.autoSegmentMessage = v;
        await this.plugin.saveSettings();
      }));

    containerEl.createEl('h3', { text: '六、一键转出额度（复制为可粘贴 Word 的文本）' });
    const exportUsageNote = containerEl.createEl('p');
    exportUsageNote.setText(
      '「一键转出」按钮与「一键整理并复制为 Word 文本」命令共用本额度，仅在成功复制到剪贴板后计 1 次：已使用 ' +
      (Number(this.plugin.settings.exportUsage) || 0) + ' / ' +
      (Number(this.plugin.settings.exportLimit) || 30) + ' 次。与上面自动分段的 100 次额度各自独立。'
    );

    new Setting(containerEl)
      .setName('达到额度后弹出付费提醒（软锁）')
      .setDesc('达到免费额度后，每次一键转出需先确认「仍要继续」才复制；关闭则不再提醒。')
      .addToggle((t) => t.setValue(this.plugin.settings.exportPaywallEnabled !== false).onChange(async (v) => {
        this.plugin.settings.exportPaywallEnabled = v;
        await this.plugin.saveSettings();
      }));

    new Setting(containerEl)
      .setName('免费额度（次）')
      .setDesc('默认 30，超过后按上面的软锁策略提示付费。')
      .addText((t) => t.setValue(String(this.plugin.settings.exportLimit)).onChange(async (v) => {
        const n = parseInt(v, 10);
        this.plugin.settings.exportLimit = isNaN(n) || n < 1 ? 30 : n;
        await this.plugin.saveSettings();
        this.display();
      }));

    new Setting(containerEl)
      .setName('自定义提醒文案（可选）')
      .setDesc('留空则用默认文案；赞助链接与上面第五节共用。')
      .addTextArea((t) => t.setValue(this.plugin.settings.exportMessage || '').onChange(async (v) => {
        this.plugin.settings.exportMessage = v;
        await this.plugin.saveSettings();
      }));

    containerEl.createEl('h3', { text: '六·补、列表 / 引用块 / 表格转 Word 富文本' });
    const richNote = containerEl.createEl('p');
    richNote.setText(
      '默认开启：一键转出时把列表、引用块、Markdown 表格转成真正的 Word 列表 / 引用 / 表格（含行内样式）。' +
      '此能力并入上面的 30 次额度，不另计数；超额后软锁累计「仍要继续」 ' +
      (Number(this.plugin.settings.exportRichBlocksReminderLimit) || 3) +
      ' 次后自动暂停该能力（一键转出仍可用，仅列表等按普通文本导出），可在此重新开启。当前已提醒 ' +
      (Number(this.plugin.settings.exportPaywallContinueCount) || 0) + ' 次。'
    );
    new Setting(containerEl)
      .setName('导出列表 / 引用块 / 表格为 Word 富文本')
      .setDesc('关闭则这些块按普通文本兜底；重新开启会清零「已提醒次数」。')
      .addToggle((t) => t.setValue(this.plugin.settings.exportRichBlocks !== false).onChange(async (v) => {
        this.plugin.settings.exportRichBlocks = v;
        if (v) this.plugin.settings.exportPaywallContinueCount = 0;
        await this.plugin.saveSettings();
        this.display();
      }));
    new Setting(containerEl)
      .setName('软提醒次数上限')
      .setDesc('默认 3：超额后点「仍要继续」累计到该次数，自动暂停上面的富文本块能力。')
      .addText((t) => t.setValue(String(this.plugin.settings.exportRichBlocksReminderLimit)).onChange(async (v) => {
        const n = parseInt(v, 10);
        this.plugin.settings.exportRichBlocksReminderLimit = isNaN(n) || n < 0 ? 3 : n;
        await this.plugin.saveSettings();
        this.display();
      }));

    new Setting(containerEl)
      .addButton((b) => b.setButtonText('恢复默认设置').onClick(async () => {
        const usage = Number(this.plugin.settings.autoSegmentUsage) || 0;
        const exportUsage = Number(this.plugin.settings.exportUsage) || 0;
        const continueCount = Number(this.plugin.settings.exportPaywallContinueCount) || 0;
        this.plugin.settings = F.mergeSettings({});
        this.plugin.settings.autoSegmentUsage = usage;
        this.plugin.settings.exportUsage = exportUsage;
        this.plugin.settings.exportPaywallContinueCount = continueCount;
        await this.plugin.saveSettings();
        this.display();
        new Notice('已恢复默认设置（自动分段与一键转出的使用次数均保留）');
      }));
  }
}

/** 自动分段超额软锁弹窗：全文排版免费，仅提示为自动分段付费 */
class AutoSegmentPaywallModal extends Modal {
  constructor(app, settings, onDecision) {
    super(app);
    this.settings = settings;
    this.onDecision = onDecision;
    this.settled = false;
  }

  settle(value) {
    if (this.settled) return;
    this.settled = true;
    this.close();
    this.onDecision(value);
  }

  onOpen() {
    const { contentEl } = this;
    const used = Number(this.settings.autoSegmentUsage) || 0;
    const limit = Number(this.settings.autoSegmentLimit) || 100;
    contentEl.createEl('h2', { text: '自动分段免费额度已用完' });
    contentEl.createEl('p', {
      text: '「章回 / 数字序号识别为标题」与「在『完』处插入分页分隔符」已使用 ' + used +
        ' 次（免费额度 ' + limit + ' 次）。全文排版及其他所有功能仍完全免费。'
    });
    if (this.settings.autoSegmentMessage) {
      contentEl.createEl('p', { text: this.settings.autoSegmentMessage });
    } else {
      contentEl.createEl('p', {
        text: '若这些功能对你有帮助，欢迎付费支持后继续；也可取消本次操作。'
      });
    }
    if (this.settings.autoSegmentSponsorUrl) {
      const a = contentEl.createEl('a', {
        text: '前往支持 / 付费页面',
        href: this.settings.autoSegmentSponsorUrl
      });
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
      contentEl.createEl('p');
    }
    new Setting(contentEl)
      .addButton((b) => b.setButtonText('仍要继续').setCta().onClick(() => this.settle(true)))
      .addButton((b) => b.setButtonText('取消').onClick(() => this.settle(false)));
  }

  onClose() {
    this.contentEl.empty();
    // 用户按 Esc 或点关闭按钮退出时，也要结束等待中的 Promise，避免命令一直挂起
    if (!this.settled) {
      this.settled = true;
      this.onDecision(false);
    }
  }
}

/** 一键转出超额软锁弹窗：全文排版免费，仅提示为一键转出付费 */
class ExportPaywallModal extends Modal {
  constructor(app, settings, onDecision) {
    super(app);
    this.settings = settings;
    this.onDecision = onDecision;
    this.settled = false;
  }

  settle(value) {
    if (this.settled) return;
    this.settled = true;
    this.close();
    this.onDecision(value);
  }

  onOpen() {
    const { contentEl } = this;
    const used = Number(this.settings.exportUsage) || 0;
    const limit = Number(this.settings.exportLimit) || 30;
    contentEl.createEl('h2', { text: '一键转出免费额度已用完' });
    contentEl.createEl('p', {
      text: '「一键转出 / 一键整理并复制为 Word 文本」已使用 ' + used +
        ' 次（免费额度 ' + limit + ' 次）。全文排版及其他所有功能仍完全免费。'
    });
    if (this.settings.exportMessage) {
      contentEl.createEl('p', { text: this.settings.exportMessage });
    } else {
      contentEl.createEl('p', {
        text: '若一键转出对你有帮助，欢迎自愿付费支持后继续；也可取消本次操作。'
      });
    }
    if (this.settings.autoSegmentSponsorUrl) {
      const a = contentEl.createEl('a', {
        text: '前往支持 / 付费页面',
        href: this.settings.autoSegmentSponsorUrl
      });
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
      contentEl.createEl('p');
    }
    new Setting(contentEl)
      .addButton((b) => b.setButtonText('仍要继续').setCta().onClick(() => this.settle(true)))
      .addButton((b) => b.setButtonText('取消').onClick(() => this.settle(false)));
  }

  onClose() {
    this.contentEl.empty();
    if (!this.settled) {
      this.settled = true;
      this.onDecision(false);
    }
  }
}

/**
 * 富文本块能力降级提醒（v1.5.14）：
 * 超额软锁累计「仍要继续」达到上限后自动暂停「列表 / 引用块 / 表格 → Word 富文本」，
 * 只降级这三类、不硬封一键转出；本次仍兑现完整富文本，从下一次转出开始降级。
 * 属于告知型提醒，不要求再次付费或确认，点「知道了」即继续本次转出。
 */
class RichBlocksDowngradeModal extends Modal {
  constructor(app, settings, onDecision) {
    super(app);
    this.settings = settings;
    this.onDecision = onDecision;
    this.settled = false;
  }

  settle(value) {
    if (this.settled) return;
    this.settled = true;
    this.close();
    this.onDecision(value);
  }

  onOpen() {
    const { contentEl } = this;
    const limit = Math.max(0, Number(this.settings.exportRichBlocksReminderLimit) || 0);
    contentEl.createEl('h2', { text: '富文本块能力已自动暂停（降级提醒）' });
    contentEl.createEl('p', {
      text: '超额后累计 ' + limit + ' 次「仍要继续」，现已自动暂停「列表 / 引用块 / 表格 → Word 富文本」这三类能力，暂按普通文本导出。'
    });
    contentEl.createEl('p', {
      text: '一键转出本身仍可用，不硬封；全文排版及其他所有功能永久免费，也不会新增收费点。'
    });
    contentEl.createEl('p', {
      text: '本次仍兑现完整富文本（列表 / 引用块 / 表格照常转为真正的 Word 富文本），从下一次转出开始才降级为普通文本。'
    });
    contentEl.createEl('p', {
      text: '如需继续保留这三类富文本，可在「设置 → 六·补、列表 / 引用块 / 表格转 Word 富文本」重新开启（会清零已提醒次数），或调整次数上限。'
    });
    new Setting(contentEl)
      .addButton((b) => b.setButtonText('知道了').setCta().onClick(() => this.settle(true)));
  }

  onClose() {
    this.contentEl.empty();
    if (!this.settled) {
      this.settled = true;
      this.onDecision(false);
    }
  }
}

/** 把体检报告渲染成中文 Markdown；打开报告本身不改笔记，底部确认后才执行 */
function numberingReportMarkdown(report, cfg, scope) {
  const lines = [];
  lines.push('# 长文序号体检报告', '');
  lines.push('**处理范围**：' + (scope || '全文') + '。下面先给预览，点击底部「确认并执行」后才会按当前设置处理。', '');
  lines.push('**文中格式是否相对固定**：' + (report.stable ? '是' : '否')
    + '（判定：同一编号体系至少重复 ' + report.minCount + ' 次、全文确认的段落序号不少于 2 处）', '');
  lines.push('共确认 **' + report.count + ' 处**段落序号，归入 **' + report.families.length + ' 类**编号体系。', '');

  lines.push('## 一、识别到的编号体系', '', '| 归一体系 | 出现次数 | 示例 |', '| --- | --- | --- |');
  for (const f of report.families) {
    lines.push('| ' + f.label + ' | ' + f.count + ' | ' + f.samples.map((s) => '`' + s + '`').join('、') + ' |');
  }
  lines.push('');

  lines.push('## 二、写法统计与统一目标', '', '| 写法 | 出现次数 |', '| --- | --- |');
  for (const s of report.styleCounts) lines.push('| ' + s.label + ' | ' + s.count + ' |');
  lines.push('', '**第一层级目标写法**：' + (report.target ? report.target.label + '（' + report.target.key + '）' : '无可改写写法')
    + ' · 目标来源：' + (cfg.autoOrderedHeadingsTarget && cfg.autoOrderedHeadingsTarget !== 'auto' ? '设置指定' : '该层文中出现最多')
    + '（其他层级各自取本层出现最多的写法，层级之间不互相压平）', '');
  if (report.levelTargets && report.levelTargets.size > 1) {
    lines.push('**各层级写法**：' + [...report.levelTargets].map(([k, v]) => k + ' → ' + (STYLE_LABELS_LOCAL[v] || v)).join('；'), '');
  }
  lines.push('**预计统一改写 ' + report.normalized + ' 处**序号写法'
    + (cfg.autoOrderedHeadingsNormalize === false ? '（当前已关闭自动统一，以下仅为预览）' : '') + '。', '');

  if (report.conflicts.length) {
    lines.push('## 三、混用冲突', '');
    for (const c of report.conflicts) {
      lines.push('- ' + c.type + '：' + c.keys.join('、') + (c.family ? '（' + c.family + '）' : ''));
    }
    lines.push('');
  }

  lines.push('## 四、标题层级（按文中体系首次出现顺序推断）', '', '| 归一体系 | 标题级别 |', '| --- | --- |');
  for (const l of report.levels) lines.push('| ' + l.family + ' | 标题 ' + l.level + ' |');
  lines.push('');

  if (report.rejected.length || report.bareSuspected.length) {
    lines.push('## 五、排除项（不自动处理）', '');
    if (report.rejected.length) {
      lines.push('疑似正文 ' + report.rejected.length + ' 处：'
        + report.rejected.slice(0, 8).map((x) => '`' + x.text + '`').join('、'));
    }
    if (report.bareSuspected.length) {
      lines.push('疑似裸序号 ' + report.bareSuspected.length + ' 处（只报告，不自动转标题）：'
        + report.bareSuspected.slice(0, 8).map((x) => '`' + x.text + '`').join('、'));
    }
    lines.push('');
  }

  if (report.plan && report.plan.size) {
    lines.push('## 六、将改写的行', '', '| 行 | 原文 | 统一为 |', '| --- | --- | --- |');
    let n = 0;
    for (const [line, text] of report.plan) {
      if (n++ >= 30) { lines.push('| … | 其余 ' + (report.plan.size - 30) + ' 处略 | |'); break; }
      lines.push('| ' + (line + 1) + ' | `' + report.hits.find((h) => h.line === line).text + '` | `' + text + '` |');
    }
    lines.push('');
  }
  lines.push('> 打开报告不会改动笔记；点击「确认并执行」后按当前选区 / 全文处理，不确认则保持原样。'
    + '在设置「二·补二」可开关自动统一写法、指定目标写法与连续补空位；'
    + '古籍「第X回/卷/篇」在目标写法不是章回族时保留原号与单位。');
  return lines.join('\n');
}

/** 长文序号体检报告弹窗：先预览，底部确认后才执行 */
class NumberingReportModal extends Modal {
  constructor(app, report, cfg, opts = {}) {
    super(app);
    this.report = report;
    this.cfg = cfg;
    this.scope = opts.scope || '全文';
    this.onConfirm = opts.onConfirm;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    const body = contentEl.createDiv({ cls: 'fm-help-body' });
    const md = numberingReportMarkdown(this.report, this.cfg, this.scope);
    if (MarkdownRenderer && typeof MarkdownRenderer.renderMarkdown === 'function') {
      MarkdownRenderer.renderMarkdown(md, body, '', this);
    } else {
      body.createEl('pre', { text: md });
    }
    const canApply = this.report && this.report.stable && this.report.count > 0;
    if (canApply) {
      const confirmBtn = contentEl.createEl('button', { text: '确认并执行', cls: 'mod-cta' });
      confirmBtn.addEventListener('click', async () => {
        this.close();
        if (this.onConfirm) await this.onConfirm();
      });
      const cancelBtn = contentEl.createEl('button', { text: '取消' });
      cancelBtn.addEventListener('click', () => this.close());
    } else {
      const closeBtn = contentEl.createEl('button', { text: '关闭' });
      closeBtn.addEventListener('click', () => this.close());
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

/** 内置中文使用说明弹窗：从 help-zh.md 内联，Markdown 渲染，无需外部文件 */
class HelpModal extends Modal {
  constructor(app) {
    super(app);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    const body = contentEl.createDiv({ cls: 'fm-help-body' });
    if (MarkdownRenderer && typeof MarkdownRenderer.renderMarkdown === 'function') {
      MarkdownRenderer.renderMarkdown(HELP_ZH, body, '', this);
    } else {
      body.createEl('pre', { text: HELP_ZH });
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

module.exports = FormatMasterPlugin;
