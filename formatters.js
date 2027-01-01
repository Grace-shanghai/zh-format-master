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
