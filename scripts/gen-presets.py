#!/usr/bin/env python3
"""
从 jnMetaCode/agency-agents-zh 生成 data/presets/agents.json
"""

import os
import re
import json
import time
import urllib.request
from datetime import datetime, timezone

PROXY = "http://127.0.0.1:7897"
BASE_URL = "https://raw.githubusercontent.com/jnMetaCode/agency-agents-zh/main"
OUTPUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                      "packages", "server", "data", "presets", "agents.json")

# 路径前缀 → 中文分类
CATEGORY_MAP = {
    "academic": "学术",
    "design": "设计",
    "engineering": "工程",
    "finance": "金融",
    "game-development/blender": "blender",
    "game-development/godot": "godot",
    "game-development/unity": "unity",
    "game-development/unreal-engine": "unreal-engine",
    "game-development/roblox-studio": "roblox-studio",
    "game-development": "游戏开发",
    "hr": "人力资源",
    "legal": "法务",
    "marketing": "营销",
    "paid-media": "付费媒体",
    "product": "产品",
    "project-management": "项目管理",
    "sales": "销售",
    "spatial-computing": "空间计算",
    "specialized": "专业领域",
    "strategy": "战略",
    "supply-chain": "供应链",
    "support": "支持",
    "testing": "测试",
}

# 分类 → emoji
CATEGORY_EMOJI = {
    "学术": "📚",
    "设计": "🎨",
    "工程": "⚙️",
    "金融": "💰",
    "blender": "🎭",
    "godot": "🎮",
    "unity": "🕹️",
    "unreal-engine": "🎬",
    "roblox-studio": "🤖",
    "游戏开发": "🎯",
    "人力资源": "👥",
    "法务": "⚖️",
    "营销": "📣",
    "付费媒体": "📊",
    "产品": "📦",
    "项目管理": "📋",
    "销售": "💼",
    "空间计算": "🥽",
    "专业领域": "🔬",
    "战略": "♟️",
    "供应链": "🚚",
    "支持": "🛠️",
    "测试": "🧪",
}

# slug 关键词 → emoji（更精确的匹配）
SLUG_EMOJI = {
    "ai-engineer": "🤖", "ai-data": "🔧", "backend-architect": "🏗️",
    "frontend-developer": "🖥️", "security-engineer": "🔒",
    "threat-detection": "🕵️", "code-reviewer": "👁️",
    "data-engineer": "📊", "database-optimizer": "🗄️",
    "devops": "🚀", "sre": "🔧", "technical-writer": "📝",
    "mobile-app": "📱", "git-workflow": "🔀", "incident-response": "🚨",
    "rapid-prototyper": "⚡", "senior-developer": "👨‍💻",
    "cms-developer": "📰", "fpga": "🔌", "embedded": "💻",
    "feishu": "🪶", "dingtalk": "💬", "wechat-mini": "💚",
    "solidity": "⛓️", "blockchain-security": "🔐",
    "product-manager": "🧭", "ux-architect": "🏛️",
    "ux-researcher": "🔍", "ui-designer": "✏️",
    "brand-guardian": "🛡️", "visual-storyteller": "🎞️",
    "image-prompt-engineer": "🖼️",
    "growth-hacker": "📈", "seo-specialist": "🔎",
    "content-creator": "✍️", "social-media": "📲",
    "xiaohongshu": "📮", "douyin": "🎵", "bilibili": "📺",
    "tiktok": "🎵", "weibo": "🐦", "podcast": "🎙️",
    "book-co-author": "📖", "livestream": "📡",
    "sales-coach": "🏆", "sales-engineer": "🔧",
    "deal-strategist": "🤝", "pipeline-analyst": "📊",
    "prompt-engineer": "💬", "mcp-builder": "🔧",
    "meeting-assistant": "📅", "document-generator": "📄",
    "risk-assessor": "⚠️", "compliance-auditor": "✅",
    "civil-engineer": "🏛️", "gaokao": "🎓",
    "study-abroad": "✈️", "training-designer": "🎓",
    "healthcare": "🏥", "government": "🏛️",
    "pricing-optimizer": "💲", "developer-advocate": "📢",
    "workflow-architect": "⚡", "orchestrator": "🎻",
    "identity": "🆔", "zk-steward": "🔮",
    "testing-api": "🔌", "accessibility": "♿",
    "performance-benchmarker": "⏱️",
    "supply-chain-inventory": "📦", "route-optimizer": "🗺️",
    "vendor-evaluator": "🤝",
    "project-shepherd": "🐑", "studio-producer": "🎬",
    "experiment-tracker": "🧫",
    "macos-spatial": "🍎", "visionos": "🥽", "xr-": "🌐",
    "unreal-multiplayer": "🌍", "unity-architect": "🏗️",
    "game-audio": "🎵", "game-designer": "🎲",
    "level-designer": "🗺️", "narrative-designer": "📖",
    "technical-artist": "🎨",
}

