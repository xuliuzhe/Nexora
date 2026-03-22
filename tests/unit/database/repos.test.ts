import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createDatabase } from '../../../src/main/database/connection'
import { runMigrations } from '../../../src/main/database/migrations'
import { createUserRepo } from '../../../src/main/database/repositories/userRepo'
import { createUserChannelRepo } from '../../../src/main/database/repositories/userChannelRepo'
import { createConversationRepo } from '../../../src/main/database/repositories/conversationRepo'
import { createMessageRepo } from '../../../src/main/database/repositories/messageRepo'
import { createAgentConfigRepo } from '../../../src/main/database/repositories/agentConfigRepo'
import { createTaskLogRepo } from '../../../src/main/database/repositories/taskLogRepo'
import type Database from 'better-sqlite3'

describe('UserChannelRepo', () => {
  let db: Database.Database
  let userId: string

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    userId = userRepo.create('Alice', 'tok-1').id
  })

  afterEach(() => { db.close() })

  it('should bind and retrieve channel', () => {
    const repo = createUserChannelRepo(db)
    const ch = repo.bind(userId, 'wechat', 'wx-123')
    expect(ch.channel_name).toBe('wechat')
    expect(ch.channel_user_id).toBe('wx-123')
  })

  it('should look up by channel', () => {
    const repo = createUserChannelRepo(db)
    repo.bind(userId, 'telegram', 'tg-456')
    const found = repo.getByChannel('telegram', 'tg-456')
    expect(found).toBeDefined()
    expect(found!.user_id).toBe(userId)
  })

  it('should list channels for a user', () => {
    const repo = createUserChannelRepo(db)
    repo.bind(userId, 'wechat', 'wx-1')
    repo.bind(userId, 'telegram', 'tg-1')
    expect(repo.getByUserId(userId)).toHaveLength(2)
  })

  it('should unbind channel', () => {
    const repo = createUserChannelRepo(db)
    const ch = repo.bind(userId, 'wechat', 'wx-1')
    repo.unbind(ch.id)
    expect(repo.getById(ch.id)).toBeUndefined()
  })
})

describe('ConversationRepo', () => {
  let db: Database.Database
  let userId: string

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    userId = userRepo.create('Alice', 'tok-1').id
  })

  afterEach(() => { db.close() })

  it('should create and retrieve conversation', () => {
    const repo = createConversationRepo(db)
    const conv = repo.create(userId, 'Test Chat')
    expect(conv.title).toBe('Test Chat')
    expect(conv.status).toBe('active')
    expect(repo.getById(conv.id)).toBeDefined()
  })

  it('should list conversations for user excluding deleted', () => {
    const repo = createConversationRepo(db)
    repo.create(userId, 'Chat 1')
    repo.create(userId, 'Chat 2')
    expect(repo.getByUserId(userId)).toHaveLength(2)
  })

  it('should update title', () => {
    const repo = createConversationRepo(db)
    const conv = repo.create(userId, 'Old Title')
    repo.updateTitle(conv.id, 'New Title')
    expect(repo.getById(conv.id)!.title).toBe('New Title')
  })

  it('should archive conversation', () => {
    const repo = createConversationRepo(db)
    const conv = repo.create(userId)
    repo.archive(conv.id)
    expect(repo.getById(conv.id)!.status).toBe('archived')
  })

  it('should delete conversation', () => {
    const repo = createConversationRepo(db)
    const conv = repo.create(userId)
    repo.delete(conv.id)
    expect(repo.getById(conv.id)).toBeUndefined()
  })
})

describe('MessageRepo', () => {
  let db: Database.Database
  let conversationId: string

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    const userId = userRepo.create('Alice', 'tok-1').id
    const convRepo = createConversationRepo(db)
    conversationId = convRepo.create(userId, 'Chat').id
  })

  afterEach(() => { db.close() })

  it('should create and retrieve message', () => {
    const repo = createMessageRepo(db)
    const msg = repo.create({ conversationId, role: 'user', content: 'Hello' })
    expect(msg.role).toBe('user')
    expect(msg.content).toBe('Hello')
    expect(repo.getById(msg.id)).toBeDefined()
  })

  it('should list messages by conversation', () => {
    const repo = createMessageRepo(db)
    repo.create({ conversationId, role: 'user', content: 'Hi' })
    repo.create({ conversationId, role: 'assistant', content: 'Hello!' })
    expect(repo.getByConversation(conversationId)).toHaveLength(2)
  })

  it('should get recent messages with limit', () => {
    const repo = createMessageRepo(db)
    for (let i = 0; i < 5; i++) {
      repo.create({ conversationId, role: 'user', content: `msg ${i}` })
    }
    const recent = repo.getRecent(conversationId, 3)
    expect(recent).toHaveLength(3)
  })

  it('should store agent name and metadata', () => {
    const repo = createMessageRepo(db)
    const msg = repo.create({
      conversationId, role: 'agent', content: 'Agent response',
      agentName: 'code-agent', metadata: '{"tool":"search"}'
    })
    expect(msg.agent_name).toBe('code-agent')
    expect(msg.metadata).toBe('{"tool":"search"}')
  })
})

