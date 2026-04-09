import { useEffect, useState } from "react";
import { api } from "../hooks/api";
import { useApp } from "../App";

// Types for dashboard data
interface CostEntry {
  date: string;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  source: string;
}

interface CostSummary {
  totalCost: number;
  totalTokens: number;
  byModel: Record<string, number>;
}

interface AgentStats {
  name: string;
  displayName?: string;
  totalTokens: number;
  callCount: number;
  avgTokensPerCall: number;
  cost: number;
}

interface ChannelStats {
  id: string;
  name: string;
  messageCount: number;
  memberCount: number;
}

interface TaskStats {
  pending: number;
  in_progress: number;
  done: number;
  failed: number;
}

interface DashboardStats {
  cost: CostSummary;
  entries: CostEntry[];
  agents: AgentStats[];
  channels: ChannelStats[];
  tasks: TaskStats;
}

// Stat Card Component
function StatCard({
  label,
  value,
  subValue,
  accent = false,
}: {
  label: string;
  value: string | number;
  subValue?: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`thick-border comic-shadow p-4 ${accent ? "bg-primary-container" : "bg-white"}`}
    >
      <div className="text-[10px] font-bold uppercase tracking-wider opacity-60 mb-1">
        {label}
      </div>
      <div className="font-headline font-black text-3xl tracking-tight">
        {value}
      </div>
      {subValue && (
        <div className="text-[11px] mt-1 opacity-50">{subValue}</div>
      )}
    </div>
  );
}

