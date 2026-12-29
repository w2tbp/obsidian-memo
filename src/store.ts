// 数据层：灵感碎片的存储与查询
// 每条碎片一个 .md 文件，frontmatter 存 tags/时间，正文存 content
import {
  App,
  normalizePath,
  TFile,
  TFolder,
  Vault,
} from "obsidian";
import {
  ConflictFile,
  Memo,
  ParsedMemoFile,
} from "./types";
import { generateUuid, nowUtc, normalizeInput } from "./util";

/** Syncthing 冲突文件的后缀标记 */
const CONFLICT_MARKER = ".sync-conflict";

/** 本插件写入的 frontmatter 键 */
const FRONTMATTER_KEYS = ["tags", "createdAt", "updatedAt"];

export class MemoStore {
  private vault: Vault;
  private _folderPath: string;

  constructor(private app: App, folderPath = "Memo") {
    this.vault = app.vault;
    this._folderPath = folderPath || "Memo";
  }

  /** 碎片目录，默认 <vault>/Memo；可通过设置修改 */
  get folderPath(): string {
    return this._folderPath;
  }

  set folderPath(value: string) {
    this._folderPath = value || "Memo";
  }

  /** 确保碎片目录存在 */
  async ensureFolder(): Promise<TFolder> {
    const path = this.folderPath;
    const existing = this.vault.getAbstractFileByPath(path);
    if (existing instanceof TFolder) return existing;
    await this.vault.createFolder(path);
    return this.vault.getAbstractFileByPath(path) as TFolder;
  }

  /** 列出所有碎片（已解析，按 updatedAt 倒序） */
  async list(): Promise<Memo[]> {
    const folder = this.vault.getAbstractFileByPath(this.folderPath);
    if (!(folder instanceof TFolder)) return [];
    const memos: Memo[] = [];
    for (const child of folder.children) {
      if (!(child instanceof TFile)) continue;
      if (!child.name.endsWith(".md")) continue;
      if (child.name.includes(CONFLICT_MARKER)) continue; // 冲突文件不进列表
      const parsed = await this.parseFile(child);
      if (parsed) memos.push(parsed.memo);
    }
    memos.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return memos;
  }

  /** 解析单个文件为 memo；非本插件文件返回 null */
  async parseFile(file: TFile): Promise<ParsedMemoFile | null> {
    return parseMemoFile(this.app, file);
  }

  /** 创建一条碎片，返回其 memo 与文件 */
  async create(
    content: string,
    tags: string[]
  ): Promise<{ memo: Memo; file: TFile }> {
    const { content: c, tags: t } = normalizeInput(content, tags);
    const id = generateUuid();
    const ts = nowUtc();
    const memo: Memo = { id, content: c, tags: t, createdAt: ts, updatedAt: ts };
    const file = await this.writeMemoFile(memo, true);
    return { memo, file };
  }

  /** 更新一条碎片（按 id 查找文件） */
  async update(
    id: string,
    content: string,
    tags: string[]
  ): Promise<{ memo: Memo; file: TFile }> {
    const existing = await this.findFile(id);
    if (!existing) throw new Error("这条灵感碎片不存在");
    const current = await this.parseFile(existing);
    if (!current) throw new Error("无法解析这条灵感碎片");

    const { content: c, tags: t } = normalizeInput(content, tags);
    const memo: Memo = {
      id,
      content: c,
      tags: t,
      createdAt: current.memo.createdAt,
      updatedAt: nowUtc(),
    };
    const file = await this.writeMemoFile(memo, false, current.extraFrontmatter);
    return { memo, file };
  }

  /** 删除一条碎片 */
  async delete(id: string): Promise<void> {
    const file = await this.findFile(id);
    if (!file) throw new Error("这条灵感碎片不存在");
    await this.vault.delete(file);
  }

  /** 随机取一条；没有则返回 null */
  async random(): Promise<Memo | null> {
    const memos = await this.list();
    if (memos.length === 0) return null;
    return memos[Math.floor(Math.random() * memos.length)];
  }

  /** 按 id 查找文件 */
  async findFile(id: string): Promise<TFile | null> {
    const folder = this.vault.getAbstractFileByPath(this.folderPath);
    if (!(folder instanceof TFolder)) return null;
    const target = `${id}.md`;
    for (const child of folder.children) {
      if (child instanceof TFile && child.name === target) return child;
    }
    return null;
  }

  /** 检测目录下的同步冲突文件 */
  async findConflicts(): Promise<ConflictFile[]> {
    const folder = this.vault.getAbstractFileByPath(this.folderPath);
    if (!(folder instanceof TFolder)) return [];
    const conflicts: ConflictFile[] = [];
    for (const child of folder.children) {
      if (!(child instanceof TFile)) continue;
      if (!child.name.includes(CONFLICT_MARKER)) continue;
      const baseName = child.name.split(CONFLICT_MARKER)[0];
      const parsed = await this.parseFile(child);
      conflicts.push({
        path: child.path,
        basePath: `${this.folderPath}/${baseName}`,
        memo: parsed ? parsed.memo : null,
      });
    }
    return conflicts;
  }

