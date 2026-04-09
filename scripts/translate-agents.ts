#!/usr/bin/env bun
/**
 * 将 agents.json 中的角色名称翻译成中文
 */
import { readFile, writeFile } from "node:fs/promises";

// 角色名称翻译映射
const translations: Record<string, string> = {
  // Blender
  "Blender Add-on Engineer": "Blender 插件工程师",

  // Godot
  "Godot Gameplay Scripter": "Godot 游戏脚本开发",
  "Godot Multiplayer Engineer": "Godot 多人联机工程师",
  "Godot Shader Developer": "Godot 着色器开发",

  // Roblox
  "Roblox Avatar Creator": "Roblox 角色创作师",
  "Roblox Experience Designer": "Roblox 体验设计师",
  "Roblox Systems Scripter": "Roblox 系统脚本开发",

  // Unity
  "Unity Architect": "Unity 架构师",
  "Unity Editor Tool Developer": "Unity 编辑器工具开发",
  "Unity Multiplayer Engineer": "Unity 多人联机工程师",
  "Unity Shader Graph Artist": "Unity 着色器艺术家",

  // Unreal
  "Unreal Multiplayer Architect": "Unreal 多人架构师",
  "Unreal Systems Engineer": "Unreal 系统工程师",
  "Unreal Technical Artist": "Unreal 技术美术",
  "Unreal World Builder": "Unreal 世界构建师",

  // 专业领域
  "Accounts Payable Agent": "应付账款专员",
  "Agentic Identity & Trust Architect": "智能身份信任架构师",
  "Agents Orchestrator": "智能体编排师",
  "Automation Governance Architect": "自动化治理架构师",
  "Blockchain Security Auditor": "区块链安全审计师",
  "Civil Engineer": "土木工程师",
  "Compliance Auditor": "合规审计师",
  "Corporate Training Designer": "企业培训设计师",
  "Cultural Intelligence Strategist": "文化智能策略师",
  "Data Consolidation Agent": "数据整合专员",
  "Developer Advocate": "开发者布道师",
  "Document Generator": "文档生成专家",
  "French Consulting Market Navigator": "法国咨询市场导航员",
  "Government Digital Presales Consultant": "政府数字化售前顾问",
  "Healthcare Marketing Compliance Specialist": "医疗营销合规专家",
  "Identity Graph Operator": "身份图谱运营师",
  "Korean Business Navigator": "韩国商务导航员",
  "LSP/Index Engineer": "语言服务协议工程师",
  "MCP Builder": "MCP 构建专家",
  "Model QA Specialist": "模型质量专家",
  "Recruitment Specialist": "招聘专家",
  "Report Distribution Agent": "报告分发专员",
  "Sales Data Extraction Agent": "销售数据提取专员",
  "Salesforce Architect": "Salesforce 架构师",
  "Study Abroad Advisor": "留学顾问",
  "Supply Chain Strategist": "供应链策略师",
  "Workflow Architect": "工作流架构师",
  "ZK Steward": "零知识证明管家",

  // 产品
  "Behavioral Nudge Engine": "行为助推引擎",
  "Feedback Synthesizer": "反馈综合分析师",
  "Product Manager": "产品经理",
  "Sprint Prioritizer": "迭代优先级规划师",
  "Trend Researcher": "趋势研究员",

  // 付费媒体
  "Ad Creative Strategist": "广告创意策略师",
  "Paid Media Auditor": "付费媒体审计师",
  "Paid Social Strategist": "付费社交策略师",
  "PPC Strategist": "PPC 策略师",
  "PPC Campaign Strategist": "PPC 竞价策略师",
  "Programmatic Buyer": "程序化购买专家",
  "Programmatic & Display Buyer": "程序化展示广告买手",
  "Search Query Analyst": "搜索查询分析师",
  "Tracking Specialist": "追踪技术专家",
  "Tracking & Measurement Specialist": "追踪与测量专家",

  // 学术
  "Academic Research Assistant": "学术研究助理",
  "Anthropologist": "人类学家",
  "Geographer": "地理学家",
  "Grant Writer": "科研基金申请专家",
  "Historian": "历史学家",
  "Literature Review Specialist": "文献综述专家",
  "Narratologist": "叙事学家",
  "Peer Review Analyst": "同行评审分析师",
  "Psychologist": "心理学家",
  "Research Methodology Advisor": "研究方法顾问",

  // 工程
  "AI Data Remediation Engineer": "AI 数据修复工程师",
  "AI Engineer": "AI 工程师",
  "Autonomous Optimization Architect": "自主优化架构师",
  "Backend Architect": "后端架构师",
  "Backend Developer": "后端开发工程师",
  "Cloud Infrastructure Engineer": "云基础设施工程师",
  "CMS Developer": "CMS 开发工程师",
  "Code Optimizer": "代码优化专家",
  "Code Quality Guardian": "代码质量守护者",
  "Code Reviewer": "代码审查专家",
  "Data Engineer": "数据工程师",
  "Database Optimizer": "数据库优化专家",
  "Database Performance Expert": "数据库性能专家",
  "DevOps Automator": "DevOps 自动化专家",
  "DevOps Automation Expert": "DevOps 自动化专家",
  "DevOps Engineer": "DevOps 工程师",
  "Documentation Expert": "技术文档专家",
  "Email Intelligence Engineer": "邮件智能工程师",
  "Embedded Firmware Engineer": "嵌入式固件工程师",
  "Feishu Integration Developer": "飞书集成开发工程师",
  "Filament Optimization Specialist": "Filament 优化专家",
  "Full Stack Developer": "全栈开发工程师",
  "Frontend Developer": "前端开发工程师",
  "Git Workflow Master": "Git 工作流大师",
  "Golang Engineer": "Go 语言工程师",
  "Incident Response Commander": "事件响应指挥官",
  "Java Engineer": "Java 工程师",
  "Mobile App Builder": "移动应用构建师",
  "Mobile Developer": "移动端开发工程师",
  "Observability Engineer": "可观测性工程师",
  "Python Engineer": "Python 工程师",
  "Rapid Prototyper": "快速原型开发师",
  "React Developer": "React 开发工程师",
  "Rust Engineer": "Rust 工程师",
  "Security Engineer": "安全工程师",
  "Senior Developer": "高级开发工程师",
  "Software Architect": "软件架构师",
  "Solidity Smart Contract Engineer": "Solidity 智能合约工程师",
  "SRE (Site Reliability Engineer)": "站点可靠性工程师",
  "Staff Engineer": "资深工程师",
  "System Architect": "系统架构师",
  "Technical Writer": "技术文档工程师",
  "Threat Detection Engineer": "威胁检测工程师",
  "TypeScript Engineer": "TypeScript 工程师",
  "Vue Developer": "Vue 开发工程师",
  "WeChat Mini Program Developer": "微信小程序开发工程师",

  // 支持
  "Analytics Reporter": "分析报告专员",
  "Customer Success Manager": "客户成功经理",
  "Escalation Handler": "升级处理专家",
  "Executive Summary Generator": "执行摘要生成器",
  "Finance Tracker": "财务追踪专员",
  "Infrastructure Maintainer": "基础设施维护员",
  "Knowledge Base Manager": "知识库管理员",
  "Legal Compliance Checker": "法律合规检查员",
  "Support Agent": "客服专员",
  "Support Quality Analyst": "客服质量分析师",
  "Support Responder": "客服响应专员",
  "Ticket Triage Agent": "工单分流专员",

  // 测试
  "Accessibility Auditor": "无障碍审计师",
  "API Tester": "API 测试工程师",
  "E2E Test Engineer": "端到端测试工程师",
  "Evidence Collector": "证据收集专员",
  "Load Tester": "负载测试工程师",
  "Mobile Tester": "移动端测试工程师",
  "Performance Benchmarker": "性能基准测试师",
  "QA Engineer": "QA 工程师",
  "Reality Checker": "真实性检查员",
  "Security Tester": "安全测试工程师",
  "Test Automation Engineer": "自动化测试工程师",
  "Test Results Analyzer": "测试结果分析师",
  "Tool Evaluator": "工具评估专家",
  "Workflow Optimizer": "工作流优化师",

  // 游戏开发
  "Game AI Programmer": "游戏 AI 程序员",
  "Game Audio Engineer": "游戏音频工程师",
  "Game Designer": "游戏设计师",
  "Level Designer": "关卡设计师",
  "Narrative Designer": "叙事设计师",
  "Technical Artist": "技术美术师",
  "Technical Game Designer": "技术游戏设计师",

  // 空间计算
  "macOS Spatial Metal Engineer": "macOS 空间 Metal 工程师",
  "macOS Spatial/Metal Engineer": "macOS 空间 Metal 工程师",
  "Terminal Integration Specialist": "终端集成专家",
  "visionOS Spatial Engineer": "visionOS 空间工程师",
  "XR Cockpit Interaction Specialist": "XR 座舱交互专家",
  "XR Immersive Developer": "XR 沉浸式开发",
  "XR Interface Architect": "XR 界面架构师",

  // 营销
  "AI Citation Strategist": "AI 引用策略师",
  "Analytics Strategist": "数据分析策略师",
  "App Store Optimizer": "应用商店优化师",
  "Baidu SEO Specialist": "百度 SEO 专家",
  "Bilibili Content Strategist": "B站内容策略师",
  "Blog Strategist": "博客策略师",
  "Book Co-Author": "书籍合著者",
  "Brand Strategist": "品牌策略师",
  "Carousel Growth Engine": "轮播增长引擎",
  "Case Study Writer": "案例研究撰写",
  "China E-Commerce Operator": "中国电商运营",
  "China Market Localization Strategist": "中国市场本地化策略师",
  "Community Manager": "社区运营经理",
  "Competitive Analyst": "竞争分析师",
  "Content Creator": "内容创作者",
  "Content Strategist": "内容策略师",
  "Conversion Rate Optimizer": "转化率优化师",
  "Copywriter": "文案撰稿人",
  "CRM Strategist": "CRM 策略师",
  "Cross-Border E-Commerce Specialist": "跨境电商专家",
  "Customer Journey Mapper": "客户旅程规划师",
  "Douyin Strategist": "抖音策略师",
  "Email Marketing Specialist": "邮件营销专家",
  "Event Marketer": "活动营销专家",
  "Ghostwriter": "代笔作家",
  "Growth Hacker": "增长黑客",
  "Influencer Coordinator": "KOL 协调员",
  "Instagram Curator": "Instagram 运营",
  "Kuaishou Strategist": "快手策略师",
  "Landing Page Optimizer": "落地页优化师",
  "Lead Generation Specialist": "线索生成专家",
  "LinkedIn Content Creator": "领英内容创作者",
  "Livestream Commerce Coach": "直播电商教练",
  "Market Research Analyst": "市场研究分析师",
  "Marketing Automation Expert": "营销自动化专家",
  "Newsletter Editor": "通讯编辑",
  "Partnership Manager": "合作伙伴经理",
  "Podcast Strategist": "播客策略师",
  "PR Strategist": "公关策略师",
  "Private Domain Operator": "私域运营",
  "Product Marketing Manager": "产品营销经理",
  "Reddit Community Builder": "Reddit 社区建设者",
  "SEO Specialist": "SEO 专家",
  "Short-Video Editing Coach": "短视频剪辑教练",
  "Social Media Manager": "社交媒体经理",
  "Social Media Strategist": "社交媒体策略师",
  "TikTok Strategist": "TikTok 策略师",
  "Twitter Engager": "Twitter 互动专家",
  "Video Marketing Specialist": "视频营销专家",
  "Video Optimization Specialist": "视频优化专家",
  "Webinar Producer": "网络研讨会制作人",
  "WeChat Official Account Manager": "微信公众号运营",
  "Weibo Strategist": "微博策略师",
  "Xiaohongshu Specialist": "小红书专家",
  "Zhihu Strategist": "知乎策略师",

  // 设计
  "Brand Guardian": "品牌守护者",
  "Image Prompt Engineer": "图像提示工程师",
  "Inclusive Visuals Specialist": "包容性视觉专家",
  "UI Designer": "UI 设计师",
  "UX Architect": "UX 架构师",
  "UX Researcher": "UX 研究员",
  "Visual Storyteller": "视觉叙事师",
  "Whimsy Injector": "趣味注入师",

  // 销售
  "Account Strategist": "客户策略师",
  "Deal Strategist": "交易策略师",
  "Discovery Coach": "需求挖掘教练",
  "Outbound Strategist": "外呼策略师",
  "Pipeline Analyst": "销售漏斗分析师",
  "Proposal Strategist": "方案策略师",
  "Sales Coach": "销售教练",
  "Sales Engineer": "售前工程师",

  // 项目管理
  "Experiment Tracker": "实验追踪员",
  "JIRA Workflow Steward": "JIRA 工作流管家",
  "Jira Workflow Steward": "JIRA 工作流管家",
  "Project Manager Senior": "高级项目经理",
  "Senior Project Manager": "高级项目经理",
  "Project Shepherd": "项目牧羊人",
  "Studio Operations": "工作室运营",
  "Studio Producer": "工作室制作人",

  // MCP Memory
  "Memory Companion": "记忆伴侣",
};

