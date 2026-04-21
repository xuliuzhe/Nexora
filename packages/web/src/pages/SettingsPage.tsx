import { useState, useEffect } from "react";
import type { SystemSettings } from "@nexora/shared";
import { PIXEL_AVATARS } from "../constants/pixelAvatars";

export function SettingsPage() {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"user" | "features" | "llm">("user");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then(setSettings)
      .catch((err) => setError(err.message));
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error(`保存失败: ${res.statusText}`);
      const updated = await res.json();
      setSettings(updated);
      setSuccessMessage("设置已保存！点击右侧重启按钮应用更改");
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRestart = async () => {
    if (!confirm("确定要重启服务吗？重启期间连接会暂时中断。")) {
      return;
    }

    setRestarting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/settings/restart", { method: "POST" });
      if (!res.ok) throw new Error(`重启失败: ${res.statusText}`);

      setSuccessMessage("服务正在重启，请稍等 3-5 秒后刷新页面...");

      // Wait 3 seconds then reload
      setTimeout(() => {
        window.location.reload();
      }, 3000);
    } catch (err: any) {
      setError(err.message);
      setRestarting(false);
    }
  };

  if (!settings) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="thick-border bg-white p-8 comic-shadow">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 bg-sidebar-bg thick-border animate-pulse" />
            <span className="font-headline font-bold">加载设置...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {/* Header */}
      <header className="p-6 thick-border-b bg-white">
        <h1 className="font-headline font-black text-2xl tracking-tight flex items-center gap-3">
          <span className="material-symbols-outlined text-3xl">settings</span>
          系统设置
        </h1>
        <p className="text-sm opacity-60 mt-1">
          配置增强功能和 LLM 模型，默认无需配置即可使用
        </p>
      </header>

      {/* Alert Messages */}
      {error && (
        <div className="m-6 thick-border bg-red-50 p-4 comic-shadow">
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-red-600">error</span>
            <div>
              <div className="font-bold text-red-900">保存失败</div>
              <div className="text-sm text-red-700 mt-1">{error}</div>
            </div>
          </div>
        </div>
      )}

      {successMessage && (
        <div className="m-6 thick-border bg-green-50 p-4 comic-shadow">
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-green-600">check_circle</span>
            <div>
              <div className="font-bold text-green-900">保存成功</div>
              <div className="text-sm text-green-700 mt-1">{successMessage}</div>
            </div>
          </div>
        </div>
      )}

      <div className="p-6 space-y-6">
        {/* Tab Navigation */}
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab("user")}
            className={`px-6 py-2 thick-border font-headline font-bold text-sm uppercase tracking-wider transition-colors ${
              activeTab === "user"
                ? "bg-active-pink text-white comic-shadow"
                : "bg-white hover:bg-sidebar-bg"
            }`}
          >
            <span className="material-symbols-outlined text-base align-middle mr-1">
              person
            </span>
            用户信息
          </button>
          <button
            onClick={() => setActiveTab("features")}
            className={`px-6 py-2 thick-border font-headline font-bold text-sm uppercase tracking-wider transition-colors ${
              activeTab === "features"
                ? "bg-active-pink text-white comic-shadow"
                : "bg-white hover:bg-sidebar-bg"
            }`}
          >
            <span className="material-symbols-outlined text-base align-middle mr-1">
              toggle_on
            </span>
            增强功能
          </button>
          <button
            onClick={() => setActiveTab("llm")}
            className={`px-6 py-2 thick-border font-headline font-bold text-sm uppercase tracking-wider transition-colors ${
              activeTab === "llm"
                ? "bg-active-pink text-white comic-shadow"
                : "bg-white hover:bg-sidebar-bg"
            }`}
          >
            <span className="material-symbols-outlined text-base align-middle mr-1">
              smart_toy
            </span>
            LLM 配置
          </button>
        </div>

        {/* User Tab */}
        {activeTab === "user" && (
          <div className="space-y-4">
            {/* Info Card */}
            <div className="thick-border bg-avatar-purple/10 p-4">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-avatar-purple">info</span>
                <div className="text-sm">
                  <div className="font-bold mb-1">个人信息配置</div>
                  <div className="opacity-80">
                    这些信息会显示在侧边栏和消息记录中。Avatar 支持 Emoji 或图片 URL。
                  </div>
                </div>
              </div>
            </div>

            {/* User Profile Card */}
            <div className="thick-border comic-shadow bg-white p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-8 h-8 bg-avatar-purple thick-border flex items-center justify-center">
                  <span className="material-symbols-outlined text-base text-white">person</span>
                </div>
                <h3 className="font-headline font-black text-lg">用户资料</h3>
              </div>

              <div className="space-y-4">
                {/* Name */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                    用户名 *
                  </label>
                  <input
                    type="text"
                    value={settings.user.name}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        user: { ...settings.user, name: e.target.value },
                      })
                    }
                    placeholder="User"
                    className="w-full px-4 py-3 thick-border bg-white text-sm focus:outline-none focus:ring-4 focus:ring-sidebar-bg"
                  />
                  <p className="text-xs opacity-50 mt-1">系统内部标识，必填</p>
                </div>

                {/* Display Name */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                    显示名称
                  </label>
                  <input
                    type="text"
                    value={settings.user.displayName ?? ""}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        user: { ...settings.user, displayName: e.target.value || undefined },
                      })
                    }
                    placeholder="友好的显示名称"
                    className="w-full px-4 py-3 thick-border bg-white text-sm focus:outline-none focus:ring-4 focus:ring-sidebar-bg"
                  />
                  <p className="text-xs opacity-50 mt-1">UI 中显示的名称（可选，未填则使用用户名）</p>
                </div>

                {/* Email */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                    邮箱
                  </label>
                  <input
                    type="email"
                    value={settings.user.email ?? ""}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        user: { ...settings.user, email: e.target.value || undefined },
                      })
                    }
                    placeholder="your@email.com"
                    className="w-full px-4 py-3 thick-border bg-white text-sm focus:outline-none focus:ring-4 focus:ring-sidebar-bg"
                  />
                  <p className="text-xs opacity-50 mt-1">显示在个人卡片中（可选）</p>
                </div>

                {/* Avatar */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                    头像
                  </label>

                  {/* Avatar Presets */}
                  <div className="mb-3">
                    <div className="text-xs font-medium mb-2 opacity-70">选择预设头像</div>
                    <div className="grid grid-cols-8 gap-2">
                      {PIXEL_AVATARS.map((avatar) => (
                        <button
                          key={avatar.id}
                          type="button"
                          onClick={() =>
                            setSettings({
                              ...settings,
                              user: { ...settings.user, avatar: avatar.id },
                            })
                          }
                          className={`w-full aspect-square thick-border bg-white hover:bg-sidebar-bg transition-colors ${
                            settings.user.avatar === avatar.id ? "ring-4 ring-active-pink" : ""
                          }`}
                          title={avatar.name}
                        >
                          <div
                            dangerouslySetInnerHTML={{ __html: avatar.svg }}
                            className="w-full h-full"
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Custom Avatar Input */}
                  <div>
                    <div className="text-xs font-medium mb-2 opacity-70">或自定义</div>
                    <div className="flex gap-3">
                      <input
                        type="text"
                        value={
                          PIXEL_AVATARS.find((a) => a.id === settings.user.avatar)
                            ? ""
                            : settings.user.avatar ?? ""
                        }
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            user: { ...settings.user, avatar: e.target.value || undefined },
                          })
                        }
                        placeholder="😀 或 https://example.com/avatar.png"
                        className="flex-1 px-4 py-3 thick-border bg-white text-sm focus:outline-none focus:ring-4 focus:ring-sidebar-bg"
                      />
                      {settings.user.avatar &&
                        !PIXEL_AVATARS.find((a) => a.id === settings.user.avatar) && (
                          <div className="w-12 h-12 thick-border bg-sidebar-bg flex items-center justify-center overflow-hidden">
                            {settings.user.avatar.startsWith("http") ? (
                              <img
                                src={settings.user.avatar}
                                alt="Preview"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-2xl">{settings.user.avatar}</span>
                            )}
                          </div>
                        )}
                    </div>
                    <p className="text-xs opacity-50 mt-1">
                      可以是 Emoji（如 😀）或图片 URL
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Features Tab */}
        {activeTab === "features" && (
          <div className="space-y-4">
            {/* Info Card */}
            <div className="thick-border bg-cyan-accent/10 p-4">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-cyan-accent">info</span>
                <div className="text-sm">
                  <div className="font-bold mb-1">关于增强功能</div>
                  <div className="opacity-80">
                    这些功能需要配置独立的 LLM 模型。未启用时不影响核心功能（Agent 对话基于
                    Claude Code 运行）。
                  </div>
                </div>
              </div>
            </div>

            {/* Feature Cards */}
            <div className="grid grid-cols-1 gap-4">
              {/* Task Planning */}
              <label className="thick-border comic-shadow bg-white p-6 cursor-pointer hover:bg-sidebar-bg/20 transition-colors group">
                <div className="flex items-start gap-4">
                  <input
                    type="checkbox"
                    checked={settings.features.taskPlanning}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        features: { ...settings.features, taskPlanning: e.target.checked },
                      })
                    }
                    className="mt-1 w-5 h-5 thick-border accent-active-pink"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="material-symbols-outlined text-active-pink">
                        account_tree
                      </span>
                      <span className="font-headline font-black text-lg">任务规划</span>
                      <span className="text-xs thick-border px-2 py-0.5 bg-sidebar-bg font-bold">
                        PLANNER
                      </span>
                    </div>
                    <p className="text-sm opacity-70 mb-3">
                      自动将复杂任务拆解为多个子任务，按依赖关系编排执行。适合多步骤工作流。
                    </p>
                    <div className="flex items-center gap-2 text-xs opacity-50">
                      <span className="material-symbols-outlined text-sm">psychology</span>
                      需要配置 <strong>cheap</strong> 模型
                    </div>
                  </div>
                </div>
              </label>

              {/* Infer Routing */}
              <label className="thick-border comic-shadow bg-white p-6 cursor-pointer hover:bg-sidebar-bg/20 transition-colors group">
                <div className="flex items-start gap-4">
                  <input
                    type="checkbox"
                    checked={settings.features.inferRouting}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        features: { ...settings.features, inferRouting: e.target.checked },
                      })
                    }
                    className="mt-1 w-5 h-5 thick-border accent-active-pink"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="material-symbols-oriented text-active-pink">route</span>
                      <span className="font-headline font-black text-lg">推理路由</span>
                      <span className="text-xs thick-border px-2 py-0.5 bg-sidebar-bg font-bold">
                        ROUTER
                      </span>
                    </div>
                    <p className="text-sm opacity-70 mb-3">
                      使用 LLM 智能判断消息应该由哪个 Agent 处理。未启用时使用规则路由（@mention
                      优先）。
                    </p>
                    <div className="flex items-center gap-2 text-xs opacity-50">
                      <span className="material-symbols-outlined text-sm">psychology</span>
                      需要配置 <strong>cheap</strong> 模型
                    </div>
                  </div>
                </div>
              </label>

              {/* Reflection */}
              <label className="thick-border comic-shadow bg-white p-6 cursor-pointer hover:bg-sidebar-bg/20 transition-colors group">
                <div className="flex items-start gap-4">
                  <input
                    type="checkbox"
                    checked={settings.features.reflection}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        features: { ...settings.features, reflection: e.target.checked },
                      })
                    }
                    className="mt-1 w-5 h-5 thick-border accent-active-pink"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="material-symbols-outlined text-active-pink">
                        auto_awesome
                      </span>
                      <span className="font-headline font-black text-lg">反思系统</span>
                      <span className="text-xs thick-border px-2 py-0.5 bg-sidebar-bg font-bold">
                        LEARN
                      </span>
                    </div>
                    <p className="text-sm opacity-70 mb-3">
                      Agent 执行后自动反思，提取可复用的技能和经验，沉淀到记忆系统。让 Agent
                      越用越聪明。
                    </p>
                    <div className="flex items-center gap-2 text-xs opacity-50">
                      <span className="material-symbols-outlined text-sm">psychology</span>
                      需要配置 <strong>cheap</strong> 模型
                    </div>
                  </div>
                </div>
              </label>
            </div>

            {/* Claude Code Path */}
            <div className="thick-border comic-shadow bg-white p-6">
              <label className="block">
                <div className="flex items-center gap-2 mb-3">
                  <span className="material-symbols-outlined text-sidebar-bg">terminal</span>
                  <span className="font-headline font-black text-lg">Claude Code 路径</span>
                </div>
                <input
                  type="text"
                  value={settings.claudeCodePath ?? ""}
                  onChange={(e) => setSettings({ ...settings, claudeCodePath: e.target.value })}
                  placeholder="/opt/homebrew/bin/claude"
                  className="w-full px-4 py-3 thick-border bg-white font-mono text-sm focus:outline-none focus:ring-4 focus:ring-sidebar-bg"
                />
                <p className="text-xs opacity-50 mt-2">
                  Claude Code 可执行文件路径（通常无需修改）
                </p>
              </label>
            </div>
          </div>
        )}

        {/* LLM Tab */}
        {activeTab === "llm" && (
          <div className="space-y-4">
            {/* Info Card */}
            <div className="thick-border bg-avatar-purple/10 p-4">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-avatar-purple">
                  lightbulb
                </span>
                <div className="text-sm">
                  <div className="font-bold mb-1">关于 LLM 配置</div>
                  <div className="opacity-80">
                    只有在启用增强功能时才需要配置。<strong>Agent 对话直接使用 Claude
                    Code</strong>，无需配置 API Key。
                  </div>
                </div>
              </div>
            </div>

            {/* LLM Tier Cards */}
            {(
              [
                { key: "cheap", label: "Cheap 模型", color: "bg-sidebar-bg", icon: "electric_bolt" },
                {
                  key: "standard",
                  label: "Standard 模型",
                  color: "bg-cyan-accent",
                  icon: "speed",
                },
                {
                  key: "expensive",
                  label: "Expensive 模型",
                  color: "bg-avatar-purple",
                  icon: "star",
                },
              ] as const
            ).map((tier) => {
              const tierKey = tier.key as "cheap" | "standard" | "expensive";
              const tierConfig = settings.llm?.[tierKey];

              return (
                <div key={tier.key} className="thick-border comic-shadow bg-white p-6">
                  <div className="flex items-center gap-3 mb-4">
                    <div className={`w-8 h-8 ${tier.color} thick-border flex items-center justify-center`}>
                      <span className="material-symbols-outlined text-base text-white">
                        {tier.icon}
                      </span>
                    </div>
                    <h3 className="font-headline font-black text-lg">{tier.label}</h3>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                        Provider
                      </label>
                      <select
                        value={tierConfig?.provider ?? ""}
                        onChange={(e) => {
                          const val = e.target.value as "anthropic" | "openai" | "openai-compat";
                          if (!val) return;
                          setSettings({
                            ...settings,
                            llm: {
                              ...(settings.llm || {}),
                              [tierKey]: {
                                provider: val,
                                apiKey: tierConfig?.apiKey ?? "",
                                model: tierConfig?.model ?? "",
                                baseUrl: tierConfig?.baseUrl,
                              },
                            },
                          });
                        }}
                        className="w-full px-3 py-2 thick-border bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sidebar-bg"
                      >
                        <option value="">未配置</option>
                        <option value="anthropic">Anthropic</option>
                        <option value="openai">OpenAI</option>
                        <option value="openai-compat">OpenAI 兼容</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                        Model
                      </label>
                      <input
                        type="text"
                        value={tierConfig?.model ?? ""}
                        onChange={(e) => {
                          if (!tierConfig?.provider) return;
                          setSettings({
                            ...settings,
                            llm: {
                              ...(settings.llm || {}),
                              [tierKey]: {
                                ...tierConfig,
                                model: e.target.value,
                              },
                            },
                          });
                        }}
                        placeholder="claude-haiku-4-5"
                        className="w-full px-3 py-2 thick-border bg-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-sidebar-bg"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                        API Key
                      </label>
                      <input
                        type="password"
                        value={tierConfig?.apiKey ?? ""}
                        onChange={(e) => {
                          if (!tierConfig?.provider) return;
                          setSettings({
                            ...settings,
                            llm: {
                              ...(settings.llm || {}),
                              [tierKey]: {
                                ...tierConfig,
                                apiKey: e.target.value,
                              },
                            },
                          });
                        }}
                        placeholder="sk-..."
                        className="w-full px-3 py-2 thick-border bg-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-sidebar-bg"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider opacity-60 mb-2">
                        Base URL（可选）
                      </label>
                      <input
                        type="text"
                        value={tierConfig?.baseUrl ?? ""}
                        onChange={(e) => {
                          if (!tierConfig?.provider) return;
                          setSettings({
                            ...settings,
                            llm: {
                              ...(settings.llm || {}),
                              [tierKey]: {
                                ...tierConfig,
                                baseUrl: e.target.value,
                              },
                            },
                          });
                        }}
                        placeholder="https://api.example.com/v1"
                        className="w-full px-3 py-2 thick-border bg-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-sidebar-bg"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Save Button */}
        <div className="flex items-center justify-between thick-border-t pt-6">
          <div className="text-sm opacity-60">
            <span className="material-symbols-outlined text-base align-middle mr-1">info</span>
            配置修改后需要 <strong>重启服务</strong> 才能生效
          </div>
          <div className="flex gap-3">
            <button
              onClick={handleRestart}
              disabled={restarting}
              className="px-6 py-3 thick-border comic-shadow bg-sidebar-bg hover:bg-black/10 font-headline font-black text-sm uppercase tracking-wider hover:translate-x-1 hover:translate-y-1 hover:shadow-none transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {restarting ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  重启中...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">refresh</span>
                  重启服务
                </span>
              )}
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-8 py-3 thick-border comic-shadow bg-active-pink text-white font-headline font-black text-sm uppercase tracking-wider hover:translate-x-1 hover:translate-y-1 hover:shadow-none transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  保存中...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">save</span>
                  保存设置
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
