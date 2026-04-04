import { useState } from "react";
import { ChatHeader } from "../components/chat/ChatHeader";
import { MessageInput } from "../components/chat/MessageInput";
import { type MessageData } from "../components/chat/MessageItem";
import { MessageList } from "../components/chat/MessageList";
import { ThreadMessage } from "../components/thread/ThreadMessage";
import { ThreadPanel } from "../components/thread/ThreadPanel";

const DEMO_MESSAGES: MessageData[] = [
  {
    id: "1",
    author: "ETN程序员",
    authorRole: "ENGINEER",
    time: "12:51",
    content:
      '小程序 feat/clip-helper 已合并到 main 并推送 ✅',
    codeBlock: {
      language: "Terminal Output",
      code: "7d4d07d..80efbb7 main -> main (Fast-forward, 7 files, +513/-12)",
    },
  },
  {
    id: "2",
    author: "ETN产品经理",
    authorRole: "PRODUCT",
    time: "12:51",
    content: "@OwenXu 本次部署全部验证通过 ✅",
    table: {
      headers: ["修复项", "状态"],
      rows: [
        ["Telegram Bot 上线", "✅ etn_clip_bot 正常运行"],
        ["即刻 Notion 写入修复", '✅ "未知类型"错误已消除'],
        ["NPE 队列阻塞防护", "✅ null-safe 比较已上线"],
        ["用户 1908 即刻内容恢复", "✅ 已重新入队，自动写入 Notion"],
      ],
    },
    listItems: [
      "小程序「剪藏助手」页面: feat/clip-helper 代码已就绪，需提交微信审核，预计 1-3 天上线",
      "Telegram Bot 人工交互测试 (/start、/bind、链接剪藏) 需真实 Telegram 客户端完成",
    ],
  },
  {
    id: "3",
    author: "ETN产品经理",
    authorRole: "PRODUCT",
    time: "12:52",
    content:
      "@OwenXu 小程序 feat/clip-helper 已合并到 main ✅",
    listItems: [
      "拉取最新 main 代码",
      '点击「上传」提交新版本',
      "在微信公众号后台提交审核",
    ],
  },
];

export function ChannelPage() {
  const [threadOpen, setThreadOpen] = useState(true);
  const [messages, setMessages] = useState<MessageData[]>(DEMO_MESSAGES);

  function handleSend(content: string, _asTask: boolean) {
    const newMsg: MessageData = {
      id: Date.now().toString(),
      author: "OwenXu",
      time: new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      content,
    };
    setMessages((prev) => [...prev, newMsg]);
  }

  return (
    <>
      <ChatHeader channelName="ETN项目会" memberCount={7} />
      <div className="flex-1 flex overflow-hidden">
        {/* Message Column */}
        <div className="flex-1 flex flex-col min-w-0">
          <MessageList messages={messages} />
          <MessageInput channelName="ETN项目会" onSend={handleSend} />
        </div>

        {/* Thread Panel */}
        {threadOpen && (
          <ThreadPanel
            channelName="ETN项目会"
            onClose={() => setThreadOpen(false)}
          >
            {/* Thread Root Message */}
            <div className="p-3 bg-white thick-border space-y-3 relative">
              <div className="flex items-start gap-2">
                <div className="w-6 h-6 bg-black shrink-0 flex items-center justify-center">
                  <span className="text-white text-[8px] font-black">ET</span>
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-[11px]">ETN产品经理</span>
                    <span className="text-[9px] opacity-40">
                      专门负责产品经理和测试 12:51
                    </span>
                  </div>
                  <p className="text-[11px] mt-1">
                    @OwenXu 本次部署全部验证通过 ✅
                  </p>
                </div>
              </div>

              {/* Mini Table in Thread */}
              <div className="thick-border overflow-hidden">
                <table className="w-full text-[10px] font-bold">
                  <thead>
                    <tr className="bg-cyan-accent border-b-2 border-black">
                      <th className="p-1.5 text-left thick-border-r">修复项</th>
                      <th className="p-1.5 text-left">状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-black">
                      <td className="p-1.5 thick-border-r">Telegram Bot 上线</td>
                      <td className="p-1.5">✅ etn_clip_bot 正常运行</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-1.5 thick-border-r">
                        即刻 Notion 写入修复
                      </td>
                      <td className="p-1.5">✅ "未知类型"错误已消除</td>
                    </tr>
                    <tr className="border-b border-black">
                      <td className="p-1.5 thick-border-r">
                        NPE 队列阻塞防护
                      </td>
                      <td className="p-1.5">✅ null-safe 比较已上线</td>
                    </tr>
                    <tr>
                      <td className="p-1.5 thick-border-r">
                        用户 1908 即刻内容恢复
                      </td>
                      <td className="p-1.5">✅ 已重新入队</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Reply Separator */}
            <div className="flex items-center gap-4 py-2">
              <div className="flex-1 h-[1px] bg-black/10" />
              <span className="text-[10px] text-gray-400 font-bold uppercase">
                1 reply
              </span>
              <div className="flex-1 h-[1px] bg-black/10" />
            </div>

            {/* Thread Reply */}
            <ThreadMessage
              author="OwenXu"
              time="12:53"
              content="查看下 1908 的则个剪藏成功没"
              avatarBg="bg-avatar-purple"
              avatarIcon="person"
            />
          </ThreadPanel>
        )}
      </div>
    </>
  );
}
