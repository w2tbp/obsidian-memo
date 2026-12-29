// Memo · 灵感碎片 —— Obsidian 插件入口
import {
  App,
  Plugin,
  PluginSettingTab,
  Setting,
  WorkspaceLeaf,
  WorkspaceParent,
  WorkspaceSidedock,
} from "obsidian";
import { MemoView, MEMO_VIEW_TYPE } from "./src/view";
import {
  DEFAULT_FOLDER_PATH,
  MemoStore,
  normalizeFolderPath,
} from "./src/store";

interface MemoSettings {
  folderPath: string;
}

const DEFAULT_SETTINGS: MemoSettings = {
  folderPath: DEFAULT_FOLDER_PATH,
};

export default class MemoPlugin extends Plugin {
  settings: MemoSettings;
  store: MemoStore;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.store = new MemoStore(this.app, this.settings.folderPath);

    // 注册视图
    this.registerView(MEMO_VIEW_TYPE, (leaf) => new MemoView(leaf, this));

    // 打开管理页命令
    this.addCommand({
      id: "open-memo",
      name: "打开灵感碎片",
      callback: () => this.activateView(),
    });

    // 快速记录命令
    this.addCommand({
      id: "quick-add-memo",
      name: "快速记录灵感",
      callback: async () => {
        await this.activateView();
        const view = this.getMemoView();
        if (view) {
          view.openNewMemo();
        }
      },
    });

    // 侧边栏图标
    this.addRibbonIcon("sparkles", "打开灵感碎片", () => this.activateView());

    // Markdown 中可用 obsidian://memo-open 链接打开管理页
    this.registerObsidianProtocolHandler("memo-open", async (params) => {
      await this.activateView();
      if (params.new === "1") {
        this.getMemoView()?.openNewMemo();
      }
    });

    // Markdown 中可用 ```memo-card 代码块渲染可点击卡片
    this.registerMarkdownCodeBlockProcessor("memo-card", (source, el) => {
      const card = el.createDiv({ cls: "memo-link-card" });
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");

      const icon = card.createDiv({ cls: "memo-link-card-icon", text: "✨" });
      icon.setAttribute("aria-hidden", "true");

      const text = card.createDiv({ cls: "memo-link-card-text" });
      text.createDiv({
        cls: "memo-link-card-title",
        text: source.trim() || "灵感碎片",
      });
      text.createDiv({
        cls: "memo-link-card-desc",
        text: "点击打开灵感碎片管理页",
      });
      card.createDiv({ cls: "memo-link-card-arrow", text: "→" });

      const action = () => void this.activateView();
      card.addEventListener("click", action);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          action();
        }
      });
    });

    // 设置页
    this.addSettingTab(new MemoSettingTab(this.app, this));
  }

  onunload(): void {
    this.app.workspace.detachLeavesOfType(MEMO_VIEW_TYPE);
  }

  /** 判断 leaf 是否位于左侧或右侧边栏 */
  private isInSideDock(leaf: WorkspaceLeaf): boolean {
    const el = (leaf as unknown as { containerEl?: HTMLElement }).containerEl;
    if (el?.closest(".workspace-left, .workspace-right")) {
      return true;
    }
    let parent: WorkspaceParent | undefined = leaf.parent;
    while (parent) {
      if (parent instanceof WorkspaceSidedock) return true;
      parent = parent.parent;
    }
    return false;
  }

  getMemoView(): MemoView | null {
    const leaves = this.app.workspace.getLeavesOfType(MEMO_VIEW_TYPE);
    const leaf =
      leaves.find((item) => !this.isInSideDock(item)) ?? leaves[0] ?? null;
    return leaf ? (leaf.view as MemoView) : null;
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    const leaves = workspace.getLeavesOfType(MEMO_VIEW_TYPE);
    // 优先复用中间主区域的视图
    let leaf = leaves.find((item) => !this.isInSideDock(item)) ?? null;

    if (!leaf) {
      // 移除历史版本留在侧边栏的视图，避免重复打开
      for (const old of leaves) old.detach();
      // 在主区域新建标签页，不覆盖当前正在阅读的笔记
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: MEMO_VIEW_TYPE, active: true });
    }

    workspace.revealLeaf(leaf);
  }

  /** 目录变更后刷新所有已打开的碎片视图 */
  refreshViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(MEMO_VIEW_TYPE)) {
      if (leaf.view instanceof MemoView) void leaf.view.refresh();
    }
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.settings.folderPath =
      normalizeFolderPath(this.settings.folderPath) || DEFAULT_FOLDER_PATH;
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}

class MemoSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: MemoPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "灵感碎片设置" });

    new Setting(containerEl)
      .setName("碎片目录")
      .setDesc(
        "灵感碎片存放的目录（相对 vault 根目录），如 Memo 或 Notes/Memo；修改后新碎片立即写入新目录，已有碎片不会移动"
      )
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_FOLDER_PATH)
          .setValue(this.plugin.settings.folderPath)
          .onChange(async (value) => {
            const path = normalizeFolderPath(value);
            if (!path || path === this.plugin.settings.folderPath) return;
            this.plugin.settings.folderPath = path;
            this.plugin.store.folderPath = path;
            await this.plugin.saveSettings();
            this.plugin.refreshViews();
          })
      );

    containerEl.createEl("p", {
      text: "提示：每条碎片存为一个独立的 Markdown 文件，frontmatter 记录标签与时间，正文即碎片内容。",
      cls: "setting-item-description",
    });
  }
}
