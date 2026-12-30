/*
 * main.js —— 中文格式统一排版（zh-format-master）Obsidian 插件入口
 * 本文件由 build.js 自动生成（引擎已内联），请勿直接编辑。
 * 修改请改 formatters.js / main.src.js 后运行：node build.js
 */
/*
 * main.src.js —— 中文格式统一排版（zh-format-master）Obsidian 插件入口源码
 *
 * 引擎在 formatters.js，经 build.js 内联后产出自包含的 main.js。
 * 请修改本文件后运行：node build.js
 */

'use strict';

const { Plugin, PluginSettingTab, Setting, Notice, MarkdownView, Modal, MarkdownRenderer } = require('obsidian');
const F = (function () {
  const module = { exports: {} };
  const exports = module.exports;
/*
 * formatters.js —— 中文格式统一排版插件的纯文本格式化引擎
 *
 * 设计要点（相对于停更的「增强编辑」的改进）：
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
    spaceCjkLatin: true,
    removeSpaceAroundCjkPunct: true,
    trimTrailingSpaces: true,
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
  autoRestoreSep: true,      // 去语法 / 复制 Word 时自动把「分隔线」标记还原为原始 *** / ~~~
  // 自动分段（章回识别 / 完结分页）：免费额度与超额软锁
  autoSegmentUsage: 0,          // 已成功执行自动分段的次数
  autoSegmentLimit: 100,        // 免费额度
  autoSegmentPaywallEnabled: true, // 达到额度后是否弹出付费确认（软锁）
  autoSegmentSponsorUrl: '',    // 付费 / 赞助链接（可选，显示在提示弹窗中）
  autoSegmentMessage: ''        // 自定义付费提示文案（可选）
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

/** 是否已用尽免费额度且开启了软锁 */
function needsPaymentGate(settings) {
  const cfg = mergeSettings(settings);
  return !!cfg.autoSegmentPaywallEnabled && (Number(cfg.autoSegmentUsage) || 0) >= (Number(cfg.autoSegmentLimit) || 0);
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

function isStructural(line) {
  return STRUCTURAL_LINE.test(line) || THEMATIC_BREAK_RE.test(line) || BLOCK_TOKEN_LINE_RE.test(line) || line.trim() === '';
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
    .replace(/^([ \t]*\d+)。[ \t]*/gm, '$1. ')
    .replace(/【([^】\n]+)】\(([^)\n]+)\)/g, '[$1]($2)');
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
  const isDivider = (l) => /^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/.test(l) && l.includes('-');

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

/** 批量去除所有空行（增强编辑 Ctrl+Alt+L 对应命令） */
function removeAllBlankLines(protectedText) {
  return protectedText
    .split('\n')
    .filter((l) => l.trim() !== '')
    .join('\n');
}

/** 每个非空行之间插入空行（增强编辑 Ctrl+Shift+L 对应命令） */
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
 * 图片、注释、frontmatter 丢弃；链接保留可见文字。
 */
function plainFromFragment(content, kind) {
  switch (kind) {
    case 'frontmatter':
    case 'comment':
    case 'htmlcomment':
    case 'image':
    case 'embed':
      return '';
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

/** 去除选中文本的所有 Markdown 语法，得到纯文本（增强编辑 Ctrl+Alt+Z 对应命令） */
function stripMarkdown(text, settings) {
  // 先抽出「分隔线」标记，去语法结束后原样还原为 *** / ~~~（默认开启，可在设置关闭）
  const shouldRestore = !settings || settings.autoRestoreSep !== false;
  const sep = shouldRestore ? extractWordSeparators(text) : { text: text.replace(SEP_MARK_RE, ''), seps: [] };
  const working = sep.text;
  // 先保护代码、公式、链接、注释等片段：外层语法照常去除，片段内容原样保留
  const p = protectFragments(working);
  let s = p.text;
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

  // 按编号权重分派标题级别（可选）：把文档中实际出现的层级权重从浅到深，
  // 依次映射到连续的标题级别（从 lower 起，最高 6 级），避免跳级。
  // 默认关闭以保持原有「全部识别为 lower 级」行为；一键转出 Word 时启用。
  const rankToLevel = new Map();
  if (cfg.chapterHierarchyLevels) {
    const distinctRanks = [...new Set(hits.map((i) => chapterRank(lines[i], cfg)))].sort((a, b) => a - b);
    distinctRanks.forEach((r, idx) => rankToLevel.set(r, Math.min(6, lower + idx)));
  }
  const levelFor = (i) => (cfg.chapterHierarchyLevels ? (rankToLevel.get(chapterRank(lines[i], cfg)) || lower) : lower);

  const out = lines.slice();
  for (const i of hits) {
    out[i] = '#'.repeat(levelFor(i)) + ' ' + lines[i].trim();
  }

  // 第一个识别点之前的第一段正文 → 上一级标题（如书名 / 总标题）。
  // 只提升第一段，且最多 8 行 / 200 字，避免把整篇序言压成一个标题。
  const first = hits[0];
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
    if (l.trim() === '' || isProtectedBlock(l) || isOnlyToken(l)) {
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
    // 段落式句子、被跳过的章回样式行都不当作书名/总标题提升
    if (SENTENCE_PUNCT_END_RE.test(l) || isChapterLike(l)) sentencePrefix = true;
  }
  const joined = prefixTexts.join(' ');
  const tooLong = prefixTexts.length > 8 || joined.length > 200;
  if (!hasExistingHeading && !structuralPrefix && !sentencePrefix && paragraphOpen && insertAt !== -1 && !tooLong && joined) {
    out[insertAt] = '#'.repeat(upper) + ' ' + joined;
    for (const idx of prefixIndexes.slice(1)) out[idx] = '';
  }
  return out.join('\n');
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
 * 四、单条命令入口与一键总控
 * ============================================================ */

/** 执行单条规则，自动完成「保护 → 处理 → 还原」 */
function runRule(name, text, settings) {
  const cfg = mergeSettings(settings);
  return withCleanLineEndings(text, (source) => {
    // 去语法命令需要看到原始 Markdown，不做片段保护（内部会自行保护代码/公式等）
    if (name === 'stripMarkdown') return stripMarkdown(source, cfg);
    const p = protectFragments(source);
    let out = p.text;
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
      case 'trimTrailingSpaces':    out = trimTrailingSpaces(out, cfg.keepHardLineBreaks); break;
      case 'collapseBlankLines':    out = collapseBlankLines(out, cfg.maxConsecutiveBlankLines); break;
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
  'detectChapterHeadings', // 若开启，须在修断行之前先识别结构
  'splitParagraphsByIndent', // 识别完章节后再按中文段首缩进拆段，避免被合并断行吞掉
  'mergeBrokenParagraphs',
  'fixBrokenSyntax',
  'normalizeBulletList',
  'normalizeOrderedList',
  'fixHeadingSpace',
  'fixHeadingIncrement',
  'alignTableColumns',
  'convertEnglishPunctuation',
  'spaceCjkLatin',
  'removeSpaceAroundCjkPunct',
  'trimTrailingSpaces',
  'collapseBlankLines',
  'blankLinesAroundBlocks',
  'insertEndMarkSeparator',
  'indentParagraphs', // 文本层缩进放在靠后位置，避免影响前面基于行首空白的空行/结构判断
  'splitParagraphsByIndent', // 第二遍：给 indentParagraphs 本次新写入缩进的段落补空行，保证同一次执行幂等
  'ensureFinalNewline'
];

function formatWholeText(text, settings) {
  const cfg = mergeSettings(settings);
  return withCleanLineEndings(text, (source) => {
    const p = protectFragments(source);
    let out = p.text;
    const applied = [];
    const apply = (name, fn) => {
      const next = fn(out);
      if (next !== out && !applied.includes(name)) applied.push(name);
      out = next;
    };
    for (const name of FORMAT_PIPELINE) {
      if (!cfg.rules[name]) continue;
      switch (name) {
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
        case 'trimTrailingSpaces':    apply(name, () => trimTrailingSpaces(out, cfg.keepHardLineBreaks)); break;
        case 'collapseBlankLines':    apply(name, () => collapseBlankLines(out, cfg.maxConsecutiveBlankLines)); break;
        case 'blankLinesAroundBlocks':apply(name, () => blankLinesAroundBlocks(out, cfg.maxConsecutiveBlankLines)); break;
        case 'insertEndMarkSeparator':apply(name, () => insertEndMarkSeparator(out, cfg)); break;
        case 'ensureFinalNewline':    apply(name, () => ensureFinalNewline(out)); break;
        case 'indentParagraphs':      apply(name, () => indentParagraphs(out, cfg)); break;
      }
    }
    return { text: p.restore(out), applied };
  });
}

/* ============================================================
 * 五、一键转出 Word：富文本 HTML（标题层级 + 段首缩进）
 * ============================================================ */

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
    if (kind === 'comment' || kind === 'htmlcomment' || kind === 'embed' || kind === 'image') return '';
    if (kind === 'inlinecode') return '<code>' + escapeHtml(content.replace(/^`+|`+$/g, '')) + '</code>';
    if (kind === 'inlinemath') return escapeHtml(content);
    if (kind === 'link' || kind === 'wikilink' || kind === 'autolink' || kind === 'url' || kind === 'email') {
      return linkFragmentToHtml(content, kind);
    }
    return escapeHtml(content || tok);
  });
  return work;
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
    const lines = p.text.split('\n');
    const lower = Math.min(6, Math.max(1, Number(cfg.chapterLowerLevel) || 2));

    // 第一遍：识别所有「按编号分派级别」的标题行，收集 rank 并去重排序
    const classify = (line) => {
      if (BLOCK_TOKEN_LINE_RE.test(line) || line.trim() === '') return null;
      const hm = line.match(/^[ \t\u3000]*(#{1,6})[ \t]+(.*)$/);
      const content = hm ? hm[2].trim() : line.trim();
      const isChapter = isChapterLikeLine(content, cfg)
        && !SENTENCE_PUNCT_END_RE.test(content)
        && !/^[ \t]*第[^ \t]*回合/.test(content)
        && !/^[ \t]*第[^ \t]*节课/.test(content);
      if (isChapter) return { kind: 'rank', rank: chapterRank(content, cfg), content };
      if (hm) return { kind: 'heading', level: hm[1].length, content };
      return null;
    };
    const ranks = [...new Set(lines.map(classify).filter((c) => c && c.kind === 'rank').map((c) => c.rank))].sort((a, b) => a - b);
    const rankToLevel = new Map(ranks.map((r, idx) => [r, Math.min(6, lower + idx)]));

    const bodyChunks = [];
    let codeFence = null;
    let codeBuf = [];
    const flushCode = () => {
      if (!codeFence) return;
      bodyChunks.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>');
      codeFence = null;
      codeBuf = [];
    };

    for (const line of lines) {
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
            : '<hr>');
        } else {
          bodyChunks.push('<p>' + inlineToHtml(content, p) + '</p>');
        }
        continue;
      }
      if (line.trim() === '') continue;

      const info = classify(line);
      if (info && info.kind === 'rank') {
        const lvl = rankToLevel.get(info.rank) || lower;
        bodyChunks.push('<h' + lvl + '>' + inlineToHtml(info.content, p) + '</h' + lvl + '>');
        continue;
      }
      if (info && info.kind === 'heading') {
        bodyChunks.push('<h' + info.level + '>' + inlineToHtml(info.content, p) + '</h' + info.level + '>');
        continue;
      }
      if (THEMATIC_BREAK_RE.test(line)) {
        bodyChunks.push('<hr>');
        continue;
      }
      // 正文：源码层已写入全角空格缩进的段落改用 CSS text-indent，避免 Word 里双重缩进；
      // 未缩进的行（如「完」、列表、引用）保持不缩进，与纯文本兜底一致
      const hadIndent = /^[\u3000 \t]+/.test(line);
      const text = line.replace(/^[\u3000 \t]+/, '');
      bodyChunks.push(hadIndent
        ? '<p style="text-indent:2em">' + inlineToHtml(text, p) + '</p>'
        : '<p>' + inlineToHtml(text, p) + '</p>');
    }
    return '<html><body>\n' + bodyChunks.join('\n') + '\n</body></html>';
  });
}

module.exports = {
  DEFAULT_SETTINGS,
  mergeSettings,
  protectFragments,
  runRule,
  formatWholeText,
  buildWordHtml,
  escapeHtml,
  chapterRank,
  protectWordSeparators,
  restoreWordSeparators,
  FORMAT_PIPELINE,
  AUTO_SEGMENT_RULES,
  isAutoSegmentRule,
  needsPaymentGate,
  // 便于单测导出
  _internals: {
    mergeBrokenParagraphs, fixBrokenSyntax, normalizeBulletList, normalizeOrderedList,
    fixHeadingSpace, fixHeadingIncrement, shiftHeadingLevel, alignTableColumns,
    convertEnglishPunctuation, spaceCjkLatin, removeSpaceAroundCjkPunct,
    trimTrailingSpaces, collapseBlankLines, blankLinesAroundBlocks, ensureFinalNewline,
    removeAllBlankLines, insertBlankLines, stripMarkdown, visualWidth, detectChapterHeadings,
    insertEndMarkSeparator, parseEndMarkers, endMarkCore, indentParagraphs, removeIndentParagraphs,
    protectWordSeparators, restoreWordSeparators,
    normalizeIndentChars, findTableLineIndexes, splitParagraphsByIndent
  }
};

  return module.exports;
})();

