import type { Message } from "@nexora/shared";
import type { ChannelStore } from "../storage/channel.js";
import type { TaskStore } from "../storage/task.js";
import type { ModelConfig } from "./agentRunner.js";
import type { HandoffTracker } from "./handoff.js";
import { parseMentions } from "./mentionParser.js";
import { dispatchMessage } from "./dispatcher.js";
import { broadcast } from "../routes/ws.js";
import { listAgents } from "../agent/loader.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChannelServiceDeps {
  channelStore: ChannelStore;
  taskStore: TaskStore;
  agentsDir: string;
  modelConfig: ModelConfig;
  handoffTracker: HandoffTracker;
}

// ---------------------------------------------------------------------------
// ChannelService
// ---------------------------------------------------------------------------

export class ChannelService {
  constructor(private readonly deps: ChannelServiceDeps) {}

  /**
   * Handle an incoming user message in the main channel timeline.
   * Persists the message, broadcasts via WS, and dispatches to agent(s).
   */
  async handleMessage(
    channelId: string,
    content: string,
    threadId?: string,
  ): Promise<Message> {
    const channel = await this.deps.channelStore.get(channelId);
    if (!channel) throw new Error(`Channel ${channelId} not found`);

    const agentNames = await listAgents(this.deps.agentsDir);
    const mentions = parseMentions(content, agentNames);

    // Persist user message
    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });

    // Broadcast to WS clients
    broadcast({ type: "channel_message", channelId, message });

    // Determine dispatch target
    const agentMembers = channel.members.filter((m) => m !== "user");
    const memberStatuses = agentMembers.map((name) => ({ name, status: "idle" as const }));
    const dispatch = dispatchMessage({ content, mentions, threadAgent: undefined, members: memberStatuses });

    // For DM channels, always target the dm agent
    const target = channel.type === "dm" && channel.dmAgent
      ? channel.dmAgent
      : dispatch.target;

    if (target) {
      // Fire async — don't block the HTTP response
      this.executeAgentReply(channelId, target, message.id).catch((err) => {
        console.error(`[channel-service] Agent ${target} reply failed:`, err);
      });
    } else if (dispatch.rule === "infer") {
      console.log(`[channel-service] Channel ${channelId}: rule=infer, no LLM available yet`);
    }

    return message;
  }

  /**
   * Handle a reply in an existing thread.
   * Routes directly to the thread's originating agent.
   */
  async handleThreadReply(
    channelId: string,
    threadId: string,
    content: string,
  ): Promise<Message> {
    const channel = await this.deps.channelStore.get(channelId);
    if (!channel) throw new Error(`Channel ${channelId} not found`);

    const agentNames = await listAgents(this.deps.agentsDir);
    const mentions = parseMentions(content, agentNames);

    // Persist user reply in thread
    const message = await this.deps.channelStore.addMessage(channelId, {
      author: { type: "user", name: "user" },
      content,
      mentions,
      threadId,
    });

    broadcast({ type: "channel_message", channelId, message });

    // Find which agent owns this thread by looking at existing thread messages
    const threadMsgs = await this.deps.channelStore.getThreadMessages(channelId, threadId);
    const agentMsg = threadMsgs.find((m) => m.author.type === "agent");
    const target = agentMsg?.author.name;

    if (target) {
      this.executeAgentReply(channelId, target, threadId).catch((err) => {
        console.error(`[channel-service] Thread reply from ${target} failed:`, err);
      });
    }

    return message;
  }

  // ---------------------------------------------------------------------------
  // Private: execute agent reply (stub — real SDK call goes here)
  // ---------------------------------------------------------------------------

  private async executeAgentReply(
    channelId: string,
    agentName: string,
    threadId: string,
  ): Promise<void> {
    // TODO: integrate @anthropic-ai/claude-agent-sdk once API keys are available.
    // Steps:
    //  1. loadAgent(agentsDir, agentName)
    //  2. buildSystemPrompt(agent, ctx)
    //  3. Fetch message history from channelStore
    //  4. Call SDK query(), stream results
    //  5. appendMessage as agent reply
    //  6. broadcast channel_message
    //  7. Run handoff judgment, memorySaver

    console.log(
      `[channel-service] Would run agent ${agentName} for channel=${channelId} thread=${threadId}`,
    );
  }
}
