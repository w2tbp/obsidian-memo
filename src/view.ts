// 主视图：灵感碎片管理页
import {
  ItemView,
  Notice,
  WorkspaceLeaf,
  Modal,
  App,
  Setting,
  FuzzySuggestModal,
  TAbstractFile,
  TFolder,
} from "obsidian";
import type MemoPlugin from "../main";
import { MemoStore } from "./store";
import { Memo } from "./types";
import {
  formatDate,
  localDateKey,
  normalizeInput,
  normalizeTag,
  nowUtc,
  relativeTime,
} from "./util";

export const MEMO_VIEW_TYPE = "memo-view";

export class MemoView extends ItemView {
  private searchQuery = "";
  private activeTag: string | null = null;
  private memos: Memo[] = [];

  // 顶部内联编辑面板状态
  private editorOpen = false;
  private editing: Memo | null = null;
  private draftContent = "";
  private draftTags: string[] = [];

  // 外部文件变化触发的自动刷新
  private refreshTimer: number | null = null;
  private refreshPending = false;

  constructor(leaf: WorkspaceLeaf, private plugin: MemoPlugin) {
    super(leaf);
  }

  private get store(): MemoStore {
    return this.plugin.store;
  }

  getViewType(): string {
    return MEMO_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "灵感碎片";
  }

  getIcon(): string {
    return "sparkles";
  }

  async onOpen(): Promise<void> {
    const onVaultChange = (file: TAbstractFile, oldPath?: string) => {
      if (
        this.store.isMemoPath(file.path) ||
        (oldPath && this.store.isMemoPath(oldPath))
      ) {
        this.scheduleRefresh();
      }
    };
    this.registerEvent(this.app.vault.on("create", onVaultChange));
    this.registerEvent(this.app.vault.on("modify", onVaultChange));
    this.registerEvent(this.app.vault.on("delete", onVaultChange));
    this.registerEvent(this.app.vault.on("rename", onVaultChange));
    await this.refresh();
  }

