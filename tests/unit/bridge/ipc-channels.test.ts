import { describe, it, expect } from 'vitest'
import { IPC } from '../../../src/shared/ipcChannels'

describe('IPC Channels', () => {
  it('should define all required channels', () => {
    expect(IPC.DASHBOARD_STATS).toBe('dashboard:stats')
    expect(IPC.USER_LIST).toBe('user:list')
    expect(IPC.AGENT_LIST).toBe('agent:list')
    expect(IPC.CONV_LIST).toBe('conv:list')
    expect(IPC.MEMORY_SEARCH).toBe('memory:search')
    expect(IPC.LOG_LIST).toBe('log:list')
    expect(IPC.SETTINGS_GET).toBe('settings:get')
    expect(IPC.CHANNEL_STATUS).toBe('channel:status')
    expect(IPC.DEBUG_SEND).toBe('debug:send')
    expect(IPC.ONBOARDING_STATUS).toBe('onboarding:status')
  })

  it('should define event push channels', () => {
    expect(IPC.EVENT_AGENT_ACTIVITY).toBe('event:agent:activity')
    expect(IPC.EVENT_CHANNEL_STATUS).toBe('event:channel:status')
    expect(IPC.EVENT_DEBUG_MESSAGE).toBe('event:debug:message')
    expect(IPC.EVENT_NOTIFICATION).toBe('event:notification')
    expect(IPC.EVENT_TASK_PROGRESS).toBe('event:task:progress')
  })

  it('should have unique channel values', () => {
    const values = Object.values(IPC)
    const unique = new Set(values)
    expect(unique.size).toBe(values.length)
  })
})
