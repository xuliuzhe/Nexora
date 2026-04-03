export interface MemoryFile {
  /** 文件绝对路径 */
  path: string;
  /** frontmatter.name */
  name: string;
  /** frontmatter.description */
  description: string;
  /** preference | knowledge | experience */
  type: string;
  /** 修改时间 ISO 字符串 */
  updatedAt: string;
}

export interface MemoryScope {
  kind: "global" | "project" | "workflow";
  /** 项目名或工作流名（global 时不需要） */
  scopeId?: string;
}
