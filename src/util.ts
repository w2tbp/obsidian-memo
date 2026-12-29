// 通用工具：时间格式化、短 id、字符串统计
import { MAX_CONTENT_RUNES, MAX_TAG_RUNES, MAX_TAGS } from "./types";

/** 生成 8 位十六进制短 ID */
export function generateShortId(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 当前时间，UTC RFC3339 文本 */
export function nowUtc(): string {
  return new Date().toISOString();
}

/** 计算字符串 Unicode 字符数 */
export function runeLength(s: string): number {
  return Array.from(s).length;
}

/** 规范化单个标签：去首尾空白、去掉开头 #、空白转 - */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, "").trim().replace(/\s+/g, "-");
}

/** 校验并规范化正文与标签，返回规范化结果；非法时抛出中文错误信息 */
export function normalizeInput(
  content: string,
  tags: string[]
): { content: string; tags: string[] } {
  const trimmed = content.trim();
  if (trimmed === "" || runeLength(trimmed) > MAX_CONTENT_RUNES) {
    throw new Error(`正文不能为空且不超过 ${MAX_CONTENT_RUNES} 字`);
  }

  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag === "" || seen.has(tag)) continue;
    if (runeLength(tag) > MAX_TAG_RUNES) {
      throw new Error(`单个标签不能超过 ${MAX_TAG_RUNES} 字`);
    }
    seen.add(tag);
    normalized.push(tag);
  }
  if (normalized.length > MAX_TAGS) {
    throw new Error(`标签不能超过 ${MAX_TAGS} 个`);
  }
  return { content: trimmed, tags: normalized };
}

/** 相对时间的粗略展示（如「刚刚」「5 分钟前」） */
export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const diff = Date.now() - then;
  const min = 60 * 1000;
  const hour = 60 * min;
  const day = 24 * hour;
  if (diff < min) return "刚刚";
  if (diff < hour) return `${Math.floor(diff / min)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
  return formatDate(iso);
}

/** 本地时区的 YYYY-MM-DD 文本 */
export function localDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 格式化为 YYYY-MM-DD HH:mm */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}
