export interface AgentNameMapping {
  dirName: string
  displayName: string
}

/**
 * Parse @mentions from message content.
 * Matches both dirName (@programmer) and displayName (@程序员小张).
 * Returns dirNames for matched agents.
 */
export function parseMentions(content: string, agents: AgentNameMapping[]): string[] {
  const results: string[] = []
  for (const agent of agents) {
    if (
      content.includes(`@${agent.dirName}`) ||
      content.includes(`@${agent.displayName}`)
    ) {
      results.push(agent.dirName)
    }
  }
  return results
}
