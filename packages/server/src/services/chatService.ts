import { ConversationStore } from "../storage/conversation.js";
import { getConversationsDir } from "../storage/paths.js";

export class ChatService {
  private store: ConversationStore;

  constructor(conversationsDir?: string) {
    this.store = new ConversationStore(conversationsDir ?? getConversationsDir());
  }

  listConversations() {
    return this.store.list();
  }

  createConversation(title?: string, channel?: string) {
    return this.store.create({
      title: title ?? "New Conversation",
      channel: channel ?? "web",
    });
  }

  getMessages(conversationId: string) {
    return this.store.getMessages(conversationId);
  }

  async addMessage(
    conversationId: string,
    role: string,
    content: string,
    toolCallId?: string,
  ) {
    const msg: Record<string, unknown> = { role, content };
    if (toolCallId) msg.toolCallId = toolCallId;
    return this.store.appendMessage(conversationId, msg as any);
  }
}
