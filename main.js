/*
 * main.js —— 中文格式统一排版（zh-format-master）Obsidian 插件入口
 *
 * 零构建依赖：CommonJS 直接由 Obsidian 加载，require('./formatters.js')。
 */

'use strict';

const { Plugin, PluginSettingTab, Setting, Notice, MarkdownView, Modal } = require('obsidian');
const F = require('./formatters.js');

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