def get_emoji(slug: str, category: str) -> str:
    for key, emoji in SLUG_EMOJI.items():
        if key in slug:
            return emoji
    return CATEGORY_EMOJI.get(category, "🤖")

def get_category(path: str) -> str:
    # 先尝试更长的前缀（子目录）
    for prefix in sorted(CATEGORY_MAP.keys(), key=len, reverse=True):
        if path.startswith(prefix + "/") or path.startswith(prefix):
            return CATEGORY_MAP[prefix]
    return "专业领域"

def parse_frontmatter(content: str):
    if not content.startswith("---"):
        return {}, content
    end = content.find("\n---", 3)
    if end == -1:
        return {}, content
    frontmatter = content[3:end].strip()
    body = content[end + 4:].strip()
    meta = {}
    for line in frontmatter.split("\n"):
        if ":" in line:
            key, _, val = line.partition(":")
            meta[key.strip()] = val.strip()
    return meta, body

def fetch_url(url: str) -> str:
    proxy_handler = urllib.request.ProxyHandler({"http": PROXY, "https": PROXY})
    opener = urllib.request.build_opener(proxy_handler)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with opener.open(req, timeout=30) as resp:
        return resp.read().decode("utf-8")

def get_all_agent_paths():
    catalog = fetch_url(f"{BASE_URL}/CATALOG.md")
    pattern = re.compile(r"`([^`]+\.md)`")
    return pattern.findall(catalog)

def main():
    print("获取 Agent 列表...")
    paths = get_all_agent_paths()
    print(f"共 {len(paths)} 个 Agent")

    presets = []
    failed = []

    for i, path in enumerate(paths):
        basename = os.path.basename(path)
        slug = basename.replace(".md", "")
        category = get_category(path)

        try:
            url = f"{BASE_URL}/{path}"
            print(f"[{i+1}/{len(paths)}] {slug}...")
            content = fetch_url(url)
            meta, body = parse_frontmatter(content)

            name = meta.get("name", slug).strip('"\'')
            description = meta.get("description", "").strip('"\'')
            color = meta.get("color", "gray").strip('"\'') or "gray"
            emoji = get_emoji(slug, category)

            # vibe = description 的前80字符（如有）
            vibe = description[:80] if description else name

            presets.append({
                "id": slug,
                "name": name,
                "description": description,
                "emoji": emoji,
                "color": color,
                "vibe": vibe,
                "category": category,
                "systemPrompt": body,
            })
            time.sleep(0.05)
        except Exception as e:
            failed.append((slug, str(e)))
            print(f"  ✗ 失败: {e}")

    # 写文件
    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
    data = {
        "version": 1,
        "source": "https://github.com/jnMetaCode/agency-agents-zh",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(presets),
        "presets": presets,
    }
    with open(OUTPUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"\n✓ 写入 {OUTPUT}")
    print(f"  共 {len(presets)} 个预设，{len(failed)} 个失败")
    if failed:
        for s, e in failed:
            print(f"  - {s}: {e}")

if __name__ == "__main__":
    main()