  /** 把 memo 写入文件（返回文件对象） */
  private async writeMemoFile(
    memo: Memo,
    isNew: boolean,
    extraFrontmatter: Record<string, unknown> = {}
  ): Promise<TFile> {
    await this.ensureFolder();
    const path = normalizePath(`${this.folderPath}/${memo.id}.md`);
    const content = serializeMemo(memo, extraFrontmatter);
    const existing = this.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) {
      await this.vault.modify(existing, content);
      return existing;
    }
    if (isNew) {
      return await this.vault.create(path, content);
    }
    throw new Error("目标文件不存在，无法更新");
  }

  /** 列出所有已使用的标签及其出现次数 */
  async listTags(): Promise<Map<string, number>> {
    const memos = await this.list();
    const counts = new Map<string, number>();
    for (const m of memos) {
      for (const t of m.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return counts;
  }
}

/** 序列化 memo 为 markdown 文本（frontmatter + 正文） */
export function serializeMemo(
  memo: Memo,
  extraFrontmatter: Record<string, unknown> = {}
): string {
  const lines: string[] = ["---"];
  if (memo.tags.length > 0) {
    lines.push(`tags:`);
    for (const t of memo.tags) lines.push(`  - ${quoteYaml(t)}`);
  } else {
    lines.push(`tags: []`);
  }
  lines.push(`createdAt: ${quoteYaml(memo.createdAt)}`);
  lines.push(`updatedAt: ${quoteYaml(memo.updatedAt)}`);
  for (const [k, v] of Object.entries(extraFrontmatter)) {
    if (FRONTMATTER_KEYS.includes(k)) continue;
    lines.push(`${k}: ${yamlValue(v)}`);
  }
  lines.push("---");
  lines.push("");
  lines.push(memo.content);
  return lines.join("\n") + "\n";
}

/** 解析 markdown 文件为 memo；无合法结构时返回 null */
export async function parseMemoFile(
  app: App,
  file: TFile
): Promise<ParsedMemoFile | null> {
  const raw = await app.vault.read(file);
  return parseMemoContent(raw, file.basename);
}

/** 从原始 markdown 文本解析 memo；id 优先取文件名 */
export function parseMemoContent(
  raw: string,
  fileBaseName?: string
): ParsedMemoFile | null {
  const meta = extractFrontmatter(raw);
  if (!meta) return null;

  const fm = meta.frontmatter as Record<string, unknown>;
  const extra: Record<string, unknown> = {};

  // 提取并清理本插件字段
  let tags: string[] = [];
  if (Array.isArray(fm.tags)) {
    tags = fm.tags.filter((t): t is string => typeof t === "string");
  }
  const createdAt = typeof fm.createdAt === "string" ? fm.createdAt : "";
  const updatedAt = typeof fm.updatedAt === "string" ? fm.updatedAt : "";

  for (const [k, v] of Object.entries(fm)) {
    if (!FRONTMATTER_KEYS.includes(k)) extra[k] = v;
  }

  // 完全无内容且无时间戳/标签时视为无关文件
  if (!createdAt && !updatedAt && tags.length === 0 && meta.content.trim() === "") {
    return null;
  }

  const content = meta.content.replace(/\s+$/, "");
  const id = fileBaseName ?? (typeof fm.id === "string" ? fm.id : generateUuid());
  const memo: Memo = {
    id,
    content,
    tags,
    createdAt: createdAt || updatedAt || "",
    updatedAt: updatedAt || createdAt || "",
  };

  return { memo, extraFrontmatter: extra, hasFrontmatter: true };
}

/** 提取 frontmatter 与正文；返回 null 表示无 frontmatter */
function extractFrontmatter(raw: string): {
  frontmatter: Record<string, unknown>;
  content: string;
} | null {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  const yamlText = match[1];
  const content = match[2] ?? "";
  let frontmatter: Record<string, unknown> = {};
  try {
    frontmatter = parseSimpleYaml(yamlText);
  } catch {
    frontmatter = {};
  }
  return { frontmatter, content };
}

/**
 * 轻量 YAML 解析器：支持标量、列表、字符串/数字/布尔、嵌套一级列表。
 * 仅覆盖本插件需要的前端字段，不依赖第三方 YAML 库。
 */
export function parseSimpleYaml(text: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const lines = text.split(/\r?\n/);
  let i = 0;
  let currentListKey: string | null = null;
  let currentList: unknown[] = [];

  const flushList = () => {
    if (currentListKey !== null) {
      result[currentListKey] = currentList;
      currentListKey = null;
      currentList = [];
    }
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      i++;
      continue;
    }
    // 列表项
    if (/^-\s+/.test(line)) {
      if (currentListKey === null) {
        // 无 key 的顶层列表，跳过
        i++;
        continue;
      }
      currentList.push(parseYamlScalar(trimmed.replace(/^-\s+/, "")));
      i++;
      continue;
    }
    // 键值对
    const kv = trimmed.match(/^([^:]+):\s*(.*)$/);
    if (kv) {
      flushList();
      const key = kv[1].trim();
      const valueRaw = kv[2].trim();
      if (valueRaw === "") {
        // 可能是列表的开始
        currentListKey = key;
        currentList = [];
      } else {
        result[key] = parseYamlScalar(valueRaw);
      }
    }
    i++;
  }
  flushList();
  return result;
}

function parseYamlScalar(s: string): unknown {
  const t = s.trim();
  if (t === "null" || t === "~") return null;
  if (t === "true") return true;
  if (t === "false") return false;
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^-?\d+\.\d+$/.test(t)) return parseFloat(t);
  if (/^\[.*\]$/.test(t)) {
    const inner = t.slice(1, -1).trim();
    if (inner === "") return [];
    return inner
      .split(",")
      .map((x) => parseYamlScalar(x))
      .filter((x) => x !== "");
  }
  // 去掉引号
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1);
  }
  return t;
}

/** YAML 标量引号包裹（含特殊字符时用双引号） */
function quoteYaml(s: string): string {
  if (/^[\w\u4e00-\u9fa5\-./ +:]+$/.test(s) && s.trim() === s) return s;
  return JSON.stringify(s);
}

/** 将任意值序列化为 YAML 值 */
function yamlValue(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") return quoteYaml(v);
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    return v.map((item) => yamlValue(item)).join(", ");
  }
  return JSON.stringify(v);
}
