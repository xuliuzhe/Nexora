import { readdir, mkdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { ChannelMeta, ChannelMessage, ThreadSummary } from "@nexora/shared";
import { appendJsonl, readJsonl } from "./jsonl";
import { withFileLock } from "./lock";

export interface CreateChannelInput {
  name: string;
  type: "channel" | "dm";
  description?: string;
  members: string[];
}

export class ChannelStore {
  constructor(
    private readonly dir: string,
    private readonly tasksDir?: string,
  ) {}

  async create(input: CreateChannelInput): Promise<ChannelMeta> {
    await mkdir(this.dir, { recursive: true });

    const id = crypto.randomUUID();
    const meta: ChannelMeta = {
      _meta: true,
      id,
      name: input.name,
      type: input.type,
      description: input.description,
      members: input.members,
      createdAt: new Date().toISOString(),
    };

    await appendJsonl(this.filePath(id), meta);
    return meta;
  }

  async list(): Promise<ChannelMeta[]> {
    try {
      const entries = await readdir(this.dir);
      const jsonlFiles = entries.filter((f) => f.endsWith(".jsonl")).sort();
      const metas: ChannelMeta[] = [];

      for (const file of jsonlFiles) {
        const lines = await readJsonl<ChannelMeta>(join(this.dir, file));
        if (lines.length > 0 && lines[0]._meta) {
          metas.push(lines[0]);
        }
      }

      metas.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );
      return metas;
    } catch (err: any) {
      if (err.code === "ENOENT") return [];
      throw err;
    }
  }

  async get(channelId: string): Promise<ChannelMeta | null> {
    const lines = await readJsonl<ChannelMeta>(this.filePath(channelId));
    if (lines.length > 0 && lines[0]._meta) return lines[0];
    return null;
  }

  async appendMessage(channelId: string, message: ChannelMessage): Promise<void> {
    const fp = this.filePath(channelId);
    const file = Bun.file(fp);
    if (!(await file.exists())) return;
    await appendJsonl(fp, message);
  }

  async getMainMessages(channelId: string): Promise<ChannelMessage[]> {
    const lines = await readJsonl<any>(this.filePath(channelId));
    return lines.filter((l: any) => !l._meta && !l.parentId);
  }

  async getThreadMessages(channelId: string, parentId: string): Promise<ChannelMessage[]> {
    const lines = await readJsonl<any>(this.filePath(channelId));
    return lines.filter((l: any) => !l._meta && l.parentId === parentId);
  }

  async getAllMessages(channelId: string): Promise<ChannelMessage[]> {
    const lines = await readJsonl<any>(this.filePath(channelId));
    return lines.filter((l: any) => !l._meta);
  }

  async incrementReplyCount(channelId: string, parentId: string): Promise<void> {
    const fp = this.filePath(channelId);
    await withFileLock(fp, async () => {
      const lines = await readJsonl<any>(fp);
      let updated = false;
      const result = lines.map((line: any) => {
        if (!line._meta && line.id === parentId) {
          updated = true;
          return { ...line, replyCount: (line.replyCount ?? 0) + 1 };
        }
        return line;
      });
      if (updated) {
        const content = result.map((l: any) => JSON.stringify(l)).join("\n") + "\n";
        await Bun.write(fp, content);
      }
    });
  }

  async update(
    id: string,
    patch: { name?: string; description?: string; members?: string[] },
  ): Promise<ChannelMeta | null> {
    const fp = this.filePath(id);
    return withFileLock(fp, async () => {
      const lines = await readJsonl<any>(fp);
      if (lines.length === 0 || !lines[0]._meta) return null;
      const meta = { ...lines[0] };
      if (patch.name !== undefined) meta.name = patch.name;
      if (patch.description !== undefined) meta.description = patch.description;
      if (patch.members !== undefined) meta.members = patch.members;
      lines[0] = meta;
      const content = lines.map((l: any) => JSON.stringify(l)).join("\n") + "\n";
      await Bun.write(fp, content);
      return meta as ChannelMeta;
    });
  }

  async delete(id: string): Promise<boolean> {
    const fp = this.filePath(id);
    try {
      await unlink(fp);
      if (this.tasksDir) {
        try {
          await unlink(join(this.tasksDir, `${id}.jsonl`));
        } catch {
          // tasks file may not exist
        }
      }
      return true;
    } catch (err: any) {
      if (err.code === "ENOENT") return false;
      throw err;
    }
  }

  async getThreadSummaries(channelId: string): Promise<ThreadSummary[]> {
    const meta = await this.get(channelId);
    if (!meta) return [];

    const allMessages = await this.getAllMessages(channelId);
    const parents = allMessages.filter(
      (m) => !m.parentId && (m.replyCount ?? 0) > 0,
    );

    const summaries: ThreadSummary[] = [];
    for (const parent of parents) {
      const replies = allMessages.filter((m) => m.parentId === parent.id);
      if (replies.length === 0) continue;

      const lastReplyAt = replies.reduce((latest, r) =>
        r.createdAt > latest ? r.createdAt : latest,
        replies[0].createdAt,
      );

      summaries.push({
        parentMessage: {
          id: parent.id,
          content: parent.content.slice(0, 100),
          sender: parent.sender,
          createdAt: parent.createdAt,
        },
        channelId,
        channelName: meta.name,
        replyCount: replies.length,
        lastReplyAt,
      });
    }

    return summaries;
  }

  private filePath(id: string): string {
    return join(this.dir, `${id}.jsonl`);
  }
}
