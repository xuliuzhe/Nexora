import type Anthropic from "@anthropic-ai/sdk"

// ---------------------------------------------------------------------------
// Tool Definition
// ---------------------------------------------------------------------------

export const DELEGATE_TOOLS: Anthropic.Messages.Tool[] = [
  {
    name: "delegate_task",
    description: `Delegate a task to a child agent that runs in isolation. Use when:
- A subtask requires focused, independent work
- You want to parallelize multiple independent tasks
- The task needs a clean context without conversation history

Child agents:
- Run with their own isolated context (no access to parent conversation)
- Cannot delegate further (max depth = 2)
- Have access to file/terminal tools but not delegation
- Return a summary of their work

Single task mode:
  delegate_task(goal="...", context="...", toolsets=["Read", "Edit"])

Batch parallel mode:
  delegate_task(tasks=[
    {goal: "Task A", context: "...", toolsets: [...]},
    {goal: "Task B", context: "...", toolsets: [...]}
  ])

Max 3 tasks run concurrently.`,
    input_schema: {
      type: "object" as const,
      properties: {
        goal: {
          type: "string",
          description: "The specific task goal for single task mode",
        },
        context: {
          type: "string",
          description: "Background info, file paths, error messages, etc.",
        },
        toolsets: {
          type: "array",
          items: { type: "string" },
          description: "Tools to enable: Read, Edit, Write, Bash, Glob, Grep",
        },
        tasks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              goal: { type: "string", description: "Task goal" },
              context: { type: "string", description: "Task context" },
              toolsets: {
                type: "array",
                items: { type: "string" },
                description: "Tools for this task",
              },
            },
            required: ["goal"],
          },
          description: "Array of tasks for batch parallel mode",
        },
        maxTurns: {
          type: "number",
          description: "Max turns for child agent (default 30)",
        },
      },
    },
  },
]
