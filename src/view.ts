// 主视图：灵感碎片管理页（dashboard 风格，借鉴 Note Pulse）
import {
  ItemView,
  Notice,
  WorkspaceLeaf,
  Modal,
  App,
  Setting,
} from "obsidian";
import type MemoPlugin from "../main";
import { MemoStore } from "./store";
import { Memo } from "./types";
import { formatDate, relativeTime } from "./util";

export const MEMO_VIEW_TYPE = "memo-view";

export class MemoView extends ItemView {
  private store: MemoStore;
  private searchQuery = "";
  private activeTag: string | null = null;
  private memos: Memo[] = [];

  constructor(leaf: WorkspaceLeaf, private plugin: MemoPlugin) {
    super(leaf);
    this.store = new MemoStore(this.app, plugin.settings.folderPath);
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
    await this.refresh();
  }

  async onClose(): Promise<void> {
    // 清理
  }

  /** 重新加载数据并渲染 */
  async refresh(): Promise<void> {
    this.memos = await this.store.list();
    this.render();
  }

  /** 打开新建弹窗（供命令调用） */
  openNewMemo(): void {
    new MemoEditModal(this.app, this.store, null, () => this.refresh()).open();
  }

  private render(): void {
    const container = this.contentEl;
    container.empty();
    container.addClass("memo-view");

    // 统计卡片
    this.renderStats(container);

    // 冲突提示
    this.renderConflictBanner(container);

    // 工具栏
    this.renderToolbar(container);

    // 列表
    this.renderList(container);

    // 底部操作
    this.renderFooter(container);
  }

  private renderStats(container: HTMLElement): void {
    const total = this.memos.length;
    const tags = new Set<string>();
    const today = new Date().toISOString().slice(0, 10);
    let todayCount = 0;
    for (const m of this.memos) {
      m.tags.forEach((t) => tags.add(t));
      if (m.createdAt.slice(0, 10) === today) todayCount++;
    }

    const stats = container.createDiv({ cls: "memo-stats" });

    const card = (value: string, label: string, accent = false) => {
      const el = stats.createDiv({ cls: "memo-stat-card" + (accent ? " accent" : "") });
      el.createDiv({ cls: "memo-stat-value", text: value });
      el.createDiv({ cls: "memo-stat-label", text: label });
      return el;
    };

    card(String(total), "碎片总数", true);
    card(String(tags.size), "标签数量");
    card(String(todayCount), "今日新增");
  }

  private async renderConflictBanner(container: HTMLElement): Promise<void> {
    const conflicts = await this.store.findConflicts();
    if (conflicts.length === 0) return;

    const banner = container.createDiv({ cls: "memo-conflict-banner" });
    banner.createSpan({ text: "⚠" });
    banner.createSpan({
      text: `检测到 ${conflicts.length} 个同步冲突文件，点击查看并处理`,
    });
    banner.addEventListener("click", () => {
      new ConflictModal(this.app, this.store, conflicts, () => this.refresh()).open();
    });
  }

  private renderToolbar(container: HTMLElement): void {
    const toolbar = container.createDiv({ cls: "memo-toolbar" });

    // 搜索框
    const search = toolbar.createDiv({ cls: "memo-search" });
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

    // 标签筛选
    const tagWrap = toolbar.createDiv({ cls: "memo-tag-filter" });
    const counts = new Map<string, number>();
    for (const m of this.memos) {
      for (const t of m.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    }

    // 「全部」chip
    const allChip = tagWrap.createDiv({ cls: "memo-tag-chip" + (this.activeTag === null ? " active" : "") });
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
    if (items.length === 0) {
      const empty = list.createDiv({ cls: "memo-empty" });
      empty.createDiv({ text: "✨ 还没有灵感碎片" });
      empty.createDiv({
        text: this.memos.length === 0
          ? "点击下方「记一条」开始，或使用命令面板的「记录灵感」"
          : "没有匹配的碎片",
      });
      return;
    }

    for (const memo of items) {
      const item = list.createDiv({ cls: "memo-item" });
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

      item.addEventListener("click", () => {
        new MemoEditModal(this.app, this.store, memo, () => this.refresh()).open();
      });
    }
  }

  private renderFooter(container: HTMLElement): void {
    const footer = container.createDiv({ cls: "memo-footer" });
    const addBtn = footer.createEl("button", { text: "记一条" });
    addBtn.addClass("mod-cta");
    addBtn.addEventListener("click", () => {
      new MemoEditModal(this.app, this.store, null, () => this.refresh()).open();
    });

    const randomBtn = footer.createEl("button", { text: "随机一条" });
    randomBtn.addEventListener("click", async () => {
      const memo = await this.store.random();
      if (!memo) {
        new Notice("还没有灵感碎片");
        return;
      }
      new MemoEditModal(this.app, this.store, memo, () => this.refresh()).open();
    });
  }
}

/** 编辑/新建弹窗 */
class MemoEditModal extends Modal {
  private content: string;
  private tags: string[];