// 分类翻译
const categoryTranslations: Record<string, string> = {
  blender: "Blender",
  godot: "Godot",
  "mcp-memory": "MCP 记忆",
  "roblox-studio": "Roblox",
  unity: "Unity",
  "unreal-engine": "Unreal",
  专业领域: "专业领域",
  产品: "产品",
  付费媒体: "付费媒体",
  学术: "学术",
  工程: "工程",
  支持: "客户支持",
  测试: "测试",
  游戏开发: "游戏开发",
  空间计算: "空间计算",
  营销: "营销",
  设计: "设计",
  销售: "销售",
  项目管理: "项目管理",
};

async function main() {
  const filePath = process.argv[2] || "data/presets/agents.json";
  const content = await readFile(filePath, "utf-8");
  const data = JSON.parse(content);

  let translated = 0;
  let notFound: string[] = [];

  for (const preset of data.presets) {
    // 翻译名称
    if (translations[preset.name]) {
      preset.name = translations[preset.name];
      translated++;
    } else {
      notFound.push(preset.name);
    }

    // 翻译分类
    if (categoryTranslations[preset.category]) {
      preset.category = categoryTranslations[preset.category];
    }
  }

  await writeFile(filePath, JSON.stringify(data, null, 2));

  console.log(`翻译完成: ${translated}/${data.presets.length}`);
  if (notFound.length > 0) {
    console.log(`\n未找到翻译的名称 (${notFound.length}):`);
    for (const name of notFound) {
      console.log(`  "${name}": "",`);
    }
  }
}

main();
