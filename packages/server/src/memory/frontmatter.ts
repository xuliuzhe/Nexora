const DELIMITER = "---";

/**
 * 解析 Markdown 文件的 YAML frontmatter。
 * 用简单的 `---` 分隔符解析，不依赖完整 YAML 库——只处理 `key: value` 形式。
 */
export function parseFrontmatter(content: string): {
  meta: Record<string, string>;
  body: string;
} {
  const lines = content.split("\n");

  // 第一行必须是 ---
  if (lines[0]?.trim() !== DELIMITER) {
    return { meta: {}, body: content };
  }

  // 找到第二个 ---
  let endIndex = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i]?.trim() === DELIMITER) {
      endIndex = i;
      break;
    }
  }

  if (endIndex === -1) {
    return { meta: {}, body: content };
  }

  const meta: Record<string, string> = {};
  for (let i = 1; i < endIndex; i++) {
    const line = lines[i]!;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    if (key) {
      meta[key] = value;
    }
  }

  // body 从 endIndex 之后开始，跳过紧跟的一个空行
  let bodyStart = endIndex + 1;
  if (bodyStart < lines.length && lines[bodyStart]?.trim() === "") {
    bodyStart++;
  }
  const body = lines.slice(bodyStart).join("\n");

  return { meta, body };
}

/**
 * 将 meta 和 body 格式化为带 frontmatter 的 Markdown 文件内容。
 */
export function formatFrontmatter(
  meta: Record<string, string>,
  body: string,
): string {
  const lines: string[] = [DELIMITER];
  for (const [key, value] of Object.entries(meta)) {
    lines.push(`${key}: ${value}`);
  }
  lines.push(DELIMITER);
  lines.push("");
  lines.push(body);
  return lines.join("\n");
}