// 内置中文使用说明，由 build.js 从 help-zh.md 内联注入（社区目录只发 3 文件也能查看）
const HELP_ZH = "# 中文格式统一排版 · 使用说明\n\n一键规范化中文 Markdown 笔记：修复断行、按中文段首缩进自动分段、统一空行 / 列表 / 标题 / 表格、加中英间隔、识别章回标题、在「完」处插分页符。纯本地、离线可用，自动保护代码块与 YAML。\n\n---\n\n## 一、怎么启动？需要背快捷键吗？\n\n**不需要背快捷键**，有三种方式，任选其一：\n\n1. **状态栏按钮（最省事）**：打开任意一篇 Markdown 笔记，屏幕右下角有两个按钮：\n   - 「**一键排版**」：点一下把当前笔记一键规范化，可用 `Ctrl+Z` 一步撤销。\n   - 「**一键转出**」：**转出到 Word 前用**——点一下即把内容整理成可直接粘贴 Word 的富文本（含标题层级与首行缩进）并复制到剪贴板（不改原笔记），到 Word / WPS / 公众号直接 `Ctrl+V` 粘贴即可。\n   两个按钮都可在设置「四、其他」里单独开关，即时生效。\n2. **命令面板（推荐，功能最全）**：按 `Ctrl+P`（Mac 为 `Cmd+P`）打开命令面板，输入「一键规范化」或具体功能名（如「段首缩进」「章回」「Word」），回车执行。\n3. **快捷键（可选，自己绑）**：到「设置 → 快捷键」搜索 `zh-format-master` 或命令名，给常用命令绑快捷键。建议：\n   - 一键规范化当前笔记 → `Ctrl+Alt+F`\n   - 段首缩进两格 → `Ctrl+Alt+I`\n   - 一键整理并复制到 Word → `Ctrl+Alt+C`\n   - 查看本使用说明 → `Ctrl+Alt+H`\n\n> 所有命令都支持「有选区只处理选区、没选区处理全文」。\n\n---\n\n## 二、为什么还有黑体字和删除线？要先手动删 `**`、`~~` 吗？\n\n**不用手动删，也不该先删。**\n\n「一键规范化」是**排版整理**，会**保留** Markdown 语法（`#` 标题、`**粗体**`、`~~删除线~~`、`> 引用` 等），只整理断行、空行、列表、标题层级、表格对齐、中英间隔这些版式问题。所以笔记里出现黑体、删除线，是 Markdown 本身的正常样式，不是没清理干净。\n\n想去掉这些语法、得到纯文本时，用下面两条命令之一：\n\n| 命令 | 作用 | 是否改动原笔记 |\n| --- | --- | --- |\n| **去除所有 Markdown 语法（转为纯文本）** | 去掉 `**`、`~~`、`#`、`>`、`[]()` 等全部标记，留下纯文字 | 改（可用 `Ctrl+Z` 撤销） |\n| **一键整理并复制到 Word** | 先规范化，再按编号分派标题层级 + 段首缩进 + 去语法，直接复制富文本到剪贴板 | **不改**，可直接粘到 Word |\n\n`stripMarkdown` 已完整处理 `***`、`**`、`__`、`~~`、`==`、`*`、`_` 等行内语法，无需事先手工删除任何符号。\n\n---\n\n## 三、直接转贴到 Word / WPS / 公众号（导出保留缩进）\n\n本插件的改动全部**写进文本本身**，不依赖 Obsidian 的显示样式，所以复制粘贴到 Word 等处版式能带过去。\n\n**最省事：点状态栏「一键转出」按钮**——不改原笔记，一次把内容整理好并复制到剪贴板，到 Word / WPS / 公众号直接 `Ctrl+V`。\n\n默认写入**富文本**（含 Word 标题样式与首行缩进）：`第一回` / `序章` / `尾声` / `番外` / `后记` → 标题 2、`一、` → 标题 3、`（一）` → 标题 4、`1.1` → 标题 5、`1.1.1` → 标题 6，按文中实际出现的编号粗细自动分派，可在 Word「导航窗格」看到层级、一键生成目录；正文用真正的「首行缩进 2 字符」。想改回纯文本，在设置「Word ↔ Markdown 往返」里关闭「一键转出为 Word 富文本」即可。\n\n**或用命令**：按 `Ctrl+P` → 执行「**一键整理并复制到 Word**」→ 粘贴，效果与按钮相同。\n\n> 剪贴板会同时放一份纯文本兜底，粘到公众号 / 记事本等只收纯文本的地方依然干净。层级分派只用于这次导出，不会改动原笔记、也不计入自动分段额度。\n>\n> 当前富文本覆盖：标题层级、段首缩进、加粗 / 删除线、代码块、分隔线、省略号、链接；列表、引用块、表格暂按普通文本导出。\n\n也可分三步：①「一键规范化当前笔记」→ ②「段首缩进两格」→ ③「提取无语法文本到剪贴板」→ 粘贴。\n\n> 从 Word / TXT 粘贴的文本若**每段开头有两个全角空格、段间没有空行**：直接点「一键排版」即可（内置「按中文段首缩进自动分段」默认开启，会补空行、不删缩进）；要分章再跑「章回 / 数字序号识别为标题」。\n\n> 注意：`---` 粘到 Word 只是一行分隔线，不是 Word 的强制分页符；真正的 PDF 强制分页请用 Obsidian「打印 / 导出 PDF」并配合「打印 / 导出 PDF 时在该分隔符后分页」选项。在 Word 里**不要**再设「首行缩进 2 字符」，否则会变成四格。\n\n---\n\n## 四、段首缩进两格\n\n命令「**段首缩进两格（正文写入全角空格，导出保留）**」往正文段落行首写入两个全角空格 `　　`（中文习惯的「每段空两格」），导出 / 转贴 Word 后仍保留。空行分段时只缩每段首行；一行一段的古籍 / 小说可在设置里打开「段首缩进逐行生效」。会自动跳过标题、列表、引用、表格、分割线、章回行、代码块、YAML、公式，重复执行不会叠加缩进。想撤销用「**去除段首缩进**」。\n\n> 与「设置 → 视觉排版 → 中文正文首行缩进 2 字符」的区别：后者只是 Obsidian 显示效果（`text-indent`），导出不带；要导出保留请用上面的文本层命令。\n\n---\n\n## 四·补、Word 里的多个 `*` / `~` 怎么处理？\n\nWord / doc 里的多个 `*` 或 `~` 有**两种用法**，粘进 Markdown 都会乱，本插件按位置区分处理：\n\n| 位置 / 用法 | 命令处理后 | 可逆性 | 转回 doc |\n| --- | --- | --- | --- |\n| 独占一行的装饰分隔行 `***` / `******` / `~~~~~~` / `* * *` | `<!-- 分隔线：*** -->`（源码可见、预览不显示） | 可逆 | 还原回原始符号 |\n| 表示省略：独占行恰好三个 `~~~`，或正文对话中孤立的连续多个 `*` / `~` | `……`（中文省略号，预览可见） | 不可逆 | `……` 与 `~~~` 等效，无需还原 |\n\n**三步用法**：\n\n1. **粘进 Obsidian 后先执行「Word 分隔线保护 / 省略号转换（***/~~~，转 MD 前）」**：\n   - 独占行的装饰分隔行 → 可逆 `<!-- 分隔线：*** -->` 标记，不再被误认成粗体 / 删除线 / 围栏。\n   - 独占行的恰好三个 `~~~`，以及**正文对话里孤立的连续多个 `*` / `~`**（如「他愣住了***半晌」「我~~~~记不清了」）→ 中文省略号 `……`，预览可见、永不被当围栏代码块（不可逆）。\n   - 成对的 `**粗体**`、`~~删除线~~`、`***粗斜体***` 等强调语法**保护不动**；单个 `*`/`~` 与带语言标记的真围栏代码块（如 `~~~python`）及其闭合行也不动。\n2. **编辑 / 整理照常进行**：一键规范化、去语法都不会破坏标记或省略号。\n3. **转回 Word / 文档前**：执行「还原 Word 分隔线标记」，或直接用「一键整理并复制到 Word」——设置里「去语法 / 复制 Word 时自动还原分隔线标记」默认开启，会把 `<!-- 分隔线：*** -->` 还原回原始 `***` / `~~~~~~`；而 `……` 原样保留即可，**转回 doc 时 `……` 与 `~~~` 等效（都表示省略），无需再还原成 `~~~`**。\n\n入口都在命令面板（搜「分隔线」或「省略号」）和设置页顶部的「Word ↔ Markdown 往返」分组里。处理与还原都可重复执行不会叠加，`Ctrl+Z` 可撤销。\n\n> 提醒：这一步需要**手动先点一次**（未纳入一键规范化流水线），否则裸 `~~~` 省略行仍可能被当围栏处理、或在一键转出时被删掉。\n\n---\n\n## 五、章回识别与完结分页（前 100 次免费）\n\n- 「**章回 / 数字序号识别为标题**」：把中文长文常见有序层级识别为下一级标题——「第X回 / 章 / 节 / 卷 / 讲 / 编 / 辑」「一、」「1、」「（一）」「（1）」「1.1」「2.3.1」「上卷 / 卷一」「脏腑经络先后病脉证第一」等；「序章 / 楔子 / 尾声 / 番外 / 后记 / 附录」等无编号章节名也识别；行首带全角空格缩进也能识别；第一个识别点之前的内容提升为上一级标题。年份括号 `（2023）`、小数加量词 `1.5 倍剂量`、有序列表 `1. 第一项` 等不会误判；要连「1. 标题」单级编号也识别，可在设置里打开「单级编号识别」开关（默认关）。\n- 「**在『完』等完结字处插入分页分隔符**」：遇到整行「完」「全文完」「完结」等（关键词可在设置里改）后插入 `---`。\n\n全文排版及其他所有功能**永久免费**；仅这两项自动分段功能每人前 100 次免费，超额后弹软锁提醒自愿付费，点「取消」不影响本次之外的任何操作。无联网、无遥测、无授权校验，计数只保存在本地。\n\n---\n\n## 六、保护机制与撤销\n\nYAML frontmatter、围栏代码块、行内代码、数学公式、链接都会自动保护，不会被规则误伤。所有对笔记的改写都可 `Ctrl+Z` 一步撤销；「一键规范化前自动备份原文到剪贴板」开关可额外留底。\n\n---\n\n## 七、常见问题\n\n| 问题 | 解答 |\n| --- | --- |\n| 点状态栏按钮没反应？ | 需先打开一篇 Markdown 笔记；确认「设置 → 第三方插件」已启用本插件、且未处于安全模式。 |\n| 一键规范化后仍有 `**`、`~~`？ | 这是正常的，规范化保留 Markdown 语法。要去语法见「二」。 |\n| 导出 Word 没有缩进 / 变成四格？ | 用「段首缩进两格」文本命令而非 CSS 首行缩进；Word 里别再设首行缩进 2 字符。 |\n| 误操作了怎么恢复？ | `Ctrl+Z` 一步撤销；跨会话后可用「去除段首缩进」或「备份当前笔记原文到剪贴板」兜底。 |\n| 想看完整说明？ | 本弹窗即是精简版；完整版见仓库 `使用说明.md`。 |\n";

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
  indentParagraphs: '段首缩进两格'
};

class FormatMasterPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.applyBodyStyles();
    this.refreshStatusBar();
    this.registerAllCommands();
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
  }

  async loadSettings() {
    this.settings = F.mergeSettings(await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.applyBodyStyles();
    this.refreshStatusBar();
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
        this.statusBarItem.setAttribute('title', '中文格式统一排版：点击一键规范化当前笔记');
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
    const { text, applied } = F.formatWholeText(original, this.settings);
    if (text === original) {
      new Notice('格式已是规范状态，无需修改');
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
    new Notice('已规范化：' + names + '（Ctrl+Z 可撤销）');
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
    // 导出前先按编号识别结构并分派层级：避免连续章回/编号行被「修复断行」合并成一整段，
    // 保证粘到 Word 的标题层级不丢失。仅用于本次导出，不改写原笔记、不计入自动分段额度。
    const exportSource = F.runRule('detectChapterHeadings', source, { ...this.settings, chapterHierarchyLevels: true });
    const settings = {
      ...this.settings,
      rules: { ...this.settings.rules, indentParagraphs: true }
    };
    const formatted = F.formatWholeText(exportSource, settings);
    // 如果当前设置包含自动分段规则并实际执行了，同样走额度 / 软锁
    if (formatted.applied.some((name) => F.isAutoSegmentRule(name)) && !(await this.allowAutoSegment())) {
      new Notice('已取消本次转出（含自动分段）');
      return;
    }
    const plain = F.runRule('stripMarkdown', formatted.text, this.settings);
    const scope = selection ? '已复制选中内容' : '已复制全文';
    if (rich && typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
      try {
        const html = F.buildWordHtml(formatted.text, this.settings);
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' })
        });
        await navigator.clipboard.write([item]);
        new Notice(scope + '为可粘贴 Word 的富文本（含标题层级与首行缩进，原笔记未改动）');
        return;
      } catch (e) { /* 富文本写入失败则回退纯文本 */ }
    }
    try {
      await navigator.clipboard.writeText(plain);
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
    this.addCommand({
      id: 'show-help',
      name: '查看中文使用说明',
      callback: () => new HelpModal(this.app).open()
    });

    this.addCommand({
      id: 'protect-word-separators',
      name: 'Word 分隔线保护 / 省略号转换（***/~~~，转 MD 前）',
      callback: () => this.runTransform(F.protectWordSeparators, '分隔线保护/省略号转换')
    });

    this.addCommand({
      id: 'restore-word-separators',
      name: '还原 Word 分隔线标记（标记 → ***/~~~~~~，转回文档前）',
      callback: () => this.runTransform(F.restoreWordSeparators, '还原分隔线标记')
    });

    this.addCommand({
      id: 'format-whole-note',
      name: '一键规范化当前笔记（全篇）',
      callback: () => this.runWholeNoteFormat()
    });

    this.addCommand({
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
      ['trim-trailing-spaces', 'trimTrailingSpaces', '去除行尾空格'],
      ['collapse-blank-lines', 'collapseBlankLines', '压缩连续空行'],
      ['blank-lines-around-blocks', 'blankLinesAroundBlocks', '块元素前后补空行'],
      ['ensure-final-newline', 'ensureFinalNewline', '文件末尾补换行'],
      ['remove-all-blank-lines', 'removeAllBlankLines', '批量去除空行'],
      ['insert-blank-lines', 'insertBlankLines', '批量插入空行'],
      ['detect-chapter-headings', 'detectChapterHeadings', '章回 / 数字序号识别为标题'],
      ['insert-end-mark-separator', 'insertEndMarkSeparator', '在「完」等完结字处插入分页分隔符'],
      ['indent-paragraphs', 'indentParagraphs', '段首缩进两格（正文写入全角空格，导出保留）'],
      ['remove-indent-paragraphs', 'removeIndentParagraphs', '去除段首缩进（按当前缩进字符）'],
      ['strip-markdown', 'stripMarkdown', '去除所有 Markdown 语法（转为纯文本）']
    ];
    for (const [id, rule, label] of rules) {
      this.addCommand({
        id,
        name: label,
        callback: () => this.runRule(rule, label)
      });
    }

    this.addCommand({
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

    this.addCommand({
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

    containerEl.createEl('h2', { text: '中文格式统一排版 · 设置' });
    const intro = containerEl.createEl('p');
    intro.setText('一键规范化按安全顺序执行下方已开启的规则。YAML、代码块、行内代码、公式与链接会自动保护，所有改动均可用 Ctrl+Z 一步撤销。');

    new Setting(containerEl)
      .setName('中文使用说明')
      .setDesc('怎么调用、粗体/删除线要不要先删、如何转贴 Word 保留缩进、分隔线与省略号处理——点开即看')
      .addButton((b) => b.setButtonText('查看使用说明').setCta().onClick(() => new HelpModal(this.app).open()));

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
      .setDesc('开启后点状态栏「一键转出」会写入带 Word 标题样式（标题 1~6）与首行缩进的富文本，可按编号粗细分出层级、进大纲与目录；关闭则退回纯文本。同时保留纯文本兜底，粘到公众号等处依然干净')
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
      .setDesc('0 = 不留空行，1 = 合并为一个空行')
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

    containerEl.createEl('h3', { text: '五、自动分段额度（章回识别 / 完结分页）' });
    const usageNote = containerEl.createEl('p');
    usageNote.setText(
      '全文排版及其他所有功能永久免费。仅「章回 / 数字序号识别为标题」与「在『完』处插入分页分隔符」计入额度：已使用 ' +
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

    new Setting(containerEl)
      .addButton((b) => b.setButtonText('恢复默认设置').onClick(async () => {
        const usage = Number(this.plugin.settings.autoSegmentUsage) || 0;
        this.plugin.settings = F.mergeSettings({});
        this.plugin.settings.autoSegmentUsage = usage;
        await this.plugin.saveSettings();
        this.display();
        new Notice('已恢复默认设置（自动分段使用次数保留）');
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
