import { useState } from 'react'
import { useIpc } from '../../hooks'
import { IPC } from '../../../shared/ipcChannels'
import { LoadingState } from '../../components'
import { AgentNode } from './AgentNode'
import { LayerGroup } from './LayerGroup'
import { AgentDetailPanel } from './AgentDetailPanel'
import type { AgentNodeData } from './types'
import './topology.css'

export default function TopologyPage() {
  const { data, loading } = useIpc<AgentNodeData[]>(IPC.AGENT_TOPOLOGY_STATE)
  const [selected, setSelected] = useState<string | null>(null)

  if (loading) return <LoadingState />

  const agents = data ?? []
  const director = agents.filter(a => a.layer === 'director')
  const managers = agents.filter(a => a.layer === 'manager')
  const workers = agents.filter(a => a.layer === 'worker')

  const selectedAgent = agents.find(a => a.name === selected) ?? null

  // Group workers by their manager
  const workersByManager = new Map<string, AgentNodeData[]>()
  for (const w of workers) {
    const key = w.managerName ?? 'unknown'
    const list = workersByManager.get(key) ?? []
    list.push(w)
    workersByManager.set(key, list)
  }

  return (
    <div className="topo-page">
      <div className={`topo-canvas${selectedAgent ? ' topo-canvas--with-panel' : ''}`}>
        <div className="topo-title">
          <h3>Agent 拓扑结构</h3>
          <span className="topo-title-sub">三层架构：总监 → 经理 → 员工</span>
        </div>

        {/* Layer 1: Director */}
        <LayerGroup title="Layer 1" subtitle="总监层 Director">
          {director.map(a => (
            <AgentNode
              key={a.name}
              agent={a}
              selected={selected === a.name}
              onClick={() => setSelected(selected === a.name ? null : a.name)}
            />
          ))}
        </LayerGroup>

        {/* Connector */}
        <div className="topo-connector">
          <div className="topo-connector-line" />
          <div className="topo-connector-arrow" />
        </div>

        {/* Layer 2: Managers */}
        <LayerGroup title="Layer 2" subtitle="经理层 Managers">
          {managers.map(a => (
            <AgentNode
              key={a.name}
              agent={a}
              selected={selected === a.name}
              onClick={() => setSelected(selected === a.name ? null : a.name)}
            />
          ))}
        </LayerGroup>

        {/* Connector */}
        <div className="topo-connector">
          <div className="topo-connector-line" />
          <div className="topo-connector-arrow" />
        </div>

        {/* Layer 3: Workers grouped by manager */}
        <LayerGroup title="Layer 3" subtitle="员工层 Workers">
          <div className="topo-worker-groups">
            {managers.map(mgr => {
              const mgrWorkers = workersByManager.get(mgr.name) ?? []
              if (mgrWorkers.length === 0) return null
              return (
                <div key={mgr.name} className="topo-worker-group">
                  <div className="topo-worker-group-label">
                    <span className="topo-worker-group-icon">{mgr.icon}</span>
                    {mgr.displayName}
                  </div>
                  <div className="topo-worker-group-nodes">
                    {mgrWorkers.map(w => (
                      <AgentNode
                        key={w.name}
                        agent={w}
                        selected={selected === w.name}
                        onClick={() => setSelected(selected === w.name ? null : w.name)}
                      />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </LayerGroup>

        {/* Legend */}
        <div className="topo-legend">
          <span className="topo-legend-title">状态图例：</span>
          <span className="topo-legend-item">
            <span className="topo-legend-dot" style={{ background: '#6b7280' }} /> 空闲
          </span>
          <span className="topo-legend-item">
            <span className="topo-legend-dot topo-node-dot--pulse" style={{ background: '#22c55e' }} /> 工作中
          </span>
          <span className="topo-legend-item">
            <span className="topo-legend-dot" style={{ background: '#eab308' }} /> 等待中
          </span>
          <span className="topo-legend-item">
            <span className="topo-legend-dot" style={{ background: '#a855f7' }} /> 协作中
          </span>
          <span className="topo-legend-item">
            <span className="topo-legend-dot" style={{ background: '#ef4444' }} /> 异常
          </span>
        </div>
      </div>

      {/* Detail panel */}
      <AgentDetailPanel agent={selectedAgent} onClose={() => setSelected(null)} />
    </div>
  )
}
