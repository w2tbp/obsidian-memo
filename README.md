# Memo · 灵感碎片

把「灵感碎片」搬进 Obsidian。来自 [cliff 创作工作台](https://github.com/w2tbp/cliff) 的闪念记录能力，现在作为一个纯本地 Obsidian 插件独立存在。

## 特性

- **纯本地**：数据就存在你的 vault 里，每条碎片一个 Markdown 文件，不依赖任何云服务。
- **透明可读**：frontmatter 记录标签与时间，正文即碎片内容，用任何编辑器都能直接查看。
- **管理页**：类 dashboard 的侧边栏视图——顶部统计卡片（碎片总数 / 标签数 / 今日新增），下方搜索框 + 标签筛选，碎片以卡片列表展示。
- **快速记录**：命令面板「快速记录灵感」一键弹窗记录。
- **Syncthing 友好**：自动检测 `.sync-conflict` 冲突文件并提示处理。

## 数据存储

每条灵感碎片是一个独立的 Markdown 文件，存放在 `<vault>/Memo/` 目录下（可在设置中修改）：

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

- **文件名** = 碎片的 UUID，从根源上避免同名冲突。
- **frontmatter** 保存 `tags`（标签）、`createdAt` / `updatedAt`（UTC 时间）。
- **正文** = 碎片内容，≤5000 字，标签 ≤8 个、每个 ≤16 字（与原项目约束一致）。

## Syncthing 同步与冲突处理

用 Syncthing 同步 vault 时，多端同时编辑可能产生 `.sync-conflict` 文件。插件会：

1. 在管理页顶部显示冲突提示条。
2. 点击后可查看每个冲突文件，选择「保留此版本」或「打开文件」手动合并。

由于每条碎片用 UUID 命名，正常情况下的同名冲突几乎不会发生；冲突处理更多是兜底保障。

## 开发

```bash
npm install
npm run dev      # 开发模式（watch）
npm run build    # 生产构建
```

构建产物为 `main.js`。将 `manifest.json`、`main.js`、`styles.css` 放到 vault 的 `.obsidian/plugins/obsidian-memo/` 目录即可加载。

## 安装

1. 下载本仓库，`npm install && npm run build`。
2. 在 vault 的 `.obsidian/plugins/` 下新建 `obsidian-memo/` 文件夹。
3. 将 `manifest.json`、`main.js`、`styles.css` 复制进去。
4. 在 Obsidian 设置 → 第三方插件中启用「Memo · 灵感碎片」。

## 从 cliff 迁移现有碎片

原项目 `cliff` 的灵感碎片存在 PostgreSQL 的 `inspirations` 表中。如需迁移，可导出数据后按上述 Markdown 格式写入 `Memo/` 目录，插件会自动识别。字段对应关系：

| cliff 字段 | 插件存储 |
| --- | --- |
| `id` | 文件名（UUID） |
| `content` | 正文 |
| `tags` | frontmatter `tags` |
| `createdAt` / `updatedAt` | frontmatter 同名字段 |
