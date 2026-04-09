import { exec } from "node:child_process"
import { promisify } from "node:util"

const execAsync = promisify(exec)

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SendMessageOptions {
  chatId: string
  content: string
}

export interface SendMessageResult {
  success: boolean
  messageId?: string
  error?: string
}

// ---------------------------------------------------------------------------
// Send message via lark-cli
// ---------------------------------------------------------------------------

/**
 * 通过 lark-cli im +messages-send 发送消息到飞书群
 *
 * 需要先配置 lark-cli：
 * - lark-cli config init
 * - lark-cli auth login --recommend
 */
export async function sendFeishuMessage(opts: SendMessageOptions): Promise<SendMessageResult> {
  const { chatId, content } = opts

  try {
    // 转义内容中的特殊字符（用于 shell）
    const escapedContent = content
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "'\\''")

    // lark-cli im +messages-send 命令
    // --as bot 表示以机器人身份发送
    const command = `lark-cli im +messages-send --chat-id '${chatId}' --text '${escapedContent}' --as bot`

    console.log(`[feishu] Sending message to chat ${chatId}`)
    const { stdout, stderr } = await execAsync(command, { timeout: 30_000 })

    if (stderr && stderr.includes("error")) {
      console.error(`[feishu] Send error:`, stderr)
      return { success: false, error: stderr }
    }

    // 尝试从 stdout 解析 message_id
    let messageId: string | undefined
    try {
      const result = JSON.parse(stdout)
      messageId = result.message_id ?? result.data?.message_id
    } catch {
      // stdout 可能不是 JSON，检查是否包含成功信息
      if (stdout.includes("message_id")) {
        const match = stdout.match(/message_id["\s:]+([^\s"]+)/)
        messageId = match?.[1]
      }
    }

    console.log(`[feishu] Message sent successfully${messageId ? `, id: ${messageId}` : ""}`)
    return { success: true, messageId }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[feishu] Failed to send message:`, errMsg)
    return { success: false, error: errMsg }
  }
}

// ---------------------------------------------------------------------------
// Helper: format agent message for Feishu
// ---------------------------------------------------------------------------

export function formatAgentMessage(agentName: string, content: string): string {
  // 简单格式化，可以后续扩展为富文本卡片
  return `【${agentName}】\n${content}`
}