describe('AgentConfigRepo', () => {
  let db: Database.Database
  let userId: string

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    userId = userRepo.create('Alice', 'tok-1').id
  })

  afterEach(() => { db.close() })

  it('should create and retrieve agent config', () => {
    const repo = createAgentConfigRepo(db)
    const agent = repo.create({
      userId, name: 'CodeBot', description: 'A coding assistant',
      systemPrompt: 'You are a code assistant', capabilities: ['code', 'search']
    })
    expect(agent.name).toBe('CodeBot')
    expect(JSON.parse(agent.capabilities)).toEqual(['code', 'search'])
  })

  it('should list user agents', () => {
    const repo = createAgentConfigRepo(db)
    repo.create({ userId, name: 'Bot1', description: '', systemPrompt: 'p1', capabilities: [] })
    repo.create({ userId, name: 'Bot2', description: '', systemPrompt: 'p2', capabilities: [] })
    expect(repo.getByUserId(userId)).toHaveLength(2)
  })

  it('should create and list global agents', () => {
    const repo = createAgentConfigRepo(db)
    repo.create({ name: 'GlobalBot', description: '', systemPrompt: 'p', capabilities: [] })
    expect(repo.getGlobal()).toHaveLength(1)
  })

  it('should create and list template agents', () => {
    const repo = createAgentConfigRepo(db)
    repo.create({ name: 'Template', description: '', systemPrompt: 'p', capabilities: [], isTemplate: true })
    expect(repo.getTemplates()).toHaveLength(1)
  })

  it('should update agent config fields', () => {
    const repo = createAgentConfigRepo(db)
    const agent = repo.create({ userId, name: 'Bot', description: '', systemPrompt: 'p', capabilities: [] })
    repo.update(agent.id, { name: 'Updated Bot', llmModel: 'claude-3' })
    const updated = repo.getById(agent.id)!
    expect(updated.name).toBe('Updated Bot')
    expect(updated.llm_model).toBe('claude-3')
  })

  it('should delete agent config', () => {
    const repo = createAgentConfigRepo(db)
    const agent = repo.create({ userId, name: 'Bot', description: '', systemPrompt: 'p', capabilities: [] })
    repo.delete(agent.id)
    expect(repo.getById(agent.id)).toBeUndefined()
  })
})

describe('TaskLogRepo', () => {
  let db: Database.Database
  let userId: string
  let conversationId: string

  beforeEach(() => {
    db = createDatabase(':memory:')
    runMigrations(db)
    const userRepo = createUserRepo(db)
    userId = userRepo.create('Alice', 'tok-1').id
    const convRepo = createConversationRepo(db)
    conversationId = convRepo.create(userId, 'Chat').id
  })

  afterEach(() => { db.close() })

  it('should create and retrieve task log', () => {
    const repo = createTaskLogRepo(db)
    const task = repo.create({
      conversationId, userId, agentName: 'CodeBot', taskType: 'code_gen',
      inputSummary: 'Generate function', llmModel: 'claude-3'
    })
    expect(task.status).toBe('pending')
    expect(task.agent_name).toBe('CodeBot')
    expect(task.prompt_tokens).toBe(0)
  })

  it('should list tasks by conversation', () => {
    const repo = createTaskLogRepo(db)
    repo.create({ conversationId, userId, agentName: 'Bot', taskType: 'gen' })
    repo.create({ conversationId, userId, agentName: 'Bot', taskType: 'search' })
    expect(repo.getByConversation(conversationId)).toHaveLength(2)
  })

  it('should list tasks by user', () => {
    const repo = createTaskLogRepo(db)
    repo.create({ conversationId, userId, agentName: 'Bot', taskType: 'gen' })
    expect(repo.getByUserId(userId)).toHaveLength(1)
  })

  it('should update task status with metadata', () => {
    const repo = createTaskLogRepo(db)
    const task = repo.create({ conversationId, userId, agentName: 'Bot', taskType: 'gen' })
    repo.updateStatus(task.id, 'completed', {
      outputSummary: 'Done', durationMs: 1500, promptTokens: 100, completionTokens: 200
    })
    const updated = repo.getById(task.id)!
    expect(updated.status).toBe('completed')
    expect(updated.duration_ms).toBe(1500)
    expect(updated.prompt_tokens).toBe(100)
    expect(updated.completion_tokens).toBe(200)
    expect(updated.completed_at).toBeDefined()
  })

  it('should set completed_at on failure', () => {
    const repo = createTaskLogRepo(db)
    const task = repo.create({ conversationId, userId, agentName: 'Bot', taskType: 'gen' })
    repo.updateStatus(task.id, 'failed')
    const updated = repo.getById(task.id)!
    expect(updated.status).toBe('failed')
    expect(updated.completed_at).toBeDefined()
  })
})
