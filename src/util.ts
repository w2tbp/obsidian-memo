// 通用工具：时间格式化、UUID、字符串统计
import { MAX_CONTENT_RUNES, MAX_TAG_RUNES, MAX_TAGS } from "./types";

/** 生成 UUID（RFC4122 v4，与 Obsidian 自带的 generateId 无关） */
export function generateUuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** 当前时间，UTC RFC3339 文本，与原项目 formatTime 一致 */
export function nowUtc(): string {
  return new Date().toISOString();
}

/** 计算字符串 Unicode 字符数 */
export function runeLength(s: string): number {
  return Array.from(s).length;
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
    const tag = raw.trim();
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

/** 格式化为 YYYY-MM-DD HH:mm */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}
