#!/usr/bin/env python3
"""
批量从 jnMetaCode/agency-agents-zh 导入 Agent 角色到 Nexora 格式
跳过已存在的 Agent（基于目录名）
"""

import os
import re
import time
import urllib.request
import json

PROXY = "http://127.0.0.1:7897"
BASE_URL = "https://raw.githubusercontent.com/jnMetaCode/agency-agents-zh/main"
AGENTS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "agents")

# 需要跳过的 Agent（与现有 Agent 重复）
SKIP_SLUGS = {
    "engineering-backend-architect",  # 已有 engineering-backend-architect 目录
    "engineering-software-architect",  # 已有 architect 目录（架构师）
}

# 根据分类决定模型层级
def infer_model(slug: str, category: str) -> str:
    expensive_keywords = [
        "architect", "senior", "orchestrator", "strategy", "strategic",
        "autonomous-optimization", "incident-response", "security-engineer",
        "threat-detection", "blockchain-security", "zk-steward",
        "ai-engineer", "software-architect", "sre", "fpga"
    ]
    cheap_keywords = [
        "analytics", "reporter", "tracker", "recruiter",
        "invoice", "accounts-payable", "report-distribution",
        "data-extraction", "evidence-collector"
    ]
    for kw in expensive_keywords:
        if kw in slug:
            return "expensive"
    for kw in cheap_keywords:
        if kw in slug:
            return "cheap"
    return "standard"

# 根据分类决定工具集
def infer_tools(slug: str, category: str) -> list:
    technical_categories = {
        "engineering", "game-development", "testing",
        "spatial-computing", "specialized"
    }
    technical_slugs_keywords = [
        "developer", "engineer", "architect", "programmer",
        "devops", "sre", "security", "firmware", "fpga",
        "blockchain", "solidity", "mcp-builder", "lsp-index",
        "cms", "mobile-app", "rapid-prototyper", "git-workflow",
        "embedded", "iot", "wechat-mini", "dingtalk", "feishu"
    ]
    if category in technical_categories:
        return ["Read", "Edit", "Write", "Bash", "Glob", "Grep"]
    for kw in technical_slugs_keywords:
        if kw in slug:
            return ["Read", "Edit", "Write", "Bash", "Glob", "Grep"]
    return ["Read", "Glob", "Grep"]

def parse_frontmatter(content: str):
    """解析 YAML frontmatter，返回 (meta_dict, body)"""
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
    proxy_handler = urllib.request.ProxyHandler({
        "http": PROXY,
        "https": PROXY,
    })
    opener = urllib.request.build_opener(proxy_handler)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with opener.open(req, timeout=30) as resp:
        return resp.read().decode("utf-8")

def get_all_agent_paths():
    """从 CATALOG.md 获取所有 Agent 文件路径"""
    catalog = fetch_url(f"{BASE_URL}/CATALOG.md")
    pattern = re.compile(r"`([^`]+\.md)`")
    paths = pattern.findall(catalog)
    return paths

def slug_from_path(path: str) -> str:
    """从路径提取 slug，例如 engineering/engineering-frontend-developer.md → engineering-frontend-developer"""
    basename = os.path.basename(path)
    return basename.replace(".md", "")

def category_from_path(path: str) -> str:
    """从路径提取分类"""
    parts = path.split("/")
    return parts[0] if parts else "unknown"

def create_agent(slug: str, display_name: str, description: str, body: str, category: str):
    """创建 Agent 目录、agent.yaml、AGENT.md"""
    agent_dir = os.path.join(AGENTS_DIR, slug)
    os.makedirs(agent_dir, exist_ok=True)
    memory_dir = os.path.join(agent_dir, "memory")
    os.makedirs(memory_dir, exist_ok=True)

    model = infer_model(slug, category)
    tools = infer_tools(slug, category)

    # 写 agent.yaml
    tools_yaml = "\n".join(f"  - {t}" for t in tools)
    yaml_content = f"""name: {slug}
displayName: {display_name}
description: {description}
skills: []
model: {model}
tools:
{tools_yaml}
"""
    with open(os.path.join(agent_dir, "agent.yaml"), "w", encoding="utf-8") as f:
        f.write(yaml_content)

    # 写 AGENT.md
    with open(os.path.join(agent_dir, "AGENT.md"), "w", encoding="utf-8") as f:
        f.write(body)

    # 写空的 MEMORY.md
    memory_file = os.path.join(memory_dir, "MEMORY.md")
    if not os.path.exists(memory_file):
        with open(memory_file, "w", encoding="utf-8") as f:
            f.write("")

def main():
    print(f"获取 Agent 列表...")
    paths = get_all_agent_paths()
    print(f"共找到 {len(paths)} 个 Agent")

    skipped_existing = []
    skipped_duplicate = []
    created = []
    failed = []

    for i, path in enumerate(paths):
        slug = slug_from_path(path)
        category = category_from_path(path)
        agent_dir = os.path.join(AGENTS_DIR, slug)

        # 检查是否需要跳过
        if slug in SKIP_SLUGS:
            skipped_duplicate.append(slug)
            print(f"[{i+1}/{len(paths)}] 跳过（重复）: {slug}")
            continue

        if os.path.exists(agent_dir):
            skipped_existing.append(slug)
            print(f"[{i+1}/{len(paths)}] 跳过（已存在）: {slug}")
            continue

        # 下载并解析
        try:
            url = f"{BASE_URL}/{path}"
            print(f"[{i+1}/{len(paths)}] 下载: {slug}...")
            content = fetch_url(url)
            meta, body = parse_frontmatter(content)

            display_name = meta.get("name", slug)
            description = meta.get("description", "")
            # 去掉 description 中可能的引号
            description = description.strip('"\'')

            create_agent(slug, display_name, description, body, category)
            created.append(slug)
            print(f"  ✓ 创建完成: {display_name} ({model_of(slug, category)})")
            # 避免请求过快
            time.sleep(0.1)
        except Exception as e:
            failed.append((slug, str(e)))
            print(f"  ✗ 失败: {slug} - {e}")

    print("\n" + "="*50)
    print(f"完成！创建: {len(created)}，跳过（已存在）: {len(skipped_existing)}，跳过（重复）: {len(skipped_duplicate)}，失败: {len(failed)}")
    if failed:
        print("失败列表:")
        for slug, err in failed:
            print(f"  - {slug}: {err}")

def model_of(slug, category):
    return infer_model(slug, category)

if __name__ == "__main__":
    main()
