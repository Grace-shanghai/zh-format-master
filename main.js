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

const { Plugin, PluginSettingTab, Setting, Notice, MarkdownView, Modal } = require('obsidian');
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
  chapterNumberAsHeading: true, // 同时把「一、」「1、」等数字+顿号行识别为标题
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

  // 4) Obsidian 注释 %%...%% 与 HTML 注释 <!--...-->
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

/** 去除选中文本的所有 Markdown 语法，得到纯文本（增强编辑 Ctrl+Alt+Z 对应命令） */
function stripMarkdown(text) {
  // 先保护代码、公式、链接、注释等片段：外层语法照常去除，片段内容原样保留
  const p = protectFragments(text);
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
  return resolve(s);
}

/* ============================================================
 * 三·补、章回 / 数字序号 → 标题识别
 * ============================================================ */

const CN_NUM = '零〇一二两三四五六七八九十百千万';
const CHAPTER_UNITS = '回章节卷部篇集折出幕';
// 「第一回」「第三章」「第二节」「第十卷」等
const CHAPTER_RE = new RegExp('^[ \\t]*第[' + CN_NUM + '0-9]+[' + CHAPTER_UNITS + '][^\\n]*$');
// 「一、」「十二、」「1、」「10、」等数字 + 顿号
const NUMBER_DUNHAO_RE = new RegExp('^[ \\t]*[' + CN_NUM + '0-9]+、[ \\t]*\\S[^\\n]*$');
const HEADING_LINE_RE = /^[ \t]*#{1,6}[ \t]+/;

/**
 * 把「第X回/章/节…」与「一、」「1、」等识别为下一级标题；
 * 把第一个识别点之前的第一段正文提升为上一级标题（如书名 / 总标题）。
 * 已受保护的块（YAML、代码块、块公式）与已有标题不会被改动，天然幂等。
 */
function detectChapterHeadings(protectedText, cfg) {
  const lines = protectedText.split('\n');
  const numberEnabled = cfg.chapterNumberAsHeading !== false;
  const isProtectedBlock = (l) => BLOCK_TOKEN_LINE_RE.test(l);
  const isOnlyToken = (l) => /^[ \t]*(?:\uE000[BI]\d+\uE001[ \t]*)+$/.test(l);
  const isChapterLike = (l) => CHAPTER_RE.test(l) || (numberEnabled && NUMBER_DUNHAO_RE.test(l));
  const isHit = (l) => {
    if (HEADING_LINE_RE.test(l) || isProtectedBlock(l) || !l.trim()) return false;
    if (!isChapterLike(l)) return false;
    // 以句末标点结尾的行通常是正文段落，而非标题
    if (SENTENCE_PUNCT_END_RE.test(l)) return false;
    // 「第三回合」「第一节课」等是次数/课时，不是分回/分节
    if (/^[ \t]*第[^ \t]*回合/.test(l) || /^[ \t]*第[^ \t]*节课/.test(l)) return false;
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

  const out = lines.slice();
  for (const i of hits) {
    out[i] = '#'.repeat(lower) + ' ' + lines[i].trim();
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

function isChapterLikeLine(line, cfg) {
  return CHAPTER_RE.test(line) || (cfg.chapterNumberAsHeading !== false && NUMBER_DUNHAO_RE.test(line));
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
    if (name === 'stripMarkdown') return stripMarkdown(source);
    const p = protectFragments(source);
    let out = p.text;
    switch (name) {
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
  'ensureFinalNewline',
  'indentParagraphs' // 文本层缩进放最后，避免影响前面基于行首空白的空行/结构判断
];

function formatWholeText(text, settings) {
  const cfg = mergeSettings(settings);
  return withCleanLineEndings(text, (source) => {
    const p = protectFragments(source);
    let out = p.text;
    const applied = [];
    const apply = (name, fn) => {
      const next = fn(out);
      if (next !== out) applied.push(name);
      out = next;
    };
    for (const name of FORMAT_PIPELINE) {
      if (!cfg.rules[name]) continue;
      switch (name) {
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

module.exports = {
  DEFAULT_SETTINGS,
  mergeSettings,
  protectFragments,
  runRule,
  formatWholeText,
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
    normalizeIndentChars, findTableLineIndexes
  }
};

  return module.exports;
})();

const RULE_LABELS = {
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

  /** 按设置添加 / 移除状态栏按钮，无需重启 Obsidian */
  refreshStatusBar() {
    if (this.settings.showStatusBar) {
      if (this.statusBarItem) return;
      this.statusBarItem = this.addStatusBarItem();
      this.statusBarItem.addClass('format-master-status');
      this.statusBarItem.setText('中文排版');
      this.statusBarItem.setAttribute('title', '中文格式统一排版：点击一键规范化当前笔记');
      this.registerDomEvent(this.statusBarItem, 'click', () => {
        this.runWholeNoteFormat();
      });
    } else if (this.statusBarItem) {
      this.statusBarItem.remove();
      this.statusBarItem = null;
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
   * 一键整理并复制为 Word 纯文本：按当前一键规则整理，强制写入段首缩进，
   * 再去掉 Markdown 语法复制到剪贴板。不修改原笔记；有选区时只处理选区。
   */
  async formatAndCopyPlainText() {
    const editor = this.getEditor();
    if (!editor) return;

    const selection = editor.getSelection();
    const source = selection || editor.getValue();
    const settings = {
      ...this.settings,
      rules: { ...this.settings.rules, indentParagraphs: true }
    };
    const formatted = F.formatWholeText(source, settings);
    // 如果当前设置包含自动分段规则并实际执行了，同样走额度 / 软锁
    if (formatted.applied.some((name) => F.isAutoSegmentRule(name)) && !(await this.allowAutoSegment())) {
      new Notice('已取消本次整理并复制（含自动分段）');
      return;
    }
    const plain = F.runRule('stripMarkdown', formatted.text, this.settings);
    try {
      await navigator.clipboard.writeText(plain);
      new Notice((selection ? '已复制选中内容' : '已复制全文') + '为 Word 纯文本（原笔记未改动）');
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
      id: 'format-whole-note',
      name: '一键规范化当前笔记（全篇）',
      callback: () => this.runWholeNoteFormat()
    });

    this.addCommand({
      id: 'format-and-copy-word-plain-text',
      name: '一键整理并复制为 Word 纯文本（不改笔记）',
      callback: () => this.formatAndCopyPlainText()
    });

    const rules = [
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
    chapDesc.setText('把「第一回 / 第三章 / 第二节 / 第十卷」以及「一、」「1、」等行识别为下一级标题；第一个识别点之前的正文提升为上一级标题（如书名）。默认仅通过命令手动触发，开启上方「章回/序号转标题」后也会纳入一键规范化。');

    new Setting(containerEl)
      .setName('识别「一、」「1、」等数字 + 顿号行')
      .setDesc('关闭则只识别带「第」字和回/章/节等量词的行')
      .addToggle((t) => t.setValue(this.plugin.settings.chapterNumberAsHeading !== false).onChange(async (v) => {
        this.plugin.settings.chapterNumberAsHeading = v;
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
      .setName('显示状态栏「中文排版」按钮')
      .setDesc('即时生效，无需重启 Obsidian')
      .addToggle((t) => t.setValue(!!this.plugin.settings.showStatusBar).onChange(async (v) => {
        this.plugin.settings.showStatusBar = v;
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

module.exports = FormatMasterPlugin;
