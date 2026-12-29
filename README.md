# Memo · 灵感碎片

一个纯本地的 Obsidian 灵感碎片插件：把闪念快速记进 vault，按月份归档为可直接阅读的 Markdown 文件。

## 特性

- **纯本地**：数据就存在你的 vault 里，每条碎片一个 Markdown 文件，不依赖任何云服务。
- **透明可读**：frontmatter 记录标签与时间，正文即碎片内容，用任何编辑器都能直接查看。
- **管理页**：主编辑区打开的类 dashboard 视图——顶部紧凑统计（碎片总数 / 标签数 / 今日新增），搜索框 + 标签筛选，碎片以卡片列表展示。
- **页面内编辑**：点击「记一条」或任意碎片，在列表上方展开编辑面板，无需弹窗。
- **转为笔记**：编辑碎片时可直接转为独立笔记，通过文件夹选择器选定目标文件夹并填写文件名，转换后删除原碎片。
- **从笔记进入**：在任意 Markdown 笔记中放一个链接或卡片，点击即可打开管理页。
- **快速记录**：命令面板「快速记录灵感」一键展开记录面板。

## 从 Markdown 笔记进入管理页

在任意笔记的阅读视图中，以下两种方式都可以直接打开灵感碎片管理页（打开在主编辑区的新标签页，不会替换当前笔记）：

- 链接：`[打开灵感碎片](obsidian://memo-open)`；加 `?new=1` 可在打开后直接弹出记录窗口：`[记一条灵感](obsidian://memo-open?new=1)`。
- 卡片（代码块，内容可自定义标题）：

````markdown
```memo-card
我的灵感碎片
```
````

## 数据存储

每条灵感碎片是一个独立的 Markdown 文件，按创建月份存放在 `<碎片目录>/YYYY-MM/` 下（碎片目录默认 `<vault>/Memo/`，可在插件设置中改为 vault 内任意目录如 `Notes/Memo`；修改后新碎片立即写入新目录，已有碎片不会移动）：

```markdown
---
tags:
  - 灵感
  - 写作
createdAt: 2026-12-29T08:00:00.000Z
updatedAt: 2026-12-29T08:00:00.000Z
---

此刻的想法…
```

- **文件名** = `MEMO-YYYY-MM-DD-<短id>.md`，带日期便于辨认，短 id 避免重名。
- **frontmatter** 保存 `tags`（标签）、`createdAt` / `updatedAt`（UTC 时间）。
- **正文** = 碎片内容，≤5000 字，标签 ≤8 个、每个 ≤16 字。

## 开发与部署

```bash
npm install
npm run dev      # 开发模式（watch）
npm run build    # 生产构建
npm run deploy -- <vault>/.obsidian/plugins/obsidian-memo   # 构建并复制 main.js、manifest.json、styles.css 到插件目录
```

可在 `deploy.mjs` 顶部的 `TARGET_DIR` 填写默认插件目录，之后直接运行 `npm run deploy`。

## 安装

1. `npm install`
2. `npm run deploy -- <vault>/.obsidian/plugins/obsidian-memo`
3. 在 Obsidian 设置 → 第三方插件中启用「Memo · 灵感碎片」。
