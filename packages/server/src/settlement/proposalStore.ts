import { readdir, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { stringify, parse } from "yaml";
import type { SettleProposal } from "./types.js";

/**
 * 生成唯一 ID：时间戳 + 随机后缀
 */
function generateId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${ts}-${rand}`;
}

/**
 * 扫描目录下所有 .yaml / .yml 文件，解析为 SettleProposal 列表。
 */
export async function listProposals(dir: string): Promise<SettleProposal[]> {
  await mkdir(dir, { recursive: true });

  const entries = await readdir(dir);
  const yamlFiles = entries.filter(
    (f) => f.endsWith(".yaml") || f.endsWith(".yml"),
  );

  const proposals: SettleProposal[] = [];
  for (const filename of yamlFiles) {
    const filePath = join(dir, filename);
    const text = await Bun.file(filePath).text();
    const parsed = parse(text) as SettleProposal;
    if (parsed && parsed.id) {
      proposals.push(parsed);
    }
  }

  return proposals;
}

/**
 * 获取单个提议。
 */
export async function getProposal(
  dir: string,
  id: string,
): Promise<SettleProposal | null> {
  const filePath = join(dir, `${id}.yaml`);
  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    return null;
  }
  const text = await file.text();
  return parse(text) as SettleProposal;
}

/**
 * 创建新提议，写入 YAML 文件。
 */
export async function createProposal(
  dir: string,
  proposal: Omit<SettleProposal, "id" | "createdAt">,
): Promise<SettleProposal> {
  await mkdir(dir, { recursive: true });

  const id = generateId();
  const full: SettleProposal = {
    ...proposal,
    id,
    createdAt: new Date().toISOString(),
  };

  const filePath = join(dir, `${id}.yaml`);
  await Bun.write(filePath, stringify(full));
  return full;
}

/**
 * 更新提议状态（approved / rejected）。
 */
export async function updateProposalStatus(
  dir: string,
  id: string,
  status: "approved" | "rejected",
): Promise<void> {
  const filePath = join(dir, `${id}.yaml`);
  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    throw new Error(`Proposal not found: ${id}`);
  }

  const text = await file.text();
  const proposal = parse(text) as SettleProposal;
  proposal.status = status;
  await Bun.write(filePath, stringify(proposal));
}
