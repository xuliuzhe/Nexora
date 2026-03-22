import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ChatService } from '../../../src/main/chat/ChatService'

describe('ChatService', () => {
  let msgSeq = 0

  const mockRepo = {
    createRoom: vi.fn().mockReturnValue({ id: 'room1', userId: 'u1', workspaceId: 'ws1', title: 'New Chat', createdAt: 1000, updatedAt: 1000 }),
    getRooms: vi.fn().mockReturnValue([]),
    getRoom: vi.fn(),
    updateRoomTitle: vi.fn(),
    deleteRoom: vi.fn(),
    addMessage: vi.fn().mockImplementation((input) => ({
      id: 'msg-' + (++msgSeq),
      roomId: input.roomId,
      role: input.role,
      agentName: input.agentName,
      contentType: input.contentType,
      content: input.content,
      parentId: input.parentId,
      createdAt: Math.floor(Date.now() / 1000)
    })),
    getMessages: vi.fn().mockReturnValue([]),
    getLatestMessage: vi.fn()
  }

  const mockCoordinator = {
    handleMessage: vi.fn().mockResolvedValue('Agent response'),
    cancelAll: vi.fn(),
    dispose: vi.fn(),
    bus: { dispose: vi.fn() }
  }
  const mockCoordinatorFactory = vi.fn().mockReturnValue(mockCoordinator)

  const mockEmitter = {
    emitMessage: vi.fn(),
    emitStatus: vi.fn()
  }

  let service: ChatService

  beforeEach(() => {
    vi.clearAllMocks()
    msgSeq = 0
    service = new ChatService(mockRepo as any, mockCoordinatorFactory, mockEmitter as any)
  })

  it('should create a room', () => {
    const room = service.createRoom('u1', 'ws1', 'Test')
    expect(mockRepo.createRoom).toHaveBeenCalledWith('u1', 'ws1', 'Test')
    expect(room.id).toBe('room1')
  })

  it('should list rooms', () => {
    service.getRooms('u1', 'ws1')
    expect(mockRepo.getRooms).toHaveBeenCalledWith('u1', 'ws1')
  })

  it('should get history', () => {
    service.getHistory('room1', 50)
    expect(mockRepo.getMessages).toHaveBeenCalledWith('room1', 50, undefined)
  })

  it('should send message and get agent response', async () => {
    mockRepo.getRoom.mockReturnValue({ id: 'room1', userId: 'u1', workspaceId: 'ws1' })
    await service.sendMessage('room1', 'hello', 'u1', 'ws1')

    // Should save user message
    expect(mockRepo.addMessage).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: 'room1', role: 'user', contentType: 'text' })
    )
    // Should emit user message
    expect(mockEmitter.emitMessage).toHaveBeenCalled()
    // Should emit thinking status
    expect(mockEmitter.emitStatus).toHaveBeenCalledWith('room1', expect.objectContaining({ status: 'thinking' }))
    // Should call coordinator
    expect(mockCoordinatorFactory).toHaveBeenCalledWith('u1')
    // Should save agent response
    expect(mockRepo.addMessage).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: 'room1', role: 'agent', contentType: 'text' })
    )
  })

  it('should handle errors gracefully', async () => {
    mockCoordinator.handleMessage.mockRejectedValueOnce(new Error('LLM failed'))
    await service.sendMessage('room1', 'hello', 'u1', 'ws1')
    // Should save error message
    expect(mockRepo.addMessage).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'system', contentType: 'text' })
    )
    expect(mockEmitter.emitStatus).toHaveBeenCalledWith('room1', expect.objectContaining({ status: 'failed' }))
  })

  it('should delete room', () => {
    service.deleteRoom('room1')
    expect(mockRepo.deleteRoom).toHaveBeenCalledWith('room1')
  })
})
