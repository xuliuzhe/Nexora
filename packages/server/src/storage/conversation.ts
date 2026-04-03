import { readdir, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { appendJsonl, readJsonl } from "./jsonl";

export interface ConversationMeta {
  _meta: true;
  id: string;
  title: string;
  channel: string;
  createdAt: string;
}

export interface CreateConversationInput {
  title: string;
  channel: string;
}

export interface Message {
  role: string;
  content: string;
  [key: string]: unknown;
}

/**
 * File-based conversation store using JSONL files.
 * Each conversation is a single .jsonl file.
 * The first line is a _meta record, subsequent lines are messages.
 */
export class ConversationStore {
  constructor(private readonly dir: string) {}

  /**
   * Create a new conversation. Writes the _meta line to a new JSONL file.
   */
  async create(input: CreateConversationInput): Promise<ConversationMeta> {
    await mkdir(this.dir, { recursive: true });

    const id = crypto.randomUUID();
    const meta: ConversationMeta = {
      _meta: true,
      id,
      title: input.title,
      channel: input.channel,
      createdAt: new Date().toISOString(),
    };

    const filePath = this.filePath(id);
    await appendJsonl(filePath, meta);

    return meta;
  }

  /**
   * List all conversations by reading the _meta line from each JSONL file.
   */
  async list(): Promise<ConversationMeta[]> {
    try {
      const entries = await readdir(this.dir);
      const jsonlFiles = entries
        .filter((f) => f.endsWith(".jsonl"))
        .sort(); // Ensure deterministic order

      const metas: ConversationMeta[] = [];

      for (const file of jsonlFiles) {
        const filePath = join(this.dir, file);
        const lines = await readJsonl<ConversationMeta>(filePath);
        if (lines.length > 0 && lines[0]._meta) {
          metas.push(lines[0]);
        }
      }

      // Sort by createdAt
      metas.sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

      return metas;
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return [];
      }
      throw err;
    }
  }

  /**
   * Append a message to an existing conversation.
   */
  async appendMessage(
    conversationId: string,
    message: Message
  ): Promise<void> {
    const filePath = this.filePath(conversationId);
    await appendJsonl(filePath, message);
  }

  /**
   * Get all messages for a conversation (excluding the _meta line).
   */
  async getMessages(conversationId: string): Promise<Message[]> {
    const filePath = this.filePath(conversationId);
    const lines = await readJsonl<any>(filePath);

    // Filter out the _meta line(s)
    return lines.filter((line) => !line._meta);
  }

  private filePath(id: string): string {
    return join(this.dir, `${id}.jsonl`);
  }
}