  async onClose(): Promise<void> {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) return;
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      if (this.editorOpen) {
        this.refreshPending = true;
      } else {
        void this.refresh();
      }
    }, 250);
  }

  /** 重新加载数据并渲染 */
  async refresh(): Promise<void> {
    this.refreshPending = false;
    this.memos = await this.store.list();
    this.render();
  }

  /** 打开顶部面板新建碎片（供命令/链接调用） */
  openNewMemo(): void {
    this.editorOpen = true;
    this.editing = null;
    this.draftContent = "";
    this.draftTags = [];
    this.render();
  }

  private openEditor(memo: Memo): void {
    this.editorOpen = true;
    this.editing = memo;
    this.draftContent = memo.content;
    this.draftTags = [...memo.tags];
    this.render();
  }

  private closeEditor(): void {
    this.editorOpen = false;
    this.editing = null;
    this.draftContent = "";
    this.draftTags = [];
  }

  private render(): void {
    const container = this.contentEl;
    container.empty();
    container.addClass("memo-view");
    const wrap = container.createDiv({ cls: "memo-container" });

    this.renderStats(wrap);
    this.renderToolbar(wrap);
    if (this.editorOpen) this.renderEditor(wrap);
    this.renderList(wrap);
  }

  private renderStats(container: HTMLElement): void {
    const total = this.memos.length;
    const tags = new Set<string>();
    const today = localDateKey(new Date());
    let todayCount = 0;
    for (const m of this.memos) {
      m.tags.forEach((t) => tags.add(t));
      if (localDateKey(new Date(m.createdAt)) === today) todayCount++;
    }

    const stats = container.createDiv({ cls: "memo-stats" });
    const card = (value: number, label: string, accent = false) => {
      const el = stats.createDiv({ cls: "memo-stat-card" + (accent ? " accent" : "") });
      el.createDiv({ cls: "memo-stat-value", text: String(value) });
      el.createDiv({ cls: "memo-stat-label", text: label });
    };

    card(total, "碎片总数", true);
    card(tags.size, "标签数量");
    card(todayCount, "今日新增");
  }

  private renderToolbar(container: HTMLElement): void {
    const toolbar = container.createDiv({ cls: "memo-toolbar" });

    const row = toolbar.createDiv({ cls: "memo-toolbar-row" });
    const search = row.createDiv({ cls: "memo-search" });
    const searchInput = search.createEl("input", {
      type: "search",
      placeholder: "搜索灵感碎片…",
      value: this.searchQuery,
    });
    searchInput.addClass("memo-search-input");
    searchInput.addEventListener("input", (e) => {
      this.searchQuery = (e.target as HTMLInputElement).value;
      this.renderListOnly();
    });

    const addBtn = row.createEl("button", { text: "记一条" });
    addBtn.addClass("mod-cta", "memo-add-btn");
    addBtn.addEventListener("click", () => this.openNewMemo());

    // 标签筛选
    const tagWrap = toolbar.createDiv({ cls: "memo-tag-filter" });
    const counts = new Map<string, number>();
    for (const m of this.memos) {
      for (const t of m.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    }

    const allChip = tagWrap.createDiv({
      cls: "memo-tag-chip" + (this.activeTag === null ? " active" : ""),
    });
    allChip.setText(`全部 ${this.memos.length}`);
    allChip.addEventListener("click", () => {
      this.activeTag = null;
      this.render();
    });

    for (const [tag, count] of [...counts.entries()].sort()) {
      const chip = tagWrap.createDiv({
        cls: "memo-tag-chip" + (this.activeTag === tag ? " active" : ""),
      });
      chip.setText(`${tag} ${count}`);
      chip.addEventListener("click", () => {
        this.activeTag = tag;
        this.render();
      });
    }
  }

  private renderEditor(container: HTMLElement): void {
    const panel = container.createDiv({ cls: "memo-editor-panel" });
    const editor = panel.createDiv({ cls: "memo-editor" });
    editor.createDiv({
      cls: "memo-editor-title",
      text: this.editing ? "编辑灵感碎片" : "记录灵感",
    });

    const textarea = editor.createEl("textarea", {
      placeholder: "此刻的想法…",
    });
    textarea.value = this.draftContent;
    textarea.addEventListener("input", () => {
      this.draftContent = textarea.value;
    });

    const tagRow = editor.createDiv({ cls: "memo-editor-tags" });
    let tagInput: HTMLInputElement | null = null;
    const renderTags = () => {
      tagRow.empty();
      for (const t of this.draftTags) {
        const chip = tagRow.createDiv({ cls: "memo-editor-tag" });
        chip.createSpan({ text: t });
        const remove = chip.createSpan({ cls: "remove", text: "×" });
        remove.addEventListener("click", () => {
          this.draftTags = this.draftTags.filter((x) => x !== t);
          renderTags();
          tagInput?.focus();
        });
      }
      const input = tagRow.createEl("input", {
        type: "text",
        placeholder: "添加标签，回车确认",
      });
      input.addClass("memo-editor-tag-input");
      tagInput = input;
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === ",") {
          e.preventDefault();
          const v = normalizeTag(input.value);
          if (v && !this.draftTags.includes(v)) {
            this.draftTags.push(v);
            renderTags();
          }
        } else if (e.key === "Backspace" && input.value === "" && this.draftTags.length) {
          this.draftTags.pop();
          renderTags();
        }
      });
    };
    renderTags();

    if (this.editing) {
      const meta = editor.createDiv({ cls: "memo-editor-meta" });
      meta.setText(
        `创建于 ${formatDate(this.editing.createdAt)} · 更新于 ${formatDate(this.editing.updatedAt)}`
      );
    }

    const actions = editor.createDiv({ cls: "memo-editor-actions" });
    if (this.editing) {
      const delBtn = actions.createEl("button", { text: "删除" });
      delBtn.addClass("memo-btn-danger");
      delBtn.addEventListener("click", () => void this.deleteEditing());

      const noteBtn = actions.createEl("button", { text: "转为笔记" });
      noteBtn.addEventListener("click", () => this.openConvertModal());
    }

    const right = actions.createDiv({ cls: "memo-editor-right" });
    const cancelBtn = right.createEl("button", { text: "取消" });
    cancelBtn.addEventListener("click", () => {
      this.closeEditor();
      if (this.refreshPending) void this.refresh();
      else this.render();
    });
    const saveBtn = right.createEl("button", { text: "保存" });
    saveBtn.addClass("mod-cta");
    saveBtn.addEventListener("click", () => void this.saveEditor());

    if (!this.editing) textarea.focus();
  }

  private async saveEditor(): Promise<void> {
    try {
      if (this.editing) {
        await this.store.update(this.editing.id, this.draftContent, this.draftTags);
        new Notice("已更新");
      } else {
        await this.store.create(this.draftContent, this.draftTags);
        new Notice("已记录");
      }
      this.closeEditor();
      await this.refresh();
    } catch (err) {
      new Notice((err as Error).message);
    }
  }

  private async deleteEditing(): Promise<void> {
    if (!this.editing) return;
    try {
      await this.store.delete(this.editing.id);
      new Notice("已删除");
      this.closeEditor();
      await this.refresh();
    } catch (err) {
      new Notice((err as Error).message);
    }
  }

  private openConvertModal(): void {
    const memo = this.editing;
    if (!memo) return;
    new ConvertNoteModal(this.app, memo, this.draftContent, (folder, name) =>
      this.convertToNote(memo, folder, name)
    ).open();
  }

  private async convertToNote(
    memo: Memo,
    folder: string,
    name: string
  ): Promise<void> {
    try {
      const { content, tags } = normalizeInput(this.draftContent, this.draftTags);
      const note: Memo = {
        id: memo.id,
        content,
        tags,
        createdAt: memo.createdAt,
        updatedAt: nowUtc(),
      };
      const file = await this.store.createNote(note, folder, name);
      new Notice(`已转为笔记：${file.path}`);
      this.closeEditor();
      await this.refresh();
      await this.app.workspace.getLeaf("tab").openFile(file);
    } catch (err) {
      new Notice((err as Error).message);
    }
  }

  private filteredMemos(): Memo[] {
    let result = this.memos;
    if (this.activeTag !== null) {
      result = result.filter((m) => m.tags.includes(this.activeTag!));
    }
    const q = this.searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (m) =>
          m.content.toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return result;
  }

  private renderList(container: HTMLElement): void {
    const list = container.createDiv({ cls: "memo-list" });
    list.dataset.memoList = "true";
    this.renderListItems(list);
  }

  private renderListOnly(): void {
    const list = this.contentEl.querySelector<HTMLElement>("[data-memo-list]");
    if (!list) return;
    list.empty();
    this.renderListItems(list);
  }

  private renderListItems(list: HTMLElement): void {
    const items = this.filteredMemos();
    list.createDiv({ cls: "memo-list-header", text: `碎片列表 · ${items.length}` });
    if (items.length === 0) {
      const empty = list.createDiv({ cls: "memo-empty" });
      empty.createDiv({ text: "✨ 还没有灵感碎片" });
      empty.createDiv({
        text: this.memos.length === 0
          ? "点击上方「记一条」开始，或使用命令面板的「快速记录灵感」"
          : "没有匹配的碎片",
      });
      return;
    }

    for (const memo of items) {
      const item = list.createDiv({
        cls: "memo-item" + (this.editing?.id === memo.id ? " active" : ""),
      });
      item.createDiv({ cls: "memo-item-content", text: memo.content });

      const meta = item.createDiv({ cls: "memo-item-meta" });
      const tags = meta.createDiv({ cls: "memo-item-tags" });
      for (const t of memo.tags) {
        tags.createDiv({ cls: "memo-item-tag", text: `#${t}` });
      }
      meta.createDiv({
        cls: "memo-item-time",
        text: relativeTime(memo.updatedAt),
      });

      item.addEventListener("click", () => this.openEditor(memo));
    }
  }
}

