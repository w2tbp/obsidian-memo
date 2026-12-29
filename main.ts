// Memo · 灵感碎片 —— Obsidian 插件入口
import { App, Plugin, PluginSettingTab, Setting, WorkspaceLeaf } from "obsidian";
import { MemoView, MEMO_VIEW_TYPE } from "./src/view";
import { MemoStore } from "./src/store";

interface MemoSettings {
  folderPath: string;
}

const DEFAULT_SETTINGS: MemoSettings = {
  folderPath: "Memo",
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

    // 设置页
    this.addSettingTab(new MemoSettingTab(this.app, this));
  }

  onunload(): void {
    this.app.workspace.detachLeavesOfType(MEMO_VIEW_TYPE);
  }

  getMemoView(): MemoView | null {
    const leaves = this.app.workspace.getLeavesOfType(MEMO_VIEW_TYPE);
    if (leaves.length > 0) {
      return leaves[0].view as MemoView;
    }
    return null;
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = null;
    const leaves = workspace.getLeavesOfType(MEMO_VIEW_TYPE);

    if (leaves.length > 0) {
      leaf = leaves[0];
    } else {
      leaf = workspace.getRightLeaf(false);
      if (!leaf) leaf = workspace.getLeaf(false);
      await leaf.setViewState({ type: MEMO_VIEW_TYPE, active: true });
    }

    workspace.revealLeaf(leaf);
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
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
      .setDesc("灵感碎片存放的目录名（相对 vault 根目录）")
      .addText((text) =>
        text
          .setPlaceholder("Memo")
          .setValue(this.plugin.settings.folderPath)
          .onChange(async (value) => {
            const v = value.trim();
            if (v) {
              this.plugin.settings.folderPath = v;
              await this.plugin.saveSettings();
            }
          })
      );

    containerEl.createEl("p", {
      text: "提示：每条碎片存为一个独立的 Markdown 文件，frontmatter 记录标签与时间，正文即碎片内容。配合 Syncthing 同步时，插件会自动检测 .sync-conflict 冲突文件并提示处理。",
      cls: "setting-item-description",
    });
  }
}
