import type { ReactNode } from 'react'

interface LayerGroupProps {
  title: string
  subtitle?: string
  children: ReactNode
}

export function LayerGroup({ title, subtitle, children }: LayerGroupProps) {
  return (
    <div className="topo-layer">
      <div className="topo-layer-label">
        <span className="topo-layer-title">{title}</span>
        {subtitle && <span className="topo-layer-subtitle">{subtitle}</span>}
      </div>
      <div className="topo-layer-nodes">
        {children}
      </div>
    </div>
  )
}
