// 灵感碎片的数据模型与常量定义

/** 正文最大字符数 */
export const MAX_CONTENT_RUNES = 5000;
/** 标签最大数量 */
export const MAX_TAGS = 8;
/** 单个标签最大字符数 */
export const MAX_TAG_RUNES = 16;

/** 一条灵感碎片 */
export interface Memo {
  /** 唯一标识（短 id），用于文件名与查找 */
  id: string;
  /** 正文 */
  content: string;
  /** 标签 */
  tags: string[];
  /** 创建时间（UTC RFC3339 文本） */
  createdAt: string;
  /** 更新时间（UTC RFC3339 文本） */
  updatedAt: string;
}

/** 从 markdown frontmatter + 正文解析出的原始数据（可能缺少字段，需兜底） */
export interface ParsedMemoFile {
  memo: Memo;
  /** frontmatter 里已有的其他键，编辑时需保留 */
  extraFrontmatter: Record<string, unknown>;
  /** 是否有 frontmatter 块 */
  hasFrontmatter: boolean;
}
