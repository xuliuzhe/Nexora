import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipcChannels'

/**
 * Static topology data for the 3-layer agent hierarchy.
 *
 * This returns the built-in topology as defined in bootstrap.ts.
 * All agents start as 'idle'. Live status updates will come in Phase 5.
 */

interface TopologyNode {
  name: string
  displayName: string
  layer: 'director' | 'manager' | 'worker'
  status: 'idle' | 'working' | 'waiting' | 'collaborating' | 'error'
  icon: string
  description: string
  capabilities: string[]
  tools: string[]
  skills: string[]
  managerName?: string
  workerNames?: string[]
}

function buildTopologyState(): TopologyNode[] {
  return [
    // Layer 1: Director
    {
      name: 'director',
      displayName: '总监 Director',
      layer: 'director',
      status: 'idle',
      icon: '👔',
      description: '最高层协调者，负责意图分类、任务规划和多 Agent 编排',
      capabilities: ['intent-classification', 'task-planning', 'orchestration'],
      tools: [],
      skills: [],
      workerNames: ['research_mgr', 'dev_mgr', 'content_mgr', 'data_mgr'],
    },

    // Layer 2: Managers
    {
      name: 'research_mgr',
      displayName: '研究部经理',
      layer: 'manager',
      status: 'idle',
      icon: '🔬',
      description: '管理信息搜集和分析团队，负责竞品调研、数据采集和研究报告',
      capabilities: ['research', 'analysis', 'report'],
      tools: [],
      skills: [],
      managerName: 'director',
      workerNames: ['research', 'summary'],
    },
    {
      name: 'dev_mgr',
      displayName: '开发部经理',
      layer: 'manager',
      status: 'idle',
      icon: '💻',
      description: '管理代码开发和测试团队，负责功能开发、代码审查和部署发布',
      capabilities: ['coding', 'testing', 'deployment'],
      tools: [],
      skills: [],
      managerName: 'director',
      workerNames: ['coding', 'file', 'test_agent'],
    },
    {
      name: 'content_mgr',
      displayName: '内容部经理',
      layer: 'manager',
      status: 'idle',
      icon: '📝',
      description: '管理文档撰写和设计团队，负责内容创作、排版设计和演示制作',
      capabilities: ['writing', 'design', 'presentation'],
      tools: [],
      skills: [],
      managerName: 'director',
      workerNames: ['design_agent'],
    },
    {
      name: 'data_mgr',
      displayName: '数据部经理',
      layer: 'manager',
      status: 'idle',
      icon: '📊',
      description: '管理数据处理和可视化团队，负责数据清洗、统计分析和可视化报告',
      capabilities: ['data-analysis', 'visualization', 'modeling'],
      tools: [],
      skills: [],
      managerName: 'director',
      workerNames: ['etl_agent', 'viz_agent'],
    },

    // Layer 3: Workers — Research team
    {
      name: 'research',
      displayName: '调研专员',
      layer: 'worker',
      status: 'idle',
      icon: '🔍',
      description: '搜索资料、调研最佳实践、技术选型分析',
      capabilities: ['research', 'analysis', 'comparison'],
      tools: ['http_request'],
      skills: [],
      managerName: 'research_mgr',
    },
    {
      name: 'summary',
      displayName: '总结专员',
      layer: 'worker',
      status: 'idle',
      icon: '📋',
      description: '总结长文本、会议纪要、文档摘要',
      capabilities: ['summarize', 'extract', 'compress'],
      tools: [],
      skills: [],
      managerName: 'research_mgr',
    },

    // Layer 3: Workers — Dev team
    {
      name: 'coding',
      displayName: '编码专员',
      layer: 'worker',
      status: 'idle',
      icon: '⌨️',
      description: '编写、修改、审查代码',
      capabilities: ['coding', 'review', 'refactor'],
      tools: ['run_command', 'file_operation'],
      skills: [],
      managerName: 'dev_mgr',
    },
    {
      name: 'file',
      displayName: '文件专员',
      layer: 'worker',
      status: 'idle',
      icon: '📁',
      description: '文件读写、目录操作、大文件处理',
      capabilities: ['file-read', 'file-write', 'file-search'],
      tools: ['file_operation'],
      skills: [],
      managerName: 'dev_mgr',
    },
    {
      name: 'test_agent',
      displayName: '测试专员',
      layer: 'worker',
      status: 'idle',
      icon: '🧪',
      description: '执行测试、分析测试结果、报告测试覆盖率',
      capabilities: ['testing', 'qa'],
      tools: ['run_command', 'file_operation'],
      skills: [],
      managerName: 'dev_mgr',
    },

    // Layer 3: Workers — Content team
    {
      name: 'design_agent',
      displayName: '设计专员',
      layer: 'worker',
      status: 'idle',
      icon: '🎨',
      description: '视觉设计、排版美化、素材获取',
      capabilities: ['design', 'layout'],
      tools: ['file_operation', 'http_request'],
      skills: [],
      managerName: 'content_mgr',
    },

    // Layer 3: Workers — Data team
    {
      name: 'etl_agent',
      displayName: '数据处理专员',
      layer: 'worker',
      status: 'idle',
      icon: '🔧',
      description: '数据清洗、格式转换、管道执行',
      capabilities: ['etl', 'data-processing'],
      tools: ['run_command', 'file_operation'],
      skills: [],
      managerName: 'data_mgr',
    },
    {
      name: 'viz_agent',
      displayName: '可视化专员',
      layer: 'worker',
      status: 'idle',
      icon: '📈',
      description: '图表生成、数据可视化、仪表盘制作',
      capabilities: ['visualization', 'charting'],
      tools: ['run_command', 'file_operation'],
      skills: [],
      managerName: 'data_mgr',
    },
  ]
}

export function registerTopologyBridge(): void {
  ipcMain.handle(IPC.AGENT_TOPOLOGY_STATE, async () => buildTopologyState())
}
