#!/usr/bin/env node
/**
 * 测试脚本加载器
 */

const path = require('path')

// 手动设置 paths
const projectRoot = path.resolve(__dirname)
const agentsPath = path.join(projectRoot, 'agents')
const outPath = path.join(projectRoot, 'out/main')

console.log('Testing Script Loader')
console.log('Project Root:', projectRoot)
console.log('Agents Path:', agentsPath)
console.log('Out Path:', outPath)
console.log('---')

// 动态导入 ScriptLoader
const { ScriptLoader } = require(path.join(outPath, 'script/ScriptLoader.js'))

const loader = new ScriptLoader(agentsPath)
loader.loadAllScripts()

const allScripts = loader.getAllScripts()
console.log(`Total scripts loaded: ${allScripts.length}`)
console.log('---')

// 按 agent 分组
const scriptsByAgent = new Map()
for (const script of allScripts) {
  if (!scriptsByAgent.has(script.agentName)) {
    scriptsByAgent.set(script.agentName, [])
  }
  scriptsByAgent.get(script.agentName).push(script)
}

for (const [agentName, scripts] of scriptsByAgent.entries()) {
  console.log(`\n${agentName} (${scripts.length} scripts):`)
  for (const script of scripts) {
    console.log(`  - ${script.metadata.display_name} (${script.type})`)
    console.log(`    Keywords: ${script.metadata.keywords?.slice(0, 5).join(', ')}...`)
  }
}

// 测试小红书搜索脚本
console.log('\n--- Testing Xiaohongshu Search Script ---')
const xhsScripts = allScripts.filter(s => s.metadata.name === 'xiaohongshu_search')
if (xhsScripts.length > 0) {
  const script = xhsScripts[0]
  console.log('Found:', script.metadata.display_name)
  console.log('Keywords:', script.metadata.keywords)
  console.log('Parameters:', script.metadata.parameters)
} else {
  console.log('⚠️  Xiaohongshu search script not found!')
}