// Bar Chart Component (Pure CSS)
function TokenBarChart({ data }: { data: { date: string; tokens: number }[] }) {
  const maxTokens = Math.max(...data.map((d) => d.tokens), 1);

  return (
    <div className="h-40 flex items-end gap-1">
      {data.map((d, i) => {
        const height = (d.tokens / maxTokens) * 100;
        const isToday = i === data.length - 1;
        return (
          <div
            key={d.date}
            className="flex-1 flex flex-col items-center gap-1"
          >
            <div
              className={`w-full thick-border transition-all duration-300 ${
                isToday ? "bg-active-pink" : "bg-sidebar-bg"
              }`}
              style={{
                height: `${Math.max(height, 4)}%`,
                animationDelay: `${i * 50}ms`,
              }}
              title={`${d.date}: ${d.tokens.toLocaleString()} tokens`}
            />
            <span className="text-[8px] font-bold opacity-40 -rotate-45 origin-top-left whitespace-nowrap">
              {d.date.slice(5)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// Donut Chart Component (SVG)
function TaskDonutChart({ stats }: { stats: TaskStats }) {
  const total = stats.pending + stats.in_progress + stats.done + stats.failed;
  if (total === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm opacity-50">
        暂无任务数据
      </div>
    );
  }

  const segments = [
    { key: "done", value: stats.done, color: "#22c55e", label: "完成" },
    { key: "in_progress", value: stats.in_progress, color: "#FFD500", label: "进行中" },
    { key: "pending", value: stats.pending, color: "#94a3b8", label: "待处理" },
    { key: "failed", value: stats.failed, color: "#E11284", label: "失败" },
  ].filter((s) => s.value > 0);

  let cumulativePercent = 0;
  const radius = 40;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex items-center gap-6">
      <svg width="120" height="120" viewBox="0 0 120 120" className="transform -rotate-90">
        {segments.map((segment) => {
          const percent = segment.value / total;
          const strokeDasharray = `${percent * circumference} ${circumference}`;
          const strokeDashoffset = -cumulativePercent * circumference;
          cumulativePercent += percent;

          return (
            <circle
              key={segment.key}
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth="16"
              strokeDasharray={strokeDasharray}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-500"
            />
          );
        })}
        <circle
          cx="60"
          cy="60"
          r="28"
          fill="white"
          className="transform rotate-90 origin-center"
        />
      </svg>
      <div className="flex flex-col gap-2">
        {segments.map((segment) => (
          <div key={segment.key} className="flex items-center gap-2 text-xs">
            <div
              className="w-3 h-3 thick-border"
              style={{ backgroundColor: segment.color }}
            />
            <span className="font-medium">{segment.label}</span>
            <span className="font-headline font-bold">{segment.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Agent Table
function AgentTable({ agents }: { agents: AgentStats[] }) {
  if (agents.length === 0) {
    return (
      <div className="text-sm opacity-50 py-4 text-center">暂无 Agent 使用数据</div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="thick-border-b">
            <th className="text-left py-2 px-2 font-headline font-black text-xs uppercase">
              Agent
            </th>
            <th className="text-right py-2 px-2 font-headline font-black text-xs uppercase">
              调用次数
            </th>
            <th className="text-right py-2 px-2 font-headline font-black text-xs uppercase">
              Token 用量
            </th>
            <th className="text-right py-2 px-2 font-headline font-black text-xs uppercase">
              费用
            </th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent, i) => (
            <tr
              key={agent.name}
              className={`${i % 2 === 0 ? "bg-black/[0.02]" : ""} hover:bg-sidebar-bg/30 transition-colors`}
            >
              <td className="py-2 px-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 bg-sidebar-bg thick-border flex items-center justify-center">
                    <span className="text-[8px] font-black">
                      {(agent.displayName || agent.name).slice(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <span className="font-medium truncate max-w-[120px]">
                    {agent.displayName || agent.name}
                  </span>
                </div>
              </td>
              <td className="text-right py-2 px-2 font-mono text-xs">
                {agent.callCount.toLocaleString()}
              </td>
              <td className="text-right py-2 px-2 font-mono text-xs">
                {agent.totalTokens.toLocaleString()}
              </td>
              <td className="text-right py-2 px-2 font-mono text-xs font-bold text-active-pink">
                ${agent.cost.toFixed(4)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Channel Stats
function ChannelList({ channels }: { channels: ChannelStats[] }) {
  if (channels.length === 0) {
    return (
      <div className="text-sm opacity-50 py-4 text-center">暂无频道数据</div>
    );
  }

  const maxMessages = Math.max(...channels.map((c) => c.messageCount), 1);

  return (
    <div className="space-y-3">
      {channels.map((channel) => {
        const widthPercent = (channel.messageCount / maxMessages) * 100;
        return (
          <div key={channel.id}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-medium flex items-center gap-1">
                <span className="text-active-pink">#</span>
                {channel.name}
              </span>
              <span className="text-xs font-mono opacity-60">
                {channel.messageCount} 消息 · {channel.memberCount} 成员
              </span>
            </div>
            <div className="h-2 bg-black/10 thick-border">
              <div
                className="h-full bg-sidebar-bg transition-all duration-500"
                style={{ width: `${widthPercent}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Model Usage Breakdown
function ModelBreakdown({ byModel }: { byModel: Record<string, number> }) {
  const entries = Object.entries(byModel).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, cost]) => sum + cost, 0);

  if (entries.length === 0) {
    return <div className="text-sm opacity-50">暂无模型使用数据</div>;
  }

  const colors = ["#FFD500", "#E11284", "#00FFFF", "#C9B1FF", "#22c55e"];

  return (
    <div className="space-y-2">
      {entries.map(([model, cost], i) => {
        const percent = total > 0 ? (cost / total) * 100 : 0;
        return (
          <div key={model} className="flex items-center gap-3">
            <div
              className="w-3 h-3 thick-border shrink-0"
              style={{ backgroundColor: colors[i % colors.length] }}
            />
            <span className="text-xs flex-1 truncate">{model}</span>
            <span className="text-xs font-mono font-bold">${cost.toFixed(4)}</span>
            <span className="text-[10px] opacity-40 w-10 text-right">
              {percent.toFixed(0)}%
            </span>
          </div>
        );
      })}
    </div>
  );
}

// Main Dashboard Page
export function DashboardPage() {
  const { channels, agents } = useApp();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  useEffect(() => {
    async function fetchStats() {
      setLoading(true);
      try {
        // Fetch cost data
        const [costSummary, costEntries] = await Promise.all([
          api<CostSummary>(`/cost/summary?month=${selectedMonth}`).catch(() => ({
            totalCost: 0,
            totalTokens: 0,
            byModel: {},
          })),
          api<CostEntry[]>(`/cost?month=${selectedMonth}`).catch(() => []),
        ]);

        // Aggregate agent stats from cost entries
        const agentMap = new Map<string, AgentStats>();
        for (const entry of costEntries) {
          const agentName = entry.source.replace("agent:", "");
          const existing = agentMap.get(agentName);
          if (existing) {
            existing.totalTokens += entry.inputTokens + entry.outputTokens;
            existing.callCount += 1;
            existing.cost += entry.cost;
          } else {
            const agentInfo = agents.find(
              (a) => a.name === agentName || a.dirName === agentName
            );
            agentMap.set(agentName, {
              name: agentName,
              displayName: agentInfo?.displayName,
              totalTokens: entry.inputTokens + entry.outputTokens,
              callCount: 1,
              avgTokensPerCall: 0,
              cost: entry.cost,
            });
          }
        }
        const agentStats = Array.from(agentMap.values())
          .map((a) => ({
            ...a,
            avgTokensPerCall: a.callCount > 0 ? Math.round(a.totalTokens / a.callCount) : 0,
          }))
          .sort((a, b) => b.cost - a.cost);

        // Channel stats - use existing channels data
        const channelStats: ChannelStats[] = channels.map((ch) => ({
          id: ch.id,
          name: ch.name,
          messageCount: 0, // Would need API to get actual message counts
          memberCount: ch.members.length,
        }));

        // Task stats - aggregate from all channels (simplified)
        const taskStats: TaskStats = {
          pending: 0,
          in_progress: 0,
          done: 0,
          failed: 0,
        };

        // Fetch tasks from all channels
        for (const ch of channels) {
          try {
            const tasks = await api<{ status: keyof TaskStats }[]>(
              `/channels/${ch.id}/tasks`
            );
            for (const task of tasks) {
              if (task.status in taskStats) {
                taskStats[task.status]++;
              }
            }
          } catch {
            // Ignore errors for individual channels
          }
        }

        setStats({
          cost: costSummary,
          entries: costEntries,
          agents: agentStats,
          channels: channelStats,
          tasks: taskStats,
        });
      } catch (err) {
        console.error("Failed to fetch dashboard stats:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchStats();
  }, [selectedMonth, channels, agents]);

  // Aggregate daily token usage
  const dailyTokens = stats?.entries
    ? Object.entries(
        stats.entries.reduce(
          (acc, entry) => {
            const date = entry.date.slice(0, 10);
            acc[date] = (acc[date] || 0) + entry.inputTokens + entry.outputTokens;
            return acc;
          },
          {} as Record<string, number>
        )
      )
        .map(([date, tokens]) => ({ date, tokens }))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-14) // Last 14 days
    : [];

  // Month selector options
  const monthOptions = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="thick-border bg-white p-8 comic-shadow">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 bg-sidebar-bg thick-border animate-pulse" />
            <span className="font-headline font-bold">加载统计数据...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {/* Header */}
      <header className="p-6 thick-border-b bg-white flex items-center justify-between">
        <div>
          <h1 className="font-headline font-black text-2xl tracking-tight flex items-center gap-3">
            <span className="material-symbols-outlined text-3xl">dashboard</span>
            统计仪表板
          </h1>
          <p className="text-sm opacity-60 mt-1">Token 使用量、费用与任务状态概览</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-bold uppercase">月份</label>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="thick-border bg-white px-3 py-1.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-sidebar-bg"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className="p-6 space-y-6">
        {/* Top Stats Row */}
        <div className="grid grid-cols-4 gap-4">
          <StatCard
            label="本月总 Token"
            value={stats?.cost.totalTokens.toLocaleString() || "0"}
            subValue="输入 + 输出"
            accent
          />
          <StatCard
            label="本月费用"
            value={`$${stats?.cost.totalCost.toFixed(4) || "0.0000"}`}
            subValue="USD"
          />
          <StatCard
            label="活跃 Agent"
            value={agents.length}
            subValue={`${agents.filter((a) => a.status === "busy").length} 工作中`}
          />
          <StatCard
            label="任务总数"
            value={
              stats
                ? stats.tasks.pending +
                  stats.tasks.in_progress +
                  stats.tasks.done +
                  stats.tasks.failed
                : 0
            }
            subValue={`${stats?.tasks.done || 0} 已完成`}
          />
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-3 gap-4">
          {/* Token Usage Chart */}
          <div className="col-span-2 thick-border comic-shadow bg-white p-4">
            <h2 className="font-headline font-black text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
              <span className="w-3 h-3 bg-sidebar-bg thick-border" />
              每日 Token 用量趋势
            </h2>
            {dailyTokens.length > 0 ? (
              <TokenBarChart data={dailyTokens} />
            ) : (
              <div className="h-40 flex items-center justify-center text-sm opacity-50">
                暂无数据
              </div>
            )}
          </div>

          {/* Task Status Donut */}
          <div className="thick-border comic-shadow bg-white p-4">
            <h2 className="font-headline font-black text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
              <span className="w-3 h-3 bg-active-pink thick-border" />
              任务状态分布
            </h2>
            <TaskDonutChart stats={stats?.tasks || { pending: 0, in_progress: 0, done: 0, failed: 0 }} />
          </div>
        </div>

        {/* Bottom Row */}
        <div className="grid grid-cols-3 gap-4">
          {/* Agent Stats Table */}
          <div className="col-span-2 thick-border comic-shadow bg-white p-4">
            <h2 className="font-headline font-black text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
              <span className="w-3 h-3 bg-cyan-accent thick-border" />
              Agent 使用统计
            </h2>
            <AgentTable agents={stats?.agents || []} />
          </div>

          {/* Model Breakdown */}
          <div className="thick-border comic-shadow bg-white p-4">
            <h2 className="font-headline font-black text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
              <span className="w-3 h-3 bg-avatar-purple thick-border" />
              模型费用分布
            </h2>
            <ModelBreakdown byModel={stats?.cost.byModel || {}} />
          </div>
        </div>

        {/* Channel Stats */}
        <div className="thick-border comic-shadow bg-white p-4">
          <h2 className="font-headline font-black text-sm uppercase tracking-wider mb-4 flex items-center gap-2">
            <span className="w-3 h-3 bg-sidebar-bg thick-border" />
            频道活跃度
          </h2>
          <ChannelList channels={stats?.channels || []} />
        </div>
      </div>
    </div>
  );
}
