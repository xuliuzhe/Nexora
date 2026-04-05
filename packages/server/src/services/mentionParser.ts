/**
 * Parse @mentions from message content.
 * Returns intersection of mentioned names and known agent names.
 */
export function parseMentions(content: string, knownAgents: string[]): string[] {
  const pattern = /@([\w-]+)/g;
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    found.add(match[1]);
  }
  return knownAgents.filter((name) => found.has(name));
}