  constructor(
    app: App,
    private store: MemoStore,
    private memo: Memo | null,
    private onSaved: () => void
  ) {
    super(app);
    this.content = memo?.content ?? "";
    this.tags = memo ? [...memo.tags] : [];
  }

  onOpen(): void {
    const { contentEl, titleEl } = this;
    titleEl.setText(this.memo ? "编辑灵感碎片" : "记录灵感");

    const editor = contentEl.createDiv({ cls: "memo-editor" });

    // 正文
    new Setting(editor).setName("正文").setDesc("把闪念写下来");
    const textarea = editor.createEl("textarea", {
      placeholder: "此刻的想法…",
    });
    textarea.value = this.content;
    textarea.style.minHeight = "140px";

    // 标签
    const tagRow = editor.createDiv({ cls: "memo-editor-tags" });
    let tagInput: HTMLInputElement | null = null;
    const renderTags = () => {
      tagRow.empty();
      for (const t of this.tags) {
        const chip = tagRow.createDiv({ cls: "memo-editor-tag" });
        chip.createSpan({ text: t });
        const remove = chip.createSpan({ cls: "remove", text: "×" });
        remove.addEventListener("click", () => {
          this.tags = this.tags.filter((x) => x !== t);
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
          const v = input.value.trim();
          if (v && !this.tags.includes(v)) {
            this.tags.push(v);
            renderTags();
          }
        } else if (e.key === "Backspace" && input.value === "" && this.tags.length) {
          this.tags.pop();
          renderTags();
        }
      });
    };
    renderTags();

    // 元信息
    if (this.memo) {
      const meta = editor.createDiv({ cls: "memo-editor-meta" });
      meta.setText(
        `创建于 ${formatDate(this.memo.createdAt)} · 更新于 ${formatDate(this.memo.updatedAt)}`
      );
    }

    // 按钮
    const buttons = contentEl.createDiv({ cls: "modal-button-container" });
    if (this.memo) {
      const delBtn = buttons.createEl("button", { text: "删除" });
      delBtn.addClass("mod-warning");
      delBtn.style.marginRight = "auto";
      delBtn.addEventListener("click", async () => {
        await this.store.delete(this.memo!.id);
        new Notice("已删除");
        this.onSaved();
        this.close();
      });
    }

    const cancelBtn = buttons.createEl("button", { text: "取消" });
    cancelBtn.addEventListener("click", () => this.close());

    const saveBtn = buttons.createEl("button", { text: "保存" });
    saveBtn.addClass("mod-cta");
    saveBtn.addEventListener("click", async () => {
      this.content = textarea.value;
      try {
        if (this.memo) {
          await this.store.update(this.memo.id, this.content, this.tags);
          new Notice("已更新");
        } else {
          await this.store.create(this.content, this.tags);
          new Notice("已记录");
        }
        this.onSaved();
        this.close();
      } catch (err) {
        new Notice((err as Error).message);
      }
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** 冲突文件处理弹窗 */
class ConflictModal extends Modal {
  constructor(
    app: App,
    private store: MemoStore,
    private conflicts: { path: string; basePath: string; memo: Memo | null }[],
    private onResolved: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, titleEl } = this;
    titleEl.setText("同步冲突处理");
    contentEl.createEl("p", {
      text: "Syncthing 同步产生了以下冲突文件。请选择保留哪个版本，或打开文件手动合并。",
      cls: "memo-conflict-desc",
    });

    for (const c of this.conflicts) {
      const row = contentEl.createDiv({ cls: "memo-conflict-row" });
      const name = row.createDiv({ cls: "memo-conflict-name" });
      name.setText(c.path.split("/").pop() ?? c.path);
      if (c.memo) {
        row.createDiv({
          cls: "memo-conflict-preview",
          text: c.memo.content.slice(0, 80) + (c.memo.content.length > 80 ? "…" : ""),
        });
      } else {
        row.createDiv({ cls: "memo-conflict-preview", text: "（无法解析，请手动处理）" });
      }

      const actions = row.createDiv({ cls: "memo-conflict-actions" });
      const keepBtn = actions.createEl("button", { text: "保留此版本" });
      keepBtn.addEventListener("click", async () => {
        if (!c.memo) {
          new Notice("该文件无法解析，请手动处理");
          return;
        }
        await this.store.delete(c.memo.id).catch(() => {});
        await this.store.create(c.memo.content, c.memo.tags);
        new Notice("已保留冲突版本");
        this.onResolved();
        this.close();
      });
      const openBtn = actions.createEl("button", { text: "打开文件" });
      openBtn.addEventListener("click", () => {
        const file = this.app.vault.getAbstractFileByPath(c.path);
        if (file) this.app.workspace.getLeaf().openFile(file as any);
      });
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
