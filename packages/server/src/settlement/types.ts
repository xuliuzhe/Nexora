export interface SettleProposal {
  id: string;
  type: "workflow" | "script" | "memory";
  status: "pending" | "approved" | "rejected";
  title: string;
  description: string;
  content: Record<string, unknown>; // 工作流定义 or 脚本内容 or 记忆内容
  sourceTraceId?: string;
  createdAt: string;
}