/** 转为笔记弹窗：选择目标文件夹与文件名 */
class ConvertNoteModal extends Modal {
  private folder = "Notes";
  private name: string;
  private folderSetting!: Setting;

  constructor(
    app: App,
    memo: Memo,
    content: string,
    private onSubmit: (folder: string, name: string) => void
  ) {
    super(app);
    const firstLine = content.split(/\r?\n/).find((l) => l.trim()) ?? "";
    this.name = firstLine.trim().slice(0, 40) || `灵感 ${formatDate(memo.createdAt)}`;
  }

  onOpen(): void {
    const { contentEl, titleEl } = this;
    titleEl.setText("转为笔记");

    this.folderSetting = new Setting(contentEl)
      .setName("目标文件夹")
      .setDesc(this.folderLabel())
      .addButton((btn) =>
        btn.setButtonText("选择文件夹").onClick(() => this.pickFolder())
      );

    new Setting(contentEl)
      .setName("文件名")
      .setDesc("无需 .md 后缀，重名时自动加序号")
      .addText((text) =>
        text
          .setPlaceholder("笔记标题")
          .setValue(this.name)
          .onChange((v) => {
            this.name = v;
          })
      );

    const buttons = contentEl.createDiv({ cls: "modal-button-container" });
    const cancelBtn = buttons.createEl("button", { text: "取消" });
    cancelBtn.addEventListener("click", () => this.close());
    const okBtn = buttons.createEl("button", { text: "转换" });
    okBtn.addClass("mod-cta");
    okBtn.addEventListener("click", () => {
      this.onSubmit(this.folder, this.name);
      this.close();
    });

    contentEl.querySelector<HTMLInputElement>("input")?.focus();
  }

  private folderLabel(): string {
    return `当前：${this.folder || "Vault 根目录"}`;
  }

  private pickFolder(): void {
    new FolderPickerModal(this.app, (folder) => {
      this.folder = folder === this.app.vault.getRoot() ? "" : folder.path;
      this.folderSetting.setDesc(this.folderLabel());
    }).open();
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** 文件夹选择器 */
class FolderPickerModal extends FuzzySuggestModal<TFolder> {
  constructor(app: App, private onPick: (folder: TFolder) => void) {
    super(app);
    this.setPlaceholder("选择笔记存放的文件夹…");
  }

  getItems(): TFolder[] {
    const root = this.app.vault.getRoot();
    const folders = this.app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && f !== root);
    folders.sort((a, b) => a.path.localeCompare(b.path));
    return [root, ...folders];
  }

  getItemText(folder: TFolder): string {
    return folder === this.app.vault.getRoot() ? "Vault 根目录" : folder.path;
  }

  onChooseItem(folder: TFolder): void {
    this.onPick(folder);
  }
}
