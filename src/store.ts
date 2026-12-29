// 数据层：灵感碎片的存储与查询
// 每条碎片一个 .md 文件，frontmatter 存 tags/时间，正文存 content
import {
  App,
  normalizePath,
  TFile,
  TFolder,
  Vault,
} from "obsidian";
import { Memo, ParsedMemoFile } from "./types";
import { generateShortId, localDateKey, nowUtc, normalizeInput } from "./util";

/** 本插件写入的 frontmatter 键 */
const FRONTMATTER_KEYS = ["tags", "createdAt", "updatedAt"];

/** 月份子目录名格式 YYYY-MM */
const MONTH_DIR_RE = /^\d{4}-\d{2}$/;

/** 文件名：MEMO-YYYY-MM-DD-<短id>.md */
const FILE_NAME_RE = /^MEMO-\d{4}-\d{2}-\d{2}-(.+)\.md$/;

/** 默认碎片目录 */
export const DEFAULT_FOLDER_PATH = "Memo";

/** 规范化目录路径：统一斜杠、去掉首尾斜杠；空值返回空串 */
export function normalizeFolderPath(value: string): string {
  return normalizePath((value ?? "").trim().replace(/\\/g, "/"));
}

/** 清理笔记文件名：去掉非法字符并限长 */
function sanitizeFileName(name: string): string {
  return (name ?? "")
    .replace(/[\\/:*?"<>|#^\[\]\r\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 60)
    .trim();
}

/** 碎片所属月份目录（本地时区 YYYY-MM） */
function monthFolder(memo: Memo): string {
  return localDateKey(new Date(memo.createdAt)).slice(0, 7);
}

/** 碎片文件名：MEMO-YYYY-MM-DD-<id>.md */
function memoFileName(memo: Memo): string {
  return `MEMO-${localDateKey(new Date(memo.createdAt))}-${memo.id}.md`;
}

/** 从文件名提取碎片的 id */
function idFromFileName(name: string): string {
  const m = name.match(FILE_NAME_RE);
  return m ? m[1] : name.replace(/\.md$/, "");
}

export class MemoStore {
  private vault: Vault;
  private _folderPath: string;

  constructor(private app: App, folderPath = DEFAULT_FOLDER_PATH) {
    this.vault = app.vault;
    this._folderPath = normalizeFolderPath(folderPath) || DEFAULT_FOLDER_PATH;
  }

  /** 碎片目录，默认 <vault>/Memo；可通过设置修改 */
  get folderPath(): string {
    return this._folderPath;
  }

  set folderPath(value: string) {
    this._folderPath = normalizeFolderPath(value) || DEFAULT_FOLDER_PATH;
  }

  /** 确保目录存在（逐级创建） */
  async ensureFolder(path = this.folderPath): Promise<void> {
    let current = "";
    for (const seg of path.split("/")) {
      current = current ? `${current}/${seg}` : seg;
      const existing = this.vault.getAbstractFileByPath(current);
      if (existing instanceof TFolder) continue;
      if (existing) throw new Error(`路径 ${current} 已被文件占用`);
      await this.vault.createFolder(current);
    }
  }

  /** 列出所有碎片（遍历月份子目录，按 updatedAt 倒序） */
  async list(): Promise<Memo[]> {
    const folder = this.vault.getAbstractFileByPath(this.folderPath);
    if (!(folder instanceof TFolder)) return [];
    const memos: Memo[] = [];
    for (const month of folder.children) {
      if (!(month instanceof TFolder) || !MONTH_DIR_RE.test(month.name)) continue;
      for (const child of month.children) {
        if (!(child instanceof TFile)) continue;
        if (!child.name.endsWith(".md")) continue;
        const parsed = await this.parseFile(child);
        if (parsed) memos.push(parsed.memo);
      }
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
    const id = generateShortId();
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

  /** 删除一条碎片（移入回收站，可在 Obsidian 设置中还原） */
  async delete(id: string): Promise<void> {
    const file = await this.findFile(id);
    if (!file) throw new Error("这条灵感碎片不存在");
    await this.app.fileManager.trashFile(file);
  }

  /** 路径是否位于碎片目录内 */
  isMemoPath(path: string): boolean {
    return path.startsWith(`${this.folderPath}/`) && path.endsWith(".md");
  }

  /** 把碎片转为独立笔记（写入指定目录并删除原碎片），返回笔记文件 */
  async createNote(memo: Memo, folder: string, fileName: string): Promise<TFile> {
    const dir = normalizeFolderPath(folder);
    if (dir) await this.ensureFolder(dir);
    const base = sanitizeFileName(fileName);
    if (!base) throw new Error("文件名不能为空");
    const prefix = dir ? `${dir}/` : "";
    let path = normalizePath(`${prefix}${base}.md`);
    for (let i = 2; this.vault.getAbstractFileByPath(path); i++) {
      path = normalizePath(`${prefix}${base} ${i}.md`);
    }
    const file = await this.vault.create(path, serializeMemo(memo));
    await this.delete(memo.id);
    return file;
  }

  /** 按 id 查找文件（遍历月份子目录） */
  async findFile(id: string): Promise<TFile | null> {
    const folder = this.vault.getAbstractFileByPath(this.folderPath);
    if (!(folder instanceof TFolder)) return null;
    for (const month of folder.children) {
      if (!(month instanceof TFolder) || !MONTH_DIR_RE.test(month.name)) continue;
      for (const child of month.children) {
        if (!(child instanceof TFile) || !child.name.endsWith(".md")) continue;
        if (idFromFileName(child.name) === id) return child;
      }
    }
    return null;
  }

  /** 把 memo 写入文件（按月放入子目录，返回文件对象） */
  private async writeMemoFile(
    memo: Memo,
    isNew: boolean,
    extraFrontmatter: Record<string, unknown> = {}
  ): Promise<TFile> {
    const dir = normalizePath(`${this.folderPath}/${monthFolder(memo)}`);
    await this.ensureFolder(dir);
    const path = normalizePath(`${dir}/${memoFileName(memo)}`);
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
  return parseMemoContent(raw, idFromFileName(file.name));
}

/** 从原始 markdown 文本解析 memo；id 优先取文件名中的短 id */
export function parseMemoContent(
  raw: string,
  fileId?: string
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

  const content = meta.content.trim();
  const id = fileId ?? (typeof fm.id === "string" ? fm.id : generateShortId());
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
    if (/^-\s+/.test(trimmed)) {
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
